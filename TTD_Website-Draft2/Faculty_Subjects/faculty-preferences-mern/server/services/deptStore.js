import Department from '../models/Department.js';
import { BUILT_IN_DEPARTMENTS, setDepartments } from './dept.js';

// Loads the departments from the database into the running server. The first time (empty collection) it
// saves the built-in ones (IT, AIDS, EEE) so the admin can see and edit them.
export const loadDepartments = async () => {
  let rows = await Department.find().sort({ createdAt: 1 }).lean();
  if (!rows.length) {
    await Department.insertMany(BUILT_IN_DEPARTMENTS);
    rows = await Department.find().sort({ createdAt: 1 }).lean();
  }
  setDepartments(rows);
  return rows;
};
