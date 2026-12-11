import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { KeyRound, Pencil, Trash2, UserPlus } from 'lucide-react';
import api from '../utils/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

// Office accounts (steno, lab operator, or both): not faculty, download-only. Created and changed by the admin.
const KINDS = [
  { id: 'office', label: 'Steno (Admin Executive)', designation: 'Steno (Admin Executive)', access: ['timetableView', 'allocationsView'], hint: 'Downloads every timetable and the subject allocation sheets', needsLabs: false },
  { id: 'both', label: 'Steno + Lab operator', designation: 'Steno + Lab Operator', access: ['timetableView', 'allocationsView'], hint: 'Downloads every class, individual and lab timetable (all labs) and the subject allocation sheets', needsLabs: false },
  { id: 'operator', label: 'Lab operator', designation: 'Lab Operator', access: ['timetableView'], hint: 'Downloads the timetables of the labs assigned below only', needsLabs: true },
  { id: 'programmer', label: 'Programmer', designation: 'Programmer', access: ['timetableView'], hint: 'Downloads the timetables of the labs assigned below only', needsLabs: true },
];
const kindOf = (u) => (u.designation === 'Steno + Lab Operator' ? 'both' : u.designation === 'Programmer' ? 'programmer' : (u.access || []).includes('allocationsView') ? 'office' : 'operator');
const blank = { fullName: '', email: '', phone: '', facultyId: '', kind: 'office', labs: [] };

