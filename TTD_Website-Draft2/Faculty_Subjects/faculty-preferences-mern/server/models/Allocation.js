import mongoose from 'mongoose';
import { getAcademicYear } from '../utils/academicYear.js';

const allocationSchema = new mongoose.Schema(
  {
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    allocatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    academicYear: {
      type: String,
      default: () => getAcademicYear(),
    },
  },
  {
    timestamps: true,
  }
);

// A subject can have several teachers (sections), but the same teacher only once per
// subject per academic year. NOTE: databases created before this change still have the
// old unique {subject, academicYear} index - run `npm run fix:allocation-index` once.
allocationSchema.index({ subject: 1, teacher: 1, academicYear: 1 }, { unique: true });

const Allocation = mongoose.model('Allocation', allocationSchema);

export default Allocation;
