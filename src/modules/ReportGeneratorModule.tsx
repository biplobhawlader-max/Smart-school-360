import React, { useMemo, useState } from 'react';
import { Activity, Download, FileBarChart2, FileSpreadsheet, Landmark, Printer } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { PredictiveAnalyticsPanel } from '../components/PredictiveAnalyticsPanel';
import { BanbeisComplianceSheet } from '../components/BanbeisComplianceSheet';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  formatBDT,
} from '../lib/utils';

type ReportType = 'academic_results' | 'attendance_summary' | 'fee_statement' | 'student_roster' | 'payroll_summary' | 'library_report';

export const ReportGeneratorModule: React.FC = () => {
  const { data, language } = useSchool();
  const [activeTab, setActiveTab] = useState<'analytics' | 'banbeis' | 'reports'>('analytics');
  const [reportType, setReportType] = useState<ReportType>('academic_results');
  const [classFilter, setClassFilter] = useState('All');
  const [customTitle, setCustomTitle] = useState('');
  const [includeSummary, setIncludeSummary] = useState(true);

  const reportDefinitions: Record<ReportType, { bn: string; en: string }> = {
    academic_results: { bn: 'একাডেমিক ফলাফল ও জিপিএ বিশ্লেষণ প্রতিবেদন', en: 'Academic Examination & GPA Report' },
    attendance_summary: { bn: 'শিক্ষার্থী উপস্থিতি ও অনুপস্থিতি প্রতিবেদন', en: 'Student Attendance Summary Report' },
    fee_statement: { bn: 'আর্থিক ফি আদায় ও বকেয়া বিবরণী (BDT)', en: 'Fee Collection & Dues Statement (BDT)' },
    student_roster: { bn: 'শ্রেণিভিত্তিক শিক্ষার্থী তালিকা', en: 'Class-wise Student Roster' },
    payroll_summary: { bn: 'শিক্ষক ও কর্মী বেতন বিবরণী', en: 'Staff Salary & Payroll Statement' },
    library_report: { bn: 'লাইব্রেরি বই ও ইস্যু প্রতিবেদন', en: 'Library Inventory & Borrowing Report' },
  };

  const generated = useMemo(() => {
    if (reportType === 'academic_results') {
      const rows = data.marks
        .filter((m) => classFilter === 'All' || m.className === classFilter)
        .map((m) => [
          m.studentCode || '—',
          m.studentName,
          m.className,
          m.subjectName,
          `${m.theoryMarks}+${m.practicalMarks}`,
          `${m.totalMarks}/${m.fullMarks}`,
          m.grade,
          m.gpa.toFixed(2),
          m.passed ? 'Passed' : 'Failed',
        ]);
      const passCount = data.marks.filter((m) => (classFilter === 'All' || m.className === classFilter) && m.passed).length;
      const passRate = rows.length > 0 ? Math.round((passCount / rows.length) * 100) : 0;
      return {
        headers: ['Student ID', 'Student Name', 'Class', 'Subject', 'Th+Pr', 'Total', 'Grade', 'GPA', 'Result'],
        rows,
        summary: [
          { label: language === 'bn' ? 'মোট মূল্যায়িত বিষয়' : 'Total Graded Records', value: String(rows.length) },
          { label: language === 'bn' ? 'পাসের হার' : 'Pass Rate', value: `${passRate}%` },
        ],
      };
    }

    if (reportType === 'attendance_summary') {
      const att = data.attendance.filter(
        (a) => a.targetType === 'student' && (classFilter === 'All' || a.className === classFilter)
      );
      const present = att.filter((a) => a.status === 'Present' || a.status === 'Late').length;
      const pct = att.length > 0 ? Math.round((present / att.length) * 100) : 0;
      return {
        headers: ['Date', 'Student Code', 'Student Name', 'Class', 'Status', 'Method', 'Remarks'],
        rows: att.map((a) => [
          formatBDDate(a.date, language),
          a.targetCode || '—',
          a.targetName,
          a.className || '—',
          a.status,
          a.method,
          a.remarks || '—',
        ]),
        summary: [
          { label: language === 'bn' ? 'মোট হাজিরা এন্ট্রি' : 'Attendance Entries', value: String(att.length) },
          { label: language === 'bn' ? 'উপস্থিতির হার' : 'Attendance Rate', value: `${pct}%` },
        ],
      };
    }

    if (reportType === 'fee_statement') {
      const list = data.fees.filter((f) => classFilter === 'All' || f.className === classFilter);
      const billed = list.reduce((s, f) => s + f.amount, 0);
      const paid = list.reduce((s, f) => s + f.paidAmount, 0);
      return {
        headers: ['Invoice', 'Student', 'Class', 'Category', 'Billed (BDT)', 'Paid (BDT)', 'Due (BDT)', 'Status'],
        rows: list.map((f) => [
          f.invoiceNo,
          f.studentName,
          f.className,
          f.category,
          f.amount,
          f.paidAmount,
          Math.max(0, f.amount - f.paidAmount),
          f.status,
        ]),
        summary: [
          { label: language === 'bn' ? 'মোট আদায়কৃত ফি' : 'Total Collected', value: formatBDT(paid, language) },
          { label: language === 'bn' ? 'মোট বকেয়া' : 'Total Outstanding', value: formatBDT(Math.max(0, billed - paid), language) },
        ],
      };
    }

    if (reportType === 'student_roster') {
      const list = data.students.filter((s) => classFilter === 'All' || s.className === classFilter);
      return {
        headers: ['Student ID', 'Name (BN)', 'Name (EN)', 'Class', 'Section', 'Roll', 'Group', 'Guardian', 'Phone', 'Status'],
        rows: list.map((s) => [
          s.studentCode,
          s.nameBn,
          s.nameEn,
          s.className,
          s.section,
          s.roll,
          s.group,
          s.guardianName,
          s.guardianPhone,
          s.status,
        ]),
        summary: [
          { label: language === 'bn' ? 'মোট শিক্ষার্থী' : 'Total Students', value: String(list.length) },
          { label: language === 'bn' ? 'সক্রিয়' : 'Active', value: String(list.filter((x) => x.status === 'Active').length) },
        ],
      };
    }

    if (reportType === 'payroll_summary') {
      const net = data.payroll.reduce((s, p) => s + p.netSalary, 0);
      return {
        headers: ['Staff Name', 'Designation', 'Month', 'Base (BDT)', 'Allowances', 'Deductions', 'Net Salary', 'Status'],
        rows: data.payroll.map((p) => [
          p.staffName,
          p.designation,
          p.month,
          p.baseSalary,
          p.allowances,
          p.deductions,
          p.netSalary,
          p.status,
        ]),
        summary: [
          { label: language === 'bn' ? 'মোট কর্মী পে-স্লিপ' : 'Payroll Slips', value: String(data.payroll.length) },
          { label: language === 'bn' ? 'মোট নিট বেতন' : 'Total Net Payroll', value: formatBDT(net, language) },
        ],
      };
    }

    // library_report
    const totalCopies = data.libraryBooks.reduce((s, b) => s + b.totalCopies, 0);
    const availableCopies = data.libraryBooks.reduce((s, b) => s + b.availableCopies, 0);
    return {
      headers: ['ISBN', 'Book Title', 'Author', 'Category', 'Total Copies', 'Available', 'Shelf'],
      rows: data.libraryBooks.map((b) => [
        b.isbn,
        b.title,
        b.author,
        b.category,
        b.totalCopies,
        b.availableCopies,
        b.shelfLocation || '—',
      ]),
      summary: [
        { label: language === 'bn' ? 'মোট বইয়ের কপি' : 'Total Book Copies', value: String(totalCopies) },
        { label: language === 'bn' ? 'বর্তমানে উপলব্ধ' : 'Available Now', value: String(availableCopies) },
      ],
    };
  }, [reportType, classFilter, data, language]);

  const effectiveTitle = customTitle.trim() || reportDefinitions[reportType][language];

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'রিপোর্ট, প্রেডিক্টিভ অ্যানালিটিক্স ও হিটম্যাপ'
              : 'Predictive Analytics, Heatmap & Custom Reports'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'অ্যাট-রিস্ক আর্লি ওয়ার্নিং, হিটম্যাপ, BANBEIS সরকারি বার্ষিক জরিপ শিট এবং কাস্টম PDF/Excel/CSV প্রতিবেদন'
              : 'At-risk early warnings, performance heatmap, BANBEIS annual government survey sheet, and custom institutional reports'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === 'analytics'
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              {language === 'bn' ? 'অ্যানালিটিক্স ও হিটম্যাপ' : 'Analytics & Heatmap'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('banbeis')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === 'banbeis'
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              {language === 'bn' ? 'BANBEIS সরকারি শিট' : 'BANBEIS Survey'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === 'reports'
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              {language === 'bn' ? 'কাস্টম রিপোর্ট' : 'Custom Reports'}
            </button>
          </div>

          {activeTab === 'reports' && (
            <>
              <button
                type="button"
                onClick={() => exportToCSV(`ss360-${reportType}.csv`, generated.headers, generated.rows)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(`ss360-${reportType}.xls`, effectiveTitle, generated.headers, generated.rows)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="w-3.5 h-3.5" />
                {language === 'bn' ? 'প্রিন্ট / PDF ডাউনলোড' : 'Print / Save PDF'}
              </button>
            </>
          )}
        </div>
      </div>

      {activeTab === 'analytics' ? (
        <PredictiveAnalyticsPanel />
      ) : activeTab === 'banbeis' ? (
        <BanbeisComplianceSheet />
      ) : (
        <>
          {/* Builder Controls */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-4 gap-4">
        <label className="block text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">{language === 'bn' ? 'রিপোর্টের ধরন' : 'Report Dataset'}</span>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium"
          >
            {(Object.keys(reportDefinitions) as ReportType[]).map((key) => (
              <option key={key} value={key}>{reportDefinitions[key][language]}</option>
            ))}
          </select>
        </label>

        <label className="block text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">{language === 'bn' ? 'শ্রেণি ফিল্টার' : 'Class Filter'}</span>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium"
          >
            <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
            {CLASSES_LIST.map((c) => <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] : c}</option>)}
          </select>
        </label>

        <label className="block text-xs">
          <span className="font-semibold text-slate-600 dark:text-slate-300">{language === 'bn' ? 'কাস্টম শিরোনাম (ঐচ্ছিক)' : 'Custom Report Title'}</span>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder={reportDefinitions[reportType][language]}
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </label>

        <div className="flex items-end pb-1.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSummary}
              onChange={(e) => setIncludeSummary(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            {language === 'bn' ? 'সারাংশ KPI যুক্ত করুন' : 'Include Executive Summary'}
          </label>
        </div>
      </div>

      {/* Live Printable Report Sheet */}
      <div className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            {data.school?.branding?.logoDataUrl && (
              <img
                src={data.school.branding.logoDataUrl}
                alt={data.school.nameEn || 'School logo'}
                className="w-11 h-11 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
              />
            )}
            <div>
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                {data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'} · {data.school?.eiin || 'EIIN-197116'}
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-slate-950 dark:text-white flex items-center gap-2">
                <FileBarChart2 className="w-5 h-5 text-blue-700 dark:text-blue-400 no-print" />
                {effectiveTitle}
              </h2>
            </div>
          </div>
          <p className="text-xs font-mono text-slate-500">
            Generated: {new Date().toLocaleDateString('en-GB')} · Scope: {classFilter}
          </p>
        </div>

        {includeSummary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {generated.summary.map((item) => (
              <div key={item.label} className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <p className="text-xs text-slate-500">{item.label}</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">{item.value}</p>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 text-left font-semibold text-slate-600 dark:text-slate-300">
              <tr>
                {generated.headers.map((h) => (
                  <th key={h} className="px-3 py-2.5 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {generated.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2.5 text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
              {generated.rows.length === 0 && (
                <tr>
                  <td colSpan={generated.headers.length} className="px-3 py-10 text-center text-slate-500">
                    {language === 'bn' ? 'নির্বাচিত ফিল্টারে কোনো তথ্য পাওয়া যায়নি।' : 'No matching records for selected filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
