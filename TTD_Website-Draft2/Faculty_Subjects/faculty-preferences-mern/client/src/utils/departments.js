// Departments that commonly take courses taught by IT faculty.
export const DEPARTMENT_OPTIONS = ['CSE', 'AI&DS', 'ECE', 'EEE', 'Mechanical', 'Civil', 'Chemical', 'Biotechnology'];

// Scheme course-code prefix -> department label (e.g. 22EEM01 -> EEE)
export const DEPT_CODE_LABEL = {
  EE: 'EEE',
  EC: 'ECE',
  ME: 'Mechanical',
  CE: 'Civil',
  CH: 'Chemical',
  BT: 'Biotechnology',
  CS: 'CSE',
  AD: 'AI&DS',
};

export const parseDeptList = (text) =>
  String(text || '')
    .split(/[,;/]+/)
    .map((x) => x.trim())
    .filter(Boolean);
