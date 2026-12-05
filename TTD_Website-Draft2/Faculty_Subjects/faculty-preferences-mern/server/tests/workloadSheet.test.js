import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { workloadRows, buildWorkloadWorkbook, parseWorkloadUpload, buildWorkloadTemplate, nameKey } from '../services/workloadSheet.js';

const F = (id, fullName, extra = {}) => ({ _id: id, fullName, designation: 'Asst. Professor', email: `${id}@x.in`, ...extra });
const slot = (id, day, period, kind, semKey, title, facultyIds, extra = {}) => ({ _id: `${id}`, blockId: `${id}`, day, period, kind, semKey, section: 'IT-1', title, courseCode: undefined, faculty: facultyIds.map((x) => ({ _id: x })), ...extra });

test('workload rows: courses per semester, academic load, project / admin load, total', () => {
  const faculty = [F('a', 'Dr. A One'), F('b', 'Mr. B Two')];
  const slots = [
    slot(1, 0, 1, 'theory', 'III', 'DAA', ['a']), slot(2, 1, 1, 'theory', 'III', 'DAA', ['a']), slot(3, 2, 1, 'theory', 'III', 'DAA', ['a']),
    slot(4, 0, 4, 'lab', 'III', 'AICP LAB', ['a']), slot(5, 0, 5, 'lab', 'III', 'AICP LAB', ['a']), slot(6, 0, 6, 'lab', 'III', 'AICP LAB', ['a']),
    slot(7, 3, 1, 'mentoring', 'III', 'Mentoring', ['a']),
    slot(8, 3, 2, 'theory', 'V', 'CN', ['b']),
  ];
  const settings = { workload: [{ faculty: 'a', projects: 4, others: 5 }] };
  const rows = workloadRows({ slots, faculty, settings, semType: 'Odd' });
  assert.equal(rows.length, 2);
  const a = rows[0];
  assert.equal(a.theory, 3);
  assert.equal(a.practical, 3);
  assert.equal(a.academic, 6);
  assert.equal(a.projects, 4);
  assert.equal(a.mentor, 1);
  assert.equal(a.others, 5);
  assert.equal(a.total, 16);
  assert.match(a.cells.III[0], /DAA\(3\)/);
  assert.match(a.cells.III[1], /AICP LAB\(3\)/);
  assert.equal(rows[1].cells.V[0], 'CN(1)');
  assert.equal(rows[1].total, 1);
});

test('workload workbook: odd and even sheets with the total as a formula', async () => {
  const faculty = [F('a', 'Dr. A One')];
  const odd = workloadRows({ slots: [slot(1, 0, 1, 'theory', 'III', 'DAA', ['a'])], faculty, settings: {}, semType: 'Odd' });
  const even = workloadRows({ slots: [slot(2, 0, 1, 'theory', 'IV', 'OS', ['a'])], faculty, settings: {}, semType: 'Even' });
  const buf = await buildWorkloadWorkbook({ academicYear: '2026-2027', terms: [{ semType: 'Odd', rows: odd }, { semType: 'Even', rows: even }] });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Odd Semester', 'Even Semester']);
  const ws = wb.worksheets[0];
  assert.match(ws.getCell('A2').value, /ODD Semester .* 2026-2027/);
  assert.equal(ws.getCell('B6').value, 'Dr. A One\nAsst. Professor');
  assert.equal(ws.getCell('E6').value, 'DAA(1)'); // 3rd semester theory
  assert.match(wb.worksheets[1].getCell('A2').value, /EVEN Semester/);
});

test('name matching ignores titles, dots, spaces and the designation line', () => {
  assert.equal(nameKey('Mr. N. Shiva Kumar\nAsst. Professor'), nameKey('N.Shivakumar'));
  assert.equal(nameKey('Dr. Kolikipogu Ramakrishna\nProfessor'), 'kolikipoguramakrishna');
});

test('upload: reads the department sheet format and our template, matches faculty', async () => {
  const faculty = [F('a', 'Dr. Kolikipogu Ramakrishna'), F('b', 'Mr. N. Shivakumar')];
  // the department's own sheet: heading rows, name with designation, "Project Guiding" and "Other Responsibilities"
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.getCell('A1').value = 'Chaitanya bharathi';
  ws.getRow(4).values = ['S.No', 'Name of the Faculty with Designation', '1st Semester', , , , , , , , , , , , , , 'Mentoring Load', 'Total Academic Load', 'Project Guiding', 'Other Responsibilities', 'Total Load including  Project Guiding & other Responsibilities'];
  ws.getRow(5).values = [, , 'Theory', 'Lab'];
  ws.getRow(6).values = [1, 'Dr. Kolikipogu Ramakrishna\nProfessor', , , , , , , , , , , , , , , 2, 18, 4, 5, 29];
  ws.getRow(7).values = [2, 'Mr. N. Shiva Kumar\nAsst. Professor', , , , , , , , , , , , , , , 1, 18, 3, 5, 27];
  ws.getRow(8).values = [3, 'Mr. Unknown Person\nAsst. Professor', , , , , , , , , , , , , , , 1, 18, 3, 1, 27];
  const rows = await parseWorkloadUpload(Buffer.from(await wb.xlsx.writeBuffer()), faculty);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].facultyId, rows[0].projects, rows[0].others], ['a', 4, 5]);
  assert.deepEqual([rows[1].facultyId, rows[1].projects, rows[1].others], ['b', 3, 5]);
  assert.equal(rows[2].facultyId, null);

  const tpl = await buildWorkloadTemplate({ academicYear: '2026-2027', semType: 'Odd', rows: [{ id: 'a', name: 'Dr. Kolikipogu Ramakrishna', manualProjects: 4, others: 5 }], faculty });
  const back = await parseWorkloadUpload(tpl, faculty);
  assert.deepEqual([back[0].facultyId, back[0].projects, back[0].others], ['a', 4, 5]);
});

test('relieved faculty are left out of the download and the rest are renumbered', async () => {
  const faculty = [F('a', 'Dr. A One'), F('b', 'Mr. B Two')];
  const rows = workloadRows({ slots: [], faculty, settings: {}, semType: 'Odd' }).filter((r) => r.id !== 'a').map((r, i) => ({ ...r, sno: i + 1 }));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildWorkloadWorkbook({ academicYear: '2026-2027', terms: [{ semType: 'Odd', rows }] }));
  assert.equal(wb.worksheets[0].getCell('A6').value, 1);
  assert.match(wb.worksheets[0].getCell('B6').value, /B Two/);
});

test('workload workbook: signature block only when signatures are passed', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const rows = workloadRows({ slots: [], faculty: [F('a', 'Dr. A One')], settings: {}, semType: 'Odd' });
  const load = async (signatures) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await buildWorkloadWorkbook({ academicYear: '2026-2027', terms: [{ semType: 'Odd', rows }], signatures })); return wb.worksheets[0]; };
  const withSign = await load({ Odd: { ttIncharge: png, ttIncharge2: '', hod: png } });
  assert.equal(withSign.getImages().length, 2);
  assert.ok(Object.values(withSign.model.rows.flatMap((r) => r.cells || [])).some((c) => c.value === 'Head of the Department'));
  assert.equal((await load(undefined)).getImages().length, 0);
});
