import ExcelJS from 'exceljs';

// First-year lab faculty list sent to the Humanities & Sciences department: for every first-year section
// (IT-1.. , EEE-1.. , BIO-1.. , CHEM) the department faculty who take its labs, with short name, mail and phone.
export const FIRST_YEAR_SECTIONS = ['IT-1', 'IT-2', 'IT-3', 'EEE-1', 'EEE-2', 'BIO-1', 'BIO-2', 'CHEM', 'CIVIL']; // starting list; more can be added on the page
export const MAX_SECTIONS = 40;
export const SUBJECT_HINTS = ['Data Structures', 'Python Programming for IT', 'Python Workshop', 'C Programming'];
export const MAX_PER_SECTION = 6;

// Starting point = the sheet of AY 2026-27 Odd. A person is matched by mail id, or by a word of the name when no mail is known.
const P = {
  GSR: ['GSR', 'sagargujjunoori_it@cbit.ac.in'],
  RV: ['RV', 'venkatesh'],
  PS: ['PS', 'swathip_it@cbit.ac.in'],
  NSK: ['NSK', 'shivakumarn_it@cbit.ac.in'],
  GS: ['GS', 'srikanthg_it@cbit.ac.in'],
  VP: ['VP', 'prashanthiv_it@cbit.ac.in'],
  VSR: ['VSR', 'vaskulasrikanth_it@cbit.ac.in'],
  SK: ['SK', 'shaimakarim_it@cbit.ac.in'],
  ERL: ['ERL', 'eramalakshmi_it@cbit.ac.in'],
  RSV: ['RSV', 'saivenkatr_it@cbit.ac.in'],
};
const DEFAULT_ROWS = {
  'IT-1': ['GSR', 'RV', 'PS'], 'IT-2': ['NSK', 'GS', 'GSR'], 'IT-3': ['VP', 'VSR', 'PS'],
  'EEE-1': ['VSR', 'SK', 'ERL'], 'EEE-2': ['PS', 'VSR', 'RSV'], 'BIO-1': ['RSV', 'PS', 'SK'], 'BIO-2': ['RV', 'SK', 'RSV'], CHEM: ['SK', 'RV'],
};

const findPerson = (faculty, key) => {
  const [, m] = P[key];
  const low = m.toLowerCase();
  return faculty.find((f) => (f.email || '').toLowerCase() === low) || (!m.includes('@') && faculty.find((f) => !/sai/i.test(f.fullName) && f.fullName.toLowerCase().includes(low))) || null;
};

export const initialsShort = (name = '') =>
  name.replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s*/i, '').split(/[\s.]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');

const secName = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '-').slice(0, 14);
const subj = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80);

// saved = settings.firstYearLabs ({ sections: [..], rows: {section: [{id, subject}]}, short: {id: 'GSR'} }) or undefined -> starting point
export function labsState(faculty, saved) {
  const short = {};
  if (saved?.rows) {
    const sections = (Array.isArray(saved.sections) && saved.sections.length ? saved.sections : FIRST_YEAR_SECTIONS).map(String);
    const rows = {};
    for (const sec of sections) rows[sec] = (Array.isArray(saved.rows[sec]) ? saved.rows[sec] : []).filter(Boolean).map((e) => (typeof e === 'string' ? { id: e, subject: '' } : { id: String(e.id), subject: subj(e.subject) }));
    return { sections, rows, short: { ...(saved.short || {}) } };
  }
  const rows = {};
  for (const sec of FIRST_YEAR_SECTIONS) {
    rows[sec] = [];
    for (const k of DEFAULT_ROWS[sec] || []) {
      const f = findPerson(faculty, k);
      if (f) { rows[sec].push({ id: String(f._id), subject: '' }); short[String(f._id)] ||= P[k][0]; }
    }
  }
  return { sections: [...FIRST_YEAR_SECTIONS], rows, short };
}

export const cleanLabs = (body, validIds) => {
  const sections = [...new Set((Array.isArray(body?.sections) ? body.sections : FIRST_YEAR_SECTIONS).map(secName).filter(Boolean))].slice(0, MAX_SECTIONS);
  const rows = {}, short = {};
  for (const sec of sections) {
    const src = (body?.rows && typeof body.rows === 'object' && body.rows[sec]) || [];
    const seen = new Set();
    rows[sec] = (Array.isArray(src) ? src : [])
      .map((e) => (typeof e === 'string' ? { id: e, subject: '' } : { id: String(e?.id || ''), subject: subj(e?.subject) }))
      .filter((e) => validIds.has(e.id) && !seen.has(`${e.id}|${e.subject}`) && seen.add(`${e.id}|${e.subject}`))
      .slice(0, MAX_PER_SECTION);
  }
  for (const [id, v] of Object.entries(body?.short || {})) if (validIds.has(id)) short[id] = String(v || '').trim().slice(0, 8);
  return { sections, rows, short };
};

export async function buildFirstYearLabsWorkbook({ faculty, state }) {
  const byId = new Map(faculty.map((f) => [String(f._id), f]));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.columns = [{ width: 12 }, { width: 30 }, { width: 34 }, { width: 34 }, { width: 18 }];
  const thin = { style: 'thin' };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const put = (r, c, v, bold, center) => {
    const cell = ws.getCell(r, c);
    cell.value = v;
    cell.font = { name: 'Times New Roman', size: 12, bold: !!bold };
    cell.alignment = { vertical: 'middle', horizontal: bold || center ? 'center' : 'left', wrapText: true };
    cell.border = box;
  };
  ws.mergeCells(1, 1, 1, 5);
  put(1, 1, 'Department of Information Technology', true);
  ['Section', 'Subject', 'Short name: Name of the Faculty', 'Email ID', 'Contact Number'].forEach((t, i) => put(2, i + 1, t, true));
  let r = 3;
  for (const sec of state.sections) {
    const people = (state.rows[sec] || []).map((e) => ({ ...e, f: byId.get(e.id) })).filter((e) => e.f);
    if (!people.length) continue;
    const start = r;
    let last = '';
    let subStart = r;
    const closeSubject = (end) => {
      if (end > subStart) { ws.mergeCells(subStart, 2, end, 2); for (let x = subStart; x <= end; x++) ws.getCell(x, 2).border = box; }
    };
    for (const e of people) {
      // a faculty row left without a subject belongs to the subject above it
      const subject = e.subject || last;
      if (subject !== last) { closeSubject(r - 1); subStart = r; }
      last = subject;
      put(r, 2, subject, false, false);
      put(r, 3, `${state.short[e.id] || initialsShort(e.f.fullName)}: ${e.f.fullName}`);
      put(r, 4, e.f.email || '');
      put(r, 5, e.f.phone || '', false, true);
      r += 1;
    }
    closeSubject(r - 1);
    put(start, 1, sec, true);
    if (r - 1 > start) { ws.mergeCells(start, 1, r - 1, 1); for (let x = start; x < r; x++) ws.getCell(x, 1).border = box; }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Faculty (and the lab's title as subject) already put into the first-year lab slots of the timetable, per section.
export function firstYearFromSlots(slots, semKey, validIds) {
  const out = {};
  for (const s of slots) {
    if (s.semKey !== semKey || s.kind !== 'lab' || !s.section || s.section === 'ALL') continue;
    const sub = subj(String(s.title || s.courseName || '').replace(/\s+lab$/i, ''));
    for (const f of s.faculty || []) {
      const id = String(f?._id || f);
      if (!validIds.has(id)) continue;
      const list = (out[s.section] ||= []);
      if (!list.some((e) => e.id === id && e.subject === sub)) list.push({ id, subject: sub });
    }
  }
  return out;
}
