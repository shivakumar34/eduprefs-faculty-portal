import mongoose from 'mongoose';

// A department the college portal serves. Added and renamed by the admin (Departments page); IT always exists.
const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    // lower-case spellings people type in a teacher's department field ("ai&ds", "artificial intelligence and data science")
    aliases: { type: [String], default: [] },
    // 'preferences' = faculty fill preference forms and subjects are allocated (the IT way);
    // 'direct' = the in-charge picks the faculty for each subject themselves, no forms
    // where replies to this department's mails go (its timetable in-charge / office); blank = the sender's own address
    replyTo: { type: String, trim: true, lowercase: true, default: '' },
    allocationMode: { type: String, enum: ['preferences', 'direct'], default: 'preferences' },
  },
  { timestamps: true }
);

export default mongoose.model('Department', schema);
