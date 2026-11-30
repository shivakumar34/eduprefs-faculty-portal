// Turns a parsed scheme file into a preview (what is new / changed, which EduPrefs subject each course maps to)
// and checks what the admin finally saves.

import { baseName } from './timetableScheme.js';
import { uniqueAbbrs, autoAbbr, roman, semKeyOf } from './schemeParser.js';

export const TYPES = ['core', 'pe', 'oe', 'lab', 'project'];

// `existing(semKey)` -> the scheme now in use for that class (uploaded or built-in) or null.
// `subjects` -> EduPrefs subjects [{ _id, name, code, shortName }].
export function planSchemeImport(parsed, { existing, subjects = [] }) {
  const byCode = new Map();
  const byName = new Map();
  subjects.forEach((x) => {
    if (x.code) byCode.set(String(x.code).trim().toUpperCase(), x);
    byName.set(baseName(x.name), x);
  });
  const sems = parsed.sems.map((s) => {
    const old = existing(s.semKey);
    const oldBy = new Map((old?.courses || []).map((c) => [c.code.toUpperCase(), c]));
    const courses = s.courses.map((c) => {
      const o = oldBy.get(c.code.toUpperCase());
      const sub = byCode.get(c.code.toUpperCase()) || byName.get(baseName(c.name)) || null;
      let abbr = c.abbr;
      if (c.abbrAuto) {
        if (o?.abbr) abbr = o.abbr; // keep the short name already in use
        else if (sub?.shortName) abbr = c.type === 'lab' && !/lab$/i.test(sub.shortName) ? `${sub.shortName} LAB` : sub.shortName;
      }
      const status = !o ? 'new' : o.name !== c.name || o.type !== c.type || (o.group || '') !== (c.group || '') ? 'changed' : 'same';
      return {
        ...c,
        abbr,
        abbrAuto: undefined,
        status,
        was: status === 'changed' ? { name: o.name, type: o.type, group: o.group || '' } : undefined,
        subject: sub ? { _id: String(sub._id), name: sub.name } : null,
      };
    });
    uniqueAbbrs(courses);
    const now = new Set(courses.filter((c) => c.include).map((c) => c.code.toUpperCase()));
    const removed = (old?.courses || []).filter((c) => !now.has(c.code.toUpperCase())).map((c) => ({ code: c.code, name: c.name }));
    return { ...s, courses, removed, hasExisting: !!old };
  });
  return { sems };
}

// Validates what the admin confirmed. Returns { docs, errors }.
export function cleanSchemeInput(sems, allowedKeys) {
  const errors = [];
  const docs = [];
  const keys = new Set();
  (Array.isArray(sems) ? sems : []).forEach((s) => {
    const semKey = String(s.semKey || '').trim();
    if (!allowedKeys.includes(semKey)) {
      errors.push(`"${semKey || '(blank)'}" is not a class of this department`);
      return;
    }
    if (keys.has(semKey)) {
      errors.push(`${semKey} appears twice`);
      return;
    }
    keys.add(semKey);
    const groups = { ...(s.groups && typeof s.groups === 'object' ? s.groups : {}) };
    const seen = new Set();
    const courses = [];
    (Array.isArray(s.courses) ? s.courses : [])
      .filter((c) => c.include !== false)
      .forEach((c) => {
        const code = String(c.code || '').trim().toUpperCase();
        const name = String(c.name || '').replace(/\s+/g, ' ').trim();
        const type = String(c.type || '').trim();
        if (!code || !name) return errors.push(`${semKey}: every course needs a code and a name`);
        if (!TYPES.includes(type)) return errors.push(`${semKey} ${code}: unknown type "${type}"`);
        if (seen.has(code)) return errors.push(`${semKey}: ${code} is listed twice`);
        seen.add(code);
        const group = String(c.group || '').trim().toUpperCase();
        if ((type === 'pe' || type === 'oe') && !group) return errors.push(`${semKey} ${code}: an elective needs its group (PE-I, OE-2 ...)`);
        if (group && !groups[group]) groups[group] = group;
        courses.push({
          code,
          name,
          abbr: String(c.abbr || '').trim().toUpperCase() || autoAbbr(name, type),
          type,
          ...(group ? { group } : {}),
          ...(Number(c.hours) ? { hours: Number(c.hours) } : {}),
          ...(c.ltp ? { ltp: String(c.ltp) } : {}),
          ...(c.credits !== undefined && c.credits !== '' ? { credits: String(c.credits) } : {}),
        });
      });
    if (!courses.length) return errors.push(`${semKey}: no course selected`);
    const abbrs = new Map();
    courses.forEach((c) => {
      if (abbrs.has(c.abbr)) errors.push(`${semKey}: short name ${c.abbr} is used by ${abbrs.get(c.abbr)} and ${c.code}`);
      else abbrs.set(c.abbr, c.code);
    });
    docs.push({
      semKey,
      program: semKey.startsWith('M.Tech') ? 'M.Tech' : 'BE',
      regulation: String(s.regulation || '').trim(),
      groups,
      courses,
    });
  });
  if (!docs.length && !errors.length) errors.push('Nothing to save');
  return { docs, errors };
}

// Rows of the downloadable Excel template: every class that has a scheme, in the layout parseSchemeRows reads.
export function schemeSheetRows(entries) {
  const rows = [];
  entries.forEach(({ semKey, scheme }) => {
    const program = semKey.startsWith('M.Tech') ? 'M.Tech' : 'BE';
    const rom = roman(semKey.replace('M.Tech ', ''));
    scheme.courses.forEach((c) =>
      rows.push({
        Program: program,
        Semester: rom,
        Regulation: scheme.regulation || '',
        Code: c.code,
        'Course Name': c.name,
        'Short Name': c.abbr,
        Type: c.type,
        'Elective Group': c.group || '',
        'Group Title': c.group ? scheme.groups?.[c.group] || '' : '',
        'Hours per Week': c.hours || '',
        Credits: c.credits || '',
      })
    );
  });
  return rows;
}

export { semKeyOf };
