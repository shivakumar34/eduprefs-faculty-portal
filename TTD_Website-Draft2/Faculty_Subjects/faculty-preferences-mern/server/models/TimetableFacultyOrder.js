import mongoose from 'mongoose';

// The order faculty appear in individual timetables. One document for the whole department.
// No document = the default department order (services/facultyOrder.js).
const schema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

export default mongoose.model('TimetableFacultyOrder', schema);
