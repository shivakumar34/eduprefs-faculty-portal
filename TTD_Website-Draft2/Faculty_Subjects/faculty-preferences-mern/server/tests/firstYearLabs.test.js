import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { firstYearFromSlots, labsState, cleanLabs, buildFirstYearLabsWorkbook } from '../services/firstYearLabs.js';

const fac = [
  { _id: 'g', fullName: 'Dr. G. Sagar', email: 'sagargujjunoori_it@cbit.ac.in', phone: '8985827797' },
  { _id: 'rv', fullName: 'Mr. R Venkatesh', email: '', phone: '91777 99069' },
  { _id: 'rsv', fullName: 'Mr. R. Sai Venkat', email: 'saivenkatr_it@cbit.ac.in', phone: '7893286916' },
  { _id: 'ps', fullName: 'Mrs. Palamakula Swathi', email: 'swathip_it@cbit.ac.in', phone: '8143889941' },
];

test('starting point comes from the sheet; Venkatesh is not mistaken for Sai Venkat', () => {
  const s = labsState(fac, undefined);
  assert.deepEqual(s.rows['IT-1'].map((e) => e.id), ['g', 'rv', 'ps']);
  assert.equal(s.short.rv, 'RV');
});

test('saved data wins; unknown ids and duplicates are dropped', () => {
  const c = cleanLabs({ rows: { 'IT-1': [{ id: 'g', subject: 'Data Structures' }, { id: 'g', subject: 'Data Structures' }, { id: 'zzz' }, { id: 'ps' }] }, short: { g: ' GSR ', zzz: 'X' } }, new Set(['g', 'ps']));
  assert.deepEqual(c.rows['IT-1'], [{ id: 'g', subject: 'Data Structures' }, { id: 'ps', subject: '' }]);
  assert.deepEqual(c.short, { g: 'GSR' });
  assert.deepEqual(labsState(fac, c).rows['EEE-1'], []);
  const d = cleanLabs({ sections: ['it-1', 'Civil 2', 'civil-2'], rows: { 'CIVIL-2': [{ id: 'g', subject: 'Python Workshop' }] } }, new Set(['g']));
  assert.deepEqual(d.sections, ['IT-1', 'CIVIL-2']);
  assert.equal(d.rows['CIVIL-2'][0].subject, 'Python Workshop');
});

test('workbook has the sheet layout: title, header, merged section cells, short name: name', async () => {
  const buf = await buildFirstYearLabsWorkbook({ faculty: fac, state: labsState(fac, undefined) });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.getWorksheet('Sheet1');
  assert.equal(ws.getCell('A1').value, 'Department of Information Technology');
  assert.equal(ws.getCell('C2').value, 'Short name: Name of the Faculty');
  assert.equal(ws.getCell('A3').value, 'IT-1');
  assert.equal(ws.getCell('B2').value, 'Subject');
  assert.equal(ws.getCell('C3').value, 'GSR: Dr. G. Sagar');
  assert.equal(ws.getCell('D3').value, 'sagargujjunoori_it@cbit.ac.in');
  assert.equal(ws.getCell('C4').value, 'RV: Mr. R Venkatesh');
});

test('faculty of first-year lab slots are collected per section; other terms and theory are ignored', () => {
  const slots = [
    { semKey: 'I', kind: 'lab', section: 'EEE-1', title: 'Python Workshop Lab', faculty: [{ _id: 'g' }, { _id: 'ps' }] },
    { semKey: 'I', kind: 'lab', section: 'EEE-1', title: 'Python Workshop Lab', faculty: [{ _id: 'g' }] },
    { semKey: 'I', kind: 'theory', section: 'IT-1', faculty: [{ _id: 'g' }] },
    { semKey: 'III', kind: 'lab', section: 'IT-1', faculty: [{ _id: 'g' }] },
    { semKey: 'I', kind: 'lab', section: 'CHEM', faculty: [{ _id: 'outsider' }] },
  ];
  assert.deepEqual(firstYearFromSlots(slots, 'I', new Set(['g', 'ps'])), { 'EEE-1': [{ id: 'g', subject: 'Python Workshop' }, { id: 'ps', subject: 'Python Workshop' }] });
});

test('subjects typed on the page reach the Excel (save -> load -> export)', async () => {
  const saved = cleanLabs({ sections: ['IT-1'], rows: { 'IT-1': [{ id: 'g', subject: 'Data Structures' }, { id: 'ps', subject: 'Python Programming for IT' }] }, short: { g: 'GSR' } }, new Set(['g', 'ps']));
  const buf = await buildFirstYearLabsWorkbook({ faculty: fac, state: labsState(fac, saved) });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.getWorksheet('Sheet1');
  assert.equal(ws.getCell('B3').value, 'Data Structures');
  assert.equal(ws.getCell('B4').value, 'Python Programming for IT');
  assert.equal(ws.getCell('C3').value, 'GSR: Dr. G. Sagar');
});

test('a faculty row without a subject falls under the subject above; the subject is repeated on every row', async () => {
  const state = { sections: ['IT-1'], rows: { 'IT-1': [{ id: 'g', subject: 'Data Structures' }, { id: 'rv', subject: '' }, { id: 'ps', subject: 'Python Programming for IT' }, { id: 'rsv', subject: '' }] }, short: {} };
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildFirstYearLabsWorkbook({ faculty: fac, state }));
  const ws = wb.getWorksheet('Sheet1');
  assert.deepEqual([3, 4, 5, 6].map((r) => ws.getCell(`B${r}`).value), ['Data Structures', 'Data Structures', 'Python Programming for IT', 'Python Programming for IT']);
  assert.ok(!ws.getCell('B4').isMerged);
});

test('a section can hold more than six faculty rows (none are cut off)', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `f${i}`);
  const c = cleanLabs({ sections: ['IT-1'], rows: { 'IT-1': ids.map((id) => ({ id, subject: 'Community Engagement' })) } }, new Set(ids));
  assert.equal(c.rows['IT-1'].length, 12);
});
