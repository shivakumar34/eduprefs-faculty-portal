import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseScheme, buildSubjects } from '../src/utils/schemeParser.js';
import { markExisting } from '../src/utils/subjectImport.js';

const FIXTURE = fileURLToPath(new URL('./fixtures/IT-R22A-Scheme-IV-VI.pdf', import.meta.url));

const loadPages = async () => {
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(FIXTURE)), useSystemFonts: true }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    pages.push({ items: tc.items.map((i) => ({ str: i.str, x: i.transform[4], y: vp.height - i.transform[5] })) });
  }
  return pages;
};

const parsed = parseScheme(await loadPages());
const byCode = (list, code) => list.find((s) => s.code === code);

test('reads every course row of semesters IV and VI', () => {
  assert.equal(parsed.rows.length, 21);
  assert.equal(parsed.rows.filter((r) => r.sem === 4).length, 10);
  assert.equal(parsed.rows.filter((r) => r.sem === 6).length, 11);
  assert.equal(parsed.program, 'B.E/B.Tech');
  assert.deepEqual(parsed.warnings, []);
});

test('wrapped titles are put back together', () => {
  const t = (code) => parsed.rows.find((r) => r.code === code).title;
  assert.equal(t('22EEM01'), 'Universal Human Values II: Understanding Harmony');
  assert.equal(t('22ITC31N'), 'Big Data Analytics and Applications Lab');
  assert.equal(t('22CAC10N'), 'Deep Learning Lab'); // code printed above the title line
  assert.equal(t('22ITU02'), 'Up-Skill Certification Course-II');
  assert.equal(t('22MBC01'), 'Engineering Economics & Accountancy');
});

test('credits, including NC and half credits', () => {
  const c = (code) => parsed.rows.find((r) => r.code === code).credits;
  assert.equal(c('22MTC15'), 4);
  assert.equal(c('22CSC13N'), 1.5);
  assert.equal(c('22ITU01'), 0.5);
  assert.equal(c('22CEM01'), 0); // NC
});

test('professional elective lists are matched to their groups', () => {
  assert.deepEqual(parsed.peLists.map((l) => l.group), [1, 3]);
  assert.equal(parsed.peLists[0].options.length, 5);
  assert.equal(parsed.peLists[0].options[3].title, 'Modern Mobile Application Development');
  assert.equal(parsed.peLists[1].options[1].code, '22CSE09N');
});

test('buildSubjects: merges labs, adds electives, flags non-IT and non-credit courses', () => {
  const { subjects } = buildSubjects(parsed, { mergeLabs: true });
  const dbms = byCode(subjects, '22CSC11N');
  assert.equal(dbms.name, 'Database Management Systems & Lab');
  assert.equal(dbms.credits, 4.5);
  assert.equal(dbms.description, 'Lab code: 22CSC13N');
  assert.equal(byCode(subjects, '22CSC13N'), undefined);

  const pe = byCode(subjects, '22ITE17');
  assert.equal(pe.professionalElective, true);
  assert.equal(pe.peGroupName, 'Professional Elective - 3');
  assert.equal(pe.semester, 'Even');
  assert.equal(pe.semesterNumber, 6);

  assert.equal(byCode(subjects, '22ITC15').projectWork, true);
  assert.equal(byCode(subjects, '22MTC15').selected, false); // other department
  assert.equal(byCode(subjects, '22ITU01').selected, false); // certification
  assert.equal(byCode(subjects, '22CEM01').selected, false); // NC
  assert.equal(byCode(subjects, '22CSC24N').selected, true);
  assert.equal(subjects.filter((s) => s.selected).length, 18);
});

test('buildSubjects without lab merging keeps labs as separate subjects', () => {
  const { subjects } = buildSubjects(parsed, { mergeLabs: false });
  assert.equal(byCode(subjects, '22CSC13N').name, 'Database Management Systems Lab');
  assert.equal(byCode(subjects, '22CSC11N').name, 'Database Management Systems');
});

test('markExisting skips existing codes and similar names', () => {
  const { subjects } = buildSubjects(parsed, { mergeLabs: true });
  const marked = markExisting(subjects, [
    { code: '22CSC24N', name: 'Compiler Design', semesterNumber: 6 },
    { code: '22CSE31', name: 'Mini Project II', semesterNumber: 6 },
  ]);
  assert.equal(byCode(marked, '22CSC24N').exists, true);
  assert.equal(byCode(marked, '22CSC24N').selected, false);
  const mini = byCode(marked, '22ITC15');
  assert.equal(mini.selected, false);
  assert.match(mini.notes.join(' '), /Similar subject exists \(22CSE31\)/);
});
