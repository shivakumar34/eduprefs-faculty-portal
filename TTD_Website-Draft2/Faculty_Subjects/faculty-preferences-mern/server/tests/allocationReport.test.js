import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildAllocationReport, workloadOf } from '../services/allocationReport.js';

const subjects = [
  { _id: 's1', code: '22ITC30N', name: 'Big Data Analytics', credits: 4.5, theoryHours: 3, labHours: 6, program: 'B.E/B.Tech', semesterNumber: 6 },
  { _id: 's2', code: '26ITE117', name: 'Cloud Robotics', credits: 3, program: 'M.Tech', semesterNumber: 2 },
  { _id: 's3', code: '22ADC61N', name: 'Artificial Intelligence', credits: 3, theoryHours: 3, program: 'B.E/B.Tech', semesterNumber: 6 },
];
const teachers = [
  { _id: 't1', fullName: 'Dr. A One', designation: 'Professor' },
  { _id: 't2', fullName: 'Mr. B Two', designation: 'Assistant Professor' },
];

test('workload uses hours, falls back to credits', () => {
  assert.equal(workloadOf(subjects[0]).hours, 9);
  assert.equal(workloadOf(subjects[0]).split, '3+6');
  assert.deepEqual([workloadOf(subjects[1]).hours, workloadOf(subjects[1]).estimated], [3, true]);
});

test('report: full names with program tag, totals, A4 landscape, unallocated flagged', async () => {
  const wb = buildAllocationReport({
    subjects, teachers, academicYear: '2026-2027', semesterType: 'Odd',
    allocations: [
      { subject: 's1', teacher: 't1' }, { subject: 's2', teacher: 't1' }, { subject: 's1', teacher: 't2' },
    ],
  });
  const buf = await wb.xlsx.writeBuffer();
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(buf);
  const ws = back.getWorksheet('Subject Allocation');
  assert.equal(ws.pageSetup.paperSize, 9);
  assert.equal(ws.pageSetup.orientation, 'landscape');
  assert.match(String(ws.getCell('A3').value), /ODD SEM AY: 2026-2027/);
  assert.equal(ws.getCell('B5').value, 'Dr. A One');
  assert.match(String(ws.getCell('C5').value), /^B\.E\/B\.Tech\nBig Data Analytics\n22ITC30N/);
  assert.match(String(ws.getCell('D5').value), /^M\.Tech\nCloud Robotics/);
  assert.equal(ws.getCell('F5').value, 12); // 9 hours + 3 credits fallback
  const sw = back.getWorksheet('Subject-wise');
  const row = sw.getRow(2).values; // AI sorts first in B.E Sem 6 and has nobody
  assert.ok(row.includes('NOT ALLOCATED'));
  assert.ok(String(row.join('|')).includes('Artificial Intelligence'));
});
