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

import { explainMailError } from '../services/mailer.js';
test('mail errors are explained in plain words', () => {
  const s = { host: 'smtp.gmail.com', port: 587 };
  assert.match(explainMailError(Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' }), s), /could not reach the mail server \(smtp\.gmail\.com:587\).*before any password/);
  assert.match(explainMailError(Object.assign(new Error('Invalid login: 535 5.7.8'), { code: 'EAUTH', responseCode: 535 }), s), /refused the login/);
  assert.match(explainMailError(Object.assign(new Error('getaddrinfo ENOTFOUND smtp.x'), { code: 'ENOTFOUND' }), s), /does not exist/);
  assert.match(explainMailError(new Error('boom')), /could not be sent/);
});
test('SMTP_FROM_NAME and SMTP_REPLY_TO are used for the default sender', () => {
  reset();
  Object.assign(process.env, { SMTP_HOST: 'h', SMTP_USER: 'me@gmail.com', SMTP_PASS: 'p', SMTP_FROM_NAME: 'CBIT IT Dept', SMTP_REPLY_TO: 'x@cbit.ac.in' });
  const d = senders()[0];
  assert.match(d.from, /CBIT IT Dept.*me@gmail\.com/);
  assert.equal(d.replyTo, 'x@cbit.ac.in');
  reset(); Object.assign(process.env, keep);
});

import { replyAddress, withReplyLine } from '../services/mailer.js';
test('timetable mails tell the reader which address to reply to', () => {
  const s = { from: '"CBIT IT Dept" <shivakumarn_it@cbit.ac.in>', user: 'x@smtp-brevo.com', replyTo: '' };
  assert.equal(replyAddress(s), 'shivakumarn_it@cbit.ac.in');
  assert.equal(replyAddress({ ...s, replyTo: 'a@b.in' }), 'a@b.in');
  assert.match(withReplyLine('Dear A,\n\nHi\n', s), /reply to this mail \(shivakumarn_it@cbit\.ac\.in\)\.\n$/);
  assert.equal(withReplyLine('write to shivakumarn_it@cbit.ac.in', s), 'write to shivakumarn_it@cbit.ac.in');
});
