import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, BellRing, BookMarked, CalendarDays, ChevronDown, Clock, Download, UserCheck, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { FreeFacultyDialog } from './FreeFacultyDialog';
import api from '../utils/api';

const WORD = { added: 'New', removed: 'Removed', changed: 'Changed' };
const KIND = { lab: 'Lab', project: 'Project', mentoring: 'Mentoring' };

function MyDay({ d }) {
  const t = d.today;
  const max = Math.max(1, ...d.load);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg"><CalendarDays className="w-5 h-5 text-accent" /> My day today{t ? ` (${t.name})` : ''}</CardTitle>
        <CardDescription>{d.academicYear} {d.semType} semester</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {d.recentChanges?.length > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
            <div className="font-medium text-amber-900 mb-1">Your timetable changed recently</div>
            {d.recentChanges.map((c, i) => (
              <div key={i}><span className="font-medium">{WORD[c.action]}</span> {c.action === 'changed' ? `${c.before} → ${c.after}` : c.action === 'added' ? c.after : c.before}</div>
            ))}
          </div>
        )}
        {!t ? <p className="text-sm text-muted-foreground">Sunday: no classes.</p> : !t.blocks.length ? <p className="text-sm text-muted-foreground">No periods for you today.</p> : (
          <div className="space-y-2">
            {t.blocks.map((b) => {
              const live = t.current != null && t.current >= b.from && t.current <= b.to;
              const next = !live && t.next != null && t.next >= b.from && t.next <= b.to;
              return (
                <div key={b.blockId + b.from} className={`flex items-center gap-3 rounded-md border p-2.5 text-sm ${live ? 'border-green-500 bg-green-50' : next ? 'border-primary/40 bg-primary/5' : ''}`}>
                  <Clock className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="w-28 shrink-0 font-medium">{b.time}</div>
                  <div className="flex-1">
                    <span className="font-semibold">{b.title}</span>
                    {KIND[b.kind] && <span className="ml-1 text-xs text-muted-foreground">({KIND[b.kind]})</span>}
                    <div className="text-xs text-muted-foreground">{[b.cls, b.room && `Room ${b.room}`].filter(Boolean).join(' · ')}</div>
                  </div>
                  {live && <span className="text-xs font-semibold text-green-700">Now</span>}
                  {next && <span className="text-xs font-semibold text-primary">Next</span>}
                </div>
              );
            })}
          </div>
        )}
        <div>
          <div className="text-xs text-muted-foreground mb-1">This week: {d.totalPeriods} periods</div>
          <div className="flex items-end gap-1.5 h-14">
            {d.days.map((name, i) => (
              <div key={name} className="flex-1 flex flex-col items-center justify-end h-full">
                <div className={`w-full rounded-t ${t && t.day === i ? 'bg-primary' : 'bg-primary/30'}`} style={{ height: `${(d.load[i] / max) * 100}%`, minHeight: d.load[i] ? 4 : 0 }} title={`${name}: ${d.load[i]} periods`} />
                <div className="text-[10px] text-muted-foreground mt-0.5">{name.slice(0, 3)} {d.load[i]}</div>
              </div>
            ))}
          </div>
        </div>
        <Button asChild variant="outline" size="sm"><Link to="/timetable"><Download className="w-4 h-4 mr-1" /> Open or download my timetable</Link></Button>
      </CardContent>
    </Card>
  );
}

// One-line toggle that opens a list, so the card stays short
function Fold({ title, children, ok, okText }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border rounded-md">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium">
        <span>{title}</span><ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-3 pb-3">{ok ? <p className="text-sm text-green-700">{okText}</p> : children}</div>}
    </div>
  );
}

