// Creates (or promotes) the admin account.
// Usage: ADMIN_EMAIL=you@college.ac.in ADMIN_PASSWORD='strong-password' npm run create:admin
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';

dotenv.config();

const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars).');
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URI);
let user = await User.findOne({ email });
if (user) {
  user.role = 'admin';
  user.password = password;
  await user.save();
  console.log(`Updated existing user ${email} -> admin`);
} else {
  await User.create({ email, password, fullName: 'ADMIN', role: 'admin', isFirstLogin: false });
  console.log(`Created admin ${email}`);
}
await mongoose.disconnect();
