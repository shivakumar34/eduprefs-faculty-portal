import test from 'node:test';
import assert from 'node:assert/strict';
import { packFor, mailText } from '../services/mailPack.js';

const me = { _id: 'f1', fullName: 'Dr. A', email: 'a@x.in' };
const classes = [{ semKey: 'IV', sections: ['IT-1', 'IT-2'] }, { semKey: 'VI', sections: ['IT-1'] }];
const slots = [
  { kind: 'theory', semKey: 'VI', section: 'IT-1', faculty: [{ _id: 'f1' }] },
  { kind: 'theory', semKey: 'IV', section: 'IT-2', faculty: ['f1'] },
  { kind: 'lab', semKey: 'IV', section: 'IT-1', room: 'IT-LAB-2', faculty: [{ _id: 'f1' }] },
  { kind: 'lab', semKey: 'IV', section: 'IT-1', room: 'IT-LAB-2', faculty: [{ _id: 'f1' }] },
  { kind: 'lab', semKey: 'IV', section: 'IT-2', room: 'IT-LAB-1', faculty: [{ _id: 'f2' }] },
  { kind: 'theory', semKey: 'I', section: 'IT-1', faculty: [{ _id: 'f1' }] }, // first year, not in the listed classes
];

test('own pack: individual TT, each involved class once in class order, each lab used once', () => {
  const p = packFor({ user: me, slots, settings: {}, classes, mode: 'own' });
  assert.deepEqual(p, [
    { type: 'faculty', id: 'f1' },
    { type: 'class', semKey: 'IV', section: 'IT-1' },
    { type: 'class', semKey: 'IV', section: 'IT-2' },
    { type: 'class', semKey: 'VI', section: 'IT-1' },
    { type: 'room', room: 'IT-LAB-2' },
  ]);
});

test('combined pack: the three all-PDFs', () => {
  assert.equal(packFor({ user: me, slots, settings: {}, classes, mode: 'combined' }).length, 3);
});

test('mail text starts with the name', () => {
  assert.ok(mailText('Dr. A', 'Hello').startsWith('Dear Dr. A,'));
});
