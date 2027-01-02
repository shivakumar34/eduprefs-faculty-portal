import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import api from '../utils/api';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { X } from 'lucide-react';

// Common courses: pick another department's subjects and copy them into this department. After the copy
// each department edits its own (name, credits, hours) without touching the other's.
export default function CopySubjectsDialog({ onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [from, setFrom] = useState('');
  const [list, setList] = useState([]);
  const [picked, setPicked] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.get('/departments').then((r) => setInfo(r.data.data)).catch(() => toast.error('Could not load departments')); }, []);
  const others = info ? info.departments.filter((d) => d.code !== info.current) : [];

  const choose = async (code) => {
    setFrom(code); setPicked({}); setList([]);
    if (!code) return;
    try { setList((await api.get(`/subjects/from/${code}`)).data.data); } catch (e) { toast.error(e.response?.data?.message || 'Could not load that department'); }
  };
  const ids = Object.keys(picked).filter((k) => picked[k]);
  const copyable = list.filter((s) => !s.exists);
  const copy = async () => {
    setBusy(true);
    try {
      const r = await api.post('/subjects/copy', { from, ids });
      toast.success(`Copied ${r.data.copied} subject(s)${r.data.skipped ? `, ${r.data.skipped} already here` : ''}`);
      onDone?.(); onClose();
    } catch (e) { toast.error(e.response?.data?.message || 'Copy failed'); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <Card className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <CardHeader className="sticky top-0 bg-white z-10 border-b flex flex-row items-start justify-between">
          <div>
            <CardTitle>Copy subjects from another department</CardTitle>
            <CardDescription>For courses both departments teach. You get your own copy to edit; subjects whose code is already here are greyed out.</CardDescription>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </CardHeader>
        <CardContent className="pt-4 space-y-3">
          <select className="w-full rounded-md border px-3 py-2 text-sm" value={from} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a department...</option>
            {others.map((d) => <option key={d.code} value={d.code}>{d.code} - {d.name}</option>)}
          </select>
          {from && (
            <>
              <div className="flex items-center justify-between text-sm">
                <span>{list.length} subjects, {copyable.length} can be copied</span>
                <button type="button" className="underline" onClick={() => setPicked(Object.fromEntries(copyable.map((s) => [s._id, true])))}>Select all</button>
              </div>
              <div className="divide-y rounded-md border max-h-80 overflow-y-auto">
                {list.map((s) => (
                  <label key={s._id} className={`flex items-center gap-3 px-3 py-2 text-sm ${s.exists ? 'opacity-50' : 'cursor-pointer'}`}>
                    <input type="checkbox" disabled={s.exists} checked={!!picked[s._id]} onChange={(e) => setPicked({ ...picked, [s._id]: e.target.checked })} />
                    <span className="font-mono text-xs w-24">{s.code}</span>
                    <span className="flex-1">{s.name}</span>
                    <span className="text-xs text-muted-foreground">{s.exists ? 'already here' : s.semesterNumber ? `Sem ${s.semesterNumber}` : ''}</span>
                  </label>
                ))}
                {!list.length && <div className="p-3 text-sm text-muted-foreground">No subjects in that department yet.</div>}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={onClose}>Cancel</Button>
                <Button onClick={copy} disabled={busy || !ids.length}>Copy {ids.length || ''} subject{ids.length === 1 ? '' : 's'}</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
