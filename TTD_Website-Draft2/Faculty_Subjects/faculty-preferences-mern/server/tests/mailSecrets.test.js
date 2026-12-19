import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret, canRemember, cleanMailbox } from '../services/mailSecrets.js';

test('without MAIL_SECRET_KEY nothing can be remembered', () => {
  delete process.env.MAIL_SECRET_KEY;
  assert.equal(canRemember(), false);
  assert.throws(() => encryptSecret('x'), /MAIL_SECRET_KEY/);
});

test('encrypt/decrypt round trip; tampered or wrong-key data is rejected', () => {
  process.env.MAIL_SECRET_KEY = 'some long random text';
  const blob = encryptSecret('app pass word');
  assert.ok(!blob.includes('app pass word'));
  assert.equal(decryptSecret(blob), 'app pass word');
  assert.notEqual(encryptSecret('app pass word'), blob); // fresh iv each time
  assert.throws(() => decryptSecret(blob.slice(0, -4) + 'AAAA'));
  process.env.MAIL_SECRET_KEY = 'another key';
  assert.throws(() => decryptSecret(blob));
  delete process.env.MAIL_SECRET_KEY;
});

test('typed mailbox is checked', () => {
  assert.throws(() => cleanMailbox({ host: 'nope', user: 'a@b.co', pass: 'x' }), /server address/);
  assert.throws(() => cleanMailbox({ host: 'smtp.gmail.com', user: 'bad', pass: 'x' }), /sender mail/);
  assert.throws(() => cleanMailbox({ host: 'smtp.gmail.com', user: 'a@b.co', pass: '' }), /app password/);
  const m = cleanMailbox({ host: ' SMTP.Gmail.com ', port: '465', user: 'a@b.co', pass: 'p' });
  assert.deepEqual([m.host, m.port, m.secure], ['smtp.gmail.com', 465, true]);
});
