import test from 'node:test';
import assert from 'node:assert/strict';
import { senders, publicSenders } from '../services/mailer.js';

const keep = { ...process.env };
const reset = () => { for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_SECURE', 'MAIL_FROM', 'MAIL_REPLY_TO', 'MAIL_SENDERS']) delete process.env[k]; };

test('default sender from SMTP_*, extra senders from MAIL_SENDERS, passwords never public', () => {
  reset();
  Object.assign(process.env, { SMTP_HOST: 'smtp.x.com', SMTP_USER: 'a@cbit.ac.in', SMTP_PASS: 'p1', MAIL_SENDERS: JSON.stringify([{ id: 'b', name: 'Bee', user: 'b@cbit.ac.in', pass: 'p2' }, { id: 'bad', user: 'c@cbit.ac.in' }, { id: 'default', user: 'd@x', pass: 'z' }]) });
  const all = senders();
  assert.deepEqual(all.map((s) => s.id), ['default', 'b']);
  assert.equal(all[1].host, 'smtp.x.com');
  assert.match(all[1].from, /b@cbit\.ac\.in/);
  assert.ok(!JSON.stringify(publicSenders()).includes('p1') && !JSON.stringify(publicSenders()).includes('p2'));
  reset(); process.env.MAIL_SENDERS = 'not json';
  assert.deepEqual(senders(), []);
  Object.assign(process.env, keep);
});
