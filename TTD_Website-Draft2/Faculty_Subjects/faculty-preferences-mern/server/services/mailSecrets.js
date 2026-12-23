import crypto from 'node:crypto';

// A mailbox password a person chose to "remember" is stored encrypted (AES-256-GCM) with a key only the server has:
// MAIL_SECRET_KEY (any long random text) in the server environment. Without that key nothing can be stored.
const keyOf = () => (process.env.MAIL_SECRET_KEY ? crypto.createHash('sha256').update(process.env.MAIL_SECRET_KEY).digest() : null);
export const canRemember = () => Boolean(keyOf());

export const encryptSecret = (plain) => {
  const key = keyOf();
  if (!key) throw new Error('MAIL_SECRET_KEY is not set on the server');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join(':');
};

export const decryptSecret = (blob) => {
  const key = keyOf();
  if (!key) throw new Error('MAIL_SECRET_KEY is not set on the server');
  const [v, iv, tag, data] = String(blob || '').split(':');
  if (v !== 'v1' || !data) throw new Error('Saved mail password is unreadable; save it again');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
};

// A mailbox typed on the page: host/port/user/pass checked before it is used
export const cleanMailbox = (m) => {
  const host = String(m?.host || '').trim().toLowerCase();
  const user = String(m?.user || '').trim();
  const pass = String(m?.pass || '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) throw new Error('Mail server address looks wrong (e.g. smtp.gmail.com)');
  if (!/^\S+@\S+\.\S+$/.test(user)) throw new Error('Type the sender mail address');
  if (!pass) throw new Error('Type the mailbox app password');
  const port = Number(m?.port) || 587;
  return { host, port, secure: port === 465, user, pass, from: String(m?.from || '').trim() || `"CBIT IT Timetable" <${user}>` };
};
