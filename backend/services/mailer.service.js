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
  if (!isSmtpConfigured()) {
    logger.warn("SMTP not configured; password reset email not sent.");
    return false;
  }

  try {
    await getTransporter().sendMail({
      from: process.env.SMTP_FROM,
      to,
      subject: "JerseyTrove password reset",
      text: `We received a request to reset your JerseyTrove password.\n\nYour reset token is:\n${rawToken}\n\nPaste this token on the Forgot Password page (step 2), along with your new password.\n\nThis token expires in 15 minutes. If you did not request a reset, you can ignore this email.\n`,
      html: `<p>We received a request to reset your JerseyTrove password.</p><p>Your reset token is:</p><p style="font-family:monospace;font-size:18px;font-weight:bold">${rawToken}</p><p>Paste this token on the Forgot Password page (step 2), along with your new password.</p><p>This token expires in 15 minutes. If you did not request a reset, you can ignore this email.</p>`,
    });
    return true;
  } catch (error) {
    logger.error("Password reset email delivery failed", { error: error.message });
    return false;
  }
};
