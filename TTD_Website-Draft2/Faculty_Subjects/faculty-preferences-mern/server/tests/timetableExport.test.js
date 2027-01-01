import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildTimetableWorkbook } from '../services/timetableExport.js';
import { buildSheets } from '../services/timetableLayout.js';

const meta = {
  academicYear: '2026-27', semType: 'Odd',
  days: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: `p${n}` })),
  classes: [{ semKey: 'III', sections: ['IT-1', 'IT-2'] }],
  labRooms: ['IT-LAB-1 (L-103)'],
};
const f1 = { _id: 'f1', fullName: 'Dr. V. Prashanthi', phone: '99' };
const slots = [
  { day: 0, period: 1, kind: 'lab', title: 'JP LAB', batch: 'B1', semKey: 'III', section: 'IT-1', room: 'IT-LAB-1 (L-103)', blockId: 'k1', faculty: [f1], subject: { code: '22ITC03N', name: 'Java Programming Lab' } },
  { day: 0, period: 1, kind: 'lab', title: 'ALCP LAB', batch: 'B2', semKey: 'III', section: 'IT-1', blockId: 'k2', faculty: [], },
  { day: 1, period: 2, kind: 'theory', title: 'JP', semKey: 'III', section: 'IT-1', blockId: 'k3', faculty: [f1], subject: { code: '22ITC02N', name: 'Java Programming' } },
];

async function load(buf) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); return wb; }

test('class workbook has a sheet per class with batches in one cell separated by a slash', async () => {
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta, slots, faculty: [f1], all: true }));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['III IT-1', 'III IT-2']);
  const ws = wb.getWorksheet('III IT-1');
  assert.match(String(ws.getCell('B8').value), /JP LAB \(B1\) \/ ALCP LAB \(B2\)/);
  assert.equal(ws.pageSetup.paperSize, 9);
  assert.equal(ws.pageSetup.fitToPage, true);
});

test('faculty workbook counts workload', async () => {
  const wb = await load(await buildTimetableWorkbook({ type: 'faculty', meta, slots, faculty: [f1], id: 'f1' }));
  const ws = wb.worksheets[0];
  const vals = [];
  ws.eachRow((r) => vals.push(r.values));
  const loadRow = vals.find((v) => v[2] === '1' && v[3] === '1' && v[4] === '0');
  assert.ok(loadRow, 'workload row with theory 1 and practical 1');
});

test('room workbook only includes that room', async () => {
  const wb = await load(await buildTimetableWorkbook({ type: 'room', meta, slots, room: 'IT-LAB-1 (L-103)' }));
  const ws = wb.worksheets[0];
  const vals = [];
  ws.eachRow((r) => vals.push(r.values.map(String).join('|')));
  const all = vals.join('\n');
  assert.match(all, /JP LAB III SEM IT-1-B1/);          // grid: abbreviation, class and batch only
  assert.ok(!/JP LAB III SEM IT-1-B1\s*\nDr\./.test(all));    // faculty are listed below, not in the grid
  assert.match(all, /Sub\. Code/);
  assert.match(all, /Dr\. V\. Prashanthi/);
  assert.match(all, /Name of the Lab In-charge/);
});

test('a lab spanning three periods is one merged cell; a different batch breaks the merge', async () => {
  const lab = (p) => ({ day: 3, period: p, kind: 'lab', title: 'EDAV LAB', batch: 'B2', semKey: 'III', section: 'IT-1', blockId: 'L1', faculty: [f1] });
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta, slots: [lab(1), lab(2), lab(3)], faculty: [f1], semKey: 'III', section: 'IT-1' }));
  const ws = wb.worksheets[0];
  assert.ok(ws.model.merges.includes('B11:D11'), 'THU row merged across periods 1-3');
  assert.match(String(ws.getCell('B11').value), /EDAV LAB \(B2\)/);
});

test('lab block does not merge across lunch and different block ids stay separate', async () => {
  const mk = (p, blockId) => ({ day: 0, period: p, kind: 'lab', title: 'X', semKey: 'III', section: 'IT-1', blockId, faculty: [f1] });
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta: { ...meta, lunchAfterPeriod: 3 }, slots: [mk(3, 'a'), mk(4, 'a'), mk(1, 'b'), mk(2, 'c')], faculty: [f1], semKey: 'III', section: 'IT-1' }));
  const merges = wb.worksheets[0].model.merges;
  assert.ok(!merges.some((m) => m.startsWith('D8') || m.startsWith('F8')));
  assert.ok(!merges.includes('B8:C8'));
});

