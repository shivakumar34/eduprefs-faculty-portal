import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPlacement, freeSlotsForFaculty, classesOverlap } from '../services/timetableRules.js';

const e = (o) => ({ kind: 'theory', faculty: [], semKey: 'III', section: 'IT-1', batch: null, room: null, ...o });

test('empty slot is accepted', () => {
  const r = checkPlacement([], [e({ day: 0, period: 1, faculty: ['f1'] })]);
  assert.deepEqual(r.errors, []);
});

test('faculty clash across different classes is an error', () => {
  const existing = [e({ day: 1, period: 2, faculty: ['f1'], section: 'IT-2', title: 'DAA' })];
  const r = checkPlacement(existing, [e({ day: 1, period: 2, faculty: ['f1'], section: 'IT-1' })]);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].code, 'faculty-busy');
});

test('a blocked/external slot makes the faculty busy', () => {
  const existing = [{ day: 2, period: 4, kind: 'external', faculty: ['f1'], title: 'Other dept' }];
  const r = checkPlacement(existing, [e({ day: 2, period: 4, faculty: ['f1'] })]);
  assert.equal(r.errors[0].code, 'faculty-busy');
});

test('same class is busy, different batches of the same class are not', () => {
  const lab = e({ day: 0, period: 1, kind: 'lab', batch: 'B1', faculty: ['f1'] });
  assert.equal(classesOverlap(lab, e({ day: 0, period: 1, batch: 'B2' })), false);
  assert.equal(classesOverlap(lab, e({ day: 0, period: 1, batch: 'B1' })), true);
  assert.equal(classesOverlap(lab, e({ day: 0, period: 1, batch: null })), true);
  const r = checkPlacement([lab], [e({ day: 0, period: 1, batch: 'B2', kind: 'lab', faculty: ['f2'] })]);
  assert.deepEqual(r.errors, []);
});

test('2-batch labs (EMP1, EMP2) clash with 3-batch labs; inside the system only the same number clashes', () => {
  const emp1 = e({ day: 0, period: 1, kind: 'lab', batch: 'EMP1', faculty: ['f1'] });
  assert.equal(classesOverlap(emp1, e({ day: 0, period: 1, batch: 'EMP2' })), false);
  assert.equal(classesOverlap(emp1, e({ day: 0, period: 1, batch: 'XYZ2' })), false);
  assert.equal(classesOverlap(emp1, e({ day: 0, period: 1, batch: 'XYZ1' })), true);
  assert.equal(classesOverlap(emp1, e({ day: 0, period: 1, batch: 'B1' })), true);
});

test('room clash', () => {
  const existing = [e({ day: 3, period: 5, room: 'L-103', section: 'IT-2', faculty: ['f9'] })];
  const r = checkPlacement(existing, [e({ day: 3, period: 5, room: 'L-103', faculty: ['f1'] })]);
  assert.equal(r.errors[0].code, 'room-busy');
});

test('elective for ALL sections clashes with any section of that semester', () => {
  const existing = [e({ day: 2, period: 1, section: 'ALL', faculty: ['f5'] })];
  const r = checkPlacement(existing, [e({ day: 2, period: 1, section: 'IT-3', faculty: ['f1'] })]);
  assert.equal(r.errors[0].code, 'class-busy');
});

test('max 5 periods a day per faculty', () => {
  const existing = [1, 2, 3, 4, 5].map((p) => e({ day: 0, period: p, faculty: ['f1'], section: 'IT-' + p }));
  const r = checkPlacement(existing, [e({ day: 0, period: 6, faculty: ['f1'] })]);
  assert.ok(r.errors.some((x) => x.code === 'max-per-day'));
});

test('exactly 5 periods is allowed', () => {
  const existing = [1, 2, 3, 4].map((p) => e({ day: 0, period: p, kind: 'lab', faculty: ['f1'], section: 'IT-' + p }));
  const r = checkPlacement(existing, [e({ day: 0, period: 5, faculty: ['f1'] })]);
  assert.deepEqual(r.errors, []);
});

test('lab block of any length, but not across lunch or non-consecutive', () => {
  const block = (periods) => periods.map((p) => e({ day: 0, period: p, kind: 'lab', faculty: ['f1'] }));
  assert.deepEqual(checkPlacement([], block([1, 2])).errors, []); // 2-period lab is fine
  assert.deepEqual(checkPlacement([], block([4, 5, 6])).errors, []);
  assert.equal(checkPlacement([], block([3, 4])).errors[0].code, 'crosses-lunch');
  assert.equal(checkPlacement([], block([1, 3])).errors[0].code, 'not-consecutive');
});

