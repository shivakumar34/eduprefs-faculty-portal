import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAccess, cleanAccess, cleanResponsibilities, AREAS } from '../services/access.js';
import { requireAccess } from '../middleware/auth.js';

test('admin has every area, a teacher only the ones granted', () => {
  assert.ok(Object.keys(AREAS).every((a) => hasAccess({ role: 'admin' }, a)));
  const t = { role: 'teacher', access: ['timetable'] };
  assert.equal(hasAccess(t, 'timetable'), true);
  assert.equal(hasAccess(t, 'allocations'), false);
  assert.equal(hasAccess({ role: 'teacher' }, 'timetable'), false);
  assert.equal(hasAccess(null, 'timetable'), false);
});

test('access lists keep only known areas, roles are trimmed and limited', () => {
  assert.deepEqual(cleanAccess(['timetable', 'timetable', 'root', ' users ']), ['timetable', 'users']);
  assert.deepEqual(cleanAccess('timetable'), []);
  assert.deepEqual(cleanResponsibilities(['  HOD ', 'HOD', '', 'Time   Table  Coordinator', 7]), ['HOD', 'Time Table Coordinator', '7']);
  assert.equal(cleanResponsibilities(Array.from({ length: 30 }, (_, i) => `R${i}`)).length, 12);
  assert.equal(cleanResponsibilities(['x'.repeat(200)])[0].length, 80);
});

const run = (user, ...areas) => {
  let out = 'next';
  const res = { status: (c) => ({ json: () => (out = c) }) };
  requireAccess(...areas)({ user }, res, () => (out = 'next'));
  return out;
};
test('requireAccess lets admin and granted teachers through, refuses everybody else with 403', () => {
  assert.equal(run({ role: 'admin' }, 'timetable'), 'next');
  assert.equal(run({ role: 'teacher', access: ['timetable'] }, 'timetable'), 'next');
  assert.equal(run({ role: 'teacher', access: ['timetable'] }, 'users'), 403);
  assert.equal(run({ role: 'teacher', access: [] }, 'timetable'), 403);
  assert.equal(run({ role: 'teacher', access: ['users'] }, 'timetable', 'users'), 'next');
});

test('download-only office accounts: view areas, lab scope', async () => {
  const { canViewTimetable, labScope, hasAccess, cleanAccess, cleanLabs } = await import('../services/access.js');
  const steno = { role: 'staff', access: ['timetableView', 'allocationsView'], labs: [] };
  const operator = { role: 'staff', access: ['timetableView'], labs: ['IT-LAB-1 (L-103)'] };
  assert.ok(canViewTimetable(steno) && canViewTimetable(operator));
  assert.ok(!hasAccess(steno, 'timetable') && !hasAccess(steno, 'allocations')); // nothing can be changed
  assert.equal(labScope(steno), null);
  assert.deepEqual(labScope(operator), ['IT-LAB-1 (L-103)']);
  assert.equal(labScope({ role: 'admin', labs: ['x'] }), null);
  assert.equal(labScope({ role: 'staff', access: ['timetable'], labs: ['x'] }), null);
  assert.deepEqual(cleanAccess(['timetableView', 'nope', 'timetableView']), ['timetableView']);
  assert.deepEqual(cleanLabs([' A ', 'A', '', 'B']), ['A', 'B']);
});

test('website in-charge area is a known, non-editing area', async () => {
  const { AREAS, hasAccess, canViewTimetable } = await import('../services/access.js');
  assert.ok(AREAS.timetableClassLab);
  const u = { role: 'teacher', access: ['timetableClassLab'] };
  assert.ok(hasAccess(u, 'timetableClassLab'));
  assert.ok(!hasAccess(u, 'timetable') && !canViewTimetable(u)); // individual timetables of others stay closed
});
