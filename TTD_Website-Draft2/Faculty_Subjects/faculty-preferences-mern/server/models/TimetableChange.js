import mongoose from 'mongoose';

// One edit that touched one faculty member's timetable. notifiedAt stays empty until the in-charge mails them.
const schema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true },
    semType: { type: String, enum: ['Odd', 'Even'], required: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['added', 'removed', 'changed'], required: true },
    before: { type: String, default: '' },
    after: { type: String, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    notifiedAt: { type: Date },
  },
  { timestamps: true }
);
schema.index({ academicYear: 1, semType: 1, notifiedAt: 1, faculty: 1 });

export default mongoose.model('TimetableChange', schema);
