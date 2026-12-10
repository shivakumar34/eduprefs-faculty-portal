import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { masterRows, buildMasterWorkbook } from '../services/masterTimeTable.js';

const meta = {
  academicYear: '2026-2027', semType: 'Odd', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
  periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: `p${n}` })), lunchAfterPeriod: 3,
};
let k = 0;
const F = (id, name) => ({ _id: id, fullName: name });
const slot = (o) => ({ _id: String(k++), blockId: String(o.blockId || k), ...o });
test('master time table: one row per faculty, merged runs, work load and free periods', async () => {
  const a = F('a', 'Dr. A One'), b = F('b', 'Mr. B Two');
  const slots = [4, 5, 6].map((p) => slot({ blockId: 'lab1', day: 0, period: p, kind: 'lab', semKey: 'III', section: 'IT-1', title: 'DBMS LAB', batch: 'B1', faculty: [a] }))
    .concat([slot({ day: 1, period: 1, kind: 'theory', semKey: 'III', section: 'IT-1', title: 'DAA', faculty: [a] })]);
  const rows = masterRows({ meta, slots, faculty: [a, b], settings: { workload: [{ faculty: 'a', projects: 2, others: 3 }] } });
  assert.equal(rows.length, 2); // b has no work and is still listed
  assert.equal(rows[0].free, 30 - 4);
  assert.equal(rows[1].free, 30);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildMasterWorkbook({ meta, rows, academicYear: '2026-2027', semType: 'Odd' }));
  const ws = wb.worksheets[0];
  assert.match(ws.getCell('A3').value, /Master Time Table for AY: 2026-2027 Odd Semester/);
  assert.equal(ws.getCell('A7').value, 'Dr. A One');
  assert.equal(ws.getCell('A8').value, 'Mr. B Two');
  // MON periods 4-6 (F..H) merged and filled; 3 days of lunch merged downwards
  const merged = Object.values(ws._merges).map((m) => m.model);
  assert.ok(merged.some((m) => m.top === 7 && m.bottom === 7 && m.right - m.left === 2));
  assert.ok(merged.some((m) => m.top === 7 && m.bottom === 8 && m.left === m.right));
  const texts = []; ws.getRow(7).eachCell((c) => texts.push(String(c.value)));
  assert.ok(texts.some((t) => /DBMS LAB/.test(t)));
});
