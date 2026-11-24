import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import api from '../utils/api';
import { getAcademicYear } from '../utils/academicYear';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { Input } from './ui/input';
import { X, Users, EyeOff } from 'lucide-react';

const isTeaching = (d = '') => /professor/i.test(d);

// Faculty-wise review of the allocation: who has which subjects, with a dropdown to add more
// and an x to remove. Works on the live allocation data (same as the manual allocation screen).
const FacultyAllocationReview = ({ form, teachers, allocations, onChanged }) => {
  const [allSubjects, setAllSubjects] = useState([]);
  const [query, setQuery] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const year = getAcademicYear();

  useEffect(() => {
    api.get('/subjects').then((r) => setAllSubjects(r.data.data || [])).catch(() => {});
  }, []);

  const formIds = useMemo(
    () => new Set((form.subjects || []).flatMap((g) => g.subjectIds.map((s) => String(s._id || s)))),
    [form]
  );

  const options = useMemo(() => {
    const groups = new Map();
    const add = (label, s) => {
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(s);
    };
    for (const s of allSubjects) {
      const inForm = formIds.has(String(s._id));
      add(inForm ? `${s.program} - Sem ${s.semesterNumber ?? '?'}` : 'Other subjects (not in form)', s);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => (a.startsWith('Other') ? 1 : 0) - (b.startsWith('Other') ? 1 : 0) || a.localeCompare(b, undefined, { numeric: true }))
      .map(([label, list]) => [label, list.sort((a, b) => a.code.localeCompare(b.code))]);
  }, [allSubjects, formIds]);

  const byTeacher = useMemo(() => {
    const m = new Map();
    for (const a of allocations) {
      if ((a.academicYear || year) !== year) continue;
      const tid = String(a.teacher?._id || a.teacher);
      if (!m.has(tid)) m.set(tid, []);
      m.get(tid).push(a);
    }
    return m;
  }, [allocations, year]);

  const faculty = useMemo(
    () =>
      teachers
        .filter((t) => isTeaching(t.designation))
        .filter((t) => (query ? `${t.fullName} ${t.facultyId || ''}`.toLowerCase().includes(query.toLowerCase()) : true))
        .filter((t) => (onlyEmpty ? !(byTeacher.get(String(t._id)) || []).length : true))
        .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '')),
    [teachers, query, onlyEmpty, byTeacher]
  );

  const add = async (teacherId, subjectId) => {
    if (!subjectId) return;
    setBusyId(teacherId);
    try {
      await api.post('/allocations/allocate-manual', { subjectId, teacherId, academicYear: year });
      toast.success('Subject added');
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add the subject');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (alloc) => {
    setBusyId(String(alloc.teacher?._id || alloc.teacher));
    try {
      await api.delete(`/allocations/${alloc._id}`);
      toast.success('Subject removed');
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove');
    } finally {
      setBusyId(null);
    }
  };

  const credits = (list) => list.reduce((n, a) => n + (Number(a.subject?.credits) || 0), 0);

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><Users className="w-5 h-5 text-indigo-600" /> Faculty-wise allocation (review and edit)</CardTitle>
        <CardDescription>Check each faculty member's subjects. Use the dropdown to add a subject, or the x to remove one. Changes save immediately and stay hidden from faculty until you publish.</CardDescription>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Input placeholder="Search faculty name or ID" value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-xs" />
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} /> Only faculty with no subjects
          </label>
          <span className="text-sm text-slate-500 sm:ml-auto self-center">{faculty.length} faculty</span>
        </div>
      </CardHeader>
      <CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr><th className="p-3 w-56">Faculty</th><th className="p-3">Allocated subjects</th><th className="p-3 w-16 text-right">Credits</th><th className="p-3 w-72">Add subject</th></tr>
          </thead>
          <tbody>
            {faculty.map((t) => {
              const list = byTeacher.get(String(t._id)) || [];
              const taken = new Set(list.map((a) => String(a.subject?._id || a.subject)));
              return (
                <tr key={t._id} className="border-t align-top">
                  <td className="p-3">
                    <div className="font-medium text-slate-800">{t.fullName}</div>
                    <div className="text-xs text-slate-500">{t.designation}{t.facultyId ? ` · ${t.facultyId}` : ''}</div>
                  </td>
                  <td className="p-3">
                    {list.length === 0 ? <span className="text-slate-400">No subjects</span> : (
                      <div className="flex flex-wrap gap-2">
                        {list.map((a) => (
                          <span key={a._id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs ${a.published === false ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-indigo-50 border-indigo-200 text-indigo-900'}`}
                            title={`${a.subject?.name} - ${a.subject?.program} Sem ${a.subject?.semesterNumber}${a.published === false ? ' (not published)' : ''}`}>
                            {a.published === false && <EyeOff className="w-3 h-3" />}
                            <b>{a.subject?.code}</b> {a.subject?.name}
                            <button type="button" disabled={busyId === String(t._id)} onClick={() => remove(a)} className="ml-1 rounded-full hover:bg-black/10 p-0.5" aria-label="Remove"><X className="w-3 h-3" /></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-right font-medium">{credits(list)}</td>
                  <td className="p-3">
                    <select
                      className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white"
                      value=""
                      disabled={busyId === String(t._id) || allSubjects.length === 0}
                      onChange={(e) => add(t._id, e.target.value)}
                    >
                      <option value="">+ Select subject...</option>
                      {options.map(([label, list2]) => (
                        <optgroup key={label} label={label}>
                          {list2.map((s) => (
                            <option key={s._id} value={s._id} disabled={taken.has(String(s._id))}>
                              {s.code} - {s.name}{taken.has(String(s._id)) ? ' (already)' : ''}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
            {faculty.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-slate-500">No faculty match.</td></tr>}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
};

export default FacultyAllocationReview;
