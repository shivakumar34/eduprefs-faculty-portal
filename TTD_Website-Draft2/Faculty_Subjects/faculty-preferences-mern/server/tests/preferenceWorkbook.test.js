import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildPreferenceWorkbook, isTeachingFaculty } from '../services/preferenceWorkbook.js';

const subjects = [
  { _id: 's1', code: 'PSP01', name: 'Problem Solving using C & Lab', program: 'B.E/B.Tech', semesterNumber: 1 },
  { _id: 's2', code: '22ITE101', name: 'Cloud Computing', program: 'M.Tech', semesterNumber: 1 },
  { _id: 's3', code: '22ITC05N', name: 'Discrete Mathematics', program: 'B.E/B.Tech', semesterNumber: 3 },
  { _id: 's4', code: '22ADE14', name: 'Generative AI', program: 'B.E/B.Tech', semesterNumber: 7, professionalElective: true, peGroupName: 'PE-4' },
];
const teachers = [
  { _id: 't1', fullName: 'Dr. B. Harish Goud', designation: 'Assistant Professor', facultyId: 'F1', role: 'teacher' },
  { _id: 't2', fullName: 'Dr. P. Ramesh Babu', designation: 'Associate Professor', facultyId: 'F2', role: 'teacher' },
  { _id: 't3', fullName: 'Dr. Kolikipogu Ramakrishna', designation: 'Professor', facultyId: 'F3', role: 'teacher' },
  { _id: 't4', fullName: 'Mr. Madhu J', designation: 'Computer Operator', role: 'teacher' }, // non-teaching
  { _id: 't5', fullName: 'Dr. M. Venu Gopalachari', designation: 'Professor & HoD', facultyId: 'F5', role: 'teacher' }, // pending
];
const pref = (t, entries) => ({
  teacher: t,
  submittedAt: '2026-05-16T10:00:00Z',
  preferences: entries.map(([subject, rank, program]) => ({ subject, rank, program })),
});
const preferences = [
  pref(teachers[0], [['s1', 1, 'B.E/B.Tech'], ['s2', 1, 'M.Tech'], ['s3', 2, 'B.E/B.Tech'], ['s4', 5, 'Professional Elective']]),
  pref(teachers[1], [['s1', 1, 'B.E/B.Tech'], ['s3', 1, 'B.E/B.Tech']]),
  pref(teachers[2], [['s1', 2, 'B.E/B.Tech']]),
];

const build = async () => {
  const wb = buildPreferenceWorkbook({
    subjects, preferences, teachers,
    allocations: [{ subject: 's2', teacher: 't1' }],
    title: 'Test', academicYear: '2026-2027',
  });
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf);
  return back;
};
const rowsOf = (ws) => {
  const out = [];
  ws.eachRow((r) => out.push(r.values.slice(1)));
  return out;
};

test('teaching-faculty filter', () => {
  assert.equal(isTeachingFaculty('Assistant Professor'), true);
  assert.equal(isTeachingFaculty('Computer Operator'), false);
});

test('workbook has the four sheets', async () => {
  const wb = await build();
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Summary', 'Subject-wise', 'Faculty-wise', 'Raw Data']);
});

test('subject-wise: 1st/2nd/3rd preference columns, seniority order, allocation shown', async () => {
  const ws = (await build()).getWorksheet('Subject-wise');
  const rows = rowsOf(ws);
  const psp = rows.find((r) => r[1] === 'PSP01');
  // 0-based: 0 S.No, 1 Code, 2 Subject, 3 Program, 4 Sem, 5 Type, 6 Offered to, 7 1st, 8 2nd, 9 3rd, 10 Other, 11 Total, 12 Allocated
  assert.ok(psp, 'PSP01 row exists');
  const first = psp[7];
  assert.ok(first.indexOf('Ramesh Babu') < first.indexOf('Harish Goud'), 'Associate listed before Assistant');
  assert.match(psp[8], /Ramakrishna/); // 2nd preference
  assert.equal(psp[11], 3);
  const cloud = rows.find((r) => r[1] === '22ITE101');
  assert.match(cloud[12], /Harish Goud/); // currently allocated
  const ge = rows.find((r) => r[1] === '22ADE14');
  assert.match(ge[10], /Harish Goud.*\[5th\]/); // rank > 3 goes to "Other"
});

test('faculty-wise: groups by program+semester, flags pending and skips non-teaching staff', async () => {
  const ws = (await build()).getWorksheet('Faculty-wise');
  const rows = rowsOf(ws);
  const harish = rows.filter((r) => r[2] === 'Dr. B. Harish Goud');
  assert.equal(harish.length, 4); // Sem1 B.E, Sem1 M.Tech, Sem3, Sem7 PE
  const be1 = harish.find((r) => r[4] === 'B.E/B.Tech' && r[5] === 1);
  assert.match(be1[7], /PSP01/); // 1st preference column
  assert.ok(rows.some((r) => r[2] === 'Dr. M. Venu Gopalachari' && r[7] === 'Not submitted'));
  assert.ok(!rows.some((r) => r[2] === 'Mr. Madhu J'));
});

test('summary lists pending faculty and subject demand', async () => {
  const text = JSON.stringify(rowsOf((await build()).getWorksheet('Summary')));
  assert.match(text, /Faculty yet to submit/);
  assert.match(text, /Venu Gopalachari/);
  assert.match(text, /SUBJECT DEMAND/);
});
