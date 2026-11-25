import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { planImport, buildTemplate, TEMPLATE_COLUMNS } from '../services/timetableImport.js';

const users = [
  { _id: 'u1', fullName: 'Dr. V. Prashanthi', email: 'prashanthiv_it@cbit.ac.in' },
  { _id: 'u2', fullName: 'Mr. V. Srikanth', email: 'vaskulasrikanth_it@cbit.ac.in' },
  { _id: 'u3', fullName: 'Mr. G. Srikanth', email: 'srikanthg_it@cbit.ac.in' },
  { _id: 'u4', fullName: 'Mrs. K. Swathi', email: 'kswathi_it@cbit.ac.in' },
  { _id: 'u5', fullName: 'Mrs. B. Swathi', email: 'bswathi_it@cbit.ac.in' },
];
const subjects = [{ _id: 's1', code: '22ITC02N', name: 'Java Programming' }];
const scope = { academicYear: '2026-2027', semType: 'Odd' };
const ctx = (existing = []) => ({ users, subjects, existing, scope });
const row = (o) => ({ semKey: 'III', section: 'IT-1', day: 'MON', startPeriod: 1, count: 1, kind: 'theory', subjectCode: '', title: 'JP', batch: '', room: '', faculty: 'Dr. V. Prashanthi', ...o });

test('valid rows are accepted; lab length is whatever the row says', () => {
  const { rows, proposed } = planImport([row({ kind: 'lab', count: 2, title: 'JP LAB' }), row({ day: 'TUE', subjectCode: '22itc02n', title: '' })], ctx());
  assert.deepEqual(rows.map((r) => r.status), ['ok', 'ok']);
  assert.equal(proposed[0].entries.length, 2);
  assert.equal(proposed[1].entries[0].title, 'Java Programming'); // label defaults to subject name
});

test('a later row that clashes with an earlier row is rejected, the rest still import', () => {
  const { rows, proposed } = planImport([row({}), row({ section: 'IT-2' }), row({ day: 'WED', section: 'IT-2' })], ctx());
  assert.deepEqual(rows.map((r) => r.status), ['ok', 'error', 'ok']);
  assert.match(rows[1].messages[0], /already busy/);
  assert.equal(proposed.length, 2);
});

test('clash with saved entries is rejected', () => {
  const existing = [{ day: 0, period: 1, kind: 'external', faculty: ['u1'], title: 'First Year', blockId: 'x' }];
  const { rows } = planImport([row({})], ctx(existing));
  assert.equal(rows[0].status, 'error');
});

test('faculty matched by initials, email, and ambiguity is reported', () => {
  const ok1 = planImport([row({ faculty: 'V. Srikanth' })], ctx()).rows[0];
  assert.equal(ok1.status, 'ok');
  const ok2 = planImport([row({ faculty: 'kswathi_it@cbit.ac.in' })], ctx()).rows[0];
  assert.equal(ok2.status, 'ok');
  const amb = planImport([row({ faculty: 'Swathi' })], ctx()).rows[0];
  assert.equal(amb.status, 'error');
  assert.match(amb.messages[0], /matches 2/);
  const none = planImport([row({ faculty: 'Nobody Here' })], ctx()).rows[0];
  assert.match(none.messages[0], /not found/);
});

test('bad day, period, type, subject code and lunch crossing are rejected with a reason', () => {
  const bad = planImport(
    [row({ day: 'XYZ' }), row({ startPeriod: 7 }), row({ kind: 'party' }), row({ subjectCode: 'NOPE' }), row({ kind: 'lab', startPeriod: 3, count: 2 }), row({ kind: 'blocked', faculty: '' })],
    ctx()
  ).rows;
  assert.ok(bad.every((r) => r.status === 'error'));
  assert.match(bad[4].messages[0], /lunch/);
});

test('blocked rows need no class; blank lines are skipped', () => {
  const { rows } = planImport([row({ kind: 'external', semKey: '', section: '', title: 'First Year', day: 'THU', startPeriod: 4, count: 3 }), { semKey: '', day: '' }], ctx());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'ok');
});

test('period-1 repeat comes back as a warning, not an error', () => {
  const r = [row({ subjectCode: '22ITC02N', day: 'MON' }), row({ subjectCode: '22ITC02N', day: 'THU' })];
  const { rows } = planImport(r, ctx());
  assert.deepEqual(rows.map((x) => x.status), ['ok', 'warning']);
});

test('template has the data columns, example rows and dropdown lists', async () => {
  const meta = { academicYear: '2026-2027', semType: 'Odd', classes: [{ semKey: 'III', sections: ['IT-1'] }], batches: ['B1'], labRooms: ['IT-LAB-1 (L-103)'] };
  const buf = await buildTemplate({ users, subjects, meta });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Instructions', 'TT Data', 'Lists']);
  const head = wb.getWorksheet('TT Data').getRow(1).values.slice(1);
  assert.deepEqual(head, TEMPLATE_COLUMNS.map((c) => c.header));
  assert.ok(wb.getWorksheet('TT Data').getCell('C2').dataValidation);
  // the example rows themselves import cleanly
  const sheet = wb.getWorksheet('TT Data');
  const rows = [];
  sheet.eachRow((r, i) => {
    if (i === 1) return;
    rows.push(Object.fromEntries(TEMPLATE_COLUMNS.map((c, k) => [c.key, r.getCell(k + 1).value])));
  });
  const out = planImport(rows, ctx());
  assert.ok(out.rows.every((x) => x.status !== 'error'), JSON.stringify(out.rows.filter((x) => x.status === 'error')));
});
