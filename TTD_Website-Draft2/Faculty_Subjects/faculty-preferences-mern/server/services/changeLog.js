// Records what changed in the timetable for each faculty member, so the timetable in-charge can
// mail only the people affected ("your timetable changed, please check eSutra").
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ids = (s) => (s.faculty || []).map((f) => String(f?._id || f));

// "Mon P3-4 · DAA · V Sem IT-2" for one block (slots sharing a blockId)
export const describeBlock = (slots) => {
  if (!slots?.length) return '';
  const first = slots[0];
  const periods = slots.map((s) => Number(s.period)).sort((a, b) => a - b);
  const p = periods.length > 1 ? `P${periods[0]}-${periods[periods.length - 1]}` : `P${periods[0]}`;
  const cls = first.kind === 'external'
    ? [first.serviceDept, first.serviceSem && `${first.serviceSem} Sem`, first.serviceSection].filter(Boolean).join(' ')
    : [first.semKey && `${first.semKey} Sem`, first.section, first.batch].filter(Boolean).join(' ');
  return [`${DAY[first.day] ?? '?'} ${p}`, first.title, cls, first.room && `Room ${first.room}`].filter(Boolean).join(' · ');
};

const byBlock = (slots) => {
  const m = new Map();
  for (const s of slots || []) m.set(s.blockId, [...(m.get(s.blockId) || []), s]);
  return m;
};

// Compare the slots before and after one edit. Returns one entry per affected faculty member.
//  action: 'added' (new class for them) | 'removed' (class taken off them) | 'changed' (same block edited)
export const diffChange = (before = [], after = []) => {
  const oldIds = new Set(before.flatMap(ids));
  const newIds = new Set(after.flatMap(ids));
  const out = [];
  for (const f of new Set([...oldIds, ...newIds])) {
    const had = oldIds.has(f);
    const has = newIds.has(f);
    const b = before.filter((s) => ids(s).includes(f));
    const a = after.filter((s) => ids(s).includes(f));
    const bText = describeBlock(b);
    const aText = describeBlock(a);
    const action = had && has ? 'changed' : has ? 'added' : 'removed';
    if (action === 'changed' && bText === aText) continue; // nothing visible changed for this person
    out.push({ faculty: f, action, before: bText, after: aText });
  }
  return out;
};

export const diffBlocks = (beforeSlots, afterSlots) => {
  const b = byBlock(beforeSlots);
  const a = byBlock(afterSlots);
  return [...new Set([...b.keys(), ...a.keys()])].flatMap((k) => diffChange(b.get(k) || [], a.get(k) || []));
};

const LINE = {
  added: (e) => `NEW      ${e.after}`,
  removed: (e) => `REMOVED  ${e.before}`,
  changed: (e) => `CHANGED  ${e.before}  ->  ${e.after}`,
};

// Plain-text mail for one faculty member from their pending entries (oldest first)
export const changeMailText = (name, entries, { portalUrl, note, deptLabel = 'Dept. of IT' } = {}) => {
  const lines = entries.map((e) => `  ${LINE[e.action](e)}`);
  return [
    `Dear ${name || 'Faculty'},`,
    '',
    'There is a change in your timetable:',
    '',
    ...lines,
    '',
    note ? `${String(note).trim()}\n` : '',
    `Please check your individual timetable in eSutra${portalUrl ? ` (${portalUrl})` : ''}.`,
    '',
    `Timetable In-charge, ${deptLabel}, CBIT`,
  ].join('\n');
};
