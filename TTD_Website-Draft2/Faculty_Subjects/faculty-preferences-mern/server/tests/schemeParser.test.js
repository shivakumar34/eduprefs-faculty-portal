import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSchemeLines, parseSchemeRows, autoAbbr, uniqueAbbrs } from '../services/schemeParser.js';
import { SCHEMES } from '../services/timetableScheme.js';

// Text lines of the real scheme PDFs (as read by services/schemePdf.js)
const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const sem = (r, k) => r.sems.find((s) => s.semKey === k);
const used = (s) => s.courses.filter((c) => c.include);

test('R22A scheme PDF (IV and VI sem): codes, exact names, groups', () => {
  const r = parseSchemeLines(load('scheme-r22a-iv-vi'));
  assert.deepEqual(r.sems.map((s) => s.semKey), ['IV', 'VI']);
  const iv = sem(r, 'IV');
  assert.equal(iv.regulation, 'R22A');
  assert.equal(iv.program, 'BE');
  const names = Object.fromEntries(used(iv).map((c) => [c.code, c.name]));
  assert.equal(names['22MTC15'], 'Probability and Queueing Theory'); // name wrapped around its row
  assert.equal(names['22ITE04N'], 'Modern Mobile Application Development'); // code on a line of its own
  assert.equal(names['22ITE20'], 'Advanced Data structures'); // last entry of the list
  assert.equal(iv.groups['PE-I'], 'Professional Elective – I (PE-I)');
  assert.equal(used(iv).filter((c) => c.group === 'PE-I').length, 5);
  const up = iv.courses.find((c) => c.code === '22ITU01');
  assert.equal(up.include, false); // up-skill certificate has no contact hours
  const vi = sem(r, 'VI');
  const vn = Object.fromEntries(used(vi).map((c) => [c.code, c.name]));
  assert.equal(vn['22ADC61N'], 'Artificial Intelligence'); // name split on two sides of the next row
  assert.equal(vn['22EEM01'], 'Universal Human Values II: Understanding Harmony');
  assert.equal(vn['22CAC10N'], 'Deep Learning Lab');
  assert.equal(used(vi).find((c) => c.code === '22EEM01').hours, 1); // only a tutorial hour
});

test('every course of the built-in IV, VI and II schemes is found by the PDF reader (same code, type and group)', () => {
  const iv = parseSchemeLines(load('scheme-r22a-iv-vi'));
  const ii = parseSchemeLines(load('scheme-r26-be-ii'));
  const mt = parseSchemeLines(load('scheme-r26-mtech'));
  for (const [r, keys] of [[iv, ['IV', 'VI']], [ii, ['II']], [mt, ['M.Tech II', 'M.Tech IV']]]) {
    for (const k of keys) {
      const got = Object.fromEntries(used(sem(r, k)).map((c) => [c.code, c]));
      for (const d of SCHEMES[k].courses) {
        assert.ok(got[d.code], `${k} ${d.code} missing`);
        assert.equal(got[d.code].type, d.type, `${k} ${d.code} type`);
        assert.equal(got[d.code].group || '', d.group || '', `${k} ${d.code} group`);
        assert.equal(got[d.code].name.toLowerCase(), d.name.toLowerCase(), `${k} ${d.code} name`);
      }
      assert.equal(Object.keys(got).length, SCHEMES[k].courses.length, `${k} no extra courses`);
    }
  }
});

test('M.Tech scheme: two-column elective lists, elective lab group, dissertation hours', () => {
  const r = parseSchemeLines(load('scheme-r26-mtech'));
  const m2 = sem(r, 'M.Tech II');
  assert.equal(m2.program, 'M.Tech');
  assert.equal(m2.regulation, 'R26');
  const by = Object.fromEntries(m2.courses.map((c) => [c.code, c]));
  assert.equal(by['26ITE114'].name, 'Knowledge Engineering and Expert Systems');
  assert.equal(by['26ITE119'].group, 'PE-3');
  assert.equal(by['26ITE126'].type, 'lab');
  assert.equal(by['26ITE126'].group, 'PE-4');
  assert.equal(by['26ITE125'].type, 'pe');
  assert.deepEqual(Object.keys(m2.groups).sort(), ['PE-2', 'PE-3', 'PE-4']);
  assert.equal(by['26ITC107'].name, 'Deep Learning Lab'); // not mixed with the "Program Elective-4 Lab" row
  const m4 = sem(r, 'M.Tech IV');
  assert.equal(m4.courses[0].hours, 32);
  assert.equal(m4.courses[0].type, 'project');
});

test('BE II R26: code and name on different lines still give the exact name', () => {
  const ii = sem(parseSchemeLines(load('scheme-r26-be-ii')), 'II');
  const n = Object.fromEntries(ii.courses.map((c) => [c.code, c.name]));
  assert.equal(n['26CYC03'], 'Biomaterials and Quantum Chemistry');
  assert.equal(n['26CSC03'], 'Data Structures using C');
  assert.equal(n['26CSC04'], 'Data Structures using C Lab');
  assert.equal(ii.regulation, 'R26');
});

test('short names are made from the initials and stay unique inside a class', () => {
  assert.equal(autoAbbr('Data Mining', 'core'), 'DM');
  assert.equal(autoAbbr('Database Management Systems Lab', 'lab'), 'DMS LAB');
  const list = [
    { name: 'Cognitive Robotics', abbr: 'CR', type: 'pe' },
    { name: 'Cloud Robotics', abbr: 'CR', type: 'pe' },
  ];
  uniqueAbbrs(list);
  assert.equal(list[0].abbr, 'CR');
  assert.equal(list[1].abbr, 'CLR');
});

test('Excel / CSV rows are grouped by program and semester', () => {
  const r = parseSchemeRows([
    { Program: 'BE', Semester: 'IV', Regulation: 'R22A', Code: '22MTC15', 'Course Name': 'Probability and Queueing Theory', 'Short Name': 'PQT', Type: 'Theory', 'Hours per Week': 4 },
    { Program: 'BE', Semester: 'IV', Code: '22ITE01', 'Course Name': 'Data Mining', Type: 'PE', 'Elective Group': 'pe-i', 'Group Title': 'Professional Elective – I (PE-I)' },
    { Program: 'M.Tech', Semester: '2', Code: '26ITC108', 'Course Name': 'Mini Project', Type: 'Project' },
    { Program: 'BE', Code: 'X', 'Course Name': 'No semester' },
  ]);
  const iv = sem(r, 'IV');
  assert.equal(iv.regulation, 'R22A');
  assert.equal(iv.courses[0].type, 'core');
  assert.equal(iv.courses[0].abbr, 'PQT');
  assert.equal(iv.courses[1].group, 'PE-I');
  assert.equal(iv.groups['PE-I'], 'Professional Elective – I (PE-I)');
  assert.equal(iv.courses[1].abbr, 'DM');
  assert.equal(sem(r, 'M.Tech II').courses[0].type, 'project');
  assert.ok(r.sems.some((s) => s.warnings.some((w) => /semester missing/i.test(w))));
});
