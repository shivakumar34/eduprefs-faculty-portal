import api from './api';
import { toast } from 'sonner';

// Downloads the admin preference workbook (subject-wise, faculty-wise, summary).
// Pass a formId to limit it to that form's subjects, or nothing for everything.
export const downloadPreferenceWorkbook = async (formId) => {
  const toastId = toast.loading('Preparing Excel workbook...');
  try {
    const res = await api.get('/preferences/export/workbook', {
      params: formId ? { formId } : {},
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Faculty_Preferences_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.success('Workbook downloaded', { id: toastId });
  } catch {
    toast.error('Could not download the workbook', { id: toastId });
  }
};
