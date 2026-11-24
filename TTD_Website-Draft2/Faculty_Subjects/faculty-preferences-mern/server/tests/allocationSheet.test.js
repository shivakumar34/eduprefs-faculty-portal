import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildAllocationTemplate, planAllocationImport, codeFromCell, groupSubjects } from '../services/allocationSheet.js';

const subjects = [
  { _id: 's1', code: '22ITC30N', name: 'Big Data Analytics', credits: 4.5, program: 'B.E/B.Tech', semesterNumber: 6 },
  { _id: 's2', code: '22ITE17', name: 'Serverless Computing', credits: 3, program: 'B.E/B.Tech', semesterNumber: 6 },
  { _id: 's3', code: '22CSC24N', name: 'Compiler Design', credits: 3, program: 'B.E/B.Tech', semesterNumber: 4 },
  { _id: 's4', code: '26ITE117', name: 'Cloud Robotics', credits: 3, program: 'M.Tech', semesterNumber: 2 },
  { _id: 's5', code: '22ADC61N', name: 'Artificial Intelligence', credits: 3, program: 'B.E/B.Tech', semesterNumber: 6 },
];
const teachers = [
  { _id: 't1', fullName: 'Dr. A One', email: 'a@x.in', facultyId: 'F1', designation: 'Professor' },
  { _id: 't2', fullName: 'Mr. B Two', email: 'b@x.in', facultyId: '', designation: 'Assistant Professor' },
  { _id: 't3', fullName: 'Ms. C Three', email: 'c@x.in', facultyId: 'F3', designation: 'Associate Professor' },
  { _id: 't9', fullName: 'Mr. Operator', email: 'o@x.in', designation: 'Computer Operator' },
];
const form = { teachersPerSubject: 1, maxSubjectsPerTeacher: 3 };

test('codeFromCell takes the leading subject code', () => {
  assert.equal(codeFromCell('22ite17 - Serverless Computing'), '22ITE17');
  assert.equal(codeFromCell('  26ITE117'), '26ITE117');
  assert.equal(codeFromCell(''), '');
});

test('groups are program then semester ordered', () => {
  const g = groupSubjects(subjects).map((x) => x.title);
  assert.deepEqual(g, ['B.E/B.Tech - Sem 4', 'B.E/B.Tech - Sem 6', 'M.Tech - Sem 2']);
});

test('template: faculty rows, dropdown per cell, current allocations prefilled, non-teaching excluded', async () => {
  const wb = buildAllocationTemplate({
    subjects,
    teachers,
    allocations: [{ _id: 'a1', subject: 's2', teacher: 't2' }],
    formName: 'Even 2026-27',
    academicYear: '2026-2027',
  });
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf);
  assert.deepEqual(back.worksheets.map((w) => w.name), ['Subject list', 'Allocation', 'Instructions']);
  const ws = back.getWorksheet('Allocation');
  const names = [];
  ws.eachRow((r, n) => n >= 3 && names.push(r.getCell(2).value));
  assert.equal(names.length, 3); // operator excluded
  assert.equal(names[0], 'Dr. A One'); // seniority order: professor first
  // Mr. B Two (row 5) has Serverless prefilled in the Sem 6 group (cols 8..10)
  const row = ws.getRow(5);
  const values = [];
  row.eachCell((c) => values.push(String(c.value)));
  assert.ok(values.some((v) => v.startsWith('22ITE17 - ')));
  // every subject cell has a list validation limited to its group
  const cell = ws.getCell(3, 5);
  assert.equal(cell.dataValidation.type, 'list');
  assert.match(cell.dataValidation.formulae[0], /Subject list/);
});

test('plan: adds, removes, keeps and warns', () => {
  const existing = [
    { _id: 'a1', subject: 's1', teacher: 't1' }, // kept
    { _id: 'a2', subject: 's2', teacher: 't1' }, // will be removed (cell cleared)
    { _id: 'a3', subject: 's3', teacher: 't3' }, // t3 not in sheet -> untouched
  ];
  const rows = [
    { row: 3, email: 'a@x.in', name: 'Dr. A One', entries: ['22ITC30N - Big Data Analytics', '26ITE117 - Cloud Robotics'] },
    { row: 4, email: 'b@x.in', name: 'Mr. B Two', entries: ['22ITE17 - Serverless Computing'] },
  ];
  const plan = planAllocationImport({ rows, subjects, teachers, existingAllocations: existing, form });
  assert.equal(plan.errors.length, 0);
  assert.deepEqual(plan.totals, { faculty: 2, add: 2, remove: 1, unchanged: 1 });
  assert.deepEqual(plan.remove[0], { allocationId: 'a2', teacherId: 't1', subjectId: 's2' });
  assert.deepEqual(plan.uncovered.map((u) => u.code), ['22ADC61N']); // nobody has AI
  assert.equal(plan.perFaculty.find((f) => f.teacherId === 't1').credits, 7.5);
});

test('plan: blocking errors for unknown faculty, foreign subject and duplicate rows', () => {
  const rows = [
    { row: 3, email: 'nobody@x.in', name: 'Ghost', entries: ['22ITE17'] },
    { row: 4, email: 'a@x.in', entries: ['99XXX01 - Not in form'] },
    { row: 5, email: 'c@x.in', entries: ['22CSC24N'] },
    { row: 6, email: 'c@x.in', entries: ['22ITE17'] },
  ];
  const plan = planAllocationImport({ rows, subjects, teachers, existingAllocations: [], form });
  assert.equal(plan.errors.length, 3);
  assert.match(plan.errors[0].message, /Faculty not found/);
  assert.match(plan.errors[1].message, /not a known subject/);
  assert.match(plan.errors[2].message, /more than once/);
});

test('plan: warns when a faculty exceeds the form limit or a subject exceeds teachers per subject', () => {
  const rows = [
    { row: 3, email: 'a@x.in', entries: ['22ITC30N', '22ITE17', '22CSC24N', '26ITE117'] },
    { row: 4, email: 'b@x.in', entries: ['22ITC30N'] },
  ];
  const plan = planAllocationImport({ rows, subjects, teachers, existingAllocations: [], form });
  assert.equal(plan.errors.length, 0);
  assert.ok(plan.warnings.some((w) => /form limit per faculty is 3/.test(w.message)));
  assert.ok(plan.warnings.some((w) => /22ITC30N.*has 2 faculty/.test(w.message)));
});

test('subjects outside the form are accepted (with a warning) when they exist in the database', () => {
  const extra = [{ _id: 'x1', code: '22EEO01', name: 'Open Elective', credits: 3, program: 'B.E/B.Tech', semesterNumber: 5 }];
  const rows = [{ row: 3, email: 'a@x.in', entries: ['22EEO01 - Open Elective (B.E/B.Tech Sem 5)'] }];
  const plan = planAllocationImport({ rows, subjects, extraSubjects: extra, teachers, existingAllocations: [], form });
  assert.equal(plan.errors.length, 0);
  assert.deepEqual(plan.add, [{ teacherId: 't1', subjectId: 'x1' }]);
  assert.ok(plan.warnings.some((w) => /not in this preference form/.test(w.message)));
  assert.ok(!plan.uncovered.some((u) => u.code === '22EEO01'));
});
