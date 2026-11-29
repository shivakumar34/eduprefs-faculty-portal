import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMES, courseList, findCourse } from '../services/timetableScheme.js';

test('every scheme course has a code, name, abbreviation and unique code per class', () => {
  for (const [k, s] of Object.entries(SCHEMES)) {
    const codes = s.courses.map((c) => c.code);
    assert.equal(new Set(codes).size, codes.length, k);
    s.courses.forEach((c) => assert.ok(c.code && c.name && c.abbr, `${k} ${c.code}`));
  }
});

test('combined EduPrefs subject matches both its theory and lab course', () => {
  const l = courseList('IV', [{ _id: 's1', name: 'Database Management Systems+LAB', code: '' }]);
  const ids = l.courses.filter((c) => c.subjectId === 's1').map((c) => c.code);
  assert.deepEqual(ids.sort(), ['22CSC11N', '22CSC13N']);
  assert.equal(findCourse('IV', '22ITE01').group, 'PE-I');
});

import { inferCourse } from '../services/timetableScheme.js';
test('older slots are matched to their scheme course', () => {
  assert.equal(inferCourse({ kind: 'theory', semKey: 'IV', title: 'PQT' }).courseCode, '22MTC15');
  assert.equal(inferCourse({ kind: 'lab', semKey: 'IV', title: 'X', subject: { name: 'Database Management Systems & Lab', code: '22CSC11N' } }).courseCode, '22CSC13N');
  assert.equal(inferCourse({ kind: 'elective', semKey: 'IV', title: 'FC', subject: { name: 'Fundamentals of Cryptography', code: '22ITE03' } }).courseCode, '22ITE03');
});

import { classLabel } from '../services/subjectAbbr.js';
test('elective slots show only their group in the grid', () => {
  assert.equal(classLabel({ kind: 'elective', group: 'PE-2', semKey: 'M.Tech II', title: 'RL' }), 'PE-2');
  assert.equal(classLabel({ kind: 'lab', group: 'PE-4', semKey: 'M.Tech II', title: 'QC LAB' }), 'PE-4 LAB');
});

import { withDefaultRooms } from '../services/timetableDefaults.js';
test('even-semester classrooms are filled in unless a room was saved', () => {
  const r = withDefaultRooms([{ semKey: 'IV', section: 'IT-1', room: 'L399' }, { semKey: 'VI', section: 'IT-1' }], 'Even');
  const room = (k, s) => r.find((c) => c.semKey === k && c.section === s).room;
  assert.equal(room('IV', 'IT-1'), 'L399');
  assert.equal(room('VI', 'IT-1'), 'L305');
  assert.equal(room('M.Tech IV', 'AI&ROB'), 'L401');
  assert.equal(withDefaultRooms([], 'Odd').length, 0);
});
