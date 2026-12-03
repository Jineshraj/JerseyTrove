import { Telegraf } from "telegraf";
import Product from "../models/Products.js";
import { uploadBufferToCloudinary } from "./cloudinary.service.js";
import { parseJerseyText } from "./textParser.service.js";
import { applyOrderStatus } from "../utils/orderStatus.js";
import { logger } from "../utils/logger.js";

let bot = null;
const mediaGroupMap = new Map();
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const getAdminChatIds = () =>
  (process.env.TELEGRAM_ADMIN_CHAT_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

const isAdminChat = (senderId) => {
  const adminChatIds = getAdminChatIds();
  return adminChatIds.length > 0 && adminChatIds.includes(String(senderId));
};

/**
 * Helper to process photo(s), upload to Cloudinary, parse with Gemini AI, and save to MongoDB.
 * The FIRST image uploaded becomes images[0] (Thumbnail), and remaining become extra gallery images!
 */
const processUploadedJerseyPhotos = async (ctx, photoList, captionText) => {
  const adminChatIds = getAdminChatIds();
  const senderId = String(ctx.from.id);

  // Security check: Only allow explicitly authorized admin chat IDs
  if (adminChatIds.length === 0 || !adminChatIds.includes(senderId)) {
    return ctx.reply(
      "🚫 Unauthorized. You do not have permission to upload products to JerseyTrove.",
    );
  }

  if (!captionText.trim()) {
    return ctx.reply(
      "⚠️ Please provide a description in the caption of the photo (or photo album) so details can be extracted!",
    );
  }

  const statusMsg = await ctx.reply(
    `⏳ Processing ${photoList.length} image(s)... Uploading to Cloudinary & analyzing with Gemini AI...`
  );

  try {
    const downloadedBuffers = [];
    const imageUrls = [];

    // Download & upload each photo to Cloudinary in sequence
    for (let i = 0; i < photoList.length; i++) {
      const photo = photoList[i];

      if (Number(photo.file_size || 0) > MAX_PHOTO_BYTES) {
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          null,
          "❌ Photo rejected: files must be 10 MB or smaller. Nothing was uploaded.",
        );
        return;
      }

      const fileLink = await ctx.telegram.getFileLink(photo.file_id);
      const res = await fetch(fileLink.href);
      const declaredSize = Number(res.headers.get("content-length") || 0);
      if (declaredSize > MAX_PHOTO_BYTES) {
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          null,
          "❌ Photo rejected: files must be 10 MB or smaller. Nothing was uploaded.",
        );
        return;
      }
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      if (buffer.length > MAX_PHOTO_BYTES) {
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          statusMsg.message_id,
          null,
          "❌ Photo rejected: files must be 10 MB or smaller. Nothing was uploaded.",
        );
        return;
      }

      downloadedBuffers.push(buffer);

      // Upload to Cloudinary
      const url = await uploadBufferToCloudinary(buffer, `jersey_${i + 1}_${photo.file_id}.jpg`);
      imageUrls.push(url);
    }

    // Parse text & visual details from image(s) via Gemini AI
    const parsedProduct = await parseJerseyText(captionText, downloadedBuffers);

    const productData = {
      ...parsedProduct,
      images: imageUrls,
      lastVerifiedDate: new Date(),
    };

    // Save product to MongoDB
    const newProduct = new Product(productData);
    const savedProduct = await newProduct.save();

    // Confirm back on Telegram
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `✅ <b>Jersey Added Successfully to Jersey Trove!</b>\n\n` +
      `👕 <b>Name</b>: ${escapeHtml(savedProduct.name)}\n` +
      `🏆 <b>Team</b>: ${escapeHtml(savedProduct.team)}\n` +
      `💰 <b>Price</b>: ₹${escapeHtml(savedProduct.price)}\n` +
      `⭐ <b>Quality</b>: ${escapeHtml(savedProduct.quality)}\n` +
      `🏷️ <b>Fit / Collar</b>: ${escapeHtml(savedProduct.fitType)} | ${escapeHtml(savedProduct.collarType)}\n` +
      `📏 <b>Sizes</b>: ${escapeHtml((savedProduct.sizes || []).join(", "))}\n` +
      `📁 <b>Categories</b>: ${escapeHtml((savedProduct.categories || []).join(", "))}\n` +
      `🖼️ <b>Images Saved</b>: ${(savedProduct.images || []).length} photo(s) (1st = Thumbnail)\n\n` +
      `🖼️ <a href="${escapeHtml(savedProduct.images?.[0] || "")}">View Thumbnail Image</a>`,
      { parse_mode: "HTML", disable_web_page_preview: false }
    );
  } catch (err) {
    logger.error("Telegram bot product upload error", { error: err.message });
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `❌ Failed to add product: ${escapeHtml(err.message)}`,
      { parse_mode: "HTML" }
    );
  }
};

