import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { noticeModel, sectionsText, electiveTable } from '../services/classroomNotice.js';
import { buildNoticePdf, buildNoticeDocx, buildNoticeXlsx } from '../services/classroomNoticeFiles.js';

const classes = [{ semKey: 'VIII', sections: ['IT-1', 'IT-2', 'IT-3'] }, { semKey: 'M.Tech II', sections: ['AI&ROB'] }];
const rooms = { 'VIII|IT-1': 'L-308', 'VIII|IT-2': 'L-309', 'VIII|IT-3': 'TENTATIVE' };
let n = 0;
const slot = (o) => ({ blockId: `b${n++}`, ...o });
const slots = [
  // one open elective: IT-1 sits in L-309 all hours; IT-2 and IT-3 in a different room each day
  ...[0, 1, 2].map((d) => slot({ day: d, period: 1, kind: 'elective', group: 'OE-3', title: 'DRRM', courseCode: '22CEO02', courseName: 'Disaster Risk Reduction', semKey: 'VIII', section: 'IT-1', room: 'L-309' })),
  ...['IT-2', 'IT-3'].flatMap((sec) => [0, 1, 2].map((d) => slot({ day: d, period: 1, kind: 'elective', group: 'OE-3', title: 'DRRM', courseCode: '22CEO02', courseName: 'Disaster Risk Reduction', semKey: 'VIII', section: sec, room: ['L-301', 'L-305', 'L-302'][d] }))),
  slot({ day: 3, period: 2, kind: 'theory', title: 'DAA', semKey: 'VIII', section: 'IT-1' }), // own room: not written
  slot({ day: 3, period: 3, kind: 'theory', title: 'DAA', semKey: 'VIII', section: 'IT-1', room: 'L-310' }), // other room: written
  slot({ day: 3, period: 2, kind: 'theory', title: 'DAA', semKey: 'VIII', section: 'IT-3' }), // tentative class without a room
  ...[4, 5, 6].map((p) => slot({ day: 1, period: p, kind: 'lab', title: 'JP LAB', semKey: 'VIII', section: 'IT-1', batch: 'B1', room: 'IT-LAB-3 (L-106)' })),
  slot({ day: 4, period: 6, kind: 'activity', title: 'Library', semKey: 'VIII', section: 'IT-1' }),
];
const model = noticeModel({ classes, slots, rooms, semType: 'Even', academicYear: '2026-2027', wef: '14/12/2026' });

test('sections: BE only, tentative flagged and listed last in the seating pages', () => {
  assert.deepEqual(model.sections.map((s) => s.label), ['BE-VIII SEM IT-1', 'BE-VIII SEM IT-2', 'BE-VIII SEM IT-3']);
  assert.deepEqual(model.sections.map((s) => s.tentative), [false, false, true]);
  assert.equal(model.sit[model.sit.length - 1].section, 'IT-3');
  assert.equal(model.title, 'BE EVEN Semester, AY: 2026-2027');
});

test('electives: sections with the same rooms are one line, different rooms by day', () => {
  const sub = model.electives[0].subjects[0];
  assert.equal(model.electives[0].label, 'VIII SEM Open Elective - 3');
  assert.equal(sub.groups.length, 2);
  assert.deepEqual(sub.groups[0].rows, [{ when: 'All 3 Hours', room: 'L-309' }]);
  assert.equal(sub.groups[0].text, '(BE-VIII SEM IT-1)');
  assert.equal(sub.groups[1].text, '(BE-VIII SEM IT-2&3)');
  assert.deepEqual(sub.groups[1].rows.map((r) => `${r.when} ${r.room}`), ['Monday L-301', 'Tuesday L-305', 'Wednesday L-302']);
  assert.equal(sectionsText('VIII', ['IT-1', 'IT-2', 'IT-3']), '(BE-VIII SEM IT-1,2&3)');
  const flat = electiveTable(model);
  assert.equal(flat[0].typeSpan, 4);
  assert.equal(flat[0].subjectSpan, 4);
});

test('where to sit: own room is not repeated, other rooms are, labs merge, tentative shows every room', () => {
  const it1 = model.sit.find((s) => s.section === 'IT-1');
  const cell = (s, d, p) => s.grid.find((g) => g.day === d).spans.find((x) => x.p <= p && p < x.p + x.span);
  assert.equal(cell(it1, 3, 1).text, 'DAA'); // period 2
  assert.equal(cell(it1, 3, 2).text, 'DAA\nL-310'); // period 3, another room
  const lab = cell(it1, 1, 3); // periods 4-6 of Tuesday: one merged lab cell
  assert.equal(lab.text, 'JP LAB (B1)\nIT-LAB-3 (L-106)');
  assert.equal(lab.span, 3);
  assert.equal(cell(it1, 4, 5).text, 'LIBRARY');
  const it3 = model.sit.find((s) => s.section === 'IT-3');
  assert.equal(cell(it3, 3, 1).text, 'DAA\nTBA');
  assert.match(it3.note, /tentative/);
  assert.match(it1.note, /L-308/);
});

test('PDF, Word and Excel are produced', async () => {
  const pdf = await buildNoticePdf(model);
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  const docx = await buildNoticeDocx(model);
  assert.equal(docx.subarray(0, 2).toString(), 'PK');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildNoticeXlsx(model));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Class Rooms', 'Elective Rooms', 'VIII IT-1', 'VIII IT-2', 'VIII IT-3']);
  assert.equal(wb.getWorksheet('Class Rooms').getCell(9, 3).value, 'Tentative (see last sheet)');
});

test('electives of the scheme without periods are reported, and listed with TBA when asked', () => {
  const scheme = () => ({ courses: [
    { code: '22CEO02', name: 'Disaster Risk Reduction', abbr: 'DRRM', type: 'oe', group: 'OE-3' },
    { code: '22PES06', name: 'Principles of Entrepreneurship', abbr: 'PES', type: 'oe', group: 'OE-3' },
    { code: '22MTC15', name: 'Probability', abbr: 'PQT', type: 'core' },
  ] });
  const m = noticeModel({ classes, slots, rooms, semType: 'Even', academicYear: '2026-2027', scheme });
  assert.deepEqual(m.missingElectives.map((x) => x.code), ['22PES06']);
  assert.equal(m.electives[0].subjects.length, 1);
  const all = noticeModel({ classes, slots, rooms, semType: 'Even', academicYear: '2026-2027', scheme, includeAll: true });
  const sub = all.electives[0].subjects.find((x) => x.name.includes('22PES06'));
  assert.deepEqual(sub.groups[0].rows, [{ when: 'Not allotted yet', room: 'TBA' }]);
});

test('days without any period are left out of the seating grid', () => {
  const it1 = model.sit.find((s) => s.section === 'IT-1');
  assert.deepEqual(it1.grid.map((g) => g.day), [0, 1, 2, 3, 4]); // Saturday has no period
});
