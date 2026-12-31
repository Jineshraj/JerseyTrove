import { googleSetupId, sendGoogleReset } from "./googleMail.service.js";
import nodemailer from "nodemailer";
import { logger } from "../utils/logger.js";

export const isSmtpConfigured = () =>
  Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_FROM,
  );

const canUseResend = () => Boolean(
  process.env.RESEND_API_KEY?.trim() && process.env.SMTP_FROM?.trim(),
);

export const isEmailConfigured = () =>
  process.env.GMAIL_SCRIPT_URL?.trim() ? Boolean(googleSetupId()) :
  canUseResend() || Boolean(isSmtpConfigured() && Number(process.env.SMTP_PORT));

let transporter;

const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
};

export const sendResetEmail = async (to, rawToken) => {
  if (!isEmailConfigured()) {
    logger.warn("Mail delivery not configured; password reset email not sent.");
    return false;
  }

  try {
    if (googleSetupId()) return await sendGoogleReset(to, rawToken);
    const message = {
      from: process.env.SMTP_FROM,
      to,
      subject: "JerseyTrove password reset",
      text: `We received a request to reset your JerseyTrove password.\n\nYour reset token is:\n${rawToken}\n\nPaste this token on the Forgot Password page (step 2), along with your new password.\n\nThis token expires in 15 minutes. If you did not request a reset, you can ignore this email.\n`,
      html: `<p>We received a request to reset your JerseyTrove password.</p><p>Your reset token is:</p><p style="font-family:monospace;font-size:18px;font-weight:bold">${rawToken}</p><p>Paste this token on the Forgot Password page (step 2), along with your new password.</p><p>This token expires in 15 minutes. If you did not request a reset, you can ignore this email.</p>`,
    };
    if (canUseResend()) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
          "Content-Type": "application/json",
          "User-Agent": "JerseyTrove/1.0",
        },
        body: JSON.stringify({ ...message, to: [to] }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`Mail provider returned HTTP ${response.status}`);
    } else {
      await getTransporter().sendMail(message);
    }
    return true;
  } catch (error) {
    logger.error("Password reset email delivery failed", { error: error.message });
    return false;
  }
};