test('theory in period 1 twice a week for the same subject warns, does not block', () => {
  const existing = [e({ day: 0, period: 1, subject: 's1', faculty: ['f1'] })];
  const r = checkPlacement(existing, [e({ day: 3, period: 1, subject: 's1', faculty: ['f1'] })]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.warnings[0].code, 'period1-repeat');
});

test('editing a block ignores its own old entries', () => {
  const existing = [e({ day: 0, period: 2, faculty: ['f1'], blockId: 'b1' })];
  const r = checkPlacement(existing, [e({ day: 0, period: 2, faculty: ['f1'], blockId: 'b1' })], { ignoreBlockId: 'b1' });
  assert.deepEqual(r.errors, []);
});

test('free slots exclude busy periods and full days', () => {
  const entries = [1, 2, 3, 4, 5].map((p) => e({ day: 0, period: p, faculty: ['f1'], section: 'IT-' + p }));
  entries.push(e({ day: 1, period: 3, faculty: ['f1'] }));
  const free = freeSlotsForFaculty(entries, 'f1');
  assert.ok(!free.some((s) => s.day === 0)); // Monday is full
  assert.ok(!free.some((s) => s.day === 1 && s.period === 3));
  assert.ok(free.some((s) => s.day === 1 && s.period === 1));
});

test('several electives can share a class period, but not with a normal class, and faculty/rooms still clash', () => {
  const base = { day: 1, period: 4, semKey: 'VII', section: 'ALL', kind: 'elective' };
  const pe1 = { ...base, title: 'PE-1 Cloud', faculty: ['a'], room: 'L-1', blockId: 'b1' };
  const pe2 = { ...base, title: 'PE-1 IoT', faculty: ['b'], room: 'L-2', blockId: 'b2' };
  assert.equal(checkPlacement([pe1], [pe2]).errors.length, 0);
  assert.deepEqual(checkPlacement([pe1], [{ ...pe2, faculty: ['a'] }]).errors.map((e) => e.code), ['faculty-busy']);
  assert.deepEqual(checkPlacement([pe1], [{ ...pe2, room: 'L-1' }]).errors.map((e) => e.code), ['room-busy']);
  const theory = { ...base, kind: 'theory', section: 'IT-1', title: 'DAA', faculty: ['c'], blockId: 'b3' };
  assert.deepEqual(checkPlacement([pe1], [theory]).errors.map((e) => e.code), ['class-busy']);
});

test('an elective next to an earlier plain-theory entry is a warning, not an error; theory on theory hints at Elective', () => {
  const old = { day: 0, period: 4, semKey: 'IV', section: 'IT-1', kind: 'theory', title: 'Fundamentals of Cryptography', faculty: ['a'], blockId: 'b1' };
  const pe = { day: 0, period: 4, semKey: 'IV', section: 'IT-1', kind: 'elective', title: 'MMAD', faculty: ['b'], blockId: 'b2' };
  const r = checkPlacement([old], [pe]);
  assert.equal(r.errors.length, 0);
  assert.deepEqual(r.warnings.map((w) => w.code), ['elective-parallel']);
  const t = checkPlacement([old], [{ ...pe, kind: 'theory' }]);
  assert.match(t.errors[0].message, /set Type to Elective/);
});

test('editing a lab from 2 to 3 periods ignores its own block but still stops at a real clash', () => {
  const mk = (period, blockId, extra = {}) => ({ day: 0, period, semKey: 'III', section: 'IT-1', kind: 'lab', title: 'DBMS LAB', faculty: ['a'], batch: 'B1', blockId, ...extra });
  const old = [mk(1, 'blk'), mk(2, 'blk')];
  assert.equal(checkPlacement(old, [mk(1, 'blk'), mk(2, 'blk'), mk(3, 'blk')], { ignoreBlockId: 'blk' }).errors.length, 0);
  const other = { ...mk(3, 'x'), faculty: ['b'], batch: undefined, kind: 'theory', title: 'DAA' };
  const r = checkPlacement([...old, other], [mk(1, 'blk'), mk(2, 'blk'), mk(3, 'blk')], { ignoreBlockId: 'blk' });
  assert.deepEqual(r.errors.map((e) => e.code), ['class-busy']);
});

