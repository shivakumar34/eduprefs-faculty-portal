import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

// Planning a leave: pick a weekday, see each period of that day and who is free to take it.
export function FreeFacultyCard({ meta, params, facultyId }) {
  const [day, setDay] = useState(0);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!facultyId || !params.academicYear) return;
    setData(null); setFailed(false);
    api.get('/timetable/free-faculty', { params: { ...params, day, facultyId } }).then((r) => setData(r.data.data)).catch(() => setFailed(true));
  }, [day, facultyId, params.academicYear, params.semType, params.firstYear]);

  const label = (p) => meta.periods.find((x) => x.n === p)?.label || '';
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Planning a leave? See who is free</CardTitle>
        <CardDescription>
          Pick the day. For each of your periods that day you see the faculty who have no class then. Faculty who already teach that section are listed first. This only helps you ask; it does not change the timetable.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <select className={selectCls + ' w-44'} value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {meta.days.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>
        {failed && <p className="text-sm text-destructive">Could not load.</p>}
        {!failed && !data && <p className="text-sm text-muted-foreground">Loading…</p>}
        {data && !data.periods.length && <p className="text-sm text-muted-foreground">You have no periods on {data.day}.</p>}
        {data && data.periods.length > 0 && (
          <div className="overflow-x-auto">
            <table className="text-sm border w-full">
              <thead className="bg-muted">
                <tr><th className="border p-1.5 text-left w-32">Period</th><th className="border p-1.5 text-left w-56">Your class</th><th className="border p-1.5 text-left">Free faculty</th></tr>
              </thead>
              <tbody>
                {data.periods.map((p) => (
                  <tr key={p.period} className="align-top">
                    <td className="border p-1.5"><b>Period {p.period}</b><div className="text-xs text-muted-foreground">{label(p.period)}</div></td>
                    <td className="border p-1.5">
                      {p.classes.map((c, i) => (
                        <div key={i}>{c.title || c.kind} <span className="text-muted-foreground">({c.semKey} {c.section}{c.batch ? `, ${c.batch}` : ''}{c.room ? `, ${c.room}` : ''})</span></div>
                      ))}
                    </td>
                    <td className="border p-1.5">
                      {!p.free.length ? <span className="text-muted-foreground">Nobody is free</span> : (
                        <div className="flex flex-wrap gap-1.5">
                          {p.free.map((f) => (
                            <span key={f.id} className={`rounded-full border px-2 py-0.5 ${f.teachesSection ? 'bg-emerald-50 border-emerald-300' : ''}`} title={f.teachesSection ? 'Teaches this section' : ''}>
                              {f.fullName}{f.teachesSection ? ' ★' : ''} <span className="text-xs text-muted-foreground">{f.periodsThatDay}p</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">★ teaches this section · “2p” = periods that faculty member already has that day</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