test('class sheet includes the in-charges block with coordinators and blank class in-charge/mentors', async () => {
  const settings = { wef: '13/07/2026', coordinators: [{ role: 'Incharge for CIE Marks', name: 'Mr. V. Srikanth', email: 'v@x', phone: '98' }], classes: [] };
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta, slots, faculty: [f1], settings, semKey: 'III', section: 'IT-1' }));
  const text = [];
  wb.worksheets[0].eachRow((r) => r.eachCell((c) => text.push(String(c.value))));
  for (const needle of ['Class Incharge', 'Incharge for CIE Marks', 'Mr. V. Srikanth', 'Mentors', 'W.E.F.: 13/07/2026']) {
    assert.ok(text.some((t) => t.includes(needle)), needle);
  }
});

test('PDF is produced for every type', async () => {
  const { buildTimetablePdf } = await import('../services/timetableExport.js');
  for (const o of [{ type: 'class', semKey: 'III', section: 'IT-1' }, { type: 'faculty', id: 'f1' }, { type: 'room', room: 'IT-LAB-1 (L-103)' }]) {
    const buf = await buildTimetablePdf({ meta, slots, faculty: [f1], settings: {}, ...o });
    assert.equal(buf.subarray(0, 4).toString(), '%PDF');
  }
});

test('a lab of a combined subject is named "<subject> Lab" in the class subject table', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Odd', days: ['MON'], periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [] };
  const subject = { code: 'X1', name: 'Java Programming' };
  const mk = (kind, title, period) => ({ _id: kind, blockId: kind, day: 0, period, kind, title, subject, semKey: 'III', section: 'IT-1', faculty: [{ _id: 'f', fullName: 'Dr. A' }] });
  const sheets = buildSheets({ type: 'class', meta, slots: [mk('theory', 'Java Programming', 1), mk('lab', 'Java Programming LAB', 2)], faculty: [], settings: {}, semKey: 'III', section: 'IT-1' });
  const names = sheets[0].tables[0].rows.map((r) => (r[0].heading ? `# ${r[0].text}` : r[1].text));
  assert.deepEqual(names, ['# Core Subjects', 'Java Programming (JP)', '# Practicals', 'Java Programming Lab (JP LAB)']);
  assert.equal(sheets[0].rows[0].cells.find((c) => c.p === 1).text, 'JP');
});

test('individual timetable prints theory, practical, projects, mentor, others and total', async () => {
  const m = (p, kind, title) => ({ day: 0, period: p, kind, title, semKey: 'III', section: 'IT-1', blockId: `b${p}`, faculty: [f1] });
  const mentor = { day: 4, period: 2, kind: 'mentoring', title: 'B.E MENTORING', blockId: 'm1', faculty: [f1] };
  const settings = { workload: [{ faculty: 'f1', projects: 4, others: 5 }] };
  const wb = await load(await buildTimetableWorkbook({ type: 'faculty', meta, slots: [m(1, 'theory', 'JP'), m(2, 'lab', 'JP LAB'), m(3, 'lab', 'JP LAB'), mentor], faculty: [f1], id: 'f1', settings }));
  const rows = [];
  wb.worksheets[0].eachRow((r) => rows.push(r.values.map((v) => (v && v.richText ? '' : v))));
  const head = rows.find((r) => r.includes('Mentor:'));
  assert.ok(head && head.includes('Others:') && head.includes('Total:'));
  const vals = rows[rows.indexOf(head) + 1];
  assert.deepEqual([vals[2], vals[3], vals[4], vals[6], vals[7], vals[8]].map(String), ['1', '2', '4', '1', '5', '13']);
});

import { buildTimetableDocx } from '../services/timetableDocx.js';
test('all lab rooms come out as one Word document', async () => {
  const buf = await buildTimetableDocx({ type: 'room', meta, slots, faculty: [f1], all: true, settings: {} });
  assert.equal(buf.slice(0, 2).toString(), 'PK');
  assert.ok(buf.length > 4000);
});

