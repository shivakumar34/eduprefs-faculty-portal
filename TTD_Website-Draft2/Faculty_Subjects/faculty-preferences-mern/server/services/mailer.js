import nodemailer from 'nodemailer';

// Mail is sent through SMTP accounts set in the server environment (Render > Environment). Secrets never leave the server.
//  1. The default sender:  SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS, optional SMTP_SECURE=true (port 465), MAIL_FROM, MAIL_REPLY_TO
//  2. More senders (e.g. each timetable in-charge), one JSON array in MAIL_SENDERS:
//       [{"id":"shiva","name":"Shiva Kumar","user":"shivakumarn_it@cbit.ac.in","pass":"app-password","from":"IT Timetable <shivakumarn_it@cbit.ac.in>"}]
//     host/port/secure/replyTo are optional and default to the SMTP_* values.
const clean = (s) => String(s ?? '').trim();

export const senders = () => {
  const out = [];
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    out.push({
      id: 'default', name: 'Default', host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER, pass: process.env.SMTP_PASS,
      from: process.env.MAIL_FROM || `"CBIT IT Timetable" <${process.env.SMTP_USER}>`, replyTo: process.env.MAIL_REPLY_TO || '',
    });
  }
  let extra = [];
  try { extra = JSON.parse(process.env.MAIL_SENDERS || '[]'); } catch { extra = []; }
  for (const e of Array.isArray(extra) ? extra : []) {
    const user = clean(e.user), pass = clean(e.pass), host = clean(e.host) || process.env.SMTP_HOST;
    const id = clean(e.id) || user;
    if (!user || !pass || !host || !id || out.some((x) => x.id === id)) continue;
    out.push({
      id, name: clean(e.name) || user, host, port: Number(e.port || process.env.SMTP_PORT) || 587,
      secure: e.secure != null ? e.secure === true || e.secure === 'true' : process.env.SMTP_SECURE === 'true',
      user, pass, from: clean(e.from) || `"CBIT IT Timetable" <${user}>`, replyTo: clean(e.replyTo),
    });
  }
  return out;
};

// What the page may know about the senders: never the password
export const publicSenders = () => senders().map((s) => ({ id: s.id, name: s.name, from: s.from }));
export const mailConfigured = () => senders().length > 0;
export const mailFrom = () => senders()[0]?.from || '';

const transports = new Map();
export const sendMail = async ({ to, subject, text, attachments, replyTo, sender, custom }) => {
  const all = senders();
  if (!custom && !all.length) throw new Error('Mail is not set up on the server (SMTP settings missing)');
  const s = custom ? { id: 'custom', replyTo: '', ...custom } : sender ? all.find((x) => x.id === sender) : all[0];
  if (!s) throw new Error('SMTP: that sender is not set up on the server');
  const key = `${s.id}|${s.host}|${s.port}|${s.user}|${s.pass}`;
  if (!transports.has(key)) transports.set(key, nodemailer.createTransport({ host: s.host, port: s.port, secure: s.secure, auth: { user: s.user, pass: s.pass } }));
  return transports.get(key).sendMail({ from: s.from, to, subject, text, attachments, replyTo: s.replyTo || replyTo || undefined });
};
