// Department-wide in-charges taken from the AY 2026-27 class timetables. Editable per
// academic year/semester through the settings screen; these are only the starting values.
export const DEFAULT_COORDINATORS = [
  { role: 'Incharge for Attendance Statements', name: 'Mr. G. Srikanth', email: 'srikanthg_it@cbit.ac.in', phone: '9397807156' },
  { role: 'Incharge for CIE Marks', name: 'Mr. V. Srikanth', email: 'vaskulasrikanth_it@cbit.ac.in', phone: '9849593825' },
  { role: 'Departmental Coordinators for Mentoring and Counselling', name: 'Dr. V. Prashanthi', email: 'prashanthiv_it@cbit.ac.in', phone: '9966423914' },
  { role: 'Departmental Coordinators for Activity Points', name: 'Mr. V. Srikanth', email: 'vaskulasrikanth_it@cbit.ac.in', phone: '9849593825' },
  { role: 'Departmental Incharges for Internships', name: 'Mrs. K. Swathi', email: 'kswathi_it@cbit.ac.in', phone: '9491388749' },
  { role: 'Departmental Incharges for Placements', name: 'Dr. K. Sugamya', email: 'ksugamya_it@cbit.ac.in', phone: '9849673938' },
  { role: 'Additional Minor Engineering / Honors', name: 'Dr. D. Jayaram', email: 'djayaram_it@cbit.ac.in', phone: '9182578316' },
  { role: 'Time Table Coordinators', name: 'Mr. N. Shiva Kumar', email: 'shivakumarn_it@cbit.ac.in', phone: '8008832804' },
  { role: '', name: 'Dr. B. Harish Goud', email: 'harishgoudb_it@cbit.ac.in', phone: '9492863506' },
];

// Fixed classrooms for the even semester (theory). Used until a room is typed in the class settings.
export const DEFAULT_CLASS_ROOMS = {
  Even: {
    'IV|IT-1': 'L301', 'IV|IT-2': 'L303', 'IV|IT-3': 'L303',
    'VI|IT-1': 'L305', 'VI|IT-2': 'L306', 'VI|IT-3': 'L307',
    'VIII|IT-1': 'L308', 'VIII|IT-2': 'L309', 'VIII|IT-3': 'TENTATIVE',
    'M.Tech II|AI&ROB': 'L401', 'M.Tech IV|AI&ROB': 'L401',
  },
  Odd: {},
};

// settings.classes with the default room filled in wherever none was saved
export function withDefaultRooms(classes = [], semType) {
  const defaults = DEFAULT_CLASS_ROOMS[semType] || {};
  const out = classes.map((c) => ({ ...c }));
  for (const [key, room] of Object.entries(defaults)) {
    const [semKey, section] = key.split('|');
    const hit = out.find((c) => c.semKey === semKey && c.section === section);
    if (!hit) out.push({ semKey, section, room });
    else if (!hit.room) hit.room = room;
  }
  return out;
}
