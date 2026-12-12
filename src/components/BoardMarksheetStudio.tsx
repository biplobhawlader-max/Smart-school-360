import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Table2,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  DEFAULT_NCTB_GRADING,
  exportToCSV,
  exportToExcel,
  formatBDDate,
} from '../lib/utils';
import { MarkRecord, Student } from '../types';
import { InstitutionLogo } from './InstitutionLogo';

interface ComputedStudentResult {
  student: Student;
  subjects: MarkRecord[];
  fourthSubjectRecord: MarkRecord | null;
  compulsoryRecords: MarkRecord[];
  totalObtained: number;
  totalFull: number;
  percentage: number;
  gpaWithoutFourth: number;
  fourthBonusPoint: number;
  finalGpa: number;
  finalGrade: string;
  failedSubjects: string[];
  passed: boolean;
  meritRank: number | null;
}

function gpaToLetterGrade(gpa: number, passed: boolean): string {
  if (!passed || gpa <= 0) return 'F';
  if (gpa >= 5.0) return 'A+';
  if (gpa >= 4.0) return 'A';
  if (gpa >= 3.5) return 'A-';
  if (gpa >= 3.0) return 'B';
  if (gpa >= 2.0) return 'C';
  if (gpa >= 1.0) return 'D';
  return 'F';
}

