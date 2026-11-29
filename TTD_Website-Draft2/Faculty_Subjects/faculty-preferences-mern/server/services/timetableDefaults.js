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
    'IV|IT-1': 'L301', 'IV|IT-2': 'L302', 'IV|IT-3': 'L303',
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

// Lab in-charge and programmer / operator of each lab room (from the department's lab timetables).
// Editable per academic year / semester in the lab details card; these are the starting values.
const L = (iName, iMail, iPhone, role, pName, pMail, pPhone) => ({
  incharge: { name: iName, email: iMail, phone: iPhone },
  staff: { role, name: pName, email: pMail, phone: pPhone },
});
export const DEFAULT_LABS = {
  'IT-LAB-1 (L-103)': L('Dr. P. Ramesh Babu', 'prameshbabu_it@cbit.ac.in', '9293750019', 'Lab Programmer', 'Mr. Y. Chandra Sekhar', 'ychandrasekhar_asstprog@cbit.ac.in', '8639229839'),
  'IT-LAB-2 (L-104)': L('Dr. S. R. M. Krishna', 'rmkrishnasureddi_it@cbit.ac.in', '8247370922', 'Computer Operator', 'Mr. J. Madhu', 'madhujinukula_co@cbit.ac.in', '9704891088'),
  'IT-LAB-3 (L-106)': L('Dr. B. Harish Goud', 'harishgoudb_it@cbit.ac.in', '9492863506', 'Lab Operator', 'Mr. M. Kishore', 'mallelakishore_co@cbit.ac.in', '8555801068'),
  'IT-LAB-4 (L-107)': L('Ms. T. Madhuri', 'tmadhuri_it@cbit.ac.in', '8985549671', 'Lab Asst. Programmer', 'Ms. G. Reema Sree', 'reemasreeg_co@cbit.ac.in', '9989515458'),
  'IT-LAB-5 (L-108)': L('Dr. B. Veera Jyothi', 'veerajyothi_it@cbit.ac.in', '9652754950', 'Lab Programmer', 'Ms. B. Kavitha', 'bkavitha_prog@cbit.ac.in', '7396746898'),
  'IT-LAB-6 (L-404)': L('Mr. K. Gangadhara Rao', 'kgangadhar_it@cbit.ac.in', '8977218085', 'Lab Programmer', 'Ms. Binitha', 'binitham_co@cbit.ac.in', '8074034976'),
  'IT-LAB-7': L('', '', '', 'Lab Programmer', '', '', ''),
  'IT-LAB-8 (L-403)': L('Dr. N. Sudhakar Yadav', 'sudhakaryadavn_it@cbit.ac.in', '7396385708', 'Lab Programmer', 'Ms. V. Srinitha', 'Srinithav_co@cbit.ac.in', '9391677147'),
};

// settings.labs with the defaults filled in for rooms that have nothing saved
export function withDefaultLabs(labs = []) {
  const out = labs.map((l) => ({ ...l }));
  for (const [room, d] of Object.entries(DEFAULT_LABS)) {
    if (!out.some((l) => l.room === room)) out.push({ room, ...d });
  }
  return out;
}
