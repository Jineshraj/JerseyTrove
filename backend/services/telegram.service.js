import { Telegraf } from "telegraf";
import Product from "../models/Products.js";
import { uploadBufferToCloudinary } from "./cloudinary.service.js";
import { parseJerseyText } from "./textParser.service.js";

let bot = null;
const mediaGroupMap = new Map();

/**
 * Helper to process photo(s), upload to Cloudinary, parse with Gemini AI, and save to MongoDB.
 * The FIRST image uploaded becomes images[0] (Thumbnail), and remaining become extra gallery images!
 */
const processUploadedJerseyPhotos = async (ctx, photoList, captionText) => {
  const adminChatIds = (process.env.TELEGRAM_ADMIN_CHAT_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const senderId = String(ctx.from.id);

  // Security check: Only allow explicitly authorized admin chat IDs
  if (adminChatIds.length === 0 || !adminChatIds.includes(senderId)) {
    return ctx.reply(
      "🚫 Unauthorized. You do not have permission to upload products to JerseyTrove.",
      { parse_mode: "Markdown" }
    );
  }

  if (!captionText.trim()) {
    return ctx.reply(
      "⚠️ Please provide a description in the *caption* of the photo (or photo album) so details can be extracted!",
      { parse_mode: "Markdown" }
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
      const fileLink = await ctx.telegram.getFileLink(photo.file_id);
      const res = await fetch(fileLink.href);
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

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
      `✅ *Jersey Added Successfully to Jersey Trove!*\n\n` +
      `👕 *Name*: ${savedProduct.name}\n` +
      `🏆 *Team*: ${savedProduct.team}\n` +
      `💰 *Price*: ₹${savedProduct.price}\n` +
      `⭐ *Quality*: ${savedProduct.quality}\n` +
      `🏷️ *Fit / Collar*: ${savedProduct.fitType} | ${savedProduct.collarType}\n` +
      `📏 *Sizes*: ${savedProduct.sizes.join(", ")}\n` +
      `📁 *Categories*: ${savedProduct.categories.join(", ")}\n` +
      `🖼️ *Images Saved*: ${savedProduct.images.length} photo(s) (1st = Thumbnail)\n\n` +
      `🖼️ [View Thumbnail Image](${savedProduct.images[0]})`,
      { parse_mode: "Markdown", disable_web_page_preview: false }
    );
  } catch (err) {
    console.error("Telegram bot product upload error:", err);
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `❌ Failed to add product: ${err.message}`
    );
  }
};

/**
 * Dispatch Order Alert to Telegram Admin Chat(s) with Inline Action Buttons
 */
export const sendTelegramOrderNotification = async (order) => {
  if (!bot) return;

  const adminChatIds = (process.env.TELEGRAM_ADMIN_CHAT_ID || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (adminChatIds.length === 0) return;

  const itemsList = (order.items || [])
    .map((i) => `• *${i.name}* (Size: ${i.size}, Qty: ${i.qty}) — ₹${i.price}`)
    .join("\n");

  const message =
    `🚨 *NEW ORDER RECEIVED — VERIFICATION REQUIRED!*\n\n` +
    `📦 *Order ID*: \`${order.orderId}\`\n` +
    `👤 *Customer*: ${order.customer.fullName}\n` +
    `📞 *Phone*: ${order.customer.primaryPhone}${
      order.customer.altPhone ? ` (Alt: ${order.customer.altPhone})` : ""
    }\n` +
    `📍 *Address*: ${order.customer.flatBuilding}, ${order.customer.streetColony}, ${order.customer.cityTown}, ${order.customer.state} - ${order.customer.pincode}\n\n` +
    `👕 *Kits Ordered*:\n${itemsList}\n\n` +
    `💰 *Subtotal*: ₹${order.subtotal}\n` +
    `🚚 *Shipping*: ₹${order.shippingFee}\n` +
    `💵 *TOTAL PAID (UPI)*: *₹${order.totalAmount}*\n` +
    (order.upiUtr ? `🔢 *UPI UTR / Txn Ref*: \`${order.upiUtr}\`\n\n` : "\n") +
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

  for (const chatId of adminChatIds) {
    try {
      await bot.telegram.sendMessage(chatId, message, {
        parse_mode: "Markdown",
        reply_markup: inlineKeyboard,
      });
    } catch (err) {
      console.error(`Error sending order alert to Telegram chat ${chatId}:`, err.message);
    }
  }
};

export const initTelegramBot = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;

  if (!token || token.includes("your_telegram_bot_token_here") || token === "your_bot_token_here") {
    console.log("⚠️ TELEGRAM_BOT_TOKEN is not configured in .env. Telegram Bot skipped.");
    return null;
  }

  try {
    bot = new Telegraf(token);

    // /start command handler
    bot.start((ctx) => {
      const chatId = ctx.from.id;
      ctx.reply(
        `👋 *Welcome Admin to Jersey Trove Bot!*\n\n` +
        `Your Chat ID: \`${chatId}\`\n\n` +
        `📸 *How to add a Jersey*:\n` +
        `Send single photo OR a photo album (e.g. Front & Back) with a description in the caption.\n\n` +
        `🔔 *Order Alerts*: You will receive real-time order alerts here with [Accept] / [Reject] buttons!`,
        { parse_mode: "Markdown" }
      );
    });

    // Inline callback handler for Accept / Reject order buttons
    bot.on("callback_query", async (ctx) => {
      const senderId = String(ctx.from.id);
      const adminChatIds = (process.env.TELEGRAM_ADMIN_CHAT_ID || "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);

      // Verify sender is authorized admin
      if (adminChatIds.length === 0 || !adminChatIds.includes(senderId)) {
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

          order.paymentStatus = isAccept ? "CONFIRMED" : "REJECTED";
          order.verifiedBy = "TELEGRAM_BOT";
          await order.save();

          await ctx.answerCbQuery(
            isAccept ? `✅ Order ${orderId} ACCEPTED!` : `❌ Order ${orderId} REJECTED.`
          );

          await ctx.editMessageText(
            `${ctx.callbackQuery.message.text}\n\n` +
            `STATUS UPDATE: ${isAccept ? "✅ CONFIRMED & PACKING" : "❌ REJECTED"} (via Telegram Admin)`,
            { parse_mode: "Markdown" }
          );
        } catch (err) {
          console.error("Telegram order callback error:", err);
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
    console.log("🤖 Telegram Bot initialized and running!");

    process.once("SIGINT", () => bot.stop("SIGINT"));
    process.once("SIGTERM", () => bot.stop("SIGTERM"));

    return bot;
  } catch (error) {
    console.error("❌ Failed to start Telegram Bot:", error.message);
    return null;
  }
};
