import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Mail, Send } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import ChangeNotifyPanel from '../components/ChangeNotifyPanel';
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
  // which mailbox sends: a server sender (its id), 'me' = my remembered mailbox, 'typed' = typed below for this send only
  const [sender, setSender] = useState(() => { try { return localStorage.getItem('mail-sender') || ''; } catch { return ''; } });
  const [box, setBox] = useState({ provider: 'gmail', host: 'smtp.gmail.com', port: 587, user: '', pass: '' });
  const [remember, setRemember] = useState(false);
  const PROVIDERS = { gmail: ['Gmail / Google Workspace', 'smtp.gmail.com'], microsoft: ['Microsoft 365 / Outlook', 'smtp.office365.com'], other: ['Other', ''] };
  const pickProvider = (provider) => setBox((b) => ({ ...b, provider, host: PROVIDERS[provider][1] || b.host }));

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);
  useEffect(() => { api.get('/timetable/mail/status').then((r) => { setStatus(r.data.data); setSender((cur) => cur || (r.data.data.senders?.[0] ? '' : r.data.data.mine ? 'me' : 'typed')); }).catch(() => setStatus({ configured: false })); }, []);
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

  const body = (extra) => ({ ...sel, firstYear: sel.firstYear === '1', mode, sign, subject, message, sender: sender === 'typed' ? undefined : sender || undefined, custom: sender === 'typed' ? { host: box.host, port: box.port, user: box.user, pass: box.pass } : undefined, ...extra });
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
      toast.error(e.response?.data?.message || 'Test mail failed', { duration: 20000 });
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
        const msg = e.response?.data?.message || 'failed';
        setResult((r) => ({ ...r, [f.id]: msg }));
        if (e.response?.status === 502) { toast.error(msg, { duration: 20000 }); break; } // the mail server itself is the problem: it would fail for everyone
      }
    }
    setBusy(false);
    if (ok === list.length) toast.success(`${ok} of ${list.length} mails sent`);
    else if (ok) toast.message(`${ok} of ${list.length} mails sent`);
  };

  const choice = sender || (status?.senders?.length ? status.senders[0].id : status?.mine ? 'me' : 'typed');
  const typedOk = /^\S+@\S+\.\S+$/.test(box.user) && box.pass && box.host;
  const canSend = choice === 'typed' ? !!typedOk : choice === 'me' ? !!status?.mine : !!status?.configured;
  const saveMine = async () => {
    try {
      await api.put('/timetable/mail/my-sender', { host: box.host, port: box.port, user: box.user, pass: box.pass });
      const r = await api.get('/timetable/mail/status'); setStatus(r.data.data); setSender('me'); setBox((b) => ({ ...b, pass: '' }));
      try { localStorage.setItem('mail-sender', 'me'); } catch { /* ignore */ }
      toast.success('Mailbox saved for you (password stored encrypted)');
    } catch (e) { toast.error(e.response?.data?.message || 'Could not save'); }
  };
  const forgetMine = async () => { await api.delete('/timetable/mail/my-sender'); const r = await api.get('/timetable/mail/status'); setStatus(r.data.data); setSender(r.data.data.senders?.[0] ? '' : 'typed'); toast.success('Saved mailbox removed'); };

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

        <ChangeNotifyPanel sel={sel} canSend={canSend} testTo={testTo}
          mailOpts={{ sender: sender === 'typed' ? undefined : sender || undefined, custom: sender === 'typed' ? { host: box.host, port: box.port, user: box.user, pass: box.pass } : undefined }} />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What to send</CardTitle>
            <CardDescription>Choose the PDFs, the sender and write the mail. Replies go to the sender mailbox, or to you when it has no reply address.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={mode === 'own'} onChange={() => setMode('own')} />
              <span><b>Each faculty gets their own pack</b>: their individual timetable, the timetable of every class they teach, mentor or are in-charge of, and of every lab they take.</span></label>
            <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={mode === 'combined'} onChange={() => setMode('combined')} />
              <span><b>Everyone gets the three combined PDFs</b>: all class timetables, all individual timetables, all lab timetables.</span></label>
            <div className="rounded-md border p-3 space-y-2">
              <label className="flex flex-wrap items-center gap-2 font-medium">Send from
                <select className="h-9 rounded-md border border-input bg-background px-2 text-sm font-normal" value={choice}
                  onChange={(e) => { setSender(e.target.value); try { localStorage.setItem('mail-sender', e.target.value); } catch { /* ignore */ } }}>
                  {(status?.senders || []).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.from})</option>)}
                  {status?.mine && <option value="me">My saved mailbox ({status.mine.user})</option>}
                  <option value="typed">Type a mailbox now</option>
                </select>
              </label>
              {choice === 'typed' && (
                <div className="grid sm:grid-cols-2 gap-2">
                  <label className="text-xs">Mail provider
                    <select className={selectCls + ' w-full'} value={box.provider} onChange={(e) => pickProvider(e.target.value)}>
                      {Object.entries(PROVIDERS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
                    </select>
                  </label>
                  <label className="text-xs">Your mail address
                    <Input value={box.user} onChange={(e) => setBox({ ...box, user: e.target.value })} placeholder="you@cbit.ac.in" autoComplete="off" />
                  </label>
                  <label className="text-xs">App password
                    <Input type="password" value={box.pass} onChange={(e) => setBox({ ...box, pass: e.target.value })} placeholder="16-character app password" autoComplete="new-password" />
                  </label>
                  {box.provider === 'other' && (
                    <label className="text-xs">Mail server and port
                      <span className="flex gap-1"><Input value={box.host} onChange={(e) => setBox({ ...box, host: e.target.value })} placeholder="smtp.example.com" /><Input className="w-20" value={box.port} onChange={(e) => setBox({ ...box, port: e.target.value })} /></span>
                    </label>
                  )}
                  <div className="sm:col-span-2 text-xs text-muted-foreground">
                    Used only for this send and not kept, unless you press Save below. Use an <b>app password</b>, not your normal mail password.
                    {status?.canRemember ? (
                      <span className="block mt-1"><Button size="sm" variant="outline" onClick={saveMine} disabled={!typedOk}>Save this mailbox for me (encrypted)</Button></span>
                    ) : <span className="block mt-1">Saving a mailbox needs MAIL_SECRET_KEY set on the server; until then type it for each send.</span>}
                  </div>
                </div>
              )}
              {choice === 'me' && status?.mine && <p className="text-xs text-muted-foreground">Sending from {status.mine.user}. <button className="underline" onClick={forgetMine}>Remove the saved mailbox</button></p>}
            </div>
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
              <Button size="sm" variant="outline" onClick={sendTest} disabled={busy || !canSend}><Mail className="w-4 h-4 mr-1" /> Send a test to me</Button>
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
              <Button size="sm" onClick={sendAll} disabled={busy || !canSend}><Send className="w-4 h-4 mr-1" /> Send to ticked faculty</Button>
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
