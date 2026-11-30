import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSchemeLines } from '../services/schemeParser.js';
import { planSchemeImport, cleanSchemeInput, schemeSheetRows } from '../services/schemeImport.js';
import { SCHEMES, schemeFor, setSchemeOverrides, findCourse, courseList, groupTitleOf, isUploaded } from '../services/timetableScheme.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const KEYS = ['II', 'IV', 'VI', 'VIII', 'M.Tech II', 'M.Tech IV'];

test('preview: unchanged courses are "same", the short names already in use are kept, up-skill is left out', () => {
  const plan = planSchemeImport(parseSchemeLines(load('scheme-r22a-iv-vi')), { existing: (k) => SCHEMES[k], subjects: [] });
  const iv = plan.sems.find((s) => s.semKey === 'IV');
  const pqt = iv.courses.find((c) => c.code === '22MTC15');
  assert.equal(pqt.abbr, 'PQT'); // not the generated "PQ"
  assert.equal(pqt.status, 'same');
  const ads = iv.courses.find((c) => c.code === '22ITE20');
  assert.equal(ads.status, 'changed'); // the scheme prints "Advanced Data structures"
  assert.equal(ads.was.name, 'Advanced Data Structures');
  assert.equal(iv.courses.find((c) => c.code === '22CSC11N').status, 'same');
  assert.equal(iv.courses.find((c) => c.code === '22ITU01').include, false);
  assert.deepEqual(iv.removed, []);
});

test('preview: EduPrefs subject is matched by code, then by name; its short name is used for new courses', () => {
  const plan = planSchemeImport(parseSchemeLines(load('scheme-r22a-iv-vi')), {
    existing: () => null,
    subjects: [
      { _id: 'a1', name: 'Data Mining', code: '22ITE01', shortName: 'DMG' },
      { _id: 'a2', name: 'Database Management Systems & Lab', code: '', shortName: 'DBMS' },
    ],
  });
  const iv = plan.sems.find((s) => s.semKey === 'IV');
  const dm = iv.courses.find((c) => c.code === '22ITE01');
  assert.equal(dm.subject._id, 'a1');
  assert.equal(dm.abbr, 'DMG');
  assert.equal(dm.status, 'new');
  assert.equal(iv.courses.find((c) => c.code === '22CSC13N').abbr, 'DBMS LAB');
  assert.equal(iv.courses.find((c) => c.code === '22CSC13N').subject._id, 'a2');
});

test('preview lists courses of the scheme in use that the new file no longer has', () => {
  const old = { courses: [...SCHEMES.IV.courses, { code: '22OLD01', name: 'Old Course', abbr: 'OC', type: 'core' }] };
  const plan = planSchemeImport(parseSchemeLines(load('scheme-r22a-iv-vi')), { existing: (k) => (k === 'IV' ? old : null), subjects: [] });
  assert.deepEqual(plan.sems.find((s) => s.semKey === 'IV').removed.map((c) => c.code), ['22OLD01']);
});

test('saving checks codes, types, groups and short names', () => {
  const ok = { semKey: 'IV', regulation: 'R22A', groups: {}, courses: [{ code: '22abc01', name: ' Some  Course ', abbr: 'sc', type: 'core' }, { code: '22ABC02', name: 'Elective', abbr: 'EL', type: 'pe', group: 'pe-i' }] };
  const r = cleanSchemeInput([ok], KEYS);
  assert.deepEqual(r.errors, []);
  assert.equal(r.docs[0].courses[0].code, '22ABC01');
  assert.equal(r.docs[0].courses[0].name, 'Some Course');
  assert.equal(r.docs[0].courses[0].abbr, 'SC');
  assert.equal(r.docs[0].courses[1].group, 'PE-I');
  assert.ok(r.docs[0].groups['PE-I']);
  const bad = cleanSchemeInput(
    [{ semKey: 'IX', courses: [] }, { semKey: 'VI', courses: [{ code: 'A1', name: 'X', abbr: 'X', type: 'core' }, { code: 'A1', name: 'Y', abbr: 'Y', type: 'core' }, { code: 'B1', name: 'Z', abbr: 'X', type: 'core' }, { code: 'C1', name: 'E', abbr: 'E', type: 'pe' }, { code: 'D1', name: 'W', type: 'weird' }] }],
    KEYS
  );
  assert.ok(bad.errors.some((e) => /not a class/.test(e)));
  assert.ok(bad.errors.some((e) => /listed twice/.test(e)));
  assert.ok(bad.errors.some((e) => /short name X/.test(e)));
  assert.ok(bad.errors.some((e) => /needs its group/.test(e)));
  assert.ok(bad.errors.some((e) => /unknown type/.test(e)));
  const skipped = cleanSchemeInput([{ semKey: 'IV', courses: [{ code: 'A1', name: 'X', abbr: 'X', type: 'core' }, { code: 'U1', name: 'Up', abbr: 'U', type: 'core', include: false }] }], KEYS);
  assert.equal(skipped.docs[0].courses.length, 1);
});

test('an uploaded scheme replaces the built-in one everywhere, deleting it brings the built-in back', () => {
  assert.equal(isUploaded('IV'), false);
  setSchemeOverrides([{ semKey: 'IV', regulation: 'R26', groups: { 'PE-9': 'Professional Elective – 9 (PE-9)' }, courses: [{ code: '26NEW01', name: 'New Course', abbr: 'NC', type: 'core' }, { code: '26NEW02', name: 'New Elective', abbr: 'NE', type: 'pe', group: 'PE-9' }] }]);
  try {
    assert.equal(isUploaded('IV'), true);
    assert.equal(findCourse('IV', '26NEW01').name, 'New Course');
    assert.equal(findCourse('IV', '22MTC15'), null);
    assert.equal(groupTitleOf('IV', 'PE-9'), 'Professional Elective – 9 (PE-9)');
    assert.equal(courseList('IV', []).regulation, 'R26');
    assert.equal(schemeFor('VI').regulation, 'R22A'); // other classes keep theirs
  } finally {
    setSchemeOverrides([]);
  }
  assert.equal(findCourse('IV', '22MTC15').name, 'Probability and Queueing Theory');
});

test('template rows carry the schemes in the layout the Excel reader understands', () => {
  const rows = schemeSheetRows([{ semKey: 'M.Tech II', scheme: SCHEMES['M.Tech II'] }]);
  assert.equal(rows[0].Program, 'M.Tech');
  assert.equal(rows[0].Semester, 'II');
  const pe = rows.find((r) => r.Code === '26ITE111');
  assert.equal(pe['Elective Group'], 'PE-2');
  assert.match(pe['Group Title'], /Program Elective/);
});
