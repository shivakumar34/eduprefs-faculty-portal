import mongoose from 'mongoose';
import deptScope from './deptScope.js';

const preferenceSchema = new mongoose.Schema(
  {
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    preferences: [
      {
        subject: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Subject',
          required: true,
        },
        program: {
          type: String,
          enum: ['B.E/B.Tech', 'M.Tech', 'Professional Elective', 'Project Work'],
          required: true,
        },
        semester: {
          type: String,
          trim: true,
        },
        peGroupName: {
          type: String,
          trim: true,
          default: '',
        },
        rank: {
          type: Number,
          required: true,
          min: 1,
          max: 10,
        },
      },
    ],
    submittedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

preferenceSchema.plugin(deptScope);

const Preference = mongoose.model('Preference', preferenceSchema);

export default Preference;
