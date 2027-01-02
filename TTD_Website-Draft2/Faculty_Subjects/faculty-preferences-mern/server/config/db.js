import mongoose from 'mongoose';
import { migrateDepartments } from '../services/deptMigration.js';

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);

    console.log(`MongoDB Connected: ${conn.connection.host}`);
    await migrateDepartments();
    await Promise.all(['TimetableSlot', 'TimetableChange', 'TimetableSettings', 'TimetableFacultyOrder', 'TimetableScheme'].map((n) => mongoose.models[n]).filter(Boolean).map((m) => m.createIndexes().catch((e) => console.log(`index ${m.modelName}: ${e.message}`))));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