test('a mentoring hour shows in the class timetable and in the mentor\'s individual timetable', async () => {
  const slot = { day: 4, period: 6, kind: 'mentoring', title: 'MENTORING', semKey: 'III', section: 'IT-1', blockId: 'mm', faculty: [f1] };
  const text = async (o) => {
    const wb = await load(await buildTimetableWorkbook({ meta, slots: [slot], faculty: [f1], ...o }));
    const out = [];
    wb.worksheets[0].eachRow((r) => out.push(r.values.map(String).join('|')));
    return out.join('\n');
  };
  assert.match(await text({ type: 'class', semKey: 'III', section: 'IT-1', settings: {} }), /MENTORING/);
  assert.match(await text({ type: 'faculty', id: 'f1', settings: {} }), /MENTORING III SEM IT-1/);
});

test('a class with working days set prints only those days (and any day that has a period)', async () => {
  const slot = { day: 3, period: 1, kind: 'theory', title: 'JP', semKey: 'III', section: 'IT-1', blockId: 'w', faculty: [f1] };
  const settings = { classes: [{ semKey: 'III', section: 'IT-1', days: ['MON', 'TUE', 'WED'] }] };
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta, slots: [slot], faculty: [f1], semKey: 'III', section: 'IT-1', settings }));
  const out = [];
  wb.worksheets[0].eachRow((r) => out.push(r.values.map(String).join('|')));
  const all = out.join('\n');
  assert.match(all, /MONDAY/);
  assert.match(all, /THURSDAY/);          // has a period, so kept
  assert.ok(!/FRIDAY/.test(all) && !/SATURDAY/.test(all));
});

test('a 2-hour Mini Project next to 3-hour labs: the labs merge over the session, MP-II then LIBRARY is split below', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const vi = { ...meta, classes: [{ semKey: 'VI', sections: ['IT-1'] }], lunchAfterPeriod: 3 };
  const blk = (ps, kind, title, batch, id) => ps.map((p) => ({ day: 2, period: p, kind, title, batch, semKey: 'VI', section: 'IT-1', blockId: id, faculty: [] }));
  const day = [...blk([1, 2, 3], 'lab', 'BDAA LAB', 'B2', 'a'), ...blk([1, 2, 3], 'lab', 'DL LAB', 'B3', 'b'), ...blk([1, 2], 'project', 'MP-II', 'B1', 'c'), ...blk([4], 'theory', 'BDAA', undefined, 'd')];
  const row = buildSheets({ type: 'class', meta: vi, slots: day, faculty: [], settings: {}, semKey: 'VI', section: 'IT-1' })[0].rows[2];
  assert.equal(row.lines.length, 2);
  assert.deepEqual(row.lines[0].map((c) => [c.p, c.span, c.text, c.rowspan || 1]), [[1, 3, 'BDAA LAB (B2) / DL LAB (B3)', 1], [4, 1, 'BDAA', 2], [5, 1, '', 2], [6, 1, '', 2]]);
  assert.deepEqual(row.lines[1].map((c) => [c.p, c.span, c.text]), [[1, 2, 'MP-II (B1)'], [3, 1, 'LIBRARY (B1)']]);
  // the file: merged over periods I-III on the first line, split below, the day name merged over both lines
  const wb = await load(await buildTimetableWorkbook({ type: 'class', meta: vi, slots: day, faculty: [], semKey: 'VI', section: 'IT-1' }));
  const ws = wb.worksheets[0];
  assert.ok(ws.model.merges.includes('B10:D10'), 'labs merged across periods 1-3');
  assert.ok(ws.model.merges.includes('B11:C11'), 'MP-II over periods 1-2');
  assert.ok(ws.model.merges.includes('A10:A11'), 'day name over both lines');
  assert.equal(String(ws.getCell('D11').value), 'LIBRARY (B1)');
  assert.equal(buildSheets({ type: 'class', meta: vi, slots: day, faculty: [], settings: {}, semKey: 'VI', section: 'IT-1' })[0].rows[0].lines, undefined); // other days stay one line
});

