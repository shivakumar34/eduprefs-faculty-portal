import mongoose from 'mongoose';
import deptScope from './deptScope.js';

// One period of one class. A multi-period lab/project block is several slots sharing a blockId.
const timetableSlotSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true, index: true },
    semType: { type: String, enum: ['Odd', 'Even'], required: true },
    day: { type: Number, min: 0, max: 5, required: true }, // 0 = Monday ... 5 = Saturday
    period: { type: Number, min: 1, max: 6, required: true },
    kind: {
      type: String,
      enum: ['theory', 'lab', 'project', 'elective', 'activity', 'external', 'blocked', 'mentoring'],
      required: true,
    },
    // Label shown in the grid, e.g. "DAA", "JP LAB", "LIBRARY", "Other dept (First Year)"
    title: { type: String, trim: true, required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
    // Course from the scheme (see timetableScheme.js): exact code and name as printed in the scheme
    courseCode: { type: String, trim: true },
    courseName: { type: String, trim: true },
    courseAbbr: { type: String, trim: true },
    group: { type: String, trim: true }, // elective group, e.g. 'PE-I', 'OE-2'
    faculty: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    semKey: { type: String, trim: true }, // 'III', 'V', 'VII', 'M.Tech I' ...
    section: { type: String, trim: true }, // 'IT-1' | 'ALL' | undefined for faculty-only blocks
    // Other dept / First Year slots (kind 'external'): which semester of which department our faculty is teaching
    serviceSem: { type: String, trim: true }, // 'I', 'III' ...
    serviceDept: { type: String, trim: true }, // 'EEE', 'Biotechnology', 'Civil' ...
    serviceSection: { type: String, trim: true }, // 'EEE-1', 'BIO-2', 'A' ...
    batch: { type: String, trim: true }, // 'B1' | 'B2' | 'B3'
    room: { type: String, trim: true },
    blockId: { type: String, required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

timetableSlotSchema.index({ academicYear: 1, semType: 1, day: 1, period: 1 });
timetableSlotSchema.index({ faculty: 1, academicYear: 1, semType: 1 });

timetableSlotSchema.plugin(deptScope);
export default mongoose.model('TimetableSlot', timetableSlotSchema);