export default function StaffAccountsCard({ canManage }) {
  const [list, setList] = useState([]);
  const [labRooms, setLabRooms] = useState([]);
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null); // account being edited: { _id, fullName, email, phone, kind, labs }

  const load = () => api.get('/users').then((r) => setList((r.data.data || []).filter((u) => u.role === 'staff'))).catch(() => {});
  useEffect(() => {
    load();
    api.get('/timetable/meta').then((r) => setLabRooms(r.data.data?.labRooms || [])).catch(() => {});
  }, []);

  const toggleLab = (labs, r) => (labs.includes(r) ? labs.filter((x) => x !== r) : [...labs, r]);

  const create = async () => {
    if (!form.fullName.trim() || !form.email.trim()) return toast.error('Name and email are required');
    if (KINDS.find((k) => k.id === form.kind).needsLabs && !form.labs.length) return toast.error('Pick at least one lab for a lab operator');
    setBusy(true);
    try {
      const kind = KINDS.find((k) => k.id === form.kind);
      await api.post('/users/create-staff', {
        fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone, facultyId: form.facultyId.trim(),
        designation: kind.designation,
        access: kind.access, labs: kind.needsLabs ? form.labs : [],
      });
      toast.success('Account created. The first password is the default password; they change it on first login.');
      setForm(blank);
      setOpen(false);
      load();
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not create the account');
    } finally {
      setBusy(false);
    }
  };

  const saveLabs = async (u, labs) => {
    try {
      await api.put(`/users/${u._id}`, { labs });
      setList((p) => p.map((x) => (x._id === u._id ? { ...x, labs } : x)));
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not save');
    }
  };

  const startEdit = (u) => setEdit({
    _id: u._id, fullName: u.fullName || '', email: u.email || '', phone: u.phone || '', facultyId: u.facultyId || '',
    kind: kindOf(u),
    labs: u.labs || [],
  });

  const saveEdit = async () => {
    if (!edit.fullName.trim() || !edit.email.trim()) return toast.error('Name and email are required');
    if (KINDS.find((k) => k.id === edit.kind).needsLabs && !edit.labs.length) return toast.error('Pick at least one lab for a lab operator');
    setBusy(true);
    try {
      const kind = KINDS.find((k) => k.id === edit.kind);
      const res = await api.put(`/users/${edit._id}`, {
        fullName: edit.fullName.trim(), email: edit.email.trim(), phone: edit.phone, facultyId: edit.facultyId.trim(),
        designation: kind.designation,
        access: kind.access, labs: kind.needsLabs ? edit.labs : [],
      });
      setList((p) => p.map((x) => (x._id === edit._id ? { ...x, ...res.data.data } : x)));
      toast.success('Account updated');
      setEdit(null);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not update (is the email already used?)');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (u) => {
    if (!window.confirm(`Reset the password of ${u.fullName} to the default password?`)) return;
    try {
      await api.post(`/users/${u._id}/reset-password`);
      toast.success('Password reset to the default password');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not reset');
    }
  };

  const remove = async (u) => {
    if (!window.confirm(`Delete the account of ${u.fullName}? This cannot be undone.`)) return;
    try {
      await api.delete(`/users/${u._id}`);
      setList((p) => p.filter((x) => x._id !== u._id));
      toast.success('Account deleted');
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not delete');
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Office staff and lab operators</CardTitle>
            <CardDescription>Download-only accounts for non-teaching staff (steno, lab operator, programmer). They are not faculty, never appear in faculty lists and cannot change anything. They sign in with their email or their ID.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setOpen((v) => !v)}>
              <UserPlus className="w-4 h-4 mr-1" /> Add account
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {open && canManage && (
          <div className="border rounded-md p-3 space-y-3">
            <div className="flex flex-wrap gap-2">
              {KINDS.map((k) => (
                <Button key={k.id} size="sm" variant={form.kind === k.id ? 'default' : 'outline'} onClick={() => setForm({ ...form, kind: k.id })}>{k.label}</Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{KINDS.find((k) => k.id === form.kind).hint}</p>
            <div className="grid md:grid-cols-4 gap-3">
              <div><Label>Name</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div><Label>Email (login)</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><Label>Faculty / Employee ID</Label><Input value={form.facultyId} placeholder="optional" onChange={(e) => setForm({ ...form, facultyId: e.target.value })} /></div>
            </div>
            {KINDS.find((k) => k.id === form.kind).needsLabs && (
              <div>
                <Label>Labs this person may download</Label>
                <div className="flex flex-wrap gap-3 mt-1">
                  {labRooms.map((r) => (
                    <label key={r} className="flex items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={form.labs.includes(r)} onChange={() => setForm({ ...form, labs: toggleLab(form.labs, r) })} /> {r}
                    </label>
                  ))}
                </div>
              </div>
            )}
            <Button size="sm" disabled={busy} onClick={create}>{busy ? 'Creating...' : 'Create account'}</Button>
          </div>
        )}
        {!list.length && <p className="text-sm text-muted-foreground">No office accounts yet.</p>}
        {list.map((u) => (
          <div key={u._id} className="border rounded-md p-3 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="font-medium text-sm">{u.fullName} <span className="text-muted-foreground font-normal">· {u.designation || 'Office staff'}{u.facultyId ? ` · ID ${u.facultyId}` : ''} · {u.email}</span></p>
                <p className="text-xs text-muted-foreground">
                  {u.designation === 'Steno + Lab Operator' ? "Steno and lab operator: all timetables (every lab and class) + subject allocation downloads" : (u.access || []).includes("allocationsView") ? "Timetables + subject allocation downloads" : (u.labs || []).length ? "Lab timetables of the assigned labs" : "Timetable downloads (all labs and classes)"}
                </p>
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => startEdit(u)}><Pencil className="w-4 h-4 mr-1" /> Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => reset(u)}><KeyRound className="w-4 h-4 mr-1" /> Reset password</Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(u)}><Trash2 className="w-4 h-4 mr-1" /> Delete</Button>
                </div>
              )}
            </div>
            {edit?._id === u._id && (
              <div className="border rounded-md p-3 space-y-3 bg-muted/30">
                <div className="flex flex-wrap gap-2">
                  {KINDS.map((k) => (
                    <Button key={k.id} size="sm" variant={edit.kind === k.id ? 'default' : 'outline'} onClick={() => setEdit({ ...edit, kind: k.id })}>{k.label}</Button>
                  ))}
                </div>
                <div className="grid md:grid-cols-4 gap-3">
                  <div><Label>Name</Label><Input value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} /></div>
                  <div><Label>Email (login)</Label><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
                  <div><Label>Phone</Label><Input value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
                  <div><Label>Faculty / Employee ID</Label><Input value={edit.facultyId} placeholder="optional" onChange={(e) => setEdit({ ...edit, facultyId: e.target.value })} /></div>
                </div>
                {KINDS.find((k) => k.id === edit.kind).needsLabs && (
                  <div>
                    <Label>Labs this person may download</Label>
                    <div className="flex flex-wrap gap-3 mt-1">
                      {labRooms.map((r) => (
                        <label key={r} className="flex items-center gap-1.5 text-sm">
                          <input type="checkbox" checked={edit.labs.includes(r)} onChange={() => setEdit({ ...edit, labs: toggleLab(edit.labs, r) })} /> {r}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={saveEdit}>{busy ? 'Saving...' : 'Save'}</Button>
                  <Button size="sm" variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
                </div>
              </div>
            )}
            {(u.labs || []).length > 0 && canManage && edit?._id !== u._id && (
              <div className="flex flex-wrap gap-3">
                {labRooms.map((r) => (
                  <label key={r} className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={(u.labs || []).includes(r)} onChange={() => { const next = toggleLab(u.labs, r); if (next.length) saveLabs(u, next); else toast.error('A lab operator needs at least one lab'); }} /> {r}
                  </label>
                ))}
              </div>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
