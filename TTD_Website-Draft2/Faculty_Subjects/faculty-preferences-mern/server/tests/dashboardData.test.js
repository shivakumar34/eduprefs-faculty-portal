import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, periodNow, dayFor, weekLoad, attention } from '../services/dashboardData.js';

const periods = [{ n: 1, label: '9:10-10:10' }, { n: 2, label: '10:10-11:10' }, { n: 3, label: '11:15-12:15' }, { n: 4, label: '1:00-2:00' }, { n: 5, label: '2:00-3:00' }, { n: 6, label: '3:05-4:05' }];
const s = (o) => ({ day: 0, kind: 'theory', title: 'DAA', semKey: 'V', section: 'IT-2', blockId: 'a', faculty: ['f1'], ...o });

test('afternoon labels convert to 24h minutes', () => {
  assert.deepEqual(periodRange('9:10-10:10'), [550, 610]);
  assert.deepEqual(periodRange('1:00-2:00'), [780, 840]);
});

test('current and next period', () => {
  assert.deepEqual(periodNow(periods, 560), { current: 1, next: 2 });
  assert.deepEqual(periodNow(periods, 12 * 60 + 30), { current: null, next: 4 });
  assert.deepEqual(periodNow(periods, 17 * 60), { current: null, next: null });
});

test('a lab block is one row with its full time range', () => {
  const slots = [s({ period: 4, kind: 'lab', blockId: 'L', room: 'IT-LAB-2', batch: 'B1' }), s({ period: 5, kind: 'lab', blockId: 'L', room: 'IT-LAB-2', batch: 'B1' }), s({ period: 1, blockId: 'T' })];
  const d = dayFor({ slots, meId: 'f1', day: 0, periods });
  assert.equal(d.length, 2);
  assert.equal(d[1].time, '1:00-3:00');
  assert.equal(d[1].room, 'IT-LAB-2');
});

test('week load counts a combined period once', () => {
  assert.deepEqual(weekLoad([s({ period: 1 }), s({ period: 1, blockId: 'b', section: 'IT-3' })], 'f1'), [1, 0, 0, 0, 0, 0]);
});

test('attention: idle faculty, full days, free today', () => {
  const faculty = [{ _id: 'f1', fullName: 'A' }, { _id: 'f2', fullName: 'B' }];
  const slots = [1, 2, 3, 4, 5].map((p) => s({ period: p, blockId: `x${p}` }));
  const r = attention({ slots, faculty, day: 0, periodCount: 6, maxPerDay: 5, tentative: ['V SEM IT-3'] });
  assert.deepEqual(r.noPeriods, ['B']);
  assert.deepEqual(r.heavy, [{ name: 'A', day: 0, n: 5 }]);
  assert.deepEqual(r.freeToday[0].names, ['B']);
  assert.deepEqual(r.freeToday[5].names, ['A', 'B']);
});

import { notPlaced, completion } from '../services/dashboardData.js';

test('allocated but not placed: only subjects with no period for that teacher, current semester parity', () => {
  const allocations = [
    { subjectId: 's1', code: 'C1', name: 'DAA', semesterNumber: 5, teacherId: 'f1', teacherName: 'A' },
    { subjectId: 's2', code: 'C2', name: 'OS', semesterNumber: 5, teacherId: 'f1', teacherName: 'A' },
    { subjectId: 's3', code: 'C3', name: 'DM', semesterNumber: 4, teacherId: 'f1', teacherName: 'A' },
  ];
  const slots = [{ day: 0, period: 1, faculty: ['f1'], subject: 's1' }];
  assert.deepEqual(notPlaced({ allocations, slots, semType: 'Odd' }).map((x) => x.code), ['C2']);
  assert.deepEqual(notPlaced({ allocations, slots, semType: 'Even' }).map((x) => x.code), ['C3']);
  // placed by scheme course code also counts
  assert.equal(notPlaced({ allocations, slots: [{ faculty: ['f1'], courseCode: 'C2' }], semType: 'Odd' }).length, 1);
});

test('completion: scheme courses with a period, elective group counted once', () => {
  const scheme = () => ({ courses: [{ code: 'A', type: 'core' }, { code: 'B', type: 'core' }, { code: 'E1', type: 'pe', group: 'PE-I' }, { code: 'E2', type: 'pe', group: 'PE-I' }] });
  const slots = [{ semKey: 'IV', section: 'IT-1', courseCode: 'A' }, { semKey: 'IV', section: 'IT-1', courseCode: 'E2', group: 'PE-I', kind: 'elective' }];
  const r = completion({ classes: [{ semKey: 'IV', sections: ['IT-1', 'IT-2'] }], slots, scheme });
  assert.deepEqual(r, [{ label: 'IV Sem IT-1', done: 2, total: 3 }, { label: 'IV Sem IT-2', done: 0, total: 3 }]);
});

import { mySubjects } from '../services/dashboardData.js';

test('my subjects: sections I take, periods per week, coordinators', () => {
  const blocks = [{ semKey: 'V', rows: [
    { semKey: 'V', code: 'C1', title: 'DAA', type: 'core', group: '', sections: { 'IT-1': ['Dr. A'], 'IT-2': ['Dr. B'] }, dept: { name: 'Dr. B' }, college: null },
    { semKey: 'V', code: 'C2', title: 'OS', type: 'core', group: '', sections: { 'IT-1': ['Dr. B'] }, dept: null, college: null },
  ] }];
  const slots = [{ day: 0, period: 1, semKey: 'V', courseCode: 'C1', faculty: ['f1'] }, { day: 1, period: 2, semKey: 'V', courseCode: 'C1', faculty: ['f1'] }, { day: 2, period: 2, semKey: 'V', courseCode: 'C2', faculty: ['f2'] }];
  const r = mySubjects({ blocks, slots, meId: 'f1', myName: 'Dr. A' });
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].code, r[0].sections, r[0].periods, r[0].dept.name], ['C1', ['IT-1'], 2, 'Dr. B']);
});

import { departmentToday } from '../services/dashboardData.js';

test('department today: each faculty period by period, free now', () => {
  const faculty = [{ _id: 'f1', fullName: 'A' }, { _id: 'f2', fullName: 'B' }];
  const slots = [{ day: 0, period: 2, title: 'DAA', kind: 'theory', semKey: 'V', section: 'IT-1', room: '301', faculty: ['f1'] }];
  const r = departmentToday({ slots, faculty, day: 0, periodCount: 6, nowPeriod: 2 });
  assert.equal(r.rows[0].cells[1].title, 'DAA');
  assert.equal(r.rows[0].cells[0], null);
  assert.deepEqual([r.teachingNow, r.freeNow, r.freeNowNames], [1, 1, ['B']]);
  assert.deepEqual(departmentToday({ slots, faculty, day: null, periodCount: 6 }).rows, []);
});
