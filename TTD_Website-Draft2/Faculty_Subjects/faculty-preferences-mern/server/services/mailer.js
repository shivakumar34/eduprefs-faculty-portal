import nodemailer from 'nodemailer';
import { DEPARTMENTS, currentDept } from './dept.js';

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
      from: process.env.MAIL_FROM || `"${process.env.SMTP_FROM_NAME || 'CBIT IT Timetable'}" <${process.env.SMTP_USER}>`, replyTo: process.env.MAIL_REPLY_TO || process.env.SMTP_REPLY_TO || '',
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

// Turn a raw SMTP/network error into what it means and what to do, so the page can show it plainly.
export const explainMailError = (e, s = {}) => {
  const raw = String(e?.message || e || 'unknown error');
  const code = String(e?.code || '');
  const where = s.host ? ` (${s.host}:${s.port})` : '';
  const reply = Number(e?.responseCode) || 0;
  let what, fix;
  if (/ETIMEDOUT|ESOCKET|ECONNREFUSED|ECONNRESET|CONNECT_TIMEOUT|Connection timeout|Greeting never received/i.test(`${code} ${raw}`) || e?.timeoutType) {
    what = `The server could not reach the mail server${where}. This happens before any password is checked, so the mailbox is not the cause.`;
    fix = 'The hosting may be blocking SMTP ports, or the host/port is wrong. Try port 465 with SMTP_SECURE=true, then 587; if it still times out, the host blocks SMTP and a web mail service (Brevo/Resend) is needed.';
  } else if (/ENOTFOUND|EAI_AGAIN/i.test(`${code} ${raw}`)) {
    what = `The mail server name${where} does not exist.`;
    fix = 'Check the host spelling (for Gmail it is smtp.gmail.com).';
  } else if (/EAUTH|Invalid login|Username and Password|535|534|Authentication/i.test(`${code} ${raw}`) || reply === 535 || reply === 534) {
    what = `The mail server${where} was reached but refused the login.`;
    fix = 'Wrong password, or the account does not allow app passwords (common when the college admin has turned off 2-step verification). Use a personal Gmail with an app password.';
  } else if (/EENVELOPE|No recipients|Invalid recipient|550|553|554/i.test(`${code} ${raw}`) || [550, 553, 554].includes(reply)) {
    what = 'The mail server refused the sender or the recipient address.';
    fix = 'Check the address, and that the sender mailbox is allowed to send.';
  } else if (/certificate|SSL|TLS|wrong version number|EPROTO/i.test(`${code} ${raw}`)) {
    what = `Secure connection to the mail server${where} failed.`;
    fix = 'Port 465 needs SMTP_SECURE=true; port 587 needs it off.';
  } else {
    what = 'The mail could not be sent.';
    fix = 'See the technical detail below.';
  }
  return `${what} ${fix} [Technical detail: ${[code, raw].filter(Boolean).join(' - ').slice(0, 200)}]`;
};

// the bare address inside  "Name" <a@b.c>  (or the string itself)
export const addressOf = (from) => { const m = /<([^>]+)>/.exec(String(from || '')); return (m ? m[1] : String(from || '')).trim(); };

const transports = new Map();
export const sendMail = async ({ to, subject, text, attachments, replyTo, sender, custom }) => {
  const all = senders();
  if (!custom && !all.length) throw new Error('Mail is not set up on the server (SMTP settings missing)');
  const s = custom ? { id: 'custom', replyTo: '', ...custom } : sender ? all.find((x) => x.id === sender) : all[0];
  if (!s) throw new Error('SMTP: that sender is not set up on the server');
  const key = `${s.id}|${s.host}|${s.port}|${s.user}|${s.pass}`;
  if (!transports.has(key)) transports.set(key, nodemailer.createTransport({ host: s.host, port: s.port, secure: s.secure, auth: { user: s.user, pass: s.pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000 }));
  try {
    // Each department's mails carry its own name and reply address; IT keeps the original behaviour.
    const d = DEPARTMENTS.find((x) => x.code === currentDept());
    const other = !custom && d && d.code !== 'IT';
    const from = other ? `"${d.name} - CBIT eSutra" <${addressOf(s.from)}>` : s.from;
    const reply = custom ? s.replyTo || replyTo : other ? d.replyTo || replyTo : d?.replyTo || s.replyTo || replyTo;
    return await transports.get(key).sendMail({ from, to, subject, text, attachments, replyTo: reply || undefined });
  } catch (e) {
    const err = new Error(explainMailError(e, s));
    err.mailError = true;
    throw err;
  }
};
