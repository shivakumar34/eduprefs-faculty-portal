import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { courseBlocks, withCoordinators, buildCoordinatorWorkbook } from '../services/courseCoordinators.js';

const fac = (id, name) => ({ _id: id, fullName: name });
let n = 0;
const slot = (o) => ({ _id: String(n++), blockId: String(n), day: 0, period: 1, ...o });
const classes = [{ semKey: 'III', sections: ['IT-1', 'IT-2', 'IT-3'] }, { semKey: 'M.Tech I', sections: ['AI&ROB'] }];

const slots = [
  slot({ kind: 'theory', semKey: 'III', section: 'IT-1', title: 'DAA', courseCode: '22CSC14N', courseName: 'Design and Analysis of Algorithms', faculty: [fac('a', 'Dr. A One')] }),
  slot({ kind: 'theory', semKey: 'III', section: 'IT-2', title: 'DAA', courseCode: '22CSC14N', courseName: 'Design and Analysis of Algorithms', faculty: [fac('b', 'Mr. B Two')] }),
  slot({ kind: 'lab', semKey: 'III', section: 'IT-1', batch: 'B1', title: 'JAVA LAB', courseCode: 'L1', courseName: 'Java Lab', faculty: [fac('a', 'Dr. A One')] }),
  slot({ kind: 'lab', semKey: 'III', section: 'IT-1', batch: 'B2', title: 'JAVA LAB', courseCode: 'L1', courseName: 'Java Lab', faculty: [fac('b', 'Mr. B Two')] }),
  slot({ kind: 'theory', semKey: 'M.Tech I', section: 'ALL', title: 'ML', courseCode: 'M1', courseName: 'Machine Learning', faculty: [fac('c', 'Dr. C Three')] }),
  slot({ kind: 'activity', semKey: 'III', section: 'IT-1', title: 'LIBRARY', faculty: [] }),
];

test('blocks: theory before labs, section faculty and batch tags, activities ignored', () => {
  const blocks = courseBlocks({ slots, classes, semType: 'Odd' });
  const iii = blocks.find((b) => b.semKey === 'III');
  assert.equal(iii.rows.length, 2);
  assert.equal(iii.rows[0].code, '22CSC14N');
  assert.deepEqual(iii.rows[0].sections, { 'IT-1': ['Dr. A One'], 'IT-2': ['Mr. B Two'] });
  assert.equal(iii.rows[1].type, 'lab');
  assert.deepEqual(iii.rows[1].sections['IT-1'], ['Dr. A One (B1)', 'Mr. B Two (B2)']);
  assert.deepEqual(blocks.find((b) => b.semKey === 'M.Tech I').rows[0].sections, { ALL: ['Dr. C Three'] });
});

test('coordinators and manual courses merge in; BE before M.Tech, higher semester first', async () => {
  const blocks = courseBlocks({ slots, classes, semType: 'Odd' });
  const key = blocks[0].rows[0].key;
  const merged = withCoordinators(blocks, [{ key, dept: { name: 'Dr. A One', phone: '99', email: 'a@x.in' } }], [{ key: 'manual|1', semKey: 'I', code: '26CSC01', title: 'PSPC', type: 'core', sections: { 'IT-1': 'Dr. T P' } }]);
  assert.deepEqual(merged.map((b) => b.semKey), ['III', 'I', 'M.Tech I']);
  assert.equal(merged[0].rows[0].dept.name, 'Dr. A One');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildCoordinatorWorkbook({ academicYear: '2026-2027', semType: 'Odd', blocks: merged }));
  const ws = wb.worksheets[0];
  assert.match(ws.getCell('A2').value, /COURSE COORDINATORS AY: 2026-2027 ODD SEMESTER/);
  const texts = [];
  ws.eachRow((r) => r.eachCell((c) => texts.push(String(c.value))));
  assert.ok(texts.includes('Dr. A One (B1)\nMr. B Two (B2)'));
  assert.ok(texts.includes('Dr. C Three'));
  assert.ok(texts.includes('26CSC01'));
});
