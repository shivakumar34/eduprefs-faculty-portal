import nodemailer from 'nodemailer';

// SMTP settings come from the environment (Vercel project settings):
//   SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS, optional SMTP_SECURE=true (port 465), MAIL_FROM, MAIL_REPLY_TO
export const mailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
export const mailFrom = () => process.env.MAIL_FROM || (process.env.SMTP_USER ? `"CBIT IT Timetable" <${process.env.SMTP_USER}>` : '');

let transport;
export const sendMail = async ({ to, subject, text, attachments, replyTo }) => {
  if (!mailConfigured()) throw new Error('Mail is not set up on the server (SMTP settings missing)');
  transport ||= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transport.sendMail({ from: mailFrom(), to, subject, text, attachments, replyTo: replyTo || process.env.MAIL_REPLY_TO || undefined });
};
