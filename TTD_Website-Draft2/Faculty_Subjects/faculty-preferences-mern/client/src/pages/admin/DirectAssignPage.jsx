import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DashboardLayout } from '../../components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { X, UserPlus } from 'lucide-react';
import api from '../../utils/api';

// For departments that do not use preference forms: the in-charge picks the faculty of each subject directly.
// A subject with several faculty = several sections. Timetable and workload read these the same way as any allocation.
export default function DirectAssignPage() {
  const [subjects, setSubjects] = useState([]);
  const [allocs, setAllocs] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [pick, setPick] = useState({}); // subjectId -> teacherId being added
  const [sem, setSem] = useState('All');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [s, a, t] = await Promise.all([api.get('/subjects'), api.get('/allocations'), api.get('/allocations/teachers')]);
      setSubjects(s.data.data); setAllocs(a.data.data); setTeachers(t.data.data);
    } catch (e) { toast.error(e.response?.data?.message || 'Could not load'); }
  };
  useEffect(() => { load(); }, []);

  const bySubject = useMemo(() => {
    const m = {};
    for (const a of allocs) if (a.subject?._id) (m[a.subject._id] ||= []).push(a);
    return m;
  }, [allocs]);
  const sems = [...new Set(subjects.map((s) => s.semesterNumber).filter(Boolean))].sort((a, b) => a - b);
  const shown = subjects.filter((s) => (sem === 'All' || String(s.semesterNumber) === sem) && `${s.code} ${s.name}`.toLowerCase().includes(q.toLowerCase()));

  const add = async (subjectId) => {
    const teacherId = pick[subjectId];
    if (!teacherId) return;
    setBusy(true);
    try {
      await api.post('/allocations/allocate-manual', { subjectId, teacherId, published: true });
      setPick({ ...pick, [subjectId]: '' });
      await load();
    } catch (e) { toast.error(e.response?.data?.message || 'Could not assign'); } finally { setBusy(false); }
  };
  const remove = async (id) => {
    setBusy(true);
    try { await api.delete(`/allocations/${id}`); await load(); } catch (e) { toast.error(e.response?.data?.message || 'Could not remove'); } finally { setBusy(false); }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-5xl">
        <div>
          <h1 className="text-2xl font-bold">Assign Subjects</h1>
          <p className="text-sm text-muted-foreground">Pick the faculty for each subject. Add more than one faculty for a subject with several sections. It is visible to faculty and the timetable straight away.</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Subjects ({shown.length})</CardTitle>
            <CardDescription>{teachers.length ? `${teachers.length} faculty in this department` : 'Add this department\'s faculty on the Teachers page first.'}</CardDescription>
            <div className="flex gap-2 flex-wrap pt-2">
              <select className="rounded-md border px-2 py-1 text-sm" value={sem} onChange={(e) => setSem(e.target.value)}>
                <option value="All">All semesters</option>
                {sems.map((n) => <option key={n} value={String(n)}>Semester {n}</option>)}
              </select>
              <Input className="max-w-xs" placeholder="Search subject" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {shown.map((s) => (
              <div key={s._id} className="rounded-lg border p-3 space-y-2">
                <div className="flex items-baseline gap-2"><span className="font-mono text-xs">{s.code}</span><span className="font-medium">{s.name}</span>{s.semesterNumber && <span className="text-xs text-muted-foreground">Sem {s.semesterNumber}</span>}</div>
                <div className="flex flex-wrap gap-2">
                  {(bySubject[s._id] || []).map((a) => (
                    <span key={a._id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm">
                      {a.teacher?.fullName}
                      <button type="button" disabled={busy} aria-label="Remove" onClick={() => remove(a._id)}><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                  {!(bySubject[s._id] || []).length && <span className="text-xs text-muted-foreground">Not assigned yet</span>}
                </div>
                <div className="flex gap-2">
                  <select className="rounded-md border px-2 py-1 text-sm flex-1 max-w-xs" value={pick[s._id] || ''} onChange={(e) => setPick({ ...pick, [s._id]: e.target.value })}>
                    <option value="">Choose faculty...</option>
                    {teachers.filter((t) => !(bySubject[s._id] || []).some((a) => a.teacher?._id === t._id)).map((t) => <option key={t._id} value={t._id}>{t.fullName}</option>)}
                  </select>
                  <Button size="sm" disabled={busy || !pick[s._id]} onClick={() => add(s._id)}><UserPlus className="h-4 w-4 mr-1" /> Assign</Button>
                </div>
              </div>
            ))}
            {!shown.length && <p className="text-sm text-muted-foreground">No subjects here yet. Add them on the Subjects page (or copy common ones from another department).</p>}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
