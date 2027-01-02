import mongoose from 'mongoose';
import deptScope from './deptScope.js';

const subjectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Subject code is required'],
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    // Short name shown in timetables (DBMS, DAA). Empty = taken from earlier timetables or built from the name.
    shortName: { type: String, trim: true, default: '' },
    credits: {
      type: Number,
      default: 3,
      min: [1, 'Credits must be at least 1'],
      max: [10, 'Credits cannot exceed 10'],
    },
    semester: {
      type: String,
      trim: true,
    },
    semesterNumber: {
      type: Number,
      enum: [1, 2, 3, 4, 5, 6, 7, 8],
      required: false,
    },
    program: {
      type: String,
      enum: ['B.E/B.Tech', 'M.Tech'],
      required: [true, 'Program is required'],
    },
    professionalElective: {
      type: Boolean,
      default: false,
      index: true,
    },
    peGroupName: {
      type: String,
      trim: true,
      default: '',
    },
    // Other departments this course is taught to (e.g. EEE, Biotechnology). Empty = IT only.
    offeredTo: {
      type: [{ type: String, trim: true }],
      default: [],
    },
    // Weekly contact hours per section, used for the workload column of the allocation sheet.
    theoryHours: { type: Number, default: 0, min: 0, max: 40 },
    labHours: { type: Number, default: 0, min: 0, max: 40 },
    projectWork: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

subjectSchema.plugin(deptScope);
// a code is unique inside a department (two departments may both have a course called CS101)
subjectSchema.index({ dept: 1, code: 1 }, { unique: true });

const Subject = mongoose.model('Subject', subjectSchema);

export default Subject;
