import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { classOccupancyRows, labOccupancyRows, buildOccupancyWorkbook } from '../services/occupancy.js';

let n = 0;
const slot = (o) => ({ _id: String(n++), blockId: String(n), faculty: [], ...o });
const slots = [
  slot({ day: 0, period: 1, kind: 'theory', semKey: 'IV', section: 'IT-1', title: 'DBMS', courseCode: 'X1', courseAbbr: 'DBMS' }),
  slot({ day: 0, period: 2, kind: 'elective', semKey: 'IV', section: 'IT-1', title: 'PE1', group: 'PE-I' }),
  slot({ day: 3, period: 6, kind: 'mentoring', semKey: 'IV', section: 'IT-1', title: 'Mentoring', batch: 'B1' }),
  slot({ day: 3, period: 6, kind: 'mentoring', semKey: 'IV', section: 'IT-1', title: 'Mentoring', batch: 'B2' }),
  slot({ day: 1, period: 4, kind: 'lab', semKey: 'IV', section: 'IT-1', title: 'DBMS LAB', batch: 'B1', room: 'IT-LAB-1 (L-103)' }),
  slot({ day: 1, period: 4, kind: 'lab', semKey: 'IV', section: 'IT-1', title: 'PP LAB', batch: 'B2', room: 'IT-LAB-2 (L-104)' }),
];
test('class occupancy: classroom subjects, batches joined, labs left to the lab sheet', async () => {
  const rows = classOccupancyRows({ slots, classes: [{ semKey: 'IV', sections: ['IT-1', 'IT-2'] }], rooms: { 'IV|IT-1': 'L-301' } });
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].dept, rows[0].room, rows[0].section], ['IT', 'L-301', 'IV IT-1']);
  assert.equal(rows[0].cells[0][0], 'DBMS');
  assert.equal(rows[0].cells[0][1], 'PE-I');
  assert.equal(rows[0].cells[3][5], 'B1,B2: Mentoring');
  assert.equal(rows[0].cells[1][3], '');
});
test('lab occupancy: class, subject and batch per lab room; workbook columns match the shared sheet', async () => {
  const labs = labOccupancyRows({ slots, labRooms: ['IT-LAB-1 (L-103)', 'IT-LAB-2 (L-104)', 'IT-LAB-3'] });
  assert.match(labs[0].cells[1][3], /DBMS LAB/);
  assert.match(labs[0].cells[1][3], /^B1: IV IT-1/);
  assert.equal(labs[2].cells[1][3], '');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildOccupancyWorkbook({ academicYear: '2026-2027', semType: 'Even', classRows: classOccupancyRows({ slots, classes: [{ semKey: 'IV', sections: ['IT-1'] }], rooms: {} }), labRows: labs }));
  const ws = wb.getWorksheet('Class occupancy');
  assert.equal(ws.getCell('A5').value, 'IT');
  assert.equal(ws.getCell('C5').value, 'IV IT-1');
  assert.equal(ws.getCell('D5').value, 'DBMS'); // MON period 1 in column D
  assert.equal(ws.getCell('AM4').value, 6); // SAT period 6 in column AM
});
