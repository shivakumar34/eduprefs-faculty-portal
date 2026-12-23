import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't return password by default
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    role: {
      type: String,
      enum: ['admin', 'teacher', 'staff'], // staff = office staff / lab operator: not faculty, download-only access
      default: 'teacher',
    },
    // Areas of the portal this person may manage besides their own faculty work (see services/access.js).
    // Only an admin can change these.
    access: {
      type: [String],
      default: [],
    },
    // Lab operators: the lab rooms they may open and download (empty = all labs)
    labs: {
      type: [String],
      default: [],
    },
    // The person's own sender mailbox for Mail Timetables; the password is stored encrypted and never returned by queries
    mailSender: {
      type: { host: String, port: Number, user: String, from: String, passEnc: String },
      select: false,
    },
    // Free-text roles shown next to the name: "HOD", "Timetable Coordinator", "Incharge for CIE Marks" ...
    responsibilities: {
      type: [String],
      default: [],
    },
    department: {
      type: String,
      trim: true,
    },
    designation: {
      type: String,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    facultyId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      uppercase: true,
    },
    canEditPreferences: {
      type: Boolean,
      default: false,
    },
    isFirstLogin: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Method to compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Method to get public profile
userSchema.methods.toJSON = function () {
  const user = this.toObject();
  delete user.password;
  return user;
};

const User = mongoose.model('User', userSchema);

export default User;
