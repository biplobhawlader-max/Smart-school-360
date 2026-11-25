import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calculator,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Printer,
  Settings2,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { ExamAnalyticsDashboard } from '../components/ExamAnalyticsDashboard';
import { ExamResultSetupPanel } from '../components/ExamResultSetupPanel';
import { useSchool } from '../context/SchoolContext';
import {
  evaluateSubjectResult,
  GPA4_GRADING_SCALE,
  resolveExamResultConfig,
} from '../lib/examConfig';
import {
  calculateGrade,
  CLASS_BN,
  CLASSES_LIST,
  DEFAULT_NCTB_GRADING,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  getTodayISO,
} from '../lib/utils';
import { Examination, GradeRule, Student } from '../types';

export const ExamsModule: React.FC = () => {
  const {
    data,
    language,
    darkMode,
    createRecord,
    updateRecord,
    updateSchoolSettings,
    logAudit,
    pushToast,
    effectiveRole,
  } = useSchool();

  const [tab, setTab] = useState<'results' | 'analytics' | 'exams' | 'setup' | 'grading'>('results');
  const [selectedExamId, setSelectedExamId] = useState<string>('All');
  const [selectedClass, setSelectedClass] = useState<string>('All');
  const [examModal, setExamModal] = useState(false);
  const [markModal, setMarkModal] = useState(false);
  const [reportCardStudent, setReportCardStudent] = useState<Student | null>(null);

  const examConfig = useMemo(
    () => resolveExamResultConfig(data.school?.examResultConfig),
    [data.school?.examResultConfig]
  );

  const enabledComponents = useMemo(
    () => examConfig.components.filter((c) => c.enabled),
    [examConfig.components]
  );

  const defaultFullMarks = useMemo(
    () => enabledComponents.reduce((sum, c) => sum + (Number(c.maxMarks) || 0), 0) || 100,
    [enabledComponents]
  );

  const gradingScale: GradeRule[] = useMemo(
    () => (data.school?.gradingScale?.length ? data.school.gradingScale : DEFAULT_NCTB_GRADING),
    [data.school?.gradingScale]
  );
  const [editableScale, setEditableScale] = useState<GradeRule[]>(gradingScale);

  useEffect(() => {
    setEditableScale(gradingScale);
  }, [gradingScale]);

  const [examForm, setExamForm] = useState({
    title: '',
    term: 'Final',
    className: 'Class 9',
    startDate: getTodayISO(),
    endDate: getTodayISO(),
    status: 'Upcoming' as Examination['status'],
    fullMarks: 100,
    passPercent: 33,
    weightagePercent: 50,
  });

  const [markForm, setMarkForm] = useState({
    examId: data.exams[0]?.id || '',
    studentId: data.students[0]?.id || '',
    subjectName: data.academics[0]?.subjectName || 'পদার্থবিজ্ঞান (Physics)',
    cq: 42,
    mcq: 20,
    practical: 22,
    sba: 16,
    fullMarks: defaultFullMarks,
  });

  const canEnterMarks = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(effectiveRole);
  const canEditGrading = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const filteredMarks = useMemo(
    () =>
      data.marks.filter((m) => {
        if (selectedExamId !== 'All' && m.examId !== selectedExamId) return false;
        if (selectedClass !== 'All' && m.className !== selectedClass) return false;
        return true;
      }),
    [data.marks, selectedExamId, selectedClass]
  );

  // Automatic Merit List & Failed Subject Detection honoring configured tie-breaker & grading rules
  const meritList = useMemo(() => {
    const byStudent = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        studentCode: string;
        className: string;
        roll: number;
        totalObtained: number;
        totalFull: number;
        gpaSum: number;
        subjectsCount: number;
        failedSubjects: string[];
      }
    >();

    for (const m of filteredMarks) {
      const entry = byStudent.get(m.studentId) || {
        studentId: m.studentId,
        studentName: m.studentName,
        studentCode: m.studentCode || '',
        className: m.className,
        roll: m.roll || 0,
        totalObtained: 0,
        totalFull: 0,
        gpaSum: 0,
        subjectsCount: 0,
        failedSubjects: [],
      };
      entry.totalObtained += m.totalMarks;
      entry.totalFull += m.fullMarks;
      entry.gpaSum += m.gpa;
      entry.subjectsCount += 1;
      if (!m.passed) entry.failedSubjects.push(m.subjectName);
      byStudent.set(m.studentId, entry);
    }

    const maxGpaCap = examConfig.evaluationMode === 'gpa_4' ? 4.0 : 5.0;

    return Array.from(byStudent.values())
      .map((s) => {
        const failed = s.failedSubjects.length > 0;
        const avgGpa = failed
          ? 0
          : s.subjectsCount > 0
          ? Math.min(maxGpaCap, s.gpaSum / s.subjectsCount)
          : 0;
        const pct = s.totalFull > 0 ? (s.totalObtained / s.totalFull) * 100 : 0;
        const overallGrade = failed
          ? 'F'
          : calculateGrade(s.totalObtained, s.totalFull, gradingScale).grade;
        return { ...s, avgGpa, pct, overallGrade, failed };
      })
      .sort((a, b) => {
        if (a.failed !== b.failed) return a.failed ? 1 : -1;
        if (examConfig.meritTieBreaker === 'total_marks') {
          if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
          return b.avgGpa - a.avgGpa;
        }
        if (examConfig.meritTieBreaker === 'gpa_then_roll') {
          if (b.avgGpa !== a.avgGpa) return b.avgGpa - a.avgGpa;
          return a.roll - b.roll;
        }
        if (b.avgGpa !== a.avgGpa) return b.avgGpa - a.avgGpa;
        return b.totalObtained - a.totalObtained;
      });
  }, [filteredMarks, gradingScale, examConfig.meritTieBreaker, examConfig.evaluationMode]);

  const resultSummary = useMemo(() => {
    const total = meritList.length;
    const passed = meritList.filter((m) => !m.failed).length;
    const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
    const avgGpa =
      passed > 0
        ? (
            meritList.filter((m) => !m.failed).reduce((s, r) => s + r.avgGpa, 0) / passed
          ).toFixed(2)
        : '0.00';
    return { total, passed, passRate, avgGpa };
  }, [meritList]);

  const liveMarkPreview = useMemo(
    () =>
      evaluateSubjectResult(
        {
          cq: markForm.cq,
          mcq: markForm.mcq,
          practical: markForm.practical,
          sba: markForm.sba,
          fullMarksOverride: markForm.fullMarks,
        },
        examConfig,
        gradingScale
      ),
    [markForm, examConfig, gradingScale]
  );

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('exams', {
        title: examForm.title.trim().slice(0, 150),
        term: examForm.term.trim().slice(0, 60),
        className: examForm.className,
        startDate: examForm.startDate,
        endDate: examForm.endDate,
        status: examForm.status,
        fullMarks: Math.max(10, Math.min(500, Number(examForm.fullMarks) || 100)),
        passPercent: Math.max(0, Math.min(100, Number(examForm.passPercent) || examConfig.overallPassPercent)),
        weightagePercent: Math.max(0, Math.min(100, Number(examForm.weightagePercent) || 100)),
      });
      await logAudit('CREATE_EXAM', 'Exams', `Created examination ${examForm.title} (${examForm.weightagePercent}% weightage)`);
      pushToast({ title: language === 'bn' ? 'নতুন পরীক্ষা যুক্ত হয়েছে' : 'Examination created', type: 'success' });
      setExamModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleToggleExamStatus = async (ex: Examination, nextStatus: Examination['status']) => {
    if (!canEnterMarks) return;
    try {
      await updateRecord('exams', ex.id, { status: nextStatus });
      await logAudit('UPDATE_EXAM_STATUS', 'Exams', `Changed ${ex.title} status -> ${nextStatus}`);
      pushToast({
        title:
          language === 'bn'
            ? `${ex.title}-এর স্ট্যাটাস এখন ${nextStatus}`
            : `${ex.title} marked as ${nextStatus}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleEnterMark = async (e: React.FormEvent) => {
    e.preventDefault();
    const exam = data.exams.find((x) => x.id === markForm.examId) || data.exams[0];
    const student = data.students.find((s) => s.id === markForm.studentId) || data.students[0];
    if (!exam || !student) return;

    const cqComp = examConfig.components.find((c) => c.key === 'cq');
    const mcqComp = examConfig.components.find((c) => c.key === 'mcq');
    const practicalComp = examConfig.components.find((c) => c.key === 'practical');
    const sbaComp = examConfig.components.find((c) => c.key === 'sba');

    const theoryMarks = cqComp?.enabled ? Math.max(0, Number(markForm.cq) || 0) : 0;
    const mcqMarks = mcqComp?.enabled ? Math.max(0, Number(markForm.mcq) || 0) : 0;
    const practicalMarks = practicalComp?.enabled ? Math.max(0, Number(markForm.practical) || 0) : 0;
    const sbaMarks = sbaComp?.enabled ? Math.max(0, Number(markForm.sba) || 0) : 0;

    const calc = evaluateSubjectResult(
      {
        cq: theoryMarks,
        mcq: mcqMarks,
        practical: practicalMarks,
        sba: sbaMarks,
        fullMarksOverride: markForm.fullMarks,
      },
      examConfig,
      gradingScale
    );

    try {
      await createRecord('marks', {
        examId: exam.id,
        examTitle: exam.title,
        studentId: student.id,
        studentName: student.nameBn,
        studentCode: student.studentCode,
        className: student.className,
        section: student.section,
        roll: student.roll,
        subjectName: markForm.subjectName,
        theoryMarks,
        mcqMarks,
        practicalMarks,
        sbaMarks,
        graceMarks: calc.graceApplied,
        totalMarks: calc.finalTotal,
        fullMarks: calc.fullMarks,
        grade: calc.grade,
        gpa: calc.gpa,
        passed: calc.passed,
      });
      await logAudit(
        'ENTER_MARKS',
        'Exams',
        `Entered ${calc.finalTotal}/${calc.fullMarks} (${calc.grade}) for ${student.nameEn} in ${markForm.subjectName}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `নম্বর সংরক্ষিত — গ্রেড ${calc.grade} (GPA ${calc.gpa.toFixed(2)})`
            : `Marks saved — Grade ${calc.grade} (GPA ${calc.gpa.toFixed(2)})`,
        message:
          calc.graceApplied > 0
            ? language === 'bn'
              ? `স্মার্ট গ্রেস +${calc.graceApplied} নম্বর প্রয়োগ হয়েছে`
              : `Smart grace +${calc.graceApplied} mark(s) applied`
            : undefined,
        type: 'success',
      });
      setMarkModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleSaveGradingScale = async () => {
    try {
      const cleaned = [...editableScale]
        .filter((r) => r.grade.trim().length > 0)
        .sort((a, b) => b.minMarks - a.minMarks);
      await updateSchoolSettings({ gradingScale: cleaned });
      await logAudit('UPDATE_GRADING_SCALE', 'Exams', `Updated institutional grading scale (${cleaned.length} bands)`);
      pushToast({ title: language === 'bn' ? 'গ্রেডিং নীতিমালা সংরক্ষিত হয়েছে' : 'Grading rules saved', type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleExportMerit = (format: 'csv' | 'excel') => {
    const headers = ['Rank', 'Student ID', 'Student Name', 'Class', 'Total Marks', 'Percentage', 'GPA', 'Grade', 'Failed Subjects'];
    const rows = meritList.map((m, idx) => [
      m.failed ? 'Fail' : idx + 1,
      m.studentCode,
      m.studentName,
      m.className,
      `${m.totalObtained}/${m.totalFull}`,
      `${m.pct.toFixed(1)}%`,
      m.avgGpa.toFixed(2),
      m.overallGrade,
      m.failedSubjects.join('; ') || 'None',
    ]);
    if (format === 'excel') {
      exportToExcel('smart-school-360-merit-list.xls', 'Merit List & Tabulation', headers, rows);
    } else {
      exportToCSV('smart-school-360-merit-list.csv', headers, rows);
    }
  };

  const totalExamWeightage = useMemo(
    () =>
      data.exams
        .filter((e) => selectedClass === 'All' || e.className === selectedClass)
        .reduce((sum, e) => sum + (Number(e.weightagePercent) || 0), 0),
    [data.exams, selectedClass]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'স্মার্ট পরীক্ষা, ফলাফল ও সেটআপ ব্যবস্থাপনা' : 'Smart Exams, Results & Setup'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `সক্রিয় নীতিমালা: ${examConfig.passStrategy === 'component_wise' ? 'অংশভিত্তিক পাস' : 'সম্মিলিত পাস'} · পাস ${examConfig.overallPassPercent}% · পূর্ণমান ${defaultFullMarks}`
              : `Active Policy: ${examConfig.passStrategy === 'component_wise' ? 'Component-Wise Pass' : 'Combined Pass'} · Pass ${examConfig.overallPassPercent}% · Full ${defaultFullMarks}`}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-1 self-start">
          {[
            { id: 'results', label: language === 'bn' ? 'মেধা তালিকা ও ফলাফল' : 'Merit & Results', icon: Award },
            { id: 'analytics', label: language === 'bn' ? 'পরীক্ষা অ্যানালিটিক্স' : 'Exam Analytics', icon: BarChart3 },
            { id: 'exams', label: language === 'bn' ? 'পরীক্ষা ও ওয়েটেজ' : 'Exams & Weight', icon: FileSpreadsheet },
            { id: 'setup', label: language === 'bn' ? 'স্মার্ট সেটআপ' : 'Result Setup', icon: Sliders },
            { id: 'grading', label: language === 'bn' ? 'গ্রেডিং নীতি' : 'Grading Scale', icon: Settings2 },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MERIT LIST & RESULTS */}
      {tab === 'results' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'মূল্যায়িত শিক্ষার্থী' : 'Students Evaluated'}</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">{resultSummary.total}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'উত্তীর্ণ শিক্ষার্থী' : 'Passed Students'}</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">{resultSummary.passed}</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'পাসের হার' : 'Pass Rate'}</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold text-blue-700 dark:text-blue-400">{resultSummary.passRate}%</p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{language === 'bn' ? 'গড় জিপিএ (উত্তীর্ণ)' : 'Average GPA (Pass)'}</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">{resultSummary.avgGpa}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল পরীক্ষা' : 'All Examinations'}</option>
                {data.exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.title}</option>
                ))}
              </select>

              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] || c : c}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportMerit('csv')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => handleExportMerit('excel')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Excel
              </button>
              {canEnterMarks && (
                <button
                  type="button"
                  onClick={() => {
                    setMarkForm((prev) => ({
                      ...prev,
                      examId: data.exams[0]?.id || '',
                      studentId: data.students[0]?.id || '',
                      fullMarks: defaultFullMarks,
                    }));
                    setMarkModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'স্মার্ট নম্বর এন্ট্রি' : 'Enter Marks'}
                </button>
              )}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'মেধাক্রম' : 'Merit Rank'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থী' : 'Student'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'মোট নম্বর' : 'Total Marks'}</th>
                    <th className="px-4 py-3 text-right">
                      {examConfig.evaluationMode === 'percentage' ? '%' : 'GPA'}
                    </th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'গ্রেড / অবস্থান' : 'Grade / Alert'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'মার্কশিট' : 'Report Card'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {meritList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                        {language === 'bn'
                          ? 'নির্বাচিত ফিল্টারে এখনো কোনো নম্বর এন্ট্রি হয়নি।'
                          : 'No marks recorded for the selected filters yet.'}
                      </td>
                    </tr>
                  )}
                  {meritList.map((row, idx) => {
                    const stObj = data.students.find((s) => s.id === row.studentId) || null;
                    return (
                      <tr key={row.studentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {row.failed ? '—' : `#${idx + 1}`}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{row.studentName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {row.studentCode} · {language === 'bn' ? `রোল ${row.roll}` : `Roll ${row.roll}`}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {language === 'bn' ? CLASS_BN[row.className] || row.className : row.className}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                          {row.totalObtained} / {row.totalFull}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {examConfig.evaluationMode === 'percentage'
                            ? `${row.pct.toFixed(1)}%`
                            : row.avgGpa.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-semibold text-xs ${row.failed ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {row.overallGrade}
                          </span>
                          {row.failed && (
                            <p className="text-[11px] text-red-500 mt-0.5">
                              Fail: {row.failedSubjects.join(', ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => stObj && setReportCardStudent(stObj)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            {language === 'bn' ? 'মার্কশিট' : 'Transcript'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXAM ANALYTICS DASHBOARD */}
      {tab === 'analytics' && (
        <ExamAnalyticsDashboard
          marks={data.marks}
          exams={data.exams}
          students={data.students}
          gradingScale={gradingScale}
          examConfig={examConfig}
          language={language}
          darkMode={darkMode}
          selectedExamId={selectedExamId}
          selectedClass={selectedClass}
          onSelectExam={setSelectedExamId}
          onSelectClass={setSelectedClass}
          onOpenReportCard={(student) => setReportCardStudent(student)}
          canEnterMarks={canEnterMarks}
          onOpenEnterMarks={() => {
            setMarkForm((prev) => ({
              ...prev,
              examId: selectedExamId !== 'All' ? selectedExamId : data.exams[0]?.id || '',
              studentId: data.students[0]?.id || '',
              fullMarks: defaultFullMarks,
            }));
            setMarkModal(true);
          }}
        />
      )}

      {/* TAB 3: EXAMS & WEIGHTAGE */}
      {tab === 'exams' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {language === 'bn'
                ? `মোট নির্ধারিত পরীক্ষা: ${data.exams.length}টি · সমন্বিত ওয়েটেজ: ${totalExamWeightage}%`
                : `Configured Exams: ${data.exams.length} · Combined Weightage: ${totalExamWeightage}%`}
            </p>
            {canEnterMarks && (
              <button
                type="button"
                onClick={() => {
                  setExamForm((prev) => ({
                    ...prev,
                    fullMarks: defaultFullMarks,
                    passPercent: examConfig.overallPassPercent,
                  }));
                  setExamModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'নতুন পরীক্ষা তৈরি করুন' : 'Create Examination'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.exams.map((ex) => (
              <div key={ex.id} className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                    {ex.term} · {language === 'bn' ? CLASS_BN[ex.className] || ex.className : ex.className} ·{' '}
                    <span
                      className={
                        ex.status === 'Published'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ex.status === 'Ongoing'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }
                    >
                      {ex.status}
                    </span>
                  </p>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">{ex.title}</h3>
                  <p className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatBDDate(ex.startDate, language)} — {formatBDDate(ex.endDate, language)}
                    {' · '}
                    {language === 'bn' ? 'পূর্ণমান ' : 'Full '}
                    {ex.fullMarks ?? defaultFullMarks}
                    {' · '}
                    {language === 'bn' ? 'ওয়েটেজ ' : 'Weight '}
                    {ex.weightagePercent ?? 100}%
                  </p>
                </div>

                {canEnterMarks && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {language === 'bn' ? 'ফলাফল প্রকাশ স্ট্যাটাস:' : 'Publication Status:'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(['Upcoming', 'Ongoing', 'Published'] as Examination['status'][]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleToggleExamStatus(ex, st)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            ex.status === st
                              ? st === 'Published'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-700 text-white'
                              : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: SMART CUSTOMIZABLE EXAM & RESULT SETUP STUDIO */}
      {tab === 'setup' && (
        <ExamResultSetupPanel
          canEdit={canEditGrading}
          gradingScale={editableScale}
          onApplyPresetScale={(scale) => setEditableScale(scale)}
        />
      )}

      {/* TAB 4: CUSTOMIZABLE GRADING SCALE */}
      {tab === 'grading' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'কাস্টমাইজযোগ্য গ্রেডিং সিস্টেম' : 'Configurable Grading System'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {language === 'bn'
                  ? 'নম্বর সীমা, GPA পয়েন্ট, মন্তব্য পরিবর্তন করুন অথবা নতুন গ্রেড ব্যান্ড যোগ/বাতিল করুন।'
                  : 'Customize percentage bands, GPA points, remarks, or switch between NCTB 5.0 and GPA 4.0 scales.'}
              </p>
            </div>
            {canEditGrading && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditableScale(DEFAULT_NCTB_GRADING)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  NCTB 5.0
                </button>
                <button
                  type="button"
                  onClick={() => setEditableScale(GPA4_GRADING_SCALE)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  GPA 4.0
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditableScale((prev) => [
                      ...prev,
                      { grade: 'B-', gpa: 2.5, minMarks: 45, maxMarks: 49, remarks: 'Fair' },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'গ্রেড যোগ' : 'Add Band'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveGradingScale()}
                  className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'নীতিমালা সংরক্ষণ' : 'Save Scale'}
                </button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-2">Grade</th>
                  <th className="py-2 px-2">Min %</th>
                  <th className="py-2 px-2">Max %</th>
                  <th className="py-2 px-2">GPA Point</th>
                  <th className="py-2 px-2">Remarks</th>
                  {canEditGrading && <th className="py-2 pl-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {editableScale.map((rule, idx) => (
                  <tr key={`${rule.grade}-${idx}`}>
                    <td className="py-2 pr-2">
                      <input
                        disabled={!canEditGrading}
                        value={rule.grade}
                        onChange={(e) => {
                          const copy = [...editableScale];
                          copy[idx] = { ...copy[idx], grade: e.target.value.slice(0, 6) };
                          setEditableScale(copy);
                        }}
                        className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono font-bold"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        disabled={!canEditGrading}
                        value={rule.minMarks}
                        onChange={(e) => {
                          const copy = [...editableScale];
                          copy[idx] = { ...copy[idx], minMarks: Number(e.target.value) };
                          setEditableScale(copy);
                        }}
                        className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        disabled={!canEditGrading}
                        value={rule.maxMarks}
                        onChange={(e) => {
                          const copy = [...editableScale];
                          copy[idx] = { ...copy[idx], maxMarks: Number(e.target.value) };
                          setEditableScale(copy);
                        }}
                        className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.25"
                        disabled={!canEditGrading}
                        value={rule.gpa}
                        onChange={(e) => {
                          const copy = [...editableScale];
                          copy[idx] = { ...copy[idx], gpa: Number(e.target.value) };
                          setEditableScale(copy);
                        }}
                        className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        disabled={!canEditGrading}
                        value={rule.remarks}
                        onChange={(e) => {
                          const copy = [...editableScale];
                          copy[idx] = { ...copy[idx], remarks: e.target.value };
                          setEditableScale(copy);
                        }}
                        className="w-full min-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                      />
                    </td>
                    {canEditGrading && (
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          disabled={editableScale.length <= 2}
                          onClick={() =>
                            setEditableScale((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove grade band"
                          className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Exam Modal */}
      {examModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'নতুন পরীক্ষা তৈরি' : 'Create Examination'}</h3>
              <button type="button" onClick={() => setExamModal(false)} className="cursor-pointer"><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateExam} className="mt-4 space-y-3 text-sm">
              <input
                required
                placeholder={language === 'bn' ? 'পরীক্ষার নাম (যেমন: নির্বাচনী পরীক্ষা ২০২৬)' : 'Exam Title'}
                value={examForm.title}
                onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder={language === 'bn' ? 'টার্ম (যেমন: Final / Half-Yearly)' : 'Term'}
                  value={examForm.term}
                  onChange={(e) => setExamForm({ ...examForm, term: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <select
                  value={examForm.className}
                  onChange={(e) => setExamForm({ ...examForm, className: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {CLASSES_LIST.map((c) => (
                    <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] || c : c}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-slate-500">{language === 'bn' ? 'পূর্ণমান' : 'Full Marks'}</label>
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={examForm.fullMarks}
                    onChange={(e) => setExamForm({ ...examForm, fullMarks: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-slate-500">{language === 'bn' ? 'পাস %' : 'Pass %'}</label>
                  <input
                    type="number"
                    min={10}
                    max={80}
                    value={examForm.passPercent}
                    onChange={(e) => setExamForm({ ...examForm, passPercent: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-slate-500">{language === 'bn' ? 'ওয়েটেজ %' : 'Weightage %'}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={examForm.weightagePercent}
                    onChange={(e) => setExamForm({ ...examForm, weightagePercent: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={examForm.startDate} onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input type="date" value={examForm.endDate} onChange={(e) => setExamForm({ ...examForm, endDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <select value={examForm.status} onChange={(e) => setExamForm({ ...examForm, status: e.target.value as Examination['status'] })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="Upcoming">Upcoming</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Published">Published</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExamModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'তৈরি করুন' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Smart Component-Based Enter Marks Modal */}
      {markModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold">
                  {language === 'bn' ? 'স্মার্ট বিষয়ভিত্তিক নম্বর এন্ট্রি' : 'Smart Subject Marks Entry'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {examConfig.passStrategy === 'component_wise'
                    ? language === 'bn'
                      ? 'অংশভিত্তিক পাস নীতিমালা সক্রিয় রয়েছে'
                      : 'Component-wise pass rules active'
                    : language === 'bn'
                    ? `সম্মিলিত পাস (${examConfig.overallPassPercent}%) সক্রিয়`
                    : `Combined pass (${examConfig.overallPassPercent}%) active`}
                </p>
              </div>
              <button type="button" onClick={() => setMarkModal(false)} className="cursor-pointer"><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleEnterMark} className="mt-4 space-y-3 text-sm">
              <select value={markForm.examId} onChange={(e) => setMarkForm({ ...markForm, examId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
              </select>
              <select value={markForm.studentId} onChange={(e) => setMarkForm({ ...markForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                {data.students.map((s) => <option key={s.id} value={s.id}>{s.nameBn} ({s.studentCode})</option>)}
              </select>
              <input required value={markForm.subjectName} onChange={(e) => setMarkForm({ ...markForm, subjectName: e.target.value })} placeholder="Subject Name" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {enabledComponents.map((comp) => (
                  <div key={comp.id}>
                    <span className="text-[11px] text-slate-500 flex items-center justify-between">
                      <span className="truncate">{language === 'bn' ? comp.labelBn : comp.labelEn}</span>
                      <span className="font-mono">/{comp.maxMarks}</span>
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={comp.maxMarks}
                      value={markForm[comp.key]}
                      onChange={(e) =>
                        setMarkForm({ ...markForm, [comp.key]: Number(e.target.value) })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                ))}
                <div>
                  <span className="text-[11px] text-slate-500">{language === 'bn' ? 'পূর্ণমান' : 'Full Marks'}</span>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={markForm.fullMarks}
                    onChange={(e) => setMarkForm({ ...markForm, fullMarks: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span>
                    Total: <strong>{liveMarkPreview.finalTotal}/{liveMarkPreview.fullMarks}</strong> ({liveMarkPreview.percentage.toFixed(1)}%)
                    {liveMarkPreview.graceApplied > 0 && ` (+${liveMarkPreview.graceApplied} grace)`}
                  </span>
                  <span className={`font-bold ${liveMarkPreview.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {liveMarkPreview.grade} · GPA {liveMarkPreview.gpa.toFixed(2)}
                  </span>
                </div>
                {liveMarkPreview.failedComponents.length > 0 && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {language === 'bn' ? 'অংশভিত্তিক অকৃতকার্য: ' : 'Below min pass in: '}
                    {liveMarkPreview.failedComponents
                      .map((c) => `${language === 'bn' ? c.labelBn : c.labelEn} (min ${c.passMarks})`)
                      .join(', ')}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMarkModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'নম্বর সংরক্ষণ' : 'Save Marks'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customizable Printable Academic Transcript / Report Card Modal */}
      {reportCardStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="no-print flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">
                {language === 'bn' ? 'কাস্টম একাডেমিক ট্রান্সক্রিপ্ট / মার্কশিট' : 'Official Academic Transcript'}
              </h3>
              <button type="button" onClick={() => setReportCardStudent(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="print-surface rounded-xl border border-slate-300 bg-white text-slate-900 p-6 space-y-5">
              <div className="text-center border-b border-slate-200 pb-4">
                {data.school?.branding?.logoDataUrl && (
                  <img
                    src={data.school.branding.logoDataUrl}
                    alt="School emblem"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 mx-auto mb-2 object-contain"
                  />
                )}
                <h2 className="font-display text-xl font-bold text-blue-900">{data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'}</h2>
                <p className="text-xs text-slate-600">
                  {data.school?.nameEn || 'The Dhaka Academy High School'} · {data.school?.eiin}
                  {data.school?.branding?.establishedYear ? ` · Est. ${data.school.branding.establishedYear}` : ''}
                </p>
                {(data.school?.branding?.schoolMottoBn || data.school?.branding?.schoolMottoEn) && (
                  <p className="text-[11px] italic text-slate-500 mt-0.5">
                    “{language === 'bn' ? data.school.branding.schoolMottoBn : data.school.branding.schoolMottoEn}”
                  </p>
                )}
                <p className="mt-1.5 text-sm font-bold tracking-wide uppercase text-slate-800">
                  Academic Transcript / Progress Report ({data.school?.academicYear || '2026'})
                </p>
              </div>

              {(() => {
                const stMarks = data.marks.filter(
                  (m) =>
                    m.studentId === reportCardStudent.id &&
                    (selectedExamId === 'All' || m.examId === selectedExamId)
                );
                const failed = stMarks.some((m) => !m.passed);
                const maxGpaCap = examConfig.evaluationMode === 'gpa_4' ? 4.0 : 5.0;
                const gpa =
                  failed || stMarks.length === 0
                    ? 0
                    : Math.min(maxGpaCap, stMarks.reduce((s, m) => s + m.gpa, 0) / stMarks.length);
                const rankIdx = meritList.findIndex((r) => r.studentId === reportCardStudent.id);
                const stAtt = data.attendance.filter(
                  (a) => a.targetType === 'student' && a.targetId === reportCardStudent.id
                );
                const presentDays = stAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
                const sectionTeacher = data.sectionTeachers.find(
                  (st) => st.className === reportCardStudent.className && st.section === reportCardStudent.section
                );
                const showBreakdown = examConfig.reportCard.showComponentBreakdown;
                const hasMcq = showBreakdown && (enabledComponents.some((c) => c.key === 'mcq') || stMarks.some((m) => (m.mcqMarks || 0) > 0));
                const hasSba = showBreakdown && (enabledComponents.some((c) => c.key === 'sba') || stMarks.some((m) => (m.sbaMarks || 0) > 0));

                const remarkText = failed
                  ? language === 'bn'
                    ? 'অকৃতকার্য বিষয়ে অতিরিক্ত অনুশীলন ও অভিভাবকের তত্ত্বাবধান প্রয়োজন।'
                    : 'Needs focused improvement and extra practice in failed subject(s).'
                  : gpa >= 4.5
                  ? language === 'bn'
                    ? 'অসাধারণ একাডেমিক ফলাফল! এই ধারাবাহিকতা বজায় রাখুক।'
                    : 'Outstanding academic achievement! Keep up the exemplary effort.'
                  : language === 'bn'
                  ? 'সন্তোষজনক অগ্রগতি। নিয়মিত অধ্যয়নে আরও ভালো ফলাফল সম্ভব।'
                  : 'Satisfactory progress with strong potential for further growth.';

                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                      <p><strong>Name:</strong> {reportCardStudent.nameBn} ({reportCardStudent.nameEn})</p>
                      <p className="font-mono"><strong>ID:</strong> {reportCardStudent.studentCode}</p>
                      <p><strong>Class:</strong> {reportCardStudent.className} ({reportCardStudent.section})</p>
                      <p className="font-mono"><strong>Roll:</strong> {reportCardStudent.roll} · {reportCardStudent.group}</p>
                      {examConfig.reportCard.showPosition && (
                        <p className="font-mono">
                          <strong>Merit Position:</strong> {failed || rankIdx < 0 ? '—' : `#${rankIdx + 1}`}
                        </p>
                      )}
                      {examConfig.reportCard.showAttendanceSummary && (
                        <p className="font-mono">
                          <strong>Attendance:</strong> {presentDays}/{stAtt.length || 0} days
                        </p>
                      )}
                    </div>

                    <table className="w-full text-xs border border-slate-200">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="p-2 text-left border-b">Subject</th>
                          <th className="p-2 text-right border-b">CQ / Theory</th>
                          {hasMcq && <th className="p-2 text-right border-b">MCQ</th>}
                          <th className="p-2 text-right border-b">Practical</th>
                          {hasSba && <th className="p-2 text-right border-b">CT / SBA</th>}
                          <th className="p-2 text-right border-b">Total</th>
                          <th className="p-2 text-right border-b">Grade</th>
                          <th className="p-2 text-right border-b">GPA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                        {stMarks.map((m) => (
                          <tr key={m.id}>
                            <td className="p-2 font-sans font-medium">{m.subjectName}</td>
                            <td className="p-2 text-right">{m.theoryMarks}</td>
                            {hasMcq && <td className="p-2 text-right">{m.mcqMarks ?? 0}</td>}
                            <td className="p-2 text-right">{m.practicalMarks}</td>
                            {hasSba && <td className="p-2 text-right">{m.sbaMarks ?? 0}</td>}
                            <td className="p-2 text-right font-bold">
                              {m.totalMarks}/{m.fullMarks}
                              {(m.graceMarks || 0) > 0 && <span className="text-[10px] text-blue-700"> (+{m.graceMarks}G)</span>}
                            </td>
                            <td className={`p-2 text-right font-bold ${m.passed ? 'text-emerald-700' : 'text-red-700'}`}>{m.grade}</td>
                            <td className="p-2 text-right">{m.gpa.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                      <p className="font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className={`w-4 h-4 ${failed ? 'text-red-600' : 'text-emerald-600'}`} />
                        Overall Result:{' '}
                        <span className={failed ? 'text-red-700' : 'text-emerald-700'}>
                          {failed ? 'FAIL (Needs Improvement)' : `PASSED · GPA ${gpa.toFixed(2)}`}
                        </span>
                      </p>
                      {sectionTeacher && (
                        <p className="text-slate-600">
                          <strong>Class Teacher:</strong>{' '}
                          {language === 'bn' ? sectionTeacher.teacherNameBn : sectionTeacher.teacherNameEn}
                        </p>
                      )}
                    </div>

                    {examConfig.reportCard.showClassTeacherRemark && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700">
                        <strong>{language === 'bn' ? 'শ্রেণি শিক্ষকের মন্তব্য: ' : 'Class Teacher Remarks: '}</strong>
                        {remarkText}
                      </div>
                    )}

                    {examConfig.reportCard.showGradingTable && (
                      <div className="text-[10px] text-slate-600 border-t border-slate-200 pt-2.5 flex flex-wrap gap-x-3 gap-y-1 font-mono">
                        <strong className="font-sans text-slate-800">Scale:</strong>
                        {gradingScale.map((g) => (
                          <span key={g.grade}>
                            {g.grade} ({g.minMarks}-{g.maxMarks}% = {g.gpa.toFixed(2)})
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-4 pt-6 items-end text-center text-[11px] text-slate-600">
                      {examConfig.reportCard.showClassTeacherSign ? (
                        <div>
                          <div className="h-10" />
                          <div className="border-t border-slate-400 pt-1.5 font-semibold">
                            {language === 'bn' ? 'শ্রেণি শিক্ষক' : 'Class Teacher'}
                          </div>
                        </div>
                      ) : (
                        <div />
                      )}
                      {examConfig.reportCard.showVicePrincipalSign ? (
                        <div>
                          <div className="h-10" />
                          <div className="border-t border-slate-400 pt-1.5 font-semibold">
                            {language === 'bn'
                              ? examConfig.reportCard.vicePrincipalTitleBn
                              : examConfig.reportCard.vicePrincipalTitleEn}
                          </div>
                        </div>
                      ) : (
                        <div />
                      )}
                      <div>
                        <div className="h-10 flex items-end justify-center pb-1">
                          {data.school?.branding?.principalSignatureUrl && (
                            <img
                              src={data.school.branding.principalSignatureUrl}
                              alt="Principal signature"
                              referrerPolicy="no-referrer"
                              className="max-h-10 max-w-[130px] object-contain"
                            />
                          )}
                        </div>
                        <div className="border-t border-slate-400 pt-1.5 font-semibold">
                          {language === 'bn'
                            ? examConfig.reportCard.principalTitleBn
                            : examConfig.reportCard.principalTitleEn}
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
                  </>
                );
              })()}
            </div>
            <div className="no-print mt-4 flex justify-end">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                <Printer className="w-3.5 h-3.5" /> {language === 'bn' ? 'PDF ডাউনলোড / প্রিন্ট' : 'Download PDF / Print'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
