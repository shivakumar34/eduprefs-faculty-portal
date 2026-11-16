import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAllocations, seniorityRank } from '../services/autoAllocation.js';

const subj = (id, semester = 'Odd') => ({ _id: id, semester });
const teacher = (id, designation, fullName = id) => ({ _id: id, designation, fullName });
const pref = (t, items, submittedAt = 1) => ({
  teacher: t,
  submittedAt,
  preferences: items.map(([subject, rank]) => ({ subject, rank })),
});

test('seniority ordering', () => {
  assert.ok(seniorityRank('Professor & HoD') < seniorityRank('Associate Professor'));
  assert.ok(seniorityRank('Associate Professor') < seniorityRank('Assistant Professor'));
});

test('same rank: senior teacher wins the tie', () => {
  const { assignments } = computeAllocations({
    subjects: [subj('S1')],
    preferences: [
      pref(teacher('asst', 'Assistant Professor'), [['S1', 1]], 1),
      pref(teacher('prof', 'Professor'), [['S1', 1]], 2),
    ],
  });
  assert.deepEqual(assignments.map((a) => a.teacher), ['prof']);
});

test('rank beats seniority', () => {
  const { assignments } = computeAllocations({
    subjects: [subj('S1')],
    preferences: [
      pref(teacher('prof', 'Professor'), [['S1', 2]]),
      pref(teacher('asst', 'Assistant Professor'), [['S1', 1]]),
    ],
  });
  assert.deepEqual(assignments.map((a) => a.teacher), ['asst']);
});

test('result does not depend on subject order', () => {
  const prefs = [
    pref(teacher('A', 'Assistant Professor'), [['S1', 2], ['S2', 1]]),
    pref(teacher('B', 'Assistant Professor'), [['S1', 1]]),
  ];
  const r1 = computeAllocations({ subjects: [subj('S1'), subj('S2')], preferences: prefs });
  const r2 = computeAllocations({ subjects: [subj('S2'), subj('S1')], preferences: prefs });
  const key = (r) => r.assignments.map((a) => `${a.subject}:${a.teacher}`).sort().join(',');
  assert.equal(key(r1), 'S1:B,S2:A');
  assert.equal(key(r1), key(r2));
});

test('respects per-teacher cap and teachersPerSubject', () => {
  const { assignments } = computeAllocations({
    subjects: [subj('S1'), subj('S2')],
    preferences: [
      pref(teacher('A', 'Professor'), [['S1', 1], ['S2', 1]]),
      pref(teacher('B', 'Assistant Professor'), [['S1', 2], ['S2', 2]]),
    ],
    teachersPerSubject: 1,
    maxSubjectsPerTeacher: 1,
  });
  const byTeacher = assignments.reduce((m, a) => ((m[a.teacher] = (m[a.teacher] || 0) + 1), m), {});
  assert.deepEqual(byTeacher, { A: 1, B: 1 });

  const multi = computeAllocations({
    subjects: [subj('S1')],
    preferences: [
      pref(teacher('A', 'Professor'), [['S1', 1]]),
      pref(teacher('B', 'Assistant Professor'), [['S1', 1]]),
      pref(teacher('C', 'Assistant Professor'), [['S1', 1]]),
    ],
    teachersPerSubject: 2,
    maxSubjectsPerTeacher: 1,
  });
  assert.equal(multi.assignments.length, 2);
});

test('existing manual allocations are kept and counted', () => {
  const { assignments } = computeAllocations({
    subjects: [subj('S1'), subj('S2')],
    preferences: [pref(teacher('A', 'Professor'), [['S1', 1], ['S2', 1]])],
    existingAllocations: [{ subject: 'S1', teacher: 'A' }],
    maxSubjectsPerTeacher: 1,
  });
  assert.equal(assignments.length, 0); // S1 already filled, A is at the cap
});

test('subjects nobody asked for are reported unallocated', () => {
  const { unallocatedSubjectIds } = computeAllocations({
    subjects: [subj('S1'), subj('S2')],
    preferences: [pref(teacher('A', 'Professor'), [['S1', 1]])],
  });
  assert.deepEqual(unallocatedSubjectIds, ['S2']);
});