function Attention({ d }) {
  const a = d.attention;
  const [open, setOpen] = useState(null);
  const free = a.freeToday?.length ? a.freeToday : null;
  const items = [
    a.pendingEdits > 0 && { key: 'p', tone: 'amber', icon: BellRing, text: `${a.pendingEdits} timetable edit(s) not yet mailed, affecting ${a.pendingFaculty} faculty`, to: '/mail-timetables', cta: 'Notify' },
    a.tentative.length > 0 && { key: 't', tone: 'amber', icon: AlertTriangle, text: `${a.tentative.length} class(es) with room still tentative: ${a.tentative.join(', ')}`, to: '/timetable', cta: 'Set rooms' },
    a.noPeriods.length > 0 && { key: 'n', tone: 'amber', icon: AlertTriangle, text: `${a.noPeriods.length} faculty with no periods: ${a.noPeriods.join(', ')}`, to: '/timetable', cta: 'Allot' },
    a.heavy.length > 0 && { key: 'h', tone: 'red', icon: AlertTriangle, text: `At the daily maximum: ${a.heavy.map((h) => `${h.name} (${d.days[h.day].slice(0, 3)}, ${h.n})`).join(', ')}`, to: '/workload', cta: 'Workload' },
  ].filter(Boolean);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg"><AlertTriangle className="w-5 h-5 text-accent" /> Timetable needs attention</CardTitle>
        <CardDescription>{d.academicYear} {d.semType} semester</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!items.length ? <p className="text-sm text-green-700">Nothing pending. All changes are mailed and every class has a room.</p> : (
          <div className="space-y-2">
            {items.map((i) => (
              <div key={i.key} className={`flex items-start gap-2 rounded-md border p-2.5 text-sm ${i.tone === 'red' ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
                <i.icon className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="flex-1">{i.text}</div>
                <Button asChild size="sm" variant="outline"><Link to={i.to}>{i.cta}</Link></Button>
              </div>
            ))}
          </div>
        )}
        <Fold title={`Allocated but not placed (${a.notPlaced.length})`} ok={!a.notPlaced.length} okText="Every allocated subject has periods in the timetable.">
          {a.notPlaced.map((n, i) => <div key={i} className="text-sm py-0.5"><span className="font-medium">{n.subject}</span> <span className="text-muted-foreground">({n.code})</span> · {n.teacher}</div>)}
        </Fold>
        <Fold title={`Class completion (${a.completion.filter((c) => c.done >= c.total).length} of ${a.completion.length} classes done)`} ok={!a.completion.length} okText="No scheme loaded for these classes.">
          {a.completion.map((c) => (
            <div key={c.label} className="flex items-center gap-2 text-sm py-0.5">
              <span className="w-28 shrink-0">{c.label}</span>
              <div className="flex-1 h-2 rounded bg-muted overflow-hidden"><div className={`h-full ${c.done >= c.total ? 'bg-green-600' : 'bg-primary'}`} style={{ width: `${c.total ? (c.done / c.total) * 100 : 0}%` }} /></div>
              <span className="w-12 text-right text-xs text-muted-foreground">{c.done}/{c.total}</span>
            </div>
          ))}
        </Fold>
        {free && (
          <div>
            <div className="text-sm font-medium mb-1">Free faculty today ({d.today?.name}), for substitutions</div>
            <div className="flex flex-wrap gap-1.5">
              {free.map((f) => (
                <button key={f.period} type="button" onClick={() => setOpen(open === f.period ? null : f.period)}
                  className={`rounded-md border px-2.5 py-1 text-xs ${open === f.period ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
                  P{f.period} · {d.periods[f.period - 1].label} · {f.names.length} free
                </button>
              ))}
            </div>
            {open && <p className="text-sm mt-2">{free.find((f) => f.period === open).names.join(', ') || 'Nobody is free'}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Pick a day of leave, see my periods that day and who is free to cover each one
function PlanLeave({ d }) {
  const [day, setDay] = useState(d.today ? d.today.day : 0);
  const [freeFor, setFreeFor] = useState(null);
  const blocks = d.week[day]?.blocks || [];
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg"><UserCheck className="w-5 h-5 text-accent" /> Plan a leave</CardTitle>
        <CardDescription>Choose the day, then see who is free for each of your periods.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {d.days.map((name, i) => (
            <button key={name} type="button" onClick={() => setDay(i)} className={`rounded-md border px-3 py-1 text-sm ${day === i ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>{name.slice(0, 3)}</button>
          ))}
        </div>
        {!blocks.length ? <p className="text-sm text-muted-foreground">You have no periods on {d.days[day]}.</p> : blocks.map((b) => (
          <div key={b.blockId + b.from} className="flex items-center gap-3 rounded-md border p-2.5 text-sm">
            <div className="w-28 shrink-0 font-medium">{b.time}</div>
            <div className="flex-1"><span className="font-semibold">{b.title}</span><div className="text-xs text-muted-foreground">{b.cls}</div></div>
            <Button size="sm" variant="outline" onClick={() => setFreeFor({ day, period: b.from })}>Who is free</Button>
          </div>
        ))}
      </CardContent>
      {freeFor && <FreeFacultyDialog meta={{ days: d.days }} params={{ academicYear: d.academicYear, semType: d.semType }} facultyId={d.meId} day={freeFor.day} period={freeFor.period} onClose={() => setFreeFor(null)} />}
    </Card>
  );
}

const person = (p) => (p ? [p.name, p.phone].filter(Boolean).join(' · ') : '-');

// My subjects this semester: sections, periods a week and the course coordinators
function MySubjects({ d }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-lg"><BookMarked className="w-5 h-5 text-accent" /> My subjects this semester</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {d.subjects.map((s) => (
          <div key={`${s.semKey}-${s.code}-${s.title}`} className="rounded-md border p-2.5 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div><span className="font-semibold">{s.title}</span> <span className="text-xs text-muted-foreground">{s.code}</span></div>
              <span className="text-xs shrink-0">{s.periods} period{s.periods === 1 ? '' : 's'}/week</span>
            </div>
            <div className="text-xs text-muted-foreground">{s.semKey} Sem{s.sections.length ? ` · ${s.sections.join(', ')}` : ''}{s.group ? ` · ${s.group}` : ''}</div>
            <div className="text-xs mt-1">Dept coordinator: {person(s.dept)}</div>
            {s.college && <div className="text-xs">College coordinator: {person(s.college)}</div>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// Timetable cards for the dashboard. Quietly shows nothing if the timetable cannot be loaded.
export function useTimetableDashboard() {
  const [d, setD] = useState(null);
  useEffect(() => {
    api.get('/timetable/meta')
      .then((m) => api.get('/timetable/dashboard', { params: { academicYear: m.data.data.academicYear, semType: m.data.data.semType } }))
      .then((r) => setD(r.data.data))
      .catch(() => setD(null));
  }, []);
  return d;
}

const CELL = { lab: 'bg-violet-50', project: 'bg-violet-50', external: 'bg-sky-50', blocked: 'bg-slate-100' };

// For the HOD and the in-charge: every faculty member, period by period, for today
export function DepartmentToday({ d }) {
  const dep = d.department;
  const now = d.today?.current;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const rows = dep.rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card>
      <CardHeader className="pb-2 cursor-pointer select-none" onClick={() => setOpen(!open)}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg"><Users className="w-5 h-5 text-accent" /> Department today{d.today ? ` (${d.today.name})` : ''}</CardTitle>
            <CardDescription className="mt-1.5">
              {!d.today ? 'Sunday: no classes.' : now ? `Right now (period ${now}): ${dep.teachingNow} in class, ${dep.freeNow} free.` : 'No class is running at this moment.'}
              {d.today ? ' Click to see every faculty member.' : ''}
            </CardDescription>
          </div>
          <ChevronDown className={`w-5 h-5 mt-1 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </CardHeader>
      {open && (
      <CardContent className="space-y-3">
        {now && dep.freeNow > 0 && (
          <div className="text-sm"><span className="font-medium">Free now:</span> {dep.freeNowNames.join(', ')}</div>
        )}
        {d.today && (
          <>
            <input className="h-8 w-60 rounded-md border border-input bg-background px-2 text-sm" placeholder="Find a faculty member" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="overflow-x-auto">
              <table className="text-xs border w-full min-w-[720px]">
                <thead className="bg-muted">
                  <tr>
                    <th className="border p-1.5 text-left">Faculty</th>
                    {d.periods.map((p) => (
                      <th key={p.n} className={`border p-1.5 ${now === p.n ? 'bg-primary text-primary-foreground' : ''}`}>P{p.n}<div className="font-normal">{p.label}</div></th>
                    ))}
                    <th className="border p-1.5">Periods</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="border p-1.5 font-medium whitespace-nowrap">{r.name}</td>
                      {r.cells.map((c, i) => (
                        <td key={i} className={`border p-1.5 align-top ${c ? CELL[c.kind] || '' : 'bg-green-50 text-green-700'} ${now === i + 1 ? 'ring-2 ring-inset ring-primary' : ''}`}>
                          {c ? (<><div className="font-semibold">{c.title}</div><div className="text-muted-foreground">{[c.cls, c.room && `Rm ${c.room}`].filter(Boolean).join(' · ')}</div></>) : 'Free'}
                        </td>
                      ))}
                      <td className="border p-1.5 text-center">{r.busy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
      )}
    </Card>
  );
}

export default function TimetableDashboard({ d }) {
  if (!d) return null;
  const hasMine = d.totalPeriods > 0 || d.recentChanges?.length > 0;
  if (!hasMine && !d.attention) return null;
  return (
    <div className="space-y-4">
      {/* Someone who teaches and also holds an admin or in-charge role sees the teacher side first */}
      {hasMine && <MyDay d={d} />}
      {d.totalPeriods > 0 && <PlanLeave d={d} />}
      {d.subjects?.length > 0 && <MySubjects d={d} />}
      {d.attention && <Attention d={d} />}
    </div>
  );
}
