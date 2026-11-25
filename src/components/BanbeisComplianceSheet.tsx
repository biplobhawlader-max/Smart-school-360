import React, { useMemo } from 'react';
import {
  Building2,
  Download,
  FileSpreadsheet,
  Landmark,
  Printer,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  formatBDT,
  formatNumber,
  getTodayISO,
} from '../lib/utils';

export const BanbeisComplianceSheet: React.FC = () => {
  const { data, language, logAudit, pushToast } = useSchool();
  const today = getTodayISO();

  const stats = useMemo(() => {
    const activeStudents = data.students.filter((s) => s.status === 'Active');
    const graduatedStudents = data.students.filter((s) => s.status === 'Graduated');
    const transferredStudents = data.students.filter((s) => s.status === 'Transferred');

    const maleCount = activeStudents.filter((s) => s.gender === 'Male').length;
    const femaleCount = activeStudents.filter((s) => s.gender === 'Female').length;
    const otherGenderCount = activeStudents.length - maleCount - femaleCount;
    const femalePct =
      activeStudents.length > 0 ? Math.round((femaleCount / activeStudents.length) * 100) : 0;

    // Class x Gender x Group matrix (BANBEIS Table 2.1)
    const classRows = CLASSES_LIST.map((cls) => {
      const list = activeStudents.filter((s) => s.className === cls);
      const boys = list.filter((s) => s.gender === 'Male').length;
      const girls = list.filter((s) => s.gender === 'Female').length;
      const other = list.length - boys - girls;
      const sections = new Set(list.map((s) => s.section || 'A')).size;
      const science = list.filter((s) => s.group === 'Science').length;
      const humanities = list.filter((s) => s.group === 'Humanities').length;
      const business = list.filter((s) => s.group === 'Business Studies').length;
      const general = list.filter((s) => s.group === 'General').length;
      const pctGirls = list.length > 0 ? Math.round((girls / list.length) * 100) : 0;
      return {
        className: cls,
        sections,
        boys,
        girls,
        other,
        total: list.length,
        pctGirls,
        science,
        humanities,
        business,
        general,
      };
    });

    // Staff breakdown (BANBEIS Table 3.1)
    const activeStaff = data.staff.filter((s) => s.status !== 'Resigned');
    const teachingStaff = activeStaff.filter((s) => {
      const roleStr = (s.role || '').toLowerCase();
      const desigStr = s.designation.toLowerCase();
      return (
        roleStr === 'teacher' ||
        roleStr === 'principal' ||
        roleStr === 'vice_principal' ||
        desigStr.includes('teacher') ||
        desigStr.includes('lecturer') ||
        desigStr.includes('principal') ||
        desigStr.includes('শিক্ষক') ||
        desigStr.includes('অধ্যক্ষ')
      );
    });
    const nonTeachingStaff = activeStaff.length - teachingStaff.length;
    const studentTeacherRatio =
      teachingStaff.length > 0
        ? Math.round(activeStudents.length / teachingStaff.length)
        : 0;

    const deptMap = new Map<string, { count: number; avgSalary: number; totalSalary: number }>();
    for (const st of activeStaff) {
      const dept = st.department || 'General';
      const entry = deptMap.get(dept) || { count: 0, avgSalary: 0, totalSalary: 0 };
      entry.count += 1;
      entry.totalSalary += Number(st.baseSalary) || 0;
      entry.avgSalary = Math.round(entry.totalSalary / entry.count);
      deptMap.set(dept, entry);
    }
    const departmentRows = Array.from(deptMap.entries())
      .map(([department, info]) => ({ department, ...info }))
      .sort((a, b) => b.count - a.count);

    // Academic & Board Result Metrics
    const totalMarks = data.marks.length;
    const passedMarks = data.marks.filter((m) => m.passed).length;
    const aPlusMarks = data.marks.filter((m) => m.grade === 'A+').length;
    const passRate = totalMarks > 0 ? Math.round((passedMarks / totalMarks) * 100) : 0;

    // Attendance Compliance
    const stuAtt = data.attendance.filter((a) => a.targetType === 'student');
    const stuPresent = stuAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const avgAttendanceRate =
      stuAtt.length > 0 ? Math.round((stuPresent / stuAtt.length) * 100) : 0;

    // Financial Transparency & Stipend/Waiver Beneficiaries
    const totalBilled = data.fees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
    const totalCollected = data.fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0);
    const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
    const waiverStudents = new Set(
      data.fees.filter((f) => (f.waiverAmount || 0) > 0).map((f) => f.studentId)
    ).size;
    const totalWaiverAmount = data.fees.reduce((sum, f) => sum + (Number(f.waiverAmount) || 0), 0);

    // Infrastructure, ICT, Library & Transport
    const totalBookCopies = data.libraryBooks.reduce((sum, b) => sum + b.totalCopies, 0);
    const itAssetsCount = data.inventory
      .filter((i) => i.category === 'IT & Computer')
      .reduce((sum, i) => sum + i.quantity, 0);
    const labAssetsCount = data.inventory
      .filter((i) => i.category === 'Laboratory')
      .reduce((sum, i) => sum + i.quantity, 0);
    const totalBusSeats = data.transport.reduce((sum, r) => sum + r.capacity, 0);

    return {
      activeStudents,
      graduatedStudents,
      transferredStudents,
      maleCount,
      femaleCount,
      otherGenderCount,
      femalePct,
      classRows,
      activeStaff,
      teachingStaffCount: teachingStaff.length,
      nonTeachingStaff,
      studentTeacherRatio,
      departmentRows,
      totalMarks,
      passedMarks,
      aPlusMarks,
      passRate,
      avgAttendanceRate,
      totalBilled,
      totalCollected,
      collectionRate,
      waiverStudents,
      totalWaiverAmount,
      totalBookCopies,
      itAssetsCount,
      labAssetsCount,
      totalBusSeats,
    };
  }, [data]);

  const handleExportBanbeis = async (format: 'csv' | 'excel') => {
    const headers = [
      'Class',
      'Sections',
      'Boys (Male)',
      'Girls (Female)',
      'Other',
      'Total Active',
      'Girls %',
      'Science',
      'Humanities',
      'Business Studies',
      'General',
    ];
    const rows: (string | number)[][] = stats.classRows.map((r) => [
      r.className,
      r.sections,
      r.boys,
      r.girls,
      r.other,
      r.total,
      `${r.pctGirls}%`,
      r.science,
      r.humanities,
      r.business,
      r.general,
    ]);
    rows.push([
      'GRAND TOTAL',
      stats.classRows.reduce((s, r) => s + r.sections, 0),
      stats.maleCount,
      stats.femaleCount,
      stats.otherGenderCount,
      stats.activeStudents.length,
      `${stats.femalePct}%`,
      stats.classRows.reduce((s, r) => s + r.science, 0),
      stats.classRows.reduce((s, r) => s + r.humanities, 0),
      stats.classRows.reduce((s, r) => s + r.business, 0),
      stats.classRows.reduce((s, r) => s + r.general, 0),
    ]);

    const year = data.school?.academicYear || '2026';
    const eiin = data.school?.eiin || 'EIIN';
    if (format === 'excel') {
      exportToExcel(
        `BANBEIS-Annual-Survey-${eiin}-${year}.xls`,
        `BANBEIS Annual Education Survey ${year} — ${data.school?.nameEn || 'School'} (${eiin})`,
        headers,
        rows
      );
    } else {
      exportToCSV(`BANBEIS-Annual-Survey-${eiin}-${year}.csv`, headers, rows);
    }

    try {
      await logAudit(
        'EXPORT_BANBEIS',
        'Compliance',
        `Exported BANBEIS Annual Statistics Sheet (${format.toUpperCase()}) for ${year}`
      );
    } catch {
      // non-blocking
    }
    pushToast({
      title:
        language === 'bn'
          ? `BANBEIS পরিসংখ্যান শিট (${format.toUpperCase()}) ডাউনলোড হয়েছে`
          : `BANBEIS survey sheet (${format.toUpperCase()}) exported`,
      type: 'success',
    });
  };

  const handlePrintBanbeis = async () => {
    try {
      await logAudit(
        'PRINT_BANBEIS',
        'Compliance',
        `Printed official BANBEIS Annual Statistics Sheet (${data.school?.academicYear || '2026'})`
      );
    } catch {
      // non-blocking
    }
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Top Action Strip (Hidden on Print) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl glass-panel border border-slate-200/80 dark:border-slate-800 p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {language === 'bn'
                ? 'BANBEIS বার্ষিক শিক্ষা জরিপ ও সরকারি কমপ্লায়েন্স শিট'
                : 'BANBEIS Annual Education Survey & Board Compliance Sheet'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {language === 'bn'
                ? 'উপজেলা শিক্ষা অফিস (UEO), শিক্ষা বোর্ড এবং গভর্নিং বডির জন্য লাইভ ডাটাবেস থেকে স্বয়ংক্রিয়ভাবে প্রস্তুত।'
                : 'Auto-compiled from live Firestore records for BANBEIS, Upazila Education Office (UEO), and Board audits.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportBanbeis('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => void handleExportBanbeis('excel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => void handlePrintBanbeis()}
            className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {language === 'bn' ? 'অফিসিয়াল প্রিন্ট / PDF' : 'Print / Official PDF'}
          </button>
        </div>
      </div>

      {/* Printable Official BANBEIS Compliance Dossier */}
      <div className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-7">
        {/* Official Institutional Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-4">
            {data.school?.branding?.logoDataUrl ? (
              <img
                src={data.school.branding.logoDataUrl}
                alt="School crest"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                <Building2 className="w-7 h-7" />
              </div>
            )}
            <div>
              <p className="text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                {language === 'bn'
                  ? 'বাংলাদেশ শিক্ষাতথ্য ও পরিসংখ্যান ব্যুরো (BANBEIS) — বার্ষিক প্রতিষ্ঠান তথ্য ছক'
                  : 'BANBEIS · Annual Educational Institution Statistics & Board Compliance Form'}
              </p>
              <h3 className="font-display text-xl font-extrabold text-slate-950 dark:text-white mt-0.5">
                {data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {data.school?.nameEn || 'The Dhaka Academy High School'} ·{' '}
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {data.school?.eiin || 'EIIN-197116'}
                </span>
                {data.school?.branding?.establishedYear
                  ? ` · Est. ${data.school.branding.establishedYear}`
                  : ''}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {data.school?.branding?.boardName || 'Board of Intermediate and Secondary Education, Dhaka'}
                {data.school?.address ? ` · ${data.school.address}` : ''}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0 space-y-0.5">
            <p className="font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'শিক্ষাবর্ষ:' : 'Survey Year:'} {data.school?.academicYear || '2026'}
            </p>
            <p>
              {language === 'bn' ? 'তারিখ:' : 'Compiled:'} {formatBDDate(today, language)}
            </p>
            <p>{data.school?.phone || '—'}</p>
          </div>
        </div>

        {/* Section A: Key Compliance Ratios */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'সক্রিয় শিক্ষার্থী ও জেন্ডার অনুপাত' : 'Active Enrollment & Gender Parity'}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {formatNumber(stats.activeStudents.length, language)}
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {language === 'bn'
                ? `ছাত্র ${formatNumber(stats.maleCount, 'bn')} · ছাত্রী ${formatNumber(stats.femaleCount, 'bn')} (${formatNumber(stats.femalePct, 'bn')}%)`
                : `Boys ${stats.maleCount} · Girls ${stats.femaleCount} (${stats.femalePct}%)`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'শিক্ষক-শিক্ষার্থী অনুপাত (STR)' : 'Teacher-Student Ratio (STR)'}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              1 : {formatNumber(stats.studentTeacherRatio, language)}
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {language === 'bn'
                ? `শিক্ষক ${formatNumber(stats.teachingStaffCount, 'bn')} · কর্মচারী ${formatNumber(stats.nonTeachingStaff, 'bn')}`
                : `Teachers ${stats.teachingStaffCount} · Support ${stats.nonTeachingStaff}`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'গড় পাসের হার ও উপস্থিতি' : 'Exam Pass Rate & Attendance'}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatNumber(stats.passRate, language)}%
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {language === 'bn'
                ? `A+ প্রাপ্ত ${formatNumber(stats.aPlusMarks, 'bn')} · গড় হাজিরা ${formatNumber(stats.avgAttendanceRate, 'bn')}%`
                : `A+ Count ${stats.aPlusMarks} · Avg Attendance ${stats.avgAttendanceRate}%`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'বৃত্তি/ছাড় ও আর্থিক স্বচ্ছতা' : 'Stipend/Waivers & Fee Recovery'}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {formatNumber(stats.collectionRate, language)}%
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {language === 'bn'
                ? `বৃত্তি/ছাড় ${formatNumber(stats.waiverStudents, 'bn')} জন (${formatBDT(stats.totalWaiverAmount, 'bn')})`
                : `Waivers: ${stats.waiverStudents} (${formatBDT(stats.totalWaiverAmount, 'en')})`}
            </p>
          </div>
        </div>

        {/* Section B: BANBEIS Table 2.1 — Class, Gender & Group Enrollment Matrix */}
        <div className="space-y-3 print-avoid-break">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {language === 'bn'
                ? 'সারণি ২.১ — শ্রেণি, লিঙ্গ ও বিভাগভিত্তিক শিক্ষার্থী পরিসংখ্যান'
                : 'Table 2.1 — Class, Gender & Academic Stream Enrollment Matrix'}
            </h4>
            <span className="text-[11px] font-mono text-slate-500">
              {language === 'bn'
                ? `গ্র্যাজুয়েট: ${formatNumber(stats.graduatedStudents.length, 'bn')} · ছাড়পত্র: ${formatNumber(stats.transferredStudents.length, 'bn')}`
                : `Graduated: ${stats.graduatedStudents.length} · Transferred: ${stats.transferredStudents.length}`}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="p-2.5 text-left">{language === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'শাখা' : 'Sec'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'ছাত্র' : 'Boys'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'ছাত্রী' : 'Girls'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'মোট' : 'Total'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'ছাত্রী %' : 'Girls %'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'বিজ্ঞান' : 'Science'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'মানবিক' : 'Humanities'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'ব্যবসায়' : 'Business'}</th>
                  <th className="p-2.5 text-right">{language === 'bn' ? 'সাধারণ' : 'General'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {stats.classRows.map((row) => (
                  <tr key={row.className}>
                    <td className="p-2.5 font-sans font-semibold text-slate-900 dark:text-white">
                      {language === 'bn' ? CLASS_BN[row.className] || row.className : row.className}
                    </td>
                    <td className="p-2.5 text-right">{formatNumber(row.sections, language)}</td>
                    <td className="p-2.5 text-right">{formatNumber(row.boys, language)}</td>
                    <td className="p-2.5 text-right">{formatNumber(row.girls, language)}</td>
                    <td className="p-2.5 text-right font-bold text-slate-950 dark:text-white">
                      {formatNumber(row.total, language)}
                    </td>
                    <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-400">
                      {formatNumber(row.pctGirls, language)}%
                    </td>
                    <td className="p-2.5 text-right">{formatNumber(row.science, language)}</td>
                    <td className="p-2.5 text-right">{formatNumber(row.humanities, language)}</td>
                    <td className="p-2.5 text-right">{formatNumber(row.business, language)}</td>
                    <td className="p-2.5 text-right">{formatNumber(row.general, language)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 font-mono tabular-nums font-bold">
                <tr>
                  <td className="p-2.5 font-sans text-slate-950 dark:text-white">
                    {language === 'bn' ? 'সর্বমোট (Grand Total)' : 'Grand Total'}
                  </td>
                  <td className="p-2.5 text-right">
                    {formatNumber(stats.classRows.reduce((s, r) => s + r.sections, 0), language)}
                  </td>
                  <td className="p-2.5 text-right">{formatNumber(stats.maleCount, language)}</td>
                  <td className="p-2.5 text-right">{formatNumber(stats.femaleCount, language)}</td>
                  <td className="p-2.5 text-right text-orange-700 dark:text-orange-400">
                    {formatNumber(stats.activeStudents.length, language)}
                  </td>
                  <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-400">
                    {formatNumber(stats.femalePct, language)}%
                  </td>
                  <td className="p-2.5 text-right">
                    {formatNumber(stats.classRows.reduce((s, r) => s + r.science, 0), language)}
                  </td>
                  <td className="p-2.5 text-right">
                    {formatNumber(stats.classRows.reduce((s, r) => s + r.humanities, 0), language)}
                  </td>
                  <td className="p-2.5 text-right">
                    {formatNumber(stats.classRows.reduce((s, r) => s + r.business, 0), language)}
                  </td>
                  <td className="p-2.5 text-right">
                    {formatNumber(stats.classRows.reduce((s, r) => s + r.general, 0), language)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section C & D: Staff Department Summary + Infrastructure/ICT/Library */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print-avoid-break">
          <div className="lg:col-span-7 space-y-2.5">
            <h4 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {language === 'bn'
                ? 'সারণি ৩.১ — বিভাগভিত্তিক শিক্ষক ও কর্মচারী বিন্যাস'
                : 'Table 3.1 — Department-wise Faculty & Staff Distribution'}
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="p-2.5 text-left">{language === 'bn' ? 'বিভাগ' : 'Department'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'জনবল' : 'Headcount'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'মাসিক মূল বেতন (মোট)' : 'Monthly Base Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stats.departmentRows.map((dept) => (
                    <tr key={dept.department}>
                      <td className="p-2.5 font-medium text-slate-900 dark:text-white">{dept.department}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatNumber(dept.count, language)}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatBDT(dept.totalSalary, language)}</td>
                    </tr>
                  ))}
                  {stats.departmentRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="p-4 text-center text-slate-500">
                        {language === 'bn' ? 'কোনো স্টাফ তথ্য নেই।' : 'No staff records available.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <h4 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {language === 'bn'
                ? 'সারণি ৪.১ — লাইব্রেরি, আইসিটি ল্যাব ও অবকাঠামো তথ্য'
                : 'Table 4.1 — Library, ICT Lab & Campus Facilities'}
            </h4>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="p-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'লাইব্রেরির মোট বই (কপি)' : 'Library Collection (Total Copies)'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatNumber(stats.totalBookCopies, language)} ({formatNumber(data.libraryBooks.length, language)} titles)
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'কম্পিউটার ও আইসিটি সরঞ্জাম' : 'IT & Computer Lab Assets'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatNumber(stats.itAssetsCount, language)}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'বিজ্ঞান ল্যাবরেটরি উপকরণ' : 'Science Laboratory Equipment'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatNumber(stats.labAssetsCount, language)}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'স্কুল পরিবহন (বাস ও আসন)' : 'School Transport Routes & Seats'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatNumber(data.transport.length, language)} · {formatNumber(stats.totalBusSeats, language)}{' '}
                  {language === 'bn' ? 'আসন' : 'seats'}
                </span>
              </div>
              <div className="p-3 flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'ইস্যুকৃত ডিজিটাল সনদ (QR যাচাইকৃত)' : 'Issued QR-Verified Certificates'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatNumber(data.certificates.filter((c) => c.status === 'Valid').length, language)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Official Declaration & Head of Institution Signature Footer */}
        <div className="pt-6 border-t border-dashed border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row sm:items-end justify-between gap-6 print-avoid-break">
          <div className="text-xs text-slate-600 dark:text-slate-400 max-w-md space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              {language === 'bn' ? 'প্রত্যয়ন (Institutional Declaration):' : 'Institutional Declaration:'}
            </p>
            <p>
              {language === 'bn'
                ? 'উপর্যুক্ত সকল তথ্য অত্র প্রতিষ্ঠানের ডিজিটাল রেজিস্টার হতে সংকলিত এবং আমাদের জানামতে সঠিক ও নির্ভুল।'
                : 'Certified that the above annual statistics are compiled directly from the institution’s verified digital register.'}
            </p>
          </div>

          <div className="flex items-end gap-10 text-center text-xs text-slate-700 dark:text-slate-300 shrink-0">
            <div>
              <div className="h-12" />
              <div className="w-32 border-t border-slate-500 pt-1.5 font-semibold">
                {language === 'bn' ? 'সীলমোহর / অফিস' : 'Official Seal'}
              </div>
            </div>
            <div>
              <div className="h-12 flex items-end justify-center pb-1">
                {data.school?.branding?.principalSignatureUrl && (
                  <img
                    src={data.school.branding.principalSignatureUrl}
                    alt="Principal signature"
                    referrerPolicy="no-referrer"
                    className="max-h-11 max-w-[140px] object-contain"
                  />
                )}
              </div>
              <div className="w-44 border-t border-slate-700 dark:border-slate-400 pt-1.5 font-bold text-slate-950 dark:text-white">
                {language === 'bn' ? 'প্রতিষ্ঠান প্রধানের স্বাক্ষর' : 'Head of Institution'}
              </div>
              {(data.school?.branding?.principalNameBn || data.school?.branding?.principalNameEn) && (
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {language === 'bn'
                    ? data.school.branding.principalNameBn
                    : data.school.branding.principalNameEn}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