/**
 * Dispatch Order Alert to Telegram Admin Chat(s) with Inline Action Buttons
 */
export const sendTelegramOrderNotification = async (order) => {
  if (!bot) return false;

  const adminChatIds = getAdminChatIds();

  if (adminChatIds.length === 0) return false;

  const itemsList = (order.items || [])
    .map(
      (i) =>
        `• <b>${escapeHtml(i.name)}</b> (Size: ${escapeHtml(i.size)}, Qty: ${escapeHtml(i.qty)}) — ₹${escapeHtml(i.price)}`,
    )
    .join("\n");

  const message =
    `🚨 <b>NEW ORDER RECEIVED — VERIFICATION REQUIRED!</b>\n\n` +
    `📦 <b>Order ID</b>: <code>${escapeHtml(order.orderId)}</code>\n` +
    `👤 <b>Customer</b>: ${escapeHtml(order.customer.fullName)}\n` +
    `📞 <b>Phone</b>: ${escapeHtml(order.customer.primaryPhone)}${
      order.customer.altPhone
        ? ` (Alt: ${escapeHtml(order.customer.altPhone)})`
        : ""
    }\n` +
    `📍 <b>Address</b>: ${escapeHtml(order.customer.flatBuilding)}, ${escapeHtml(order.customer.streetColony)}, ${escapeHtml(order.customer.cityTown)}, ${escapeHtml(order.customer.state)} - ${escapeHtml(order.customer.pincode)}\n\n` +
    `👕 <b>Kits Ordered</b>:\n${itemsList}\n\n` +
    `💰 <b>Subtotal</b>: ₹${escapeHtml(order.subtotal)}\n` +
    `🚚 <b>Shipping</b>: ₹${escapeHtml(order.shippingFee)}\n` +
    `💵 <b>TOTAL PAID (UPI)</b>: <b>₹${escapeHtml(order.totalAmount)}</b>\n` +
    (order.upiUtr
      ? `🔢 <b>UPI UTR / Txn Ref</b>: <code>${escapeHtml(order.upiUtr)}</code>\n\n`
      : "\n") +
    `👇 Verify payment in your UPI app and choose an action:`;

  const inlineKeyboard = {
    inline_keyboard: [
      [
        {
          text: "✅ Accept Order",
          callback_data: `accept_${order.orderId}`,
        },
        {
          text: "❌ Reject Order",
          callback_data: `reject_${order.orderId}`,
        },
      ],
    ],
  };

  let sentAny = false;

  for (const chatId of adminChatIds) {
    try {
      await bot.telegram.sendMessage(chatId, message, {
        parse_mode: "HTML",
        reply_markup: inlineKeyboard,
      });
      sentAny = true;
    } catch (err) {
      logger.error("Error sending order alert to Telegram chat", {
        chatId,
        error: err.message,
      });
    }
  }

  return sentAny;
};

/**
 * Send an order alert with up to three attempts and exponential backoff.
 * Persists the notification outcome on the order so the dashboard can flag
 * failures. Safe to run in the background after the confirm response is sent.
 */
export const notifyOrderWithRetry = async (orderId, attempts = 3) => {
  if (!bot) {
    logger.warn("Telegram alert skipped because the bot is not running", {
      orderId: String(orderId),
    });
    return false;
  }

  const Order = (await import("../models/Orders.js")).default;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const order = await Order.findById(orderId);
    if (!order) return false;

    const sent = await sendTelegramOrderNotification(order);
    if (sent) {
      await Order.updateOne(
        { _id: orderId },
        { $set: { telegramNotified: true, telegramNotifiedAt: new Date() } },
      );
      logger.info("Telegram order alert delivered", {
        orderId: String(orderId),
        attempt,
      });
      return true;
    }

    if (attempt < attempts) {
      const backoffMs = 1000 * 2 ** (attempt - 1);
      logger.warn("Telegram order alert failed; retrying", {
        orderId: String(orderId),
        attempt,
        backoffMs,
      });
      await sleep(backoffMs);
    }
  }

  logger.error("Telegram order alert failed after all retries", {
    orderId: String(orderId),
  });
  return false;
};

