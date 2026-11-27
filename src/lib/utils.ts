import { GradeRule, Language, ModuleKey, UserRole } from '../types';

export const DEFAULT_NCTB_GRADING: GradeRule[] = [
  { grade: 'A+', gpa: 5.0, minMarks: 80, maxMarks: 100, remarks: 'অসাধারণ / Outstanding' },
  { grade: 'A', gpa: 4.0, minMarks: 70, maxMarks: 79, remarks: 'খুব ভালো / Excellent' },
  { grade: 'A-', gpa: 3.5, minMarks: 60, maxMarks: 69, remarks: 'ভালো / Very Good' },
  { grade: 'B', gpa: 3.0, minMarks: 50, maxMarks: 59, remarks: 'সন্তোষজনক / Good' },
  { grade: 'C', gpa: 2.0, minMarks: 40, maxMarks: 49, remarks: 'মোটামুটি / Average' },
  { grade: 'D', gpa: 1.0, minMarks: 33, maxMarks: 39, remarks: 'উত্তীর্ণ / Pass' },
  { grade: 'F', gpa: 0.0, minMarks: 0, maxMarks: 32, remarks: 'অকৃতকার্য / Fail' },
];

export const CLASSES_LIST = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
];

export const SECTIONS_LIST = ['A', 'B', 'C'];

export const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export const DAYS_BN: Record<string, string> = {
  Sunday: 'রবিবার',
  Monday: 'সোমবার',
  Tuesday: 'মঙ্গলবার',
  Wednesday: 'বুধবার',
  Thursday: 'বৃহস্পতিবার',
};

export const CLASS_BN: Record<string, string> = {
  'Class 6': '৬ষ্ঠ শ্রেণি',
  'Class 7': '৭ম শ্রেণি',
  'Class 8': '৮ম শ্রেণি',
  'Class 9': '৯ম শ্রেণি',
  'Class 10': '১০ম শ্রেণি',
  'Class 11': 'একাদশ শ্রেণি',
  'Class 12': 'দ্বাদশ শ্রেণি',
};

export function formatBDT(amount: number, lang: Language = 'bn'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-BD', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
  return `৳ ${formatted}`;
}

export function formatNumber(value: number, lang: Language = 'bn'): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-US').format(safe);
}

export function formatBDDate(isoDate?: string, lang: Language = 'bn'): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  if (lang === 'en') {
    return `${d}/${m}/${y}`;
  }
  const monthsBn = [
    'জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে',
  ];
  const monthIdx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${toBnDigits(d)} ${monthsBn[monthIdx]} ${toBnDigits(y)}`;
}

export function toBnDigits(input: string | number): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateGrade(
  obtained: number,
  fullMarks: number,
  scale: GradeRule[] = DEFAULT_NCTB_GRADING
): { grade: string; gpa: number; passed: boolean } {
  const pct = fullMarks > 0 ? (obtained / fullMarks) * 100 : 0;
  const sorted = [...scale].sort((a, b) => b.minMarks - a.minMarks);
  const matched = sorted.find((r) => pct >= r.minMarks) ?? sorted[sorted.length - 1];
  return {
    grade: matched.grade,
    gpa: matched.gpa,
    passed: matched.gpa > 0,
  };
}

export function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToExcel(filename: string, title: string, headers: string[], rows: (string | number)[][]) {
  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
    <head><meta charset="UTF-8" /></head>
    <body>
      <h3>${title}</h3>
      <table border="1">
        <thead><tr>${headers.map((h) => `<th style="background:#1d4ed8;color:#fff;padding:6px;">${h}</th>`).join('')}</tr></thead>
        <tbody>
          ${rows
            .map(
              (r) =>
                `<tr>${r
                  .map((c) => `<td style="padding:5px;">${String(c ?? '').replace(/</g, '&lt;')}</td>`)
                  .join('')}</tr>`
            )
            .join('')}
        </tbody>
      </table>
    </body>
    </html>
  `;
  const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const ROLE_PERMISSIONS: Record<UserRole, ModuleKey[]> = {
  super_admin: ['dashboard', 'campuses', 'students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'finance', 'lms', 'notices', 'reports', 'operations', 'ai', 'settings'],
  principal: ['dashboard', 'campuses', 'students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'finance', 'lms', 'notices', 'reports', 'operations', 'ai', 'settings'],
  vice_principal: ['dashboard', 'campuses', 'students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'finance', 'lms', 'notices', 'reports', 'operations', 'ai', 'settings'],
  admin: ['dashboard', 'campuses', 'students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'finance', 'lms', 'notices', 'reports', 'operations', 'ai', 'settings'],
  teacher: ['dashboard', 'students', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'lms', 'notices', 'reports', 'ai'],
  accountant: ['dashboard', 'students', 'finance', 'reports', 'notices', 'ai'],
  librarian: ['dashboard', 'students', 'operations', 'reports', 'notices'],
  student: ['dashboard', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'lms', 'notices', 'ai'],
  parent: ['dashboard', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'finance', 'notices', 'ai'],
  hr_manager: ['dashboard', 'staff', 'attendance', 'reports', 'notices', 'ai'],
  transport_manager: ['dashboard', 'students', 'operations', 'notices', 'reports'],
};

export const ROLE_LABELS: Record<UserRole, { bn: string; en: string }> = {
  super_admin: { bn: 'সুপার অ্যাডমিন', en: 'Super Admin' },
  principal: { bn: 'প্রধান শিক্ষক', en: 'Principal' },
  vice_principal: { bn: 'উপাধ্যক্ষ', en: 'Vice Principal' },
  admin: { bn: 'প্রশাসক', en: 'Administrator' },
  teacher: { bn: 'শিক্ষক', en: 'Teacher' },
  accountant: { bn: 'হিসাবরক্ষক', en: 'Accountant' },
  librarian: { bn: 'লাইব্রেরিয়ান', en: 'Librarian' },
  student: { bn: 'শিক্ষার্থী', en: 'Student' },
  parent: { bn: 'অভিভাবক', en: 'Parent / Guardian' },
  hr_manager: { bn: 'এইচআর ম্যানেজার', en: 'HR Manager' },
  transport_manager: { bn: 'পরিবহন ম্যানেজার', en: 'Transport Manager' },
};
