import mongoose from 'mongoose';
import { migrateDepartments } from '../services/deptMigration.js';
import { loadDepartments } from '../services/deptStore.js';

// Opt-in (SEED_ADMIN=true): creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD on an empty
// (test) database. It only creates; an existing account is never changed.
const seedAdminIfAsked = async () => {
  if (process.env.SEED_ADMIN !== 'true') return;
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    console.log('SEED_ADMIN: set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars)');
    return;
  }
  const { default: User } = await import('../models/User.js');
  if (await User.findOne({ email })) return console.log('SEED_ADMIN: admin already exists');
  await User.create({ email, password, fullName: 'ADMIN', role: 'admin', isFirstLogin: false });
  console.log('SEED_ADMIN: created admin');
};

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);

    console.log(`MongoDB Connected: ${conn.connection.host}`);
    await loadDepartments().catch((e) => console.log(`departments: ${e.message}`));
    await migrateDepartments();
    await seedAdminIfAsked();
    await Promise.all(['TimetableSlot', 'TimetableChange', 'TimetableSettings', 'TimetableFacultyOrder', 'TimetableScheme', 'Subject', 'Allocation', 'Preference', 'PreferenceForm'].map((n) => mongoose.models[n]).filter(Boolean).map((m) => m.createIndexes().catch((e) => console.log(`index ${m.modelName}: ${e.message}`))));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
