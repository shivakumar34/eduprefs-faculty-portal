import test from 'node:test';
import assert from 'node:assert/strict';
import { describeBlock, diffBlocks, changeMailText } from '../services/changeLog.js';

const slot = (o) => ({ day: 0, period: 3, kind: 'theory', title: 'DAA', semKey: 'V', section: 'IT-2', blockId: 'b1', faculty: ['f1'], ...o });

test('describeBlock shows day, period range, class', () => {
  assert.equal(describeBlock([slot({ period: 3 }), slot({ period: 4 })]), 'Mon P3-4 · DAA · V Sem IT-2');
});

test('new block notifies its faculty as added', () => {
  const r = diffBlocks([], [slot({})]);
  assert.deepEqual(r.map((e) => [e.faculty, e.action]), [['f1', 'added']]);
});

test('deleted block notifies as removed', () => {
  const r = diffBlocks([slot({})], []);
  assert.deepEqual(r.map((e) => [e.faculty, e.action]), [['f1', 'removed']]);
});

test('swapping faculty: old removed, new added, unrelated untouched', () => {
  const r = diffBlocks([slot({ faculty: ['f1'] })], [slot({ faculty: ['f2'] })]);
  assert.deepEqual(r.map((e) => [e.faculty, e.action]).sort(), [['f1', 'removed'], ['f2', 'added']]);
});

test('moving a period for the same faculty is a change; identical re-save is not', () => {
  const r = diffBlocks([slot({})], [slot({ period: 5 })]);
  assert.equal(r[0].action, 'changed');
  assert.match(r[0].before, /P3/);
  assert.match(r[0].after, /P5/);
  assert.equal(diffBlocks([slot({})], [slot({})]).length, 0);
});

test('mail text lists each change and points to eSutra', () => {
  const t = changeMailText('Dr. A', [{ action: 'changed', before: 'Mon P3', after: 'Tue P2' }], { portalUrl: 'https://x.in' });
  assert.match(t, /Dear Dr\. A/);
  assert.match(t, /CHANGED {2}Mon P3 {2}-> {2}Tue P2/);
  assert.match(t, /eSutra \(https:\/\/x\.in\)/);
});
