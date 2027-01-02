import mongoose from 'mongoose';

// A department the college portal serves. Added and renamed by the admin (Departments page); IT always exists.
const schema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    // lower-case spellings people type in a teacher's department field ("ai&ds", "artificial intelligence and data science")
    aliases: { type: [String], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('Department', schema);
