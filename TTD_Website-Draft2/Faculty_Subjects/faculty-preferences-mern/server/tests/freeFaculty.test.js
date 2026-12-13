import test from 'node:test';
import assert from 'node:assert/strict';
import { freeFacultyForDay } from '../services/freeFaculty.js';

const faculty = [{ _id: 'a', fullName: 'A' }, { _id: 'b', fullName: 'B' }, { _id: 'c', fullName: 'C' }, { _id: 'd', fullName: 'D' }];
const S = (day, period, fac, semKey = 'IV', section = 'IT-1') => ({ day, period, kind: 'theory', title: 'X', semKey, section, faculty: fac.map((_id) => ({ _id })) });

test('lists the periods I have that day with everyone who has nothing then', () => {
  const slots = [S(0, 1, ['a']), S(0, 3, ['a']), S(0, 1, ['b'], 'IV', 'IT-2'), S(1, 2, ['a'])];
  const r = freeFacultyForDay({ slots, faculty, meId: 'a', day: 0, periods: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(r.map((x) => x.period), [1, 3]);
  assert.deepEqual(r[0].free.map((f) => f.id).sort(), ['c', 'd']); // b is busy in period 1, a is me
  assert.deepEqual(r[1].free.map((f) => f.id).sort(), ['b', 'c', 'd']);
});

test('faculty who teach that section come first, then the lightest day', () => {
  const slots = [S(0, 1, ['a']), S(2, 4, ['d']), S(0, 4, ['b'], 'IV', 'IT-2'), S(0, 5, ['b'], 'IV', 'IT-2'), S(0, 6, ['c'], 'VI', 'IT-1')];
  const r = freeFacultyForDay({ slots, faculty, meId: 'a', day: 0, periods: [1] })[0].free;
  assert.equal(r[0].id, 'd'); // teaches IV IT-1 on another day
  assert.equal(r[0].teachesSection, true);
  assert.deepEqual(r.slice(1).map((f) => f.id), ['c', 'b']); // c has 1 period that day, b has 2
});

test('a common elective in period p keeps its faculty busy; a day without my periods gives nothing', () => {
  const slots = [S(0, 1, ['a']), S(0, 1, ['b'], 'IV', 'ALL')];
  assert.ok(!freeFacultyForDay({ slots, faculty, meId: 'a', day: 0, periods: [1] })[0].free.some((f) => f.id === 'b'));
  assert.deepEqual(freeFacultyForDay({ slots, faculty, meId: 'a', day: 3, periods: [1, 2] }), []);
});