test('same elective for two sections with the same faculty is a combined-class warning, not an error', () => {
  const f = { _id: 'h' };
  const base = { day: 0, period: 4, kind: 'elective', semKey: 'VI', courseCode: '22ITE17', title: 'SC', faculty: [f] };
  const r = checkPlacement([{ ...base, section: 'IT-3', blockId: 'x' }], [{ ...base, section: 'IT-2' }]);
  assert.equal(r.errors.filter((e) => e.code === 'faculty-busy').length, 0);
  assert.ok(r.warnings.some((w) => w.code === 'combined-elective'));
});

test('faculty cannot get theory after theory / elective, but lab next to theory is fine', () => {
  const f = ['f1'];
  const t = (period, kind = 'theory', extra = {}) => e({ day: 0, period, kind, faculty: f, semKey: 'III', section: extra.section || 'IT-1', title: 'X' });
  assert.ok(checkPlacement([t(2)], [t(3, 'theory', { section: 'IT-2' })]).errors.some((x) => x.code === 'consecutive-theory'));
  assert.ok(checkPlacement([t(2, 'elective')], [t(3, 'theory', { section: 'IT-2' })]).errors.some((x) => x.code === 'consecutive-theory'));
  assert.ok(!checkPlacement([t(2)], [t(3, 'lab', { section: 'IT-2' })]).errors.some((x) => x.code === 'consecutive-theory'));
  assert.ok(!checkPlacement([t(3, 'lab')], [t(4, 'theory', { section: 'IT-2' })]).errors.some((x) => x.code === 'consecutive-theory'));
  // lunch between period 3 and 4
  assert.ok(!checkPlacement([t(3)], [t(4, 'theory', { section: 'IT-2' })]).errors.some((x) => x.code === 'consecutive-theory'));
});

test('six periods a day: one theory plus labs or all labs gives a warning, more theory is refused', () => {
  const f = ['f1'];
  const x = (period, kind, section) => e({ day: 1, period, kind, faculty: f, section });
  const labs = [1, 2, 3, 4, 5].map((p) => x(p, 'lab', 'IT-1'));
  const ok = checkPlacement(labs, [x(6, 'theory', 'IT-2')]);
  assert.ok(!ok.errors.some((y) => y.code === 'max-per-day'));
  assert.ok(ok.warnings.some((y) => y.code === 'six-periods'));
  const allLabs = checkPlacement(labs, [x(6, 'lab', 'IT-2')]);
  assert.ok(allLabs.warnings.some((y) => y.code === 'six-periods'));
  const bad = checkPlacement([x(1, 'lab', 'IT-1'), x(2, 'lab', 'IT-1'), x(3, 'lab', 'IT-1'), x(5, 'theory', 'IT-1'), x(6, 'lab', 'IT-1')], [x(4, 'theory', 'IT-2')]);
  assert.ok(bad.errors.some((y) => y.code === 'max-per-day' || y.code === 'consecutive-theory'));
});

import { workloadOf } from '../services/timetableLayout.js';
import { facultyLoadByDay as loadByDay } from '../services/timetableRules.js';
test('a combined elective (two sections, same period) counts as one period of the faculty', () => {
  const f = { _id: 'f1' };
  const slot = (section, period, day = 0) => ({ day, period, kind: 'elective', semKey: 'VI', section, faculty: ['f1'], blockId: `${section}${period}${day}` });
  const entries = [slot('IT-1', 1), slot('IT-2', 1), slot('IT-1', 2), slot('IT-2', 2), slot('IT-1', 3), slot('IT-2', 3)];
  assert.equal(workloadOf(entries, f).theory, 3);
  assert.equal(loadByDay(entries, 'f1')[0], 3);
});

test('combined elective does not use up the daily cap', () => {
  const slot = (section, period) => ({ day: 0, period, kind: 'elective', semKey: 'VI', section, faculty: ['f1'], blockId: `${section}${period}` });
  // 3 periods combined for IT-1 and IT-2 = 3 periods; two more single periods the same day are still allowed
  const existing = [slot('IT-1', 1), slot('IT-2', 1), slot('IT-1', 3), slot('IT-2', 3), slot('IT-1', 5), slot('IT-2', 5)];
  const r = checkPlacement(existing, [{ day: 0, period: 6, kind: 'lab', semKey: 'IV', section: 'IT-3', faculty: ['f1'], room: 'IT-LAB-1' }]);
  assert.ok(!r.errors.some((e) => e.code === 'max-per-day'), JSON.stringify(r.errors));
});
