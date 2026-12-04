import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import api from '../utils/api';
import { getAcademicYear } from '../utils/academicYear';
import { downloadPreferenceWorkbook } from '../utils/downloadPreferenceWorkbook';

// Download-only page for office staff: the subject allocation sheet of each preference form and the preference workbook.
export default function OfficeDownloadsPage() {
  const [forms, setForms] = useState(null);

  useEffect(() => {
    api.get('/preference-forms').then((r) => setForms(r.data.data || [])).catch(() => { setForms([]); toast.error('Could not load the forms'); });
  }, []);

  const allocationSheet = async (form) => {
    const toastId = toast.loading('Preparing allocation sheet...');
    try {
      const academicYear = getAcademicYear();
      const res = await api.get(`/allocations/report/${form._id}`, { params: { academicYear }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Subject_Allocation_${academicYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Allocation sheet downloaded', { id: toastId });
    } catch {
      toast.error('Could not download the allocation sheet', { id: toastId });
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold">Subject allocation downloads</h1>
          <p className="text-muted-foreground text-sm">Download only. Allocations are changed by the HOD or the allocation in-charge.</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Allocation sheets</CardTitle>
            <CardDescription>One sheet per preference form, with the faculty allotted to each subject.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {forms === null && <p className="text-sm text-muted-foreground">Loading...</p>}
            {forms && !forms.length && <p className="text-sm text-muted-foreground">No preference forms yet.</p>}
            {(forms || []).map((f) => (
              <div key={f._id} className="flex items-center justify-between gap-3 border rounded-md px-3 py-2">
                <span className="text-sm font-medium">{f.name}</span>
                <Button size="sm" variant="outline" onClick={() => allocationSheet(f)}>
                  <Download className="w-4 h-4 mr-1" /> Allocation sheet (Excel)
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Faculty preferences</CardTitle>
            <CardDescription>Subject-wise, faculty-wise and summary workbook of the preferences submitted.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={() => downloadPreferenceWorkbook()}>
              <Download className="w-4 h-4 mr-1" /> Preferences workbook (Excel)
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
