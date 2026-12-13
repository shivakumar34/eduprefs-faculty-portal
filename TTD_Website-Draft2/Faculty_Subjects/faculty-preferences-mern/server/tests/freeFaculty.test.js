import test from 'node:test';
import assert from 'node:assert/strict';
import { freeFacultyForSlot } from '../services/freeFaculty.js';

const faculty = [{ _id: 'a', fullName: 'A' }, { _id: 'b', fullName: 'B' }, { _id: 'c', fullName: 'C' }, { _id: 'd', fullName: 'D' }];
const S = (day, period, fac, o = {}) => ({ day, period, kind: 'theory', title: 'X', semKey: 'IV', section: 'IT-1', faculty: fac.map((_id) => ({ _id })), blockId: `b${day}${period}${fac[0]}`, ...o });

test('a 1-hour class: everyone with nothing in that period, not me', () => {
  const slots = [S(0, 1, ['a']), S(0, 1, ['b'], { section: 'IT-2' }), S(0, 2, ['c'])];
  const r = freeFacultyForSlot({ slots, faculty, meId: 'a', day: 0, period: 1 });
  assert.deepEqual(r.periods, [1]);
  assert.deepEqual(r.free.map((f) => f.id).sort(), ['c', 'd']);
  assert.deepEqual(r.partial, []);
});

test('a 3-hour lab: free means free for all 3 hours; part-time free ones are listed apart', () => {
  const lab = (p) => S(1, p, ['a'], { kind: 'lab', blockId: 'L1', batch: 'B1' });
  const slots = [lab(4), lab(5), lab(6), S(1, 5, ['b'], { section: 'IT-2' }), S(1, 4, ['c'], { section: 'IT-3' })];
  const r = freeFacultyForSlot({ slots, faculty, meId: 'a', day: 1, period: 5 });
  assert.deepEqual(r.periods, [4, 5, 6]);
  assert.deepEqual(r.free.map((f) => f.id), ['d']);
  assert.deepEqual(r.partial.map((f) => [f.id, f.freePeriods]).sort(), [['b', [4, 6]], ['c', [5, 6]]]);
});

test('same-section teachers come first, then the lightest day; no class there gives null', () => {
  const slots = [S(0, 1, ['a']), S(2, 4, ['d']), S(0, 4, ['b'], { section: 'IT-2' }), S(0, 5, ['b'], { section: 'IT-2' }), S(0, 6, ['c'], { semKey: 'VI' })];
  const r = freeFacultyForSlot({ slots, faculty, meId: 'a', day: 0, period: 1 }).free;
  assert.deepEqual(r.map((f) => f.id), ['d', 'c', 'b']);
  assert.equal(freeFacultyForSlot({ slots, faculty, meId: 'a', day: 3, period: 1 }), null);
});
