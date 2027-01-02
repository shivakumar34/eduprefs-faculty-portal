import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { DashboardLayout } from '../../components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Building2, Pencil, Plus, Check, X, Trash2 } from 'lucide-react';
import api from '../../utils/api';

// The departments the portal serves. Adding one here makes it appear in the sidebar switcher at once;
// its teachers, timetables and settings start empty and are kept apart from every other department.
const ModeSelect = ({ value, onChange }) => (
  <select className="w-full rounded-md border px-3 py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="preferences">Preference forms, then allocation (faculty choose, in-charge allocates)</option>
    <option value="direct">Direct (in-charge picks the faculty for each subject, no forms)</option>
  </select>
);

const AdminDepartmentsPage = () => {
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ code: '', name: '', aliases: '', allocationMode: 'preferences', replyTo: '' });
  const [editing, setEditing] = useState(null); // { code, name, aliases }
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/departments').then((r) => setList(r.data.data.departments)).catch(() => toast.error('Could not load departments'));
  useEffect(() => { load(); }, []);

  const done = (msg) => { toast.success(msg); setTimeout(() => window.location.reload(), 700); }; // the sidebar switcher re-reads the list
  const fail = (e) => toast.error(e.response?.data?.message || 'Something went wrong', { duration: 8000 });

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/departments', form);
      done(`${form.code.toUpperCase()} added`);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const remove = async (d) => {
    if (!window.confirm(`Delete ${d.code} - ${d.name}? This only works when it has no teachers, subjects or timetables.`)) return;
    setBusy(true);
    try {
      await api.delete(`/departments/${d.code}`);
      try { if (localStorage.getItem('dept') === d.code) localStorage.removeItem('dept'); } catch { /* ignore */ }
      done(`${d.code} deleted`);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/departments/${editing.code}`, { name: editing.name, aliases: editing.aliases, allocationMode: editing.allocationMode, replyTo: editing.replyTo });
      done('Saved');
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6" /> Departments</h1>
          <p className="text-sm text-muted-foreground">Add a department and it shows up in the Department box on the left. Each one keeps its own teachers, timetables and settings.</p>
        </div>

        <Card>
          <CardHeader><CardTitle>Departments</CardTitle><CardDescription>The short code is permanent (data is filed under it). The name and spellings can be changed.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {list.map((d) => (
              <div key={d.code} className="rounded-lg border p-3">
                {editing?.code === d.code ? (
                  <div className="space-y-2">
                    <div className="font-semibold">{d.code}</div>
                    <div><Label>Name</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
                    <div><Label>Other spellings (comma separated)</Label><Input value={editing.aliases} onChange={(e) => setEditing({ ...editing, aliases: e.target.value })} placeholder="ai&ds, ai and ds" /></div>
                    <div><Label>How subjects are allocated</Label><ModeSelect value={editing.allocationMode} onChange={(v) => setEditing({ ...editing, allocationMode: v })} /></div>
                    <div><Label>Reply address for this department's mails</Label><Input type="email" value={editing.replyTo} onChange={(e) => setEditing({ ...editing, replyTo: e.target.value })} placeholder="timetable.incharge@cbit.ac.in (blank = the sender's own address)" /></div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={save} disabled={busy}><Check className="h-4 w-4 mr-1" /> Save</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditing(null)}><X className="h-4 w-4 mr-1" /> Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{d.code} <span className="font-normal text-muted-foreground">- {d.name}</span></div>
                      <div className="text-xs text-muted-foreground">Spellings: {d.aliases.join(', ') || 'none'}</div>
                      <div className="text-xs text-muted-foreground">Allocation: {d.allocationMode === 'direct' ? 'in-charge assigns faculty directly' : 'preference forms and allocation'}</div>
                      <div className="text-xs text-muted-foreground">Mail replies go to: {d.replyTo || "the sender's own address"}</div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing({ code: d.code, name: d.name, aliases: d.aliases.join(', '), allocationMode: d.allocationMode || 'preferences', replyTo: d.replyTo || '' })}><Pencil className="h-4 w-4 mr-1" /> Edit</Button>
                      {d.code !== 'IT' && <Button size="sm" variant="outline" className="text-red-600" disabled={busy} onClick={() => remove(d)}><Trash2 className="h-4 w-4 mr-1" /> Delete</Button>}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Add a department</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={add} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div><Label>Short code</Label><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="CSE" maxLength={10} required /></div>
                <div className="sm:col-span-2"><Label>Full name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Computer Science and Engineering" required /></div>
              </div>
              <div><Label>Other spellings (optional, comma separated)</Label><Input value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} placeholder="cs, comp sci" /></div>
              <div><Label>How subjects are allocated</Label><ModeSelect value={form.allocationMode} onChange={(v) => setForm({ ...form, allocationMode: v })} /></div>
              <div><Label>Reply address for mails (optional)</Label><Input type="email" value={form.replyTo} onChange={(e) => setForm({ ...form, replyTo: e.target.value })} placeholder="timetable.incharge@cbit.ac.in" /></div>
              <Button type="submit" disabled={busy}><Plus className="h-4 w-4 mr-1" /> Add department</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default AdminDepartmentsPage;
