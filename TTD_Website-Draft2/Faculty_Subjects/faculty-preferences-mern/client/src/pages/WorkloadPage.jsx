import { useEffect, useState } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import WorkloadView from '../components/WorkloadView';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const yearOptions = (current) => {
  const start = Number(String(current).slice(0, 4)) || new Date().getFullYear();
  return [start - 3, start - 2, start - 1, start, start + 1, start + 2].map((y) => `${y}-${y + 1}`);
};

export default function WorkloadPage() {
  const { can } = useAuth();
  const [sel, setSel] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  });

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);

  const change = (v) => {
    setSel(v);
    try { localStorage.setItem('tt-term', JSON.stringify(v)); } catch { /* ignore */ }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Faculty workload</h1>
          <select className={selectCls + ' w-36'} value={sel.academicYear} onChange={(e) => change({ ...sel, academicYear: e.target.value })}>
            {yearOptions(sel.academicYear).map((y) => <option key={y}>{y}</option>)}
          </select>
          <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => change({ ...sel, semType: e.target.value })}>
            <option value="Odd">Odd semester</option>
            <option value="Even">Even semester</option>
          </select>
        </div>
        {sel.academicYear && sel.semType && <WorkloadView key={`${sel.academicYear}-${sel.semType}`} params={sel} canEdit={can('timetable')} />}
      </div>
    </DashboardLayout>
  );
}
