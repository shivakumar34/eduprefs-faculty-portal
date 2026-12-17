import ExcelJS from 'exceljs';

// First-year lab faculty list sent to the Humanities & Sciences department: for every first-year section
// (IT-1.. , EEE-1.. , BIO-1.. , CHEM) the department faculty who take its labs, with short name, mail and phone.
export const FIRST_YEAR_SECTIONS = ['IT-1', 'IT-2', 'IT-3', 'EEE-1', 'EEE-2', 'BIO-1', 'BIO-2', 'CHEM'];
export const MAX_PER_SECTION = 4;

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

// saved = settings.firstYearLabs ({ rows: {section: [id]}, short: {id: 'GSR'} }) or undefined -> starting point
export function labsState(faculty, saved) {
  const rows = {}, short = {};
  if (saved?.rows) {
    for (const s of FIRST_YEAR_SECTIONS) rows[s] = (saved.rows[s] || []).map(String);
    Object.assign(short, saved.short || {});
  } else {
    for (const s of FIRST_YEAR_SECTIONS) {
      rows[s] = [];
      for (const k of DEFAULT_ROWS[s]) {
        const f = findPerson(faculty, k);
        if (f) { rows[s].push(String(f._id)); short[String(f._id)] ||= P[k][0]; }
      }
    }
  }
  return { rows, short };
}

export const cleanLabs = (body, validIds) => {
  const rows = {}, short = {};
  for (const s of FIRST_YEAR_SECTIONS) {
    const seen = new Set();
    rows[s] = (Array.isArray(body?.rows?.[s]) ? body.rows[s] : []).map(String).filter((id) => validIds.has(id) && !seen.has(id) && seen.add(id)).slice(0, MAX_PER_SECTION);
  }
  for (const [id, v] of Object.entries(body?.short || {})) if (validIds.has(id)) short[id] = String(v || '').trim().slice(0, 8);
  return { rows, short };
};

export async function buildFirstYearLabsWorkbook({ faculty, state }) {
  const byId = new Map(faculty.map((f) => [String(f._id), f]));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.columns = [{ width: 12 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 18 }];
  const thin = { style: 'thin' };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const put = (r, c1, c2, v, bold) => {
    if (c2 > c1) ws.mergeCells(r, c1, r, c2);
    const cell = ws.getCell(r, c1);
    cell.value = v;
    cell.font = { name: 'Times New Roman', size: 12, bold: !!bold };
    cell.alignment = { vertical: 'middle', horizontal: bold || c1 === 1 || c1 === 6 ? 'center' : 'left', wrapText: true };
    for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = box;
  };
  put(1, 1, 6, 'Department of Information Technology', true);
  put(2, 1, 1, 'Section', true); put(2, 2, 3, 'Short name: Name of the Faculty', true); put(2, 4, 5, 'Email ID', true); put(2, 6, 6, 'Contact Number', true);
  let r = 3;
  for (const sec of FIRST_YEAR_SECTIONS) {
    const people = (state.rows[sec] || []).map((id) => byId.get(id)).filter(Boolean);
    if (!people.length) continue;
    const start = r;
    for (const f of people) {
      put(r, 2, 3, `${state.short[String(f._id)] || initialsShort(f.fullName)}: ${f.fullName}`);
      put(r, 4, 5, f.email || '');
      put(r, 6, 6, f.phone || '');
      r += 1;
    }
    put(start, 1, 1, sec, true);
    if (r - 1 > start) { ws.mergeCells(start, 1, r - 1, 1); for (let x = start; x < r; x++) ws.getCell(x, 1).border = box; }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Faculty already put into the first-year (service department) lab slots of the timetable, per section.
export function firstYearFromSlots(slots, semKey, validIds) {
  const out = {};
  for (const s of slots) {
    if (s.semKey !== semKey || s.kind !== 'lab' || !FIRST_YEAR_SECTIONS.includes(s.section)) continue;
    for (const f of s.faculty || []) {
      const id = String(f?._id || f);
      if (!validIds.has(id)) continue;
      const list = (out[s.section] ||= []);
      if (!list.includes(id)) list.push(id);
    }
  }
  return out;
}
