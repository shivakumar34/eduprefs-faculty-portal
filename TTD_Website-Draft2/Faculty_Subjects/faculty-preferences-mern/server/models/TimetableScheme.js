import mongoose from 'mongoose';
import deptScope from './deptScope.js';

// A class's scheme (course list) uploaded by the admin. One document per class key ("IV", "M.Tech II" ...).
// No document = the built-in scheme of services/timetableScheme.js.
const course = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    abbr: { type: String, required: true, trim: true },
    type: { type: String, enum: ['core', 'pe', 'oe', 'lab', 'project'], required: true },
    group: { type: String, trim: true },
    hours: Number, // contact hours per week
    ltp: String,
    credits: String,
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    semKey: { type: String, required: true },
    program: { type: String, enum: ['BE', 'M.Tech'], default: 'BE' },
    regulation: { type: String, default: '' },
    groups: { type: mongoose.Schema.Types.Mixed, default: {} }, // { 'PE-I': 'Professional Elective – I (PE-I)' }
    courses: [course],
    source: { type: String, enum: ['pdf', 'excel', 'manual'], default: 'manual' },
    fileName: String,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false }
);

schema.plugin(deptScope);
schema.index({ dept: 1, semKey: 1 }, { unique: true });

export default mongoose.model('TimetableScheme', schema);
