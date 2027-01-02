import mongoose from 'mongoose';
import deptScope from './deptScope.js';

// The order faculty appear in individual timetables. One document for the whole department.
// No document = the default department order (services/facultyOrder.js).
const schema = new mongoose.Schema(
  {
    key: { type: String, default: 'default' },
    ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

schema.plugin(deptScope);
schema.index({ dept: 1, key: 1 }, { unique: true });

export default mongoose.model('TimetableFacultyOrder', schema);
