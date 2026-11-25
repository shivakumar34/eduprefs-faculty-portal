import mongoose from 'mongoose';

const person = { role: String, name: String, email: String, phone: String };

// Department-wide details printed under every class timetable, plus per-class details
// (class in-charge, mentors, room, w.e.f.) that are filled in later.
const settingsSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true },
    semType: { type: String, enum: ['Odd', 'Even'], required: true },
    wef: { type: String, default: '' },
    // Signature pictures (png/jpeg data URLs) printed at the bottom of every timetable
    signatures: { ttIncharge: { type: String, default: '' }, hod: { type: String, default: '' } },
    coordinators: [person],
    classes: [
      {
        semKey: String,
        section: String,
        room: String,
        classIncharge: person,
        mentors: [{ label: String, name: String, email: String, phone: String }],
      },
    ],
  },
  { timestamps: true }
);
settingsSchema.index({ academicYear: 1, semType: 1 }, { unique: true });

export default mongoose.model('TimetableSettings', settingsSchema);
