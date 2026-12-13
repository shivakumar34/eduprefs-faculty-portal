import { myClassKeys } from './timetableAccess.js';

// Which PDFs one faculty member gets by mail.
//   own       their individual TT, the TT of every class they are involved in, the TT of every lab they use
//   combined  the three combined PDFs (all classes, all individual, all labs) - same for everybody
// Returns option sets for buildTimetablePdf (without meta/slots/faculty/settings).
export function packFor({ user, slots, settings, classes, mode }) {
  if (mode === 'combined') return [{ type: 'class', all: true }, { type: 'faculty', all: true }, { type: 'room', all: true }];
  const uid = String(user._id);
  const mine = (s) => (s.faculty || []).some((f) => String(f?._id || f) === uid);
  const out = [{ type: 'faculty', id: uid }];
  const allowed = new Set(classes.flatMap((c) => c.sections.map((sec) => `${c.semKey}|${sec}`)));
  const order = classes.flatMap((c) => c.sections.map((sec) => `${c.semKey}|${sec}`));
  const keys = [...myClassKeys(user, slots, settings, classes)].filter((k) => allowed.has(k)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  for (const k of keys) {
    const [semKey, section] = k.split('|');
    out.push({ type: 'class', semKey, section });
  }
  const rooms = [...new Set(slots.filter((s) => s.kind === 'lab' && s.room && mine(s)).map((s) => s.room))].sort();
  for (const room of rooms) out.push({ type: 'room', room });
  return out;
}

export const mailText = (name, message) => `Dear ${name || 'Faculty'},\n\n${String(message || '').trim()}\n`;
