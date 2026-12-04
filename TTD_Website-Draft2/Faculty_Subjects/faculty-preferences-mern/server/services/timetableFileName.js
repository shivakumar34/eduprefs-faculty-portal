// Names of downloaded timetable files, so they can be recognised at a glance:
//   one section      "IV Sem IT-1 Class Time Table"
//   one semester     "BE-IV SEM IT Class TT"
//   all BE / M.Tech  "BE-IT Class TT" / "M.Tech-IT Class TT"
//   one lab          "IT-LAB-1 TT"      all labs  "IT LAB TT"
//   one faculty      "<name> Individual TT"   all  "IT Faculty Individual TT"
const clean = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();

export function timetableFileBase({ type, semKey, section, semAll, all, program, group, dept, room, facultyName }) {
  if (type === 'class') {
    const mtech = String(semKey || '').startsWith('M.Tech');
    if (semAll) return mtech ? `${semKey.replace('M.Tech ', 'M.Tech-')} SEM IT Class TT` : `BE-${semKey} SEM IT Class TT`;
    if (all) return program === 'mtech' ? 'M.Tech-IT Class TT' : program === 'be' ? 'BE-IT Class TT' : 'IT Class TT';
    return clean(`${semKey} Sem ${section} Class Time Table`);
  }
  if (type === 'room') return all ? 'IT LAB TT' : clean(`${String(room || '').replace(/\s*\(.*\)\s*$/, '')} TT`);
  if (type === 'faculty') {
    if (all) return group === 'other' ? (dept && dept !== 'all' ? clean(`${dept} Dept Faculty Individual TT`) : 'Service Depts Faculty Individual TT (dept-wise)') : 'IT Faculty Individual TT';
    return clean(`${facultyName || 'Faculty'} Individual TT`);
  }
  return 'Timetable';
}