test('labs of equal length (or no lab) are left as they are, no LIBRARY is added', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const vi = { ...meta, classes: [{ semKey: 'VI', sections: ['IT-1'] }], lunchAfterPeriod: 3 };
  const blk = (ps, title, batch, id) => ps.map((p) => ({ day: 0, period: p, kind: 'lab', title, batch, semKey: 'VI', section: 'IT-1', blockId: id, faculty: [] }));
  const day = [...blk([4, 5, 6], 'BDAA LAB', 'B1', 'a'), ...blk([4, 5, 6], 'DL LAB', 'B2', 'b'), ...blk([4, 5, 6], 'MP-II', 'B3', 'c')];
  const row = buildSheets({ type: 'class', meta: vi, slots: day, faculty: [], settings: {}, semKey: 'VI', section: 'IT-1' })[0].rows[0];
  assert.equal(row.lines, undefined);
  const labs = row.cells.find((c) => c.p === 4);
  assert.equal(labs.span, 3);
  assert.doesNotMatch(labs.text, /LIBRARY/);
});

test('an explicit LIBRARY period of a batch is used as it is (not added twice)', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const vi = { ...meta, classes: [{ semKey: 'VI', sections: ['IT-1'] }], lunchAfterPeriod: 3 };
  const mk = (p, kind, title, batch, id) => ({ day: 0, period: p, kind, title, batch, semKey: 'VI', section: 'IT-1', blockId: id, faculty: [] });
  const day = [mk(1, 'lab', 'BDAA LAB', 'B1', 'a'), mk(2, 'lab', 'BDAA LAB', 'B1', 'a'), mk(3, 'lab', 'BDAA LAB', 'B1', 'a'), mk(1, 'project', 'MP-II', 'B2', 'c'), mk(2, 'project', 'MP-II', 'B2', 'c'), mk(3, 'activity', 'LIBRARY', 'B2', 'l')];
  const row = buildSheets({ type: 'class', meta: vi, slots: day, faculty: [], settings: {}, semKey: 'VI', section: 'IT-1' })[0].rows[0];
  assert.deepEqual(row.lines[1].map((c) => c.text), ['MP-II (B2)', 'LIBRARY (B2)']);
});

test('sign:false leaves the signature pictures out of the sheets', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Odd', days: ['MON'], periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [] };
  const settings = { coordinators: [], signatures: { ttIncharge: 'data:image/png;base64,AAAA', hod: 'data:image/png;base64,BBBB' } };
  const base = { type: 'class', meta, slots: [], faculty: [], settings, semKey: 'III', section: 'IT-1' };
  assert.ok(buildSheets(base)[0].signatures.hod);
  assert.deepEqual(buildSheets({ ...base, sign: false })[0].signatures, {});
});

test('individual timetable: one subject for several sections is written once ("DM IV SEM IT-2 / IT-3")', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Odd', days: ['MON'], periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [] };
  const f = { _id: 'f', fullName: 'Dr. A', phone: '1' };
  const subject = { code: 'X1', name: 'Discrete Mathematics', abbr: 'DM' };
  const mk = (section, title = 'DM') => ({ _id: section + title, blockId: section + title, day: 0, period: 1, kind: 'elective', title, subject, semKey: 'IV', section, faculty: [f] });
  const text = (slots) => buildSheets({ type: 'faculty', meta, slots, faculty: [f], settings: { coordinators: [] }, id: 'f' })[0].rows[0].cells.find((c) => c.p === 1).text;
  const same = text([mk('IT-3'), mk('IT-2')]);
  assert.match(same, /^.*IV SEM IT-2 \/ IT-3$/);
  assert.equal((same.match(/IV SEM/g) || []).length, 1);
  assert.equal((text([mk('IT-2'), mk('IT-3', 'Other Subject')]).match(/IV SEM/g) || []).length, 2);
});

test('individual timetable workload: values centred, WORK LOAD heading merged down', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Odd', days: ['MON'], periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [] };
  const f = { _id: 'f', fullName: 'Dr. A', phone: '1' };
  const sh = buildSheets({ type: 'faculty', meta, slots: [], faculty: [f], settings: { coordinators: [] }, id: 'f' })[0];
  const t = sh.tables[0];
  assert.equal(t.head[0][2], true);
  assert.ok(t.rows[0][0].skip);
  assert.ok(t.rows[0].filter((c) => !c.skip).every((c) => c.align === 'center'));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildTimetableWorkbook({ type: 'faculty', meta, slots: [], faculty: [f], settings: { coordinators: [] }, id: 'f' }));
  const down = Object.values(wb.worksheets[0]._merges).map((m) => m.model).filter((m) => m.left === 1 && m.right === 1 && m.bottom - m.top === 1);
  assert.ok(down.length >= 1);
});

