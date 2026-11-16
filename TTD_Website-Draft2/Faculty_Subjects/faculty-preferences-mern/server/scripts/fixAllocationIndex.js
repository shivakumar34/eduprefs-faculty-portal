// One-time migration: replace the old unique {subject, academicYear} index with
// {subject, teacher, academicYear}, so one subject can have several teachers (sections).
// Usage: npm run fix:allocation-index
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';

dotenv.config();

await mongoose.connect(process.env.MONGODB_URI);
const indexes = await Allocation.collection.indexes();
const old = indexes.find(
  (i) => i.unique && Object.keys(i.key).length === 2 && i.key.subject && i.key.academicYear
);
if (old) {
  await Allocation.collection.dropIndex(old.name);
  console.log(`Dropped old index ${old.name}`);
} else {
  console.log('Old index not present - nothing to drop');
}
await Allocation.syncIndexes();
console.log('Indexes now:', (await Allocation.collection.indexes()).map((i) => i.name).join(', '));
await mongoose.disconnect();
