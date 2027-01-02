import { currentDept, deptFilter } from '../services/dept.js';

// Mongoose plugin: keeps a model's documents inside the department of the request that reads or writes them.
//  - reads/updates/deletes get `dept` added to the filter (IT also matches documents that have no dept yet)
//  - new documents get the current department
//  - options({ allDepts: true }) on a query opts out (college-wide views, migrations)
const READ = ['find', 'findOne', 'countDocuments', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'replaceOne'];

export default function deptScope(schema) {
  schema.add({ dept: { type: String, trim: true, index: true } });
  for (const op of READ) {
    schema.pre(op, function scopeToDept() {
      if (this.getOptions().allDepts) return;
      const dept = currentDept();
      this.where({ dept: deptFilter(dept) });
      const upsert = this.getOptions().upsert;
      if (upsert && ['findOneAndUpdate', 'updateOne', 'updateMany'].includes(op)) {
        const u = this.getUpdate() || {};
        u.$setOnInsert = { ...(u.$setOnInsert || {}), dept };
        this.setUpdate(u);
      }
    });
  }
  schema.pre('validate', function setDept(next) {
    if (!this.dept) this.dept = currentDept();
    next();
  });
  schema.pre('insertMany', function setDeptMany(next, docs) {
    const dept = currentDept();
    for (const d of Array.isArray(docs) ? docs : [docs]) if (d && !d.dept) d.dept = dept;
    next();
  });
}
