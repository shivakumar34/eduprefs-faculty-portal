import mongoose from 'mongoose';
import deptScope from './deptScope.js';

const person = { role: String, name: String, email: String, phone: String };

// Department-wide details printed under every class timetable, plus per-class details
// (class in-charge, mentors, room, w.e.f.) that are filled in later.
const settingsSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true },
    semType: { type: String, enum: ['Odd', 'Even'], required: true },
    wef: { type: String, default: '' },
    // Signature pictures (png/jpeg data URLs) printed at the bottom of every timetable
    signatures: { ttIncharge: { type: String, default: '' }, ttIncharge2: { type: String, default: '' }, hod: { type: String, default: '' } },
    // Hours added by hand for the individual timetables: project hours and admin / other load per faculty
    workload: [{ faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, projects: Number, others: Number }],
    // course coordinators: chosen per course ({ key, dept:{faculty,name,email,phone}, college:{name,email,phone} }) and courses added by hand
    firstYearLabs: mongoose.Schema.Types.Mixed, // { rows: { 'IT-1': [facultyId] }, short: { facultyId: 'GSR' } } list sent to H&S
    courseCoordinators: [mongoose.Schema.Types.Mixed],
    manualCourses: [mongoose.Schema.Types.Mixed],
    workloadExclude: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // faculty left out of the workload sheet this term (relieved)
    labs: [{ room: String, incharge: person, staff: person }], // staff.role = Lab Programmer / Computer Operator ...
    coordinators: [person],
    classes: [
      {
        semKey: String,
        section: String,
        room: String,
        days: [String], // working days printed for this class (empty = all days)
        classIncharge: person,
        mentors: [{ label: String, name: String, email: String, phone: String }],
      },
    ],
  },
  { timestamps: true }
);
settingsSchema.plugin(deptScope);
settingsSchema.index({ dept: 1, academicYear: 1, semType: 1 }, { unique: true });

export default mongoose.model('TimetableSettings', settingsSchema);