function formatOrdinal(n: number, lang: 'bn' | 'en'): string {
  if (lang === 'bn') {
    const map: Record<number, string> = { 1: '১ম', 2: '২য়', 3: '৩য়', 4: '৪র্থ', 5: '৫ম', 6: '৬ষ্ঠ', 7: '৭ম', 8: '৮ম', 9: '৯ম', 10: '১০ম' };
    return map[n] || `${n}-তম`;
  }
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export const BoardMarksheetStudio: React.FC = () => {
  const { data, language, logAudit, pushToast } = useSchool();

  const [viewMode, setViewMode] = useState<'transcript' | 'tabulation'>('transcript');
  const [selectedExamId, setSelectedExamId] = useState<string>(() => data.exams[0]?.id || '');
  const [selectedClass, setSelectedClass] = useState<string>(() => data.exams[0]?.className || 'Class 9');
  const [selectedSection, setSelectedSection] = useState<string>('All');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [fourthSubjectName, setFourthSubjectName] = useState<string>('');
  const [batchPrintAll, setBatchPrintAll] = useState<boolean>(false);
  const [boardNameBn, setBoardNameBn] = useState('মাধ্যমিক ও উচ্চমাধ্যমিক শিক্ষা বোর্ড ফরম্যাট');
  const [boardNameEn, setBoardNameEn] = useState('Bangladesh Education Board Standard Transcript');

  const activeExam = useMemo(() => {
    return data.exams.find((e) => e.id === selectedExamId) || data.exams[0] || null;
  }, [data.exams, selectedExamId]);

  const effectiveClass = selectedClass || activeExam?.className || 'Class 9';

  const classStudents = useMemo(() => {
    return data.students
      .filter(
        (s) =>
          s.status === 'Active' &&
          s.className === effectiveClass &&
          (selectedSection === 'All' || s.section === selectedSection)
      )
      .sort((a, b) => a.roll - b.roll);
  }, [data.students, effectiveClass, selectedSection]);

  const sections = useMemo(() => {
    const set = new Set<string>();
    data.students
      .filter((s) => s.status === 'Active' && s.className === effectiveClass)
      .forEach((s) => set.add(s.section));
    return Array.from(set).sort();
  }, [data.students, effectiveClass]);

  // All marks matching the selected exam (or matching class if exam has generic marks)
  const examMarks = useMemo(() => {
    if (!activeExam) {
      return data.marks.filter((m) => m.className === effectiveClass);
    }
    const exact = data.marks.filter(
      (m) => m.examId === activeExam.id && m.className === effectiveClass
    );
    if (exact.length > 0) return exact;
    return data.marks.filter((m) => m.className === effectiveClass);
  }, [data.marks, activeExam, effectiveClass]);

  const allSubjectNames = useMemo(() => {
    const set = new Set<string>();
    examMarks.forEach((m) => set.add(m.subjectName));
    return Array.from(set).sort();
  }, [examMarks]);

  const gradingScale = data.school?.gradingScale?.length
    ? data.school.gradingScale
    : DEFAULT_NCTB_GRADING;

  // Compute complete Bangladesh Board Results + Merit List for all students in class
  const computedResults = useMemo<ComputedStudentResult[]>(() => {
    const rawList: ComputedStudentResult[] = classStudents.map((student) => {
      const studentMarks = examMarks
        .filter((m) => m.studentId === student.id)
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

      const fourthSubjectRecord = fourthSubjectName
        ? studentMarks.find((m) => m.subjectName === fourthSubjectName) || null
        : null;
      const compulsoryRecords = studentMarks.filter((m) => m !== fourthSubjectRecord);

      const failedSubjects = compulsoryRecords
        .filter((m) => !m.passed || m.grade === 'F' || m.gpa <= 0)
        .map((m) => m.subjectName);

      const totalObtained = studentMarks.reduce((sum, m) => sum + (Number(m.totalMarks) || 0), 0);
      const totalFull = studentMarks.reduce((sum, m) => sum + (Number(m.fullMarks) || 100), 0);
      const percentage = totalFull > 0 ? Math.round((totalObtained / totalFull) * 1000) / 10 : 0;

      const passed = compulsoryRecords.length > 0 && failedSubjects.length === 0;

      const mainGpaSum = compulsoryRecords.reduce((sum, m) => sum + (Number(m.gpa) || 0), 0);
      const gpaWithoutFourth =
        passed && compulsoryRecords.length > 0
          ? Math.round((mainGpaSum / compulsoryRecords.length) * 100) / 100
          : 0;

      // Bangladesh Education Board 4th Subject Bonus Rule: GP > 2.00 adds (GP - 2.00) to total GP before dividing by compulsory subject count, capped at 5.00
      const fourthBonusPoint =
        passed && fourthSubjectRecord && fourthSubjectRecord.gpa > 2.0
          ? Math.round((fourthSubjectRecord.gpa - 2.0) * 100) / 100
          : 0;

      const finalGpa =
        passed && compulsoryRecords.length > 0
          ? Math.min(5.0, Math.round(((mainGpaSum + fourthBonusPoint) / compulsoryRecords.length) * 100) / 100)
          : 0;

      const finalGrade = gpaToLetterGrade(finalGpa, passed);

      return {
        student,
        subjects: studentMarks,
        fourthSubjectRecord,
        compulsoryRecords,
        totalObtained,
        totalFull,
        percentage,
        gpaWithoutFourth,
        fourthBonusPoint,
        finalGpa,
        finalGrade,
        failedSubjects,
        passed,
        meritRank: null,
      };
    });

    // Assign Merit Positions among passed students (Sort: Final GPA desc -> Total Marks desc -> Roll asc)
    const passedSorted = rawList
      .filter((r) => r.passed && r.subjects.length > 0)
      .sort((a, b) => b.finalGpa - a.finalGpa || b.totalObtained - a.totalObtained || a.student.roll - b.student.roll);

    passedSorted.forEach((res, idx) => {
      res.meritRank = idx + 1;
    });

    return rawList;
  }, [classStudents, examMarks, fourthSubjectName]);

  const classStats = useMemo(() => {
    const withMarks = computedResults.filter((r) => r.subjects.length > 0);
    const passed = withMarks.filter((r) => r.passed);
    const aPlus = passed.filter((r) => r.finalGrade === 'A+').length;
    const failed = withMarks.length - passed.length;
    const passRate = withMarks.length > 0 ? Math.round((passed.length / withMarks.length) * 100) : 0;
    const avgGpa =
      passed.length > 0
        ? (passed.reduce((s, r) => s + r.finalGpa, 0) / passed.length).toFixed(2)
        : '0.00';
    return { total: withMarks.length, passed: passed.length, failed, aPlus, passRate, avgGpa };
  }, [computedResults]);

  const targetTranscripts = useMemo(() => {
    if (batchPrintAll) {
      return computedResults.filter((r) => r.subjects.length > 0);
    }
    const found =
      computedResults.find((r) => r.student.id === selectedStudentId) ||
      computedResults.find((r) => r.subjects.length > 0) ||
      computedResults[0];
    return found ? [found] : [];
  }, [batchPrintAll, computedResults, selectedStudentId]);

  const schoolNameBn = data.school?.nameBn || 'স্মার্ট স্কুল ৩৬০ মডেল একাডেমি';
  const schoolNameEn = data.school?.nameEn || 'Smart School 360 Model Academy';
  const eiinLabel = data.school?.eiin || 'EIIN-197116';

  const handleExportTabulation = (format: 'csv' | 'excel') => {
    if (computedResults.length === 0) return;
    const headers = [
      'Merit',
      'Roll',
      'Student ID',
      'Student Name',
      'Section',
      ...allSubjectNames.map((sub) => `${sub} (Marks/Grade)`),
      'Total Marks',
      '%',
      'GPA (No 4th)',
      '4th Bonus',
      'Final GPA',
      'Grade',
      'Result',
    ];
    const rows = computedResults.map((r) => {
      const subMap = new Map(r.subjects.map((m) => [m.subjectName, `${m.totalMarks} (${m.grade})`]));
      return [
        r.meritRank ? formatOrdinal(r.meritRank, 'en') : '—',
        r.student.roll,
        r.student.studentCode,
        r.student.nameEn,
        r.student.section,
        ...allSubjectNames.map((sub) => subMap.get(sub) || '—'),
        `${r.totalObtained}/${r.totalFull}`,
        `${r.percentage}%`,
        r.gpaWithoutFourth.toFixed(2),
        r.fourthBonusPoint > 0 ? `+${r.fourthBonusPoint.toFixed(2)}` : '0.00',
        r.finalGpa.toFixed(2),
        r.finalGrade,
        r.subjects.length === 0
          ? 'No Marks'
          : r.passed
          ? 'PASSED'
          : `FAILED (${r.failedSubjects.length})`,
      ];
    });

    const filename = `tabulation_${effectiveClass.replace(/\s+/g, '_')}_${activeExam?.term || 'exam'}`;
    if (format === 'csv') {
      exportToCSV(filename, headers, rows);
    } else {
      exportToExcel(filename, `${effectiveClass} Tabulation`, headers, rows);
    }
    void logAudit(
      'EXPORT_TABULATION_SHEET',
      'Certificates & Transcripts',
      `Exported ${format.toUpperCase()} board tabulation sheet for ${effectiveClass} (${computedResults.length} students)`
    );
    pushToast({
      title: language === 'bn' ? 'ট্যাবুলেশন শিট ডাউনলোড হয়েছে' : 'Tabulation sheet exported',
      type: 'success',
    });
  };

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 w-fit">
            <button
              type="button"
              onClick={() => setViewMode('transcript')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'transcript' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileText className="w-4 h-4" />
              {language === 'bn' ? 'বোর্ড মার্কশিট / ট্রান্সক্রিপ্ট' : 'Board Academic Transcript'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tabulation')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'tabulation' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Table2 className="w-4 h-4" />
              {language === 'bn' ? 'মাস্টার ট্যাবুলেশন শিট' : 'Master Tabulation Sheet'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'tabulation' && (
              <>
                <button
                  type="button"
                  onClick={() => handleExportTabulation('csv')}
                  className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportTabulation('excel')}
                  className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                void logAudit(
                  'PRINT_BOARD_TRANSCRIPT',
                  'Certificates & Transcripts',
                  `Printed ${viewMode} for ${effectiveClass} (${activeExam?.title || 'Exam'})`
                );
                window.print();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {viewMode === 'transcript'
                ? batchPrintAll
                  ? language === 'bn'
                    ? `সব মার্কশিট প্রিন্ট (${targetTranscripts.length})`
                    : `Print All (${targetTranscripts.length})`
                  : language === 'bn'
                  ? 'মার্কশিট প্রিন্ট / PDF'
                  : 'Print Transcript / PDF'
                : language === 'bn'
                ? 'ট্যাবুলেশন প্রিন্ট'
                : 'Print Tabulation'}
            </button>
          </div>
        </div>

        {/* Selectors Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {language === 'bn' ? 'পরীক্ষা নির্বাচন' : 'Select Examination'}
            </label>
            <select
              value={activeExam?.id || ''}
              onChange={(e) => {
                setSelectedExamId(e.target.value);
                const ex = data.exams.find((x) => x.id === e.target.value);
                if (ex?.className) setSelectedClass(ex.className);
              }}
              className="w-full rounded-xl glass-control px-3 py-2 text-xs"
            >
              {data.exams.map((ex) => (
                <option key={ex.id} value={ex.id} className="bg-white dark:bg-slate-900">
                  {ex.title} ({ex.className})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {language === 'bn' ? 'শ্রেণি' : 'Class'}
            </label>
            <select
              value={effectiveClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedSection('All');
                setSelectedStudentId('');
              }}
              className="w-full rounded-xl glass-control px-3 py-2 text-xs"
            >
              {CLASSES_LIST.map((c) => (
                <option key={c} value={c} className="bg-white dark:bg-slate-900">
                  {language === 'bn' ? CLASS_BN[c] : c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {language === 'bn' ? 'শাখা' : 'Section'}
            </label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full rounded-xl glass-control px-3 py-2 text-xs"
            >
              <option value="All" className="bg-white dark:bg-slate-900">
                {language === 'bn' ? 'সকল শাখা' : 'All Sections'}
              </option>
              {sections.map((sec) => (
                <option key={sec} value={sec} className="bg-white dark:bg-slate-900">
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {language === 'bn' ? '৪র্থ বিষয় (Optional Bonus)' : '4th Subject (GP > 2.00 Bonus)'}
            </label>
            <select
              value={fourthSubjectName}
              onChange={(e) => setFourthSubjectName(e.target.value)}
              className="w-full rounded-xl glass-control px-3 py-2 text-xs"
            >
              <option value="" className="bg-white dark:bg-slate-900">
                {language === 'bn' ? 'কোনোটি নয় (সব আবশ্যিক)' : 'None (All Compulsory)'}
              </option>
              {allSubjectNames.map((sub) => (
                <option key={sub} value={sub} className="bg-white dark:bg-slate-900">
                  {sub}
                </option>
              ))}
            </select>
          </div>

          {viewMode === 'transcript' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {language === 'bn' ? 'শিক্ষার্থী নির্বাচন' : 'Student'}
              </label>
              <select
                disabled={batchPrintAll}
                value={selectedStudentId || targetTranscripts[0]?.student.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full rounded-xl glass-control px-3 py-2 text-xs disabled:opacity-50"
              >
                {computedResults.map((r) => (
                  <option key={r.student.id} value={r.student.id} className="bg-white dark:bg-slate-900">
                    #{r.student.roll} · {language === 'bn' ? r.student.nameBn : r.student.nameEn}
                    {r.meritRank ? ` (${formatOrdinal(r.meritRank, 'en')})` : r.subjects.length > 0 ? ' (Fail)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Extra header customization & batch print toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <input
              type="text"
              value={language === 'bn' ? boardNameBn : boardNameEn}
              onChange={(e) =>
                language === 'bn' ? setBoardNameBn(e.target.value) : setBoardNameEn(e.target.value)
              }
              className="rounded-lg glass-control px-3 py-1.5 text-xs min-w-[260px]"
              placeholder="Board / Header Subtitle"
            />
            {viewMode === 'transcript' && (
              <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={batchPrintAll}
                  onChange={(e) => setBatchPrintAll(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                {language === 'bn'
                  ? `সম্পূর্ণ শ্রেণির ব্যাচ প্রিন্ট (${computedResults.filter((r) => r.subjects.length > 0).length} জন)`
                  : `Batch Print Whole Class (${computedResults.filter((r) => r.subjects.length > 0).length} transcripts)`}
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-slate-600 dark:text-slate-300">
              {language === 'bn' ? 'মোট পরীক্ষার্থী:' : 'Examinees:'} <strong>{classStats.total}</strong>
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">
              {language === 'bn' ? 'পাস:' : 'Passed:'} <strong>{classStats.passed}</strong> ({classStats.passRate}%)
            </span>
            <span className="text-orange-600 dark:text-orange-400">
              A+: <strong>{classStats.aPlus}</strong>
            </span>
            <span className="text-rose-600 dark:text-rose-400">
              {language === 'bn' ? 'ফেল:' : 'Failed:'} <strong>{classStats.failed}</strong>
            </span>
            <span className="text-blue-600 dark:text-blue-400">
              Avg GPA: <strong>{classStats.avgGpa}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* ================= VIEW 1: BOARD STANDARD ACADEMIC TRANSCRIPT ================= */}
      {viewMode === 'transcript' && (
        <div className="space-y-8">
          {targetTranscripts.length === 0 ? (
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
              <Award className="w-10 h-10 text-orange-500 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'এই শ্রেণির কোনো পরীক্ষার নম্বর পাওয়া যায়নি' : 'No Exam Marks Found for This Class'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {language === 'bn'
                  ? 'পরীক্ষা ও ফলাফল মডিউল থেকে নম্বর এন্ট্রি করলে এখানে বোর্ড ফরম্যাট মার্কশিট স্বয়ংক্রিয়ভাবে তৈরি হবে।'
                  : 'Enter marks in the Exams & Results module to generate Board-standard transcripts here.'}
              </p>
            </div>
          ) : (
            targetTranscripts.map((res, idx) => (
              <div
                key={res.student.id}
                className={`print-surface bg-white text-slate-900 rounded-2xl shadow-lg border-2 border-slate-800 p-6 sm:p-8 max-w-4xl mx-auto ${
                  idx > 0 ? 'print-page-break' : ''
                }`}
              >
                {/* Inner decorative double border */}
                <div className="border border-slate-400 p-5 sm:p-6 space-y-5 relative">
                  {/* Top Header + Board Grading Table */}
                  <div className="flex flex-col md:flex-row items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
                    <div className="flex-1 flex flex-col md:flex-row items-center md:items-start gap-4 text-center md:text-left">
                      <InstitutionLogo
                        src={data.school?.branding?.logoDataUrl}
                        alt={schoolNameEn}
                        size="xl"
                      />
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-widest text-orange-700">
                          {language === 'bn' ? boardNameBn : boardNameEn}
                        </p>
                        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-950 mt-0.5">
                          {schoolNameBn}
                        </h2>
                        <p className="text-xs font-semibold text-slate-700">{schoolNameEn}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {eiinLabel} · {data.school?.address || 'Dhaka, Bangladesh'}
                        </p>
                        <div className="mt-3 inline-block border-2 border-slate-900 px-4 py-1 rounded-md">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-950">
                            {language === 'bn'
                              ? `একাডেমিক ট্রান্সক্রিপ্ট / নম্বরপত্র — ${activeExam?.title || 'বার্ষিক পরীক্ষা'}`
                              : `ACADEMIC TRANSCRIPT — ${activeExam?.title || 'ANNUAL EXAMINATION'}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Official NCTB Grading Scale Mini-Table */}
                    <table className="text-[10px] border-collapse border border-slate-700 shrink-0 w-48 mx-auto md:mx-0">
                      <thead>
                        <tr className="bg-slate-100 text-slate-900">
                          <th className="border border-slate-600 px-1.5 py-0.5">Interval</th>
                          <th className="border border-slate-600 px-1.5 py-0.5">Grade</th>
                          <th className="border border-slate-600 px-1.5 py-0.5">GP</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono text-center">
                        {gradingScale.map((g) => (
                          <tr key={g.grade}>
                            <td className="border border-slate-400 px-1.5 py-0.5">
                              {g.minMarks}-{g.maxMarks}
                            </td>
                            <td className="border border-slate-400 px-1.5 py-0.5 font-bold">{g.grade}</td>
                            <td className="border border-slate-400 px-1.5 py-0.5">{g.gpa.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Student Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-xs">
                    <div className="sm:col-span-9 grid grid-cols-2 gap-x-6 gap-y-1.5">
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'শিক্ষার্থীর নাম:' : 'Student Name:'}</span>{' '}
                        <strong className="text-slate-950">
                          {res.student.nameBn} ({res.student.nameEn})
                        </strong>
                      </p>
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'শিক্ষার্থী আইডি:' : 'Student ID:'}</span>{' '}
                        <strong className="font-mono">{res.student.studentCode}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'অভিভাবক:' : 'Father/Guardian:'}</span>{' '}
                        <strong>{res.student.guardianName}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'শ্রেণি ও শাখা:' : 'Class & Section:'}</span>{' '}
                        <strong>
                          {language === 'bn' ? CLASS_BN[res.student.className] || res.student.className : res.student.className} ({res.student.section})
                        </strong>
                      </p>
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'রোল নম্বর:' : 'Roll No:'}</span>{' '}
                        <strong className="font-mono">#{res.student.roll}</strong> ·{' '}
                        <span className="text-slate-500">{language === 'bn' ? 'বিভাগ:' : 'Group:'}</span>{' '}
                        <strong>{res.student.group}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500">{language === 'bn' ? 'মেধাক্রম (Merit):' : 'Merit Position:'}</span>{' '}
                        <strong className={res.meritRank ? 'text-emerald-700' : 'text-rose-600'}>
                          {res.meritRank
                            ? `${formatOrdinal(res.meritRank, language)} (Out of ${classStats.total})`
                            : language === 'bn'
                            ? 'অকৃতকার্য (N/A)'
                            : 'Not Ranked (Failed)'}
                        </strong>
                      </p>
                    </div>
                    <div className="sm:col-span-3 flex justify-end gap-2 items-center">
                      {res.student.photoUrl && (
                        <img
                          src={res.student.photoUrl}
                          alt={res.student.nameEn}
                          className="w-16 h-18 rounded-lg object-cover border border-slate-400"
                        />
                      )}
                      <div className="p-1 border border-slate-300 bg-white rounded">
                        <QRCodeSVG
                          value={`MARK:${activeExam?.id || 'EXAM'}:${res.student.studentCode}`}
                          size={58}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Subject-Wise Marks Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse border border-slate-800">
                      <thead>
                        <tr className="bg-slate-900 text-white text-center">
                          <th className="border border-slate-700 px-2 py-2 w-10">Sl.</th>
                          <th className="border border-slate-700 px-3 py-2 text-left">
                            {language === 'bn' ? 'বিষয়ের নাম (Subject)' : 'Name of Subjects'}
                          </th>
                          <th className="border border-slate-700 px-2 py-2">Full</th>
                          <th className="border border-slate-700 px-2 py-2">CQ/Th</th>
                          <th className="border border-slate-700 px-2 py-2">MCQ</th>
                          <th className="border border-slate-700 px-2 py-2">Prac</th>
                          <th className="border border-slate-700 px-2 py-2">Total</th>
                          <th className="border border-slate-700 px-2 py-2">Grade</th>
                          <th className="border border-slate-700 px-2 py-2">GP</th>
                          <th className="border border-slate-700 px-2 py-2">GPA (No 4th)</th>
                          <th className="border border-slate-700 px-2 py-2 bg-orange-700">Final GPA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {res.compulsoryRecords.map((m, i) => {
                          const isFail = !m.passed || m.grade === 'F' || m.gpa <= 0;
                          return (
                            <tr
                              key={m.id}
                              className={isFail ? 'bg-rose-50 text-rose-900 font-semibold' : 'even:bg-slate-50/70'}
                            >
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {i + 1}
                              </td>
                              <td className="border border-slate-400 px-3 py-1.5 font-medium">
                                {m.subjectName}
                                {isFail && (
                                  <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold">
                                    FAIL
                                  </span>
                                )}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {m.fullMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {m.theoryMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {m.mcqMarks ?? '—'}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {m.practicalMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold">
                                {m.totalMarks}
                              </td>
                              <td
                                className={`border border-slate-400 px-2 py-1.5 text-center font-bold ${
                                  isFail ? 'text-rose-700' : 'text-slate-900'
                                }`}
                              >
                                {m.grade}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {m.gpa.toFixed(2)}
                              </td>
                              {i === 0 && (
                                <>
                                  <td
                                    rowSpan={res.compulsoryRecords.length}
                                    className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold text-sm align-middle bg-slate-50"
                                  >
                                    {res.gpaWithoutFourth.toFixed(2)}
                                  </td>
                                  <td
                                    rowSpan={res.compulsoryRecords.length + (res.fourthSubjectRecord ? 2 : 0)}
                                    className={`border border-slate-400 px-2 py-1.5 text-center font-mono font-extrabold text-base align-middle ${
                                      res.passed ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                    }`}
                                  >
                                    <div>{res.finalGpa.toFixed(2)}</div>
                                    <div className="text-xs mt-0.5">({res.finalGrade})</div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}

                        {/* 4th Subject (Optional) Row */}
                        {res.fourthSubjectRecord && (
                          <>
                            <tr className="bg-amber-50/80 font-semibold text-amber-950">
                              <td colSpan={10} className="border border-slate-400 px-3 py-1 text-[11px] uppercase tracking-wider">
                                {language === 'bn'
                                  ? 'অতিরিক্ত বিষয় / ৪র্থ বিষয় (GP 2.00 এর উপরের পয়েন্ট বোনাস হিসেবে যোগ হয়েছে)'
                                  : 'Additional / 4th Subject (Grade Point above 2.00 added as bonus)'}
                              </td>
                            </tr>
                            <tr className="bg-amber-50/40">
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                4th
                              </td>
                              <td className="border border-slate-400 px-3 py-1.5 font-semibold">
                                {res.fourthSubjectRecord.subjectName}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {res.fourthSubjectRecord.fullMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {res.fourthSubjectRecord.theoryMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {res.fourthSubjectRecord.mcqMarks ?? '—'}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {res.fourthSubjectRecord.practicalMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold">
                                {res.fourthSubjectRecord.totalMarks}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-bold">
                                {res.fourthSubjectRecord.grade}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                                {res.fourthSubjectRecord.gpa.toFixed(2)}
                              </td>
                              <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold text-amber-800">
                                +{res.fourthBonusPoint.toFixed(2)}
                              </td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-300 rounded-lg p-3 text-xs font-mono">
                    <div>
                      <span className="text-slate-500 block text-[10px]">TOTAL MARKS</span>
                      <strong className="text-sm text-slate-950">
                        {res.totalObtained} / {res.totalFull} ({res.percentage}%)
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">RESULT STATUS</span>
                      <strong className={res.passed ? 'text-sm text-emerald-700' : 'text-sm text-rose-700'}>
                        {res.passed ? 'PASSED' : `FAILED (${res.failedSubjects.length} Sub)`}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">MERIT POSITION</span>
                      <strong className="text-sm text-slate-950">
                        {res.meritRank ? formatOrdinal(res.meritRank, language) : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">PUBLICATION DATE</span>
                      <strong className="text-sm text-slate-950">
                        {formatBDDate(activeExam?.endDate || new Date().toISOString().slice(0, 10), language)}
                      </strong>
                    </div>
                  </div>

                  {/* 3 Official Signature Lines */}
                  <div className="grid grid-cols-3 gap-6 pt-10 text-center text-xs text-slate-700">
                    <div className="border-t border-slate-500 pt-1.5 font-semibold">
                      {language === 'bn' ? 'শ্রেণি শিক্ষক' : 'Class Teacher'}
                    </div>
                    <div className="border-t border-slate-500 pt-1.5 font-semibold">
                      {language === 'bn' ? 'পরীক্ষা নিয়ন্ত্রক' : 'Controller of Exams'}
                    </div>
                    <div className="border-t border-slate-500 pt-1.5 font-semibold">
                      {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Headmaster / Principal'}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ================= VIEW 2: BOARD FORMAT MASTER TABULATION SHEET ================= */}
      {viewMode === 'tabulation' && (
        <div className="print-surface bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 overflow-hidden">
          <div className="text-center border-b border-slate-200 dark:border-slate-800 pb-3">
            <InstitutionLogo
              src={data.school?.branding?.logoDataUrl}
              alt={schoolNameEn}
              size="md"
              className="mx-auto mb-2"
            />
            <h2 className="font-display text-lg font-bold">{schoolNameBn} ({schoolNameEn})</h2>
            <p className="text-xs text-slate-500">
              {eiinLabel} · {language === 'bn' ? 'মাস্টার ট্যাবুলেশন শিট ও মেধাতালিকা' : 'Master Tabulation Sheet & Merit List'} —{' '}
              {activeExam?.title || 'Examination'} · {language === 'bn' ? CLASS_BN[effectiveClass] || effectiveClass : effectiveClass}
              {selectedSection !== 'All' ? ` (${selectedSection})` : ''}
            </p>
          </div>

          {computedResults.length === 0 || allSubjectNames.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              <Users className="w-8 h-8 mx-auto mb-2 text-slate-400" />
              {language === 'bn'
                ? 'এই শ্রেণি ও পরীক্ষার জন্য এখনও কোনো নম্বর এন্ট্রি হয়নি।'
                : 'No marks recorded yet for this class and examination.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-300 dark:border-slate-700">
                <thead>
                  <tr className="bg-slate-900 text-white text-center">
                    <th className="border border-slate-700 px-2 py-2">Roll</th>
                    <th className="border border-slate-700 px-2.5 py-2 text-left min-w-[150px]">
                      {language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}
                    </th>
                    {allSubjectNames.map((sub) => (
                      <th key={sub} className="border border-slate-700 px-2 py-2 whitespace-nowrap">
                        {sub}
                        {sub === fourthSubjectName && (
                          <span className="block text-[9px] text-amber-300">(4th)</span>
                        )}
                      </th>
                    ))}
                    <th className="border border-slate-700 px-2 py-2">Total</th>
                    <th className="border border-slate-700 px-2 py-2">GPA</th>
                    <th className="border border-slate-700 px-2 py-2">Grade</th>
                    <th className="border border-slate-700 px-2 py-2">Result</th>
                    <th className="border border-slate-700 px-2 py-2 bg-orange-700">Merit</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {computedResults.map((r) => {
                    const subMap = new Map<string, MarkRecord>(r.subjects.map((m) => [m.subjectName, m]));
                    return (
                      <tr
                        key={r.student.id}
                        className={`hover:bg-orange-50/40 dark:hover:bg-orange-950/20 ${
                          !r.passed && r.subjects.length > 0 ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                        }`}
                      >
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-bold">
                          {r.student.roll}
                        </td>
                        <td className="border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {language === 'bn' ? r.student.nameBn : r.student.nameEn}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">{r.student.studentCode}</div>
                        </td>
                        {allSubjectNames.map((sub) => {
                          const rec = subMap.get(sub);
                          const isFail = rec && (!rec.passed || rec.grade === 'F' || rec.gpa <= 0);
                          return (
                            <td
                              key={sub}
                              className={`border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center ${
                                isFail
                                  ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-bold'
                                  : ''
                              }`}
                            >
                              {rec ? (
                                <>
                                  <span>{rec.totalMarks}</span>
                                  <span className="ml-1 text-[10px] opacity-80">({rec.grade})</span>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                          );
                        })}
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-bold">
                          {r.subjects.length > 0 ? `${r.totalObtained}` : '—'}
                        </td>
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-bold">
                          {r.subjects.length > 0 ? r.finalGpa.toFixed(2) : '—'}
                        </td>
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-bold">
                          {r.subjects.length > 0 ? r.finalGrade : '—'}
                        </td>
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-sans">
                          {r.subjects.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : r.passed ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                              PASS
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold text-[10px]">
                              FAIL ({r.failedSubjects.length})
                            </span>
                          )}
                        </td>
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center font-bold text-orange-700 dark:text-orange-400">
                          {r.meritRank ? formatOrdinal(r.meritRank, language) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