test('lab timetables: every lab grid has the same day-row height', async () => {
  const { buildSheets, LAB_DAY_H } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Even', days: ['MON', 'TUE'], lunchAfterPeriod: 3, periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [], labRooms: ['A', 'B'] };
  const sheets = buildSheets({ type: 'room', meta, slots: [], faculty: [], settings: { coordinators: [] }, all: true });
  assert.equal(sheets.length, 2);
  assert.ok(sheets.every((s) => s.fixedDay === LAB_DAY_H));
});

test('second Time Table member signature is carried on the sheets and dropped with sign:false', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Even', days: ['MON'], lunchAfterPeriod: 3, periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [], labRooms: ['L'] };
  const settings = { coordinators: [], signatures: { ttIncharge: 'a', ttIncharge2: 'b', hod: 'c' } };
  const base = { type: 'room', meta, slots: [], faculty: [], settings, room: 'L' };
  assert.equal(buildSheets(base)[0].signatures.ttIncharge2, 'b');
  assert.deepEqual(buildSheets({ ...base, sign: false })[0].signatures, {});
});

test('an all-labs sheet set can be limited to the labs of a lab operator', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const meta = { academicYear: '2026-2027', semType: 'Even', days: ['MON'], lunchAfterPeriod: 3, periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [], labRooms: ['A', 'B', 'C'] };
  const o = { type: 'room', meta, slots: [], faculty: [], settings: { coordinators: [] }, all: true };
  assert.equal(buildSheets(o).length, 3);
  assert.equal(buildSheets({ ...o, rooms: ['B'] }).length, 1);
});

test('service department individual timetables: filtered and ordered by department', async () => {
  const { buildSheets } = await import('../services/timetableLayout.js');
  const { timetableFileBase } = await import('../services/timetableFileName.js');
  const meta = { academicYear: '2026-2027', semType: 'Odd', days: ['MON'], periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [] };
  const F = (id, fullName, department, group = 'other') => ({ _id: id, fullName, department, group });
  const faculty = [F('1', 'Zed', 'Mathematics'), F('2', 'Amy', 'English'), F('3', 'Bob', 'Mathematics'), F('4', 'Own', 'IT', 'it')];
  const slots = faculty.map((f, i) => ({ _id: 's' + i, blockId: 'b' + i, day: 0, period: i + 1, kind: 'theory', title: 'X', semKey: 'III', section: 'IT-1', faculty: [f] }));
  const names = (o) => buildSheets({ type: 'faculty', meta, slots, faculty, settings: { coordinators: [] }, all: true, group: 'other', ...o }).map((s) => s.name);
  assert.deepEqual(names({}), ['Amy', 'Zed', 'Bob']); // English, then Mathematics in timetable order
  assert.deepEqual(names({ dept: 'mathematics' }), ['Zed', 'Bob']);
  assert.equal(timetableFileBase({ type: 'faculty', all: true, group: 'other', dept: 'Mathematics' }), 'Mathematics Dept Faculty Individual TT');
});

test('the three "all" PDFs of the mail pack zip up with their own names', async () => {
  const { buildTimetablePdf } = await import('../services/timetableExport.js');
  const { timetableFileBase } = await import('../services/timetableFileName.js');
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const type of ['class', 'faculty', 'room']) {
    const o = { type, meta, slots, faculty: [f1], settings: {}, all: true, sign: true };
    zip.file(`${timetableFileBase(o)}.pdf`, await buildTimetablePdf(o));
  }
  const back = await JSZip.loadAsync(await zip.generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual(Object.keys(back.files).sort(), ['IT Faculty Individual TT.pdf', 'IT LAB TT.pdf', 'IT Class TT.pdf'].sort());
});

test('first-year class sheets print without the in-charges block; other years keep it', () => {
  const meta = { academicYear: '2026-2027', semType: 'Even', days: ['MON'], periods: [1, 2, 3, 4, 5, 6], times: {} };
  const bands = (semKey) => buildSheets({ type: 'class', meta, slots: [], faculty: [], settings: { coordinators: [] }, semKey, section: 'IT-1' })[0].tables.map((t) => t.band);
  assert.ok(!bands('II').includes('Incharges and Co Ordinators'));
  assert.ok(!bands('I').includes('Incharges and Co Ordinators'));
  assert.ok(bands('IV').includes('Incharges and Co Ordinators'));
});
