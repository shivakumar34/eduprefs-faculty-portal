import mongoose from 'mongoose';

// One-time, safe to repeat. Makes the timetable collections ready for several departments:
//  1. documents with no dept become IT's (the original department)
//  2. the old unique indexes that did not know about departments are dropped, so a second department can have its own
//     settings / faculty order / schemes. The new (dept-aware) indexes are created by the models.
const LEGACY = [
  ['timetableslots', null],
  ['timetablechanges', null],
  ['timetablesettings', 'academicYear_1_semType_1'],
  ['timetablefacultyorders', 'key_1'],
  ['timetableschemes', 'semKey_1'],
  ['subjects', 'code_1'],
  ['allocations', null],
  ['preferences', null],
  ['preferenceforms', null],
];

export const migrateDepartments = async (log = console.log) => {
  const db = mongoose.connection.db;
  for (const [name, legacyIndex] of LEGACY) {
    try {
      const col = db.collection(name);
      const r = await col.updateMany({ dept: { $exists: false } }, { $set: { dept: 'IT' } });
      if (r.modifiedCount) log(`dept migration: ${name}: ${r.modifiedCount} documents marked IT`);
      if (legacyIndex) {
        const has = (await col.indexes()).some((i) => i.name === legacyIndex);
        if (has) { await col.dropIndex(legacyIndex); log(`dept migration: ${name}: dropped index ${legacyIndex}`); }
      }
    } catch (e) {
      if (e.codeName !== 'NamespaceNotFound') log(`dept migration: ${name}: ${e.message}`);
    }
  }
};