export const initTelegramBot = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;

  if (!token || token.includes("your_telegram_bot_token_here") || token === "your_bot_token_here") {
    logger.warn("TELEGRAM_BOT_TOKEN is not configured; Telegram bot skipped.");
    return null;
  }

  try {
    bot = new Telegraf(token);

    // /start command handler
    bot.start((ctx) => {
      const chatId = String(ctx.from.id);

      if (!isAdminChat(chatId)) {
        return ctx.reply(
          "This bot is for Jersey Trove administrators only. No action is required for customers.",
        );
      }

      return ctx.reply(
        `👋 <b>Welcome Admin to Jersey Trove Bot!</b>\n\n` +
        `Your Chat ID: <code>${escapeHtml(chatId)}</code>\n\n` +
        `📸 <b>How to add a Jersey</b>:\n` +
        `Send single photo OR a photo album (e.g. Front &amp; Back) with a description in the caption.\n\n` +
        `🔔 <b>Order Alerts</b>: You will receive real-time order alerts here with Accept / Reject buttons!`,
        { parse_mode: "HTML" }
      );
    });

    // Inline callback handler for Accept / Reject order buttons
    bot.on("callback_query", async (ctx) => {
      const senderId = String(ctx.from.id);

      // Verify sender is authorized admin
      if (!isAdminChat(senderId)) {
        return ctx.answerCbQuery("🚫 Unauthorized: Admin access required.");
      }

      const data = ctx.callbackQuery.data || "";
      if (data.startsWith("accept_") || data.startsWith("reject_")) {
        const isAccept = data.startsWith("accept_");
        const orderId = data.replace(isAccept ? "accept_" : "reject_", "");

        try {
          const Order = (await import("../models/Orders.js")).default;
          const order = await Order.findOne({ orderId });

          if (!order) {
            return ctx.answerCbQuery(`Order ${orderId} not found.`);
          }

          const result = await applyOrderStatus(
            order,
            isAccept ? "CONFIRMED" : "REJECTED",
            { by: "TELEGRAM_BOT" },
          );

          if (!result.ok) {
            return ctx.answerCbQuery(result.message);
          }

          await order.save();

          await ctx.answerCbQuery(
            isAccept ? `✅ Order ${orderId} ACCEPTED!` : `❌ Order ${orderId} REJECTED.`
          );

          await ctx.editMessageText(
            `${escapeHtml(ctx.callbackQuery.message.text)}\n\n` +
            `STATUS UPDATE: ${isAccept ? "✅ CONFIRMED & PACKING" : "❌ REJECTED"} (via Telegram Admin)`,
            { parse_mode: "HTML" }
          );
        } catch (err) {
          logger.error("Telegram order callback error", { error: err.message });
          ctx.answerCbQuery("Error updating order status.");
        }
      }
    });

    // Handle photo uploads (single photo or album/media group)
    bot.on("photo", async (ctx) => {
      const mediaGroupId = ctx.message.media_group_id;
      const captionText = ctx.message.caption || "";
      const photos = ctx.message.photo;
      const highestResPhoto = photos[photos.length - 1];

      // If sent as an Album (Multiple photos together)
      if (mediaGroupId) {
        if (!mediaGroupMap.has(mediaGroupId)) {
          mediaGroupMap.set(mediaGroupId, {
            ctx,
            photos: [],
            caption: "",
            timer: null,
          });
        }

        const groupData = mediaGroupMap.get(mediaGroupId);
        groupData.photos.push(highestResPhoto);
        if (captionText) groupData.caption = captionText;

        // Collect photos for 1.2 seconds before processing album
        if (groupData.timer) clearTimeout(groupData.timer);
        groupData.timer = setTimeout(async () => {
          mediaGroupMap.delete(mediaGroupId);
          await processUploadedJerseyPhotos(groupData.ctx, groupData.photos, groupData.caption);
        }, 1200);

        return;
      }

      // Single photo upload
      await processUploadedJerseyPhotos(ctx, [highestResPhoto], captionText);
    });

    bot.launch();
    logger.info("Telegram bot initialized and running.");

    return bot;
  } catch (error) {
    logger.error("Failed to start Telegram bot", { error: error.message });
    return null;
  }
};

export const stopTelegramBot = async () => {
  if (!bot) return;

  const runningBot = bot;
  bot = null;

  try {
    await runningBot.stop();
    logger.info("Telegram bot stopped.");
  } catch (error) {
    logger.error("Failed to stop Telegram bot", { error: error.message });
  }
};
