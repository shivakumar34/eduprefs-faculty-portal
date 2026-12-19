import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Mail, Send } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const yearOptions = (current) => {
  const start = Number(String(current).slice(0, 4)) || new Date().getFullYear();
  return [start - 3, start - 2, start - 1, start, start + 1, start + 2].map((y) => `${y}-${y + 1}`);
};
const DEFAULT_MESSAGE = `The timetable of the Department of IT is attached.

Please check your periods, classes and labs. If any period is wrong or missing, do not change it yourself; reply to this mail with the day and period and it will be corrected.

You can also see and download your timetable any time at https://eduprefs.vercel.app (Timetable menu).

Thanks and regards,
Timetable In-charge, Department of IT, CBIT`;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export default function MailTimetablesPage() {
  const [sel, setSel] = useState(() => load('tt-term', { academicYear: '', semType: '' }));
  const [status, setStatus] = useState(null);
  const [mode, setMode] = useState('own');
  const [sign, setSign] = useState(true);
  const [subject, setSubject] = useState(() => load('mail-subject', ''));
  const [message, setMessage] = useState(() => load('mail-message', DEFAULT_MESSAGE));
  const [rows, setRows] = useState(null);
  const [picked, setPicked] = useState({});
  const [result, setResult] = useState({}); // id -> 'sending' | 'sent' | error text
  const [busy, setBusy] = useState(false);
  const [testTo, setTestTo] = useState(() => load('user', {}).email || '');
  const stop = useRef(false);
  const [sender, setSender] = useState(() => { try { return localStorage.getItem('mail-sender') || ''; } catch { return ''; } });

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);
  useEffect(() => { api.get('/timetable/mail/status').then((r) => setStatus(r.data.data)).catch(() => setStatus({ configured: false })); }, []);
  useEffect(() => {
    if (!sel.academicYear || !sel.semType) return;
    setRows(null);
    api.get('/timetable/mail/recipients', { params: { ...sel, mode } }).then((r) => {
      setRows(r.data.data);
      setPicked(Object.fromEntries(r.data.data.filter((f) => f.email && f.hasPeriods).map((f) => [f.id, true])));
      setResult({});
    }).catch(() => setRows([]));
  }, [sel.academicYear, sel.semType, sel.firstYear, mode]);

  const change = (v) => { setSel(v); try { localStorage.setItem('tt-term', JSON.stringify(v)); } catch { /* ignore */ } };
  const saveText = () => { try { localStorage.setItem('mail-subject', JSON.stringify(subject)); localStorage.setItem('mail-message', JSON.stringify(message)); } catch { /* ignore */ } };

  const body = (extra) => ({ ...sel, firstYear: sel.firstYear === '1', mode, sign, subject, message, sender: sender || undefined, ...extra });
  const post = (extra) => api.post('/timetable/mail/send', body(extra)).then((r) => r.data.data);

  const sendTest = async () => {
    const f = rows?.find((r) => picked[r.id]) || rows?.find((r) => r.hasPeriods);
    if (!f) return toast.error('No faculty to take the sample from');
    if (!/^\S+@\S+\.\S+$/.test(testTo)) return toast.error('Type your email address for the test');
    setBusy(true); saveText();
    try {
      const d = await post({ facultyId: f.id, testTo });
      toast.success(`Test mail with ${d.files} PDF(s) (${f.fullName}'s pack) sent to ${d.to}`);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Test mail failed');
    } finally { setBusy(false); }
  };

  const sendAll = async () => {
    const list = rows.filter((r) => picked[r.id] && r.email);
    if (!list.length) return toast.error('Tick at least one faculty');
    if (!window.confirm(`Send the timetable mail to ${list.length} faculty now?`)) return;
    saveText(); stop.current = false; setBusy(true);
    let ok = 0;
    for (const f of list) {
      if (stop.current) break;
      setResult((r) => ({ ...r, [f.id]: 'sending' }));
      try {
        await post({ facultyId: f.id });
        ok += 1;
        setResult((r) => ({ ...r, [f.id]: 'sent' }));
      } catch (e) {
        setResult((r) => ({ ...r, [f.id]: e.response?.data?.message || 'failed' }));
      }
    }
    setBusy(false);
    toast.success(`${ok} of ${list.length} mails sent`);
  };

  const withMail = rows?.filter((r) => r.email) || [];
  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Mail timetables</h1>
          <select className={selectCls + ' w-36'} value={sel.academicYear} onChange={(e) => change({ ...sel, academicYear: e.target.value })}>
            {yearOptions(sel.academicYear).map((y) => <option key={y}>{y}</option>)}
          </select>
          <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => change({ ...sel, semType: e.target.value })}>
            <option value="Odd">Odd semester</option>
            <option value="Even">Even semester</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={sel.firstYear === '1'} onChange={(e) => change({ ...sel, firstYear: e.target.checked ? '1' : '' })} /> Include first year
          </label>
        </div>

        {status && !status.configured && (
          <Card className="border-amber-400">
            <CardContent className="pt-4 text-sm text-amber-800">
              Mail is not set up on the server yet. Add SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS (and optionally MAIL_FROM, or MAIL_SENDERS for several senders) in the server's environment settings on Render, then redeploy. Until then, sending is switched off.
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What to send</CardTitle>
            <CardDescription>{status?.configured ? `Mails go out from ${(status.senders || []).find((x) => x.id === sender)?.from || status.from}; replies go to the sender, or to you when the sender has no reply address.` : 'Choose the PDFs and write the mail.'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={mode === 'own'} onChange={() => setMode('own')} />
              <span><b>Each faculty gets their own pack</b>: their individual timetable, the timetable of every class they teach, mentor or are in-charge of, and of every lab they take.</span></label>
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={mode === 'combined'} onChange={() => setMode('combined')} />
              <span><b>Everyone gets the three combined PDFs</b>: all class timetables, all individual timetables, all lab timetables.</span></label>
            {(status?.senders || []).length > 1 && (
              <label className="flex items-center gap-2">Send as
                <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={sender || status.senders[0].id}
                  onChange={(e) => { setSender(e.target.value); try { localStorage.setItem('mail-sender', e.target.value); } catch { /* ignore */ } }}>
                  {status.senders.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.from})</option>)}
                </select>
              </label>
            )}
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} /> Include signatures</label>
            <div>
              <div className="mb-1 text-muted-foreground">Subject</div>
              <input className="h-9 w-full rounded-md border border-input bg-background px-2" placeholder={`Timetable ${sel.academicYear} ${sel.semType} semester - Dept. of IT`} value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>
            <div>
              <div className="mb-1 text-muted-foreground">Message (each mail starts with “Dear &lt;name&gt;,”)</div>
              <textarea className="w-full rounded-md border border-input bg-background p-2" rows={9} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input className="h-9 w-64 rounded-md border border-input bg-background px-2" placeholder="Your email for a test" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
              <Button size="sm" variant="outline" onClick={sendTest} disabled={busy || !status?.configured}><Mail className="w-4 h-4 mr-1" /> Send a test to me</Button>
              <span className="text-xs text-muted-foreground">The test uses the first ticked faculty’s pack, so you can see what they will get.</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Faculty ({withMail.length} with an email)</CardTitle>
            <CardDescription>Faculty without periods in this term are left unticked. Add missing emails in Teachers.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setPicked(Object.fromEntries(withMail.map((f) => [f.id, true])))}>Tick all</Button>
              <Button size="sm" variant="outline" onClick={() => setPicked({})}>Untick all</Button>
              <Button size="sm" onClick={sendAll} disabled={busy || !status?.configured}><Send className="w-4 h-4 mr-1" /> Send to ticked faculty</Button>
              {busy && <Button size="sm" variant="outline" onClick={() => { stop.current = true; }}>Stop after this one</Button>}
            </div>
            {!rows ? <p className="text-sm text-muted-foreground">Loading…</p> : (
              <table className="text-sm border w-full">
                <thead className="bg-muted"><tr><th className="border p-1.5 w-10"></th><th className="border p-1.5 text-left">Faculty</th><th className="border p-1.5 text-left">Email</th><th className="border p-1.5 text-left">PDFs</th><th className="border p-1.5 text-left">Status</th></tr></thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f.id} className={!f.email ? 'text-muted-foreground' : ''}>
                      <td className="border p-1.5 text-center"><input type="checkbox" disabled={!f.email} checked={!!picked[f.id]} onChange={(e) => setPicked({ ...picked, [f.id]: e.target.checked })} /></td>
                      <td className="border p-1.5">{f.fullName}</td>
                      <td className="border p-1.5">{f.email || 'no email'}</td>
                      <td className="border p-1.5">{f.files}</td>
                      <td className="border p-1.5">{result[f.id] === 'sent' ? <span className="text-green-700">Sent</span> : result[f.id] === 'sending' ? 'Sending…' : result[f.id] ? <span className="text-destructive">{result[f.id]}</span> : !f.hasPeriods ? 'No periods' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
