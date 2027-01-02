import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { BellRing, RefreshCw } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import api from '../utils/api';

const WORD = { added: 'New', removed: 'Removed', changed: 'Changed' };
const COLOR = { added: 'text-green-700', removed: 'text-destructive', changed: 'text-amber-700' };

// Faculty whose timetable was edited since the in-charge last told them. One click mails only those people.
export default function ChangeNotifyPanel({ sel, mailOpts, canSend, testTo }) {
  const [rows, setRows] = useState(null);
  const [picked, setPicked] = useState({});
  const [result, setResult] = useState({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);

  const load = useCallback(() => {
    if (!sel.academicYear || !sel.semType) return;
    api.get('/timetable/changes', { params: { academicYear: sel.academicYear, semType: sel.semType } })
      .then((r) => { setRows(r.data.data); setPicked(Object.fromEntries(r.data.data.filter((x) => x.email).map((x) => [x.id, true]))); setResult({}); })
      .catch(() => setRows([]));
  }, [sel.academicYear, sel.semType]);
  useEffect(load, [load]);

  const post = (f, extra) => api.post('/timetable/changes/notify', { academicYear: sel.academicYear, semType: sel.semType, facultyId: f.id, note, ...mailOpts, ...extra });

  const sendTest = async () => {
    const f = rows?.[0];
    if (!f) return;
    if (!/^\S+@\S+\.\S+$/.test(testTo || '')) return toast.error('Type your email address in the test box below first');
    setBusy(true);
    try { const d = (await post(f, { testTo })).data.data; toast.success(`Test mail (${f.fullName}'s changes) sent to ${d.to}`); }
    catch (e) { toast.error(e.response?.data?.message || 'Test mail failed', { duration: 20000 }); }
    finally { setBusy(false); }
  };

  const sendAll = async () => {
    const list = (rows || []).filter((r) => picked[r.id] && r.email);
    if (!list.length) return toast.error('Tick at least one faculty');
    if (!window.confirm(`Tell ${list.length} faculty that their timetable changed?`)) return;
    stop.current = false; setBusy(true);
    let ok = 0;
    for (const f of list) {
      if (stop.current) break;
      setResult((r) => ({ ...r, [f.id]: 'sending' }));
      try { await post(f); ok += 1; setResult((r) => ({ ...r, [f.id]: 'sent' })); }
      catch (e) {
        const msg = e.response?.data?.message || 'failed';
        setResult((r) => ({ ...r, [f.id]: msg }));
        if (e.response?.status === 502) { toast.error(msg, { duration: 20000 }); break; } // the mail server itself is the problem: it would fail for everyone
      }
    }
    setBusy(false);
    if (ok === list.length) toast.success(`${ok} of ${list.length} faculty informed`);
    else if (ok) toast.message(`${ok} of ${list.length} faculty informed`);
  };

  const clearAll = async () => {
    if (!window.confirm('Mark all these changes as already told, without sending any mail?')) return;
    await api.post('/timetable/changes/dismiss', { academicYear: sel.academicYear, semType: sel.semType });
    load();
  };

  const n = rows?.length || 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><BellRing className="w-5 h-5" /> Timetable changes{n ? <span className="text-sm rounded-full bg-amber-100 text-amber-800 px-2">{n} faculty</span> : null}</CardTitle>
        <CardDescription>Every edit in the timetable is noted against the faculty it touches. Send them a short mail asking them to check their timetable in eSutra. Only the affected faculty get a mail.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!rows ? <p className="text-sm text-muted-foreground">Loading…</p> : !n ? <p className="text-sm text-muted-foreground">No new changes. Faculty are up to date.</p> : (
          <>
            <textarea className="w-full rounded-md border border-input bg-background p-2 text-sm" rows={2} placeholder="Optional note added to every mail (e.g. reason for the change)" value={note} onChange={(e) => setNote(e.target.value)} />
            <table className="text-sm border w-full">
              <thead className="bg-muted"><tr><th className="border p-1.5 w-10"></th><th className="border p-1.5 text-left">Faculty</th><th className="border p-1.5 text-left">What changed</th><th className="border p-1.5 text-left">Status</th></tr></thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id} className={!f.email ? 'text-muted-foreground' : ''}>
                    <td className="border p-1.5 text-center align-top"><input type="checkbox" disabled={!f.email} checked={!!picked[f.id]} onChange={(e) => setPicked({ ...picked, [f.id]: e.target.checked })} /></td>
                    <td className="border p-1.5 align-top">{f.fullName}{!f.email && <div className="text-xs">no email</div>}</td>
                    <td className="border p-1.5">
                      {f.entries.map((e, i) => (
                        <div key={i}><span className={`font-medium ${COLOR[e.action]}`}>{WORD[e.action]}</span> {e.action === 'changed' ? `${e.before} → ${e.after}` : e.action === 'added' ? e.after : e.before}</div>
                      ))}
                    </td>
                    <td className="border p-1.5 align-top">{result[f.id] === 'sent' ? <span className="text-green-700">Informed</span> : result[f.id] === 'sending' ? 'Sending…' : result[f.id] ? <span className="text-destructive">{result[f.id]}</span> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={sendAll} disabled={busy || !n || !canSend}><BellRing className="w-4 h-4 mr-1" /> Notify ticked faculty</Button>
          <Button size="sm" variant="outline" onClick={sendTest} disabled={busy || !n || !canSend}>Send a test to me</Button>
          <Button size="sm" variant="outline" onClick={load} disabled={busy}><RefreshCw className="w-4 h-4 mr-1" /> Refresh</Button>
          {n > 0 && <Button size="sm" variant="ghost" onClick={clearAll} disabled={busy}>Mark all as told (no mail)</Button>}
          {busy && <Button size="sm" variant="outline" onClick={() => { stop.current = true; }}>Stop after this one</Button>}
        </div>
        {!canSend && <p className="text-xs text-muted-foreground">Choose a sender mailbox in the card below first.</p>}
      </CardContent>
    </Card>
  );
}
