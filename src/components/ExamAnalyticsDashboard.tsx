import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  BarChart3,
  Calculator,
  Printer,
  TrendingDown,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import { CLASS_BN, CLASSES_LIST, calculateGrade, formatBDDate } from '../lib/utils';
import { ExamResultConfig, Examination, GradeRule, Language, MarkRecord, Student } from '../types';

interface ExamAnalyticsDashboardProps {
  marks: MarkRecord[];
  exams: Examination[];
  students: Student[];
  gradingScale: GradeRule[];
  examConfig: ExamResultConfig;
  language: Language;
  darkMode: boolean;
  selectedExamId: string;
  selectedClass: string;
  onSelectExam: (examId: string) => void;
  onSelectClass: (className: string) => void;
  onOpenReportCard: (student: Student) => void;
  canEnterMarks?: boolean;
  onOpenEnterMarks?: () => void;
}

const SUBJECT_LINE_COLORS = [
  '#2563eb', // blue-600
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#7c3aed', // violet-600
  '#e11d48', // rose-600
];

function shortSubjectLabel(name: string): string {
  const parenMatch = name.match(/\(([^)]+)\)/);
  const clean = name.trim();
  if (clean.length <= 14) return clean;
  if (parenMatch && parenMatch[1].length <= 14) return parenMatch[1];
  return `${clean.slice(0, 12)}…`;
}

function shortExamLabel(title: string, term?: string): string {
  const clean = title.trim();
  if (clean.length <= 16) return clean;
  if (term && term.trim().length > 0 && term.trim().length <= 16) return term.trim();
  return `${clean.slice(0, 14)}…`;
}

function getGradeBarColor(rule: GradeRule, maxGpa: number): string {
  const normalizedGrade = rule.grade.trim().toUpperCase();
  if (normalizedGrade === 'F' || rule.gpa <= 0) return '#e11d48'; // rose-600
  const ratio = maxGpa > 0 ? rule.gpa / maxGpa : 0;
  if (ratio >= 0.9) return '#059669'; // emerald-600
  if (ratio >= 0.78) return '#10b981'; // emerald-500
  if (ratio >= 0.65) return '#2563eb'; // blue-600
  if (ratio >= 0.5) return '#3b82f6'; // blue-500
  if (ratio >= 0.35) return '#d97706'; // amber-600
  return '#f59e0b'; // amber-500
}

export const ExamAnalyticsDashboard: React.FC<ExamAnalyticsDashboardProps> = ({
  marks,
  exams,
  students,
  gradingScale,
  examConfig,
  language,
  darkMode,
  selectedExamId,
  selectedClass,
  onSelectExam,
  onSelectClass,
  onOpenReportCard,
  canEnterMarks = false,
  onOpenEnterMarks,
}) => {
  const [gradeBasis, setGradeBasis] = useState<'scripts' | 'students'>('scripts');
  const [subjectChartMode, setSubjectChartMode] = useState<'benchmark' | 'timeline'>('benchmark');
  const [studentMetric, setStudentMetric] = useState<'pct' | 'gpa'>('pct');
  const [studentChartMode, setStudentChartMode] = useState<'auto' | 'timeline' | 'subjects'>('auto');

  const maxGpaScale = useMemo(() => {
    const highest = gradingScale.reduce((max, r) => Math.max(max, Number(r.gpa) || 0), 0);
    return highest > 0 ? highest : examConfig.evaluationMode === 'gpa_4' ? 4.0 : 5.0;
  }, [gradingScale, examConfig.evaluationMode]);

  // Exams sorted chronologically by startDate
  const sortedExams = useMemo(
    () =>
      [...exams].sort((a, b) =>
        (a.startDate || '').localeCompare(b.startDate || '')
      ),
    [exams]
  );

  const examMap = useMemo(() => {
    const map = new Map<string, Examination>();
    for (const ex of exams) map.set(ex.id, ex);
    return map;
  }, [exams]);

  // Marks filtered by class only (used for longitudinal timelines across exams)
  const classFilteredMarks = useMemo(
    () =>
      marks.filter((m) => {
        if (selectedClass !== 'All' && m.className !== selectedClass) return false;
        return true;
      }),
    [marks, selectedClass]
  );

  // Marks filtered by both exam and class (used for KPIs, Grade Distribution & Subject Benchmark)
  const filteredMarks = useMemo(
    () =>
      classFilteredMarks.filter((m) => {
        if (selectedExamId !== 'All' && m.examId !== selectedExamId) return false;
        return true;
      }),
    [classFilteredMarks, selectedExamId]
  );

  // Available students for the Progress Report dropdown (prefer students who have marks, plus class-filtered students)
  const selectableStudents = useMemo(() => {
    const marksCountByStudent = new Map<string, number>();
    for (const m of classFilteredMarks) {
      marksCountByStudent.set(m.studentId, (marksCountByStudent.get(m.studentId) || 0) + 1);
    }

    const pool = students.filter(
      (s) => selectedClass === 'All' || s.className === selectedClass
    );

    return [...pool].sort((a, b) => {
      const aHas = (marksCountByStudent.get(a.id) || 0) > 0 ? 1 : 0;
      const bHas = (marksCountByStudent.get(b.id) || 0) > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (a.className !== b.className) return a.className.localeCompare(b.className);
      return (a.roll || 0) - (b.roll || 0);
    });
  }, [students, classFilteredMarks, selectedClass]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  useEffect(() => {
    if (selectableStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    const stillExists = selectableStudents.some((s) => s.id === selectedStudentId);
    if (!stillExists) {
      setSelectedStudentId(selectableStudents[0].id);
    }
  }, [selectableStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => selectableStudents.find((s) => s.id === selectedStudentId) || null,
    [selectableStudents, selectedStudentId]
  );

  // 1. KPI Summary Strip
  const kpiSummary = useMemo(() => {
    const totalScripts = filteredMarks.length;
    const passedScripts = filteredMarks.filter((m) => m.passed).length;
    const distinctStudentIds = new Set(filteredMarks.map((m) => m.studentId));
    const passRate = totalScripts > 0 ? Math.round((passedScripts / totalScripts) * 100) : 0;

    let pctSum = 0;
    let gpaSum = 0;
    for (const m of filteredMarks) {
      const pct = m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0;
      pctSum += pct;
      gpaSum += Number(m.gpa) || 0;
    }

    const avgPct = totalScripts > 0 ? Number((pctSum / totalScripts).toFixed(1)) : 0;
    const avgGpa = totalScripts > 0 ? Number((gpaSum / totalScripts).toFixed(2)) : 0;

    // Subject averages for top & lowest subject
    const bySubj = new Map<string, { pctSum: number; count: number }>();
    for (const m of filteredMarks) {
      const pct = m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0;
      const cur = bySubj.get(m.subjectName) || { pctSum: 0, count: 0 };
      cur.pctSum += pct;
      cur.count += 1;
      bySubj.set(m.subjectName, cur);
    }

    const subjRanked = Array.from(bySubj.entries())
      .map(([subject, stat]) => ({
        subject,
        avg: Number((stat.pctSum / stat.count).toFixed(1)),
      }))
      .sort((a, b) => b.avg - a.avg);

    return {
      totalScripts,
      passedScripts,
      failedScripts: totalScripts - passedScripts,
      distinctStudents: distinctStudentIds.size,
      passRate,
      avgPct,
      avgGpa,
      topSubject: subjRanked[0] || null,
      focusSubject: subjRanked.length > 1 ? subjRanked[subjRanked.length - 1] : null,
    };
  }, [filteredMarks]);

  // 2. Grade Distribution Dataset (Scripts vs Overall Student Grade)
  const gradeDistribution = useMemo(() => {
    const sortedRules = [...gradingScale].sort((a, b) => b.minMarks - a.minMarks);
    const counts = new Map<string, number>();
    for (const r of sortedRules) counts.set(r.grade, 0);

    let totalBase = 0;

    if (gradeBasis === 'scripts') {
      totalBase = filteredMarks.length;
      for (const m of filteredMarks) {
        const key = counts.has(m.grade)
          ? m.grade
          : calculateGrade(m.totalMarks, m.fullMarks, gradingScale).grade;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    } else {
      const byStudent = new Map<
        string,
        { totalObtained: number; totalFull: number; failed: boolean }
      >();
      for (const m of filteredMarks) {
        const cur = byStudent.get(m.studentId) || {
          totalObtained: 0,
          totalFull: 0,
          failed: false,
        };
        cur.totalObtained += m.totalMarks;
        cur.totalFull += m.fullMarks;
        if (!m.passed) cur.failed = true;
        byStudent.set(m.studentId, cur);
      }
      totalBase = byStudent.size;
      for (const s of byStudent.values()) {
        const grade = s.failed
          ? 'F'
          : calculateGrade(s.totalObtained, s.totalFull, gradingScale).grade;
        counts.set(grade, (counts.get(grade) || 0) + 1);
      }
    }

    const rows = sortedRules.map((rule) => {
      const count = counts.get(rule.grade) || 0;
      const share = totalBase > 0 ? Number(((count / totalBase) * 100).toFixed(1)) : 0;
      return {
        grade: rule.grade,
        count,
        share,
        gpa: rule.gpa,
        range: `${rule.minMarks}–${rule.maxMarks}%`,
        remarks: rule.remarks,
        color: getGradeBarColor(rule, maxGpaScale),
      };
    });

    const topTierCount = rows
      .filter((r) => r.gpa >= maxGpaScale * 0.78)
      .reduce((sum, r) => sum + r.count, 0);
    const failCount = rows
      .filter((r) => r.grade.toUpperCase() === 'F' || r.gpa <= 0)
      .reduce((sum, r) => sum + r.count, 0);

    return {
      rows,
      totalBase,
      topTierPct: totalBase > 0 ? Math.round((topTierCount / totalBase) * 100) : 0,
      failCount,
    };
  }, [filteredMarks, gradingScale, gradeBasis, maxGpaScale]);

  // 3A. Subject Performance Benchmark Dataset
  const subjectBenchmarkData = useMemo(() => {
    const bySubject = new Map<
      string,
      {
        pctSum: number;
        gpaSum: number;
        passed: number;
        count: number;
        highest: number;
        lowest: number;
      }
    >();

    for (const m of filteredMarks) {
      const pct = m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0;
      const cur = bySubject.get(m.subjectName) || {
        pctSum: 0,
        gpaSum: 0,
        passed: 0,
        count: 0,
        highest: -1,
        lowest: 101,
      };
      cur.pctSum += pct;
      cur.gpaSum += Number(m.gpa) || 0;
      if (m.passed) cur.passed += 1;
      cur.count += 1;
      if (pct > cur.highest) cur.highest = pct;
      if (pct < cur.lowest) cur.lowest = pct;
      bySubject.set(m.subjectName, cur);
    }

    return Array.from(bySubject.entries())
      .map(([subjectName, stat]) => ({
        subjectName,
        shortName: shortSubjectLabel(subjectName),
        avgScore: Number((stat.pctSum / stat.count).toFixed(1)),
        passRate: Number(((stat.passed / stat.count) * 100).toFixed(1)),
        avgGpa: Number((stat.gpaSum / stat.count).toFixed(2)),
        highest: Number(stat.highest.toFixed(1)),
        lowest: Number(stat.lowest.toFixed(1)),
        count: stat.count,
      }))
      .sort((a, b) => b.avgScore - a.avgScore);
  }, [filteredMarks]);

  // 3B. Subject Performance Trends Across Exams Over Time
  const subjectTimeline = useMemo(() => {
    // Identify top 5 most-assessed subjects across classFilteredMarks
    const subjectFreq = new Map<string, number>();
    for (const m of classFilteredMarks) {
      subjectFreq.set(m.subjectName, (subjectFreq.get(m.subjectName) || 0) + 1);
    }
    const topSubjects = Array.from(subjectFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name]) => name);

    // Order exams chronologically (include any examIds found in marks even if exam doc was deleted)
    const examOrder: { id: string; title: string; term?: string; startDate: string }[] = [];
    const seen = new Set<string>();

    for (const ex of sortedExams) {
      if (classFilteredMarks.some((m) => m.examId === ex.id)) {
        examOrder.push({
          id: ex.id,
          title: ex.title,
          term: ex.term,
          startDate: ex.startDate || '',
        });
        seen.add(ex.id);
      }
    }
    for (const m of classFilteredMarks) {
      if (!seen.has(m.examId)) {
        examOrder.push({
          id: m.examId,
          title: m.examTitle || m.examId,
          startDate: '',
        });
        seen.add(m.examId);
      }
    }

    const points = examOrder.map((ex) => {
      const row: Record<string, string | number | null> = {
        examId: ex.id,
        examTitle: ex.title,
        label: shortExamLabel(ex.title, ex.term),
        date: ex.startDate,
      };
      for (const subj of topSubjects) {
        const matching = classFilteredMarks.filter(
          (m) => m.examId === ex.id && m.subjectName === subj
        );
        if (matching.length > 0) {
          const avg =
            matching.reduce(
              (s, m) => s + (m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0),
              0
            ) / matching.length;
          row[subj] = Number(avg.toFixed(1));
        } else {
          row[subj] = null;
        }
      }
      return row;
    });

    return { topSubjects, points };
  }, [classFilteredMarks, sortedExams]);

  // 4. Student Progress Report Over Time & Subject Comparison vs Class Avg
  const studentProgress = useMemo(() => {
    if (!selectedStudent) {
      return {
        timelinePoints: [] as {
          examId: string;
          examTitle: string;
          label: string;
          date: string;
          studentPct: number;
          classPct: number;
          studentGpa: number;
          classGpa: number;
          subjectsCount: number;
          failedCount: number;
        }[],
        subjectPoints: [] as {
          subjectName: string;
          shortName: string;
          examTitle: string;
          obtained: number;
          fullMarks: number;
          studentPct: number;
          classPct: number;
          deltaPct: number;
          studentGpa: number;
          classGpa: number;
          grade: string;
          passed: boolean;
        }[],
        overallAvgPct: 0,
        overallAvgGpa: 0,
        trendDeltaPct: null as number | null,
        vsClassDeltaPct: 0,
        totalMarksEntries: 0,
      };
    }

    const allStudentMarks = marks.filter((m) => m.studentId === selectedStudent.id);
    const sameClassMarks = marks.filter((m) => m.className === selectedStudent.className);

    // Chronological exam timeline for this student
    const studentExamIds = new Set(allStudentMarks.map((m) => m.examId));
    const orderedStudentExams: { id: string; title: string; term?: string; startDate: string }[] = [];
    const added = new Set<string>();

    for (const ex of sortedExams) {
      if (studentExamIds.has(ex.id)) {
        orderedStudentExams.push({
          id: ex.id,
          title: ex.title,
          term: ex.term,
          startDate: ex.startDate || '',
        });
        added.add(ex.id);
      }
    }
    for (const m of allStudentMarks) {
      if (!added.has(m.examId)) {
        orderedStudentExams.push({
          id: m.examId,
          title: m.examTitle || m.examId,
          startDate: examMap.get(m.examId)?.startDate || '',
        });
        added.add(m.examId);
      }
    }

    const timelinePoints = orderedStudentExams.map((ex) => {
      const sMarks = allStudentMarks.filter((m) => m.examId === ex.id);
      const cMarks = sameClassMarks.filter((m) => m.examId === ex.id);

      const sObt = sMarks.reduce((s, m) => s + m.totalMarks, 0);
      const sFull = sMarks.reduce((s, m) => s + m.fullMarks, 0);
      const sFailed = sMarks.filter((m) => !m.passed).length;
      const studentPct = sFull > 0 ? Number(((sObt / sFull) * 100).toFixed(1)) : 0;
      const studentGpa =
        sFailed > 0
          ? 0
          : sMarks.length > 0
          ? Number(
              Math.min(
                maxGpaScale,
                sMarks.reduce((s, m) => s + (Number(m.gpa) || 0), 0) / sMarks.length
              ).toFixed(2)
            )
          : 0;

      const cObt = cMarks.reduce((s, m) => s + m.totalMarks, 0);
      const cFull = cMarks.reduce((s, m) => s + m.fullMarks, 0);
      const classPct = cFull > 0 ? Number(((cObt / cFull) * 100).toFixed(1)) : studentPct;
      const classGpa =
        cMarks.length > 0
          ? Number(
              (
                cMarks.reduce((s, m) => s + (Number(m.gpa) || 0), 0) / cMarks.length
              ).toFixed(2)
            )
          : studentGpa;

      return {
        examId: ex.id,
        examTitle: ex.title,
        label: shortExamLabel(ex.title, ex.term),
        date: ex.startDate,
        studentPct,
        classPct,
        studentGpa,
        classGpa,
        subjectsCount: sMarks.length,
        failedCount: sFailed,
      };
    });

    // Subject breakdown (respects selectedExamId if that student has marks in it; otherwise uses allStudentMarks)
    const activeStudentMarks =
      selectedExamId !== 'All' &&
      allStudentMarks.some((m) => m.examId === selectedExamId)
        ? allStudentMarks.filter((m) => m.examId === selectedExamId)
        : allStudentMarks;

    const subjectPoints = activeStudentMarks.map((m) => {
      const peerMarks = sameClassMarks.filter(
        (p) => p.examId === m.examId && p.subjectName === m.subjectName
      );
      const studentPct = m.fullMarks > 0 ? Number(((m.totalMarks / m.fullMarks) * 100).toFixed(1)) : 0;
      const classPct =
        peerMarks.length > 0
          ? Number(
              (
                peerMarks.reduce(
                  (s, p) => s + (p.fullMarks > 0 ? (p.totalMarks / p.fullMarks) * 100 : 0),
                  0
                ) / peerMarks.length
              ).toFixed(1)
            )
          : studentPct;
      const classGpa =
        peerMarks.length > 0
          ? Number(
              (
                peerMarks.reduce((s, p) => s + (Number(p.gpa) || 0), 0) / peerMarks.length
              ).toFixed(2)
            )
          : Number(m.gpa) || 0;

      return {
        subjectName: m.subjectName,
        shortName: shortSubjectLabel(m.subjectName),
        examTitle: m.examTitle,
        obtained: m.totalMarks,
        fullMarks: m.fullMarks,
        studentPct,
        classPct,
        deltaPct: Number((studentPct - classPct).toFixed(1)),
        studentGpa: Number(m.gpa) || 0,
        classGpa,
        grade: m.grade,
        passed: m.passed,
      };
    });

    const overallAvgPct =
      activeStudentMarks.length > 0
        ? Number(
            (
              activeStudentMarks.reduce(
                (s, m) => s + (m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0),
                0
              ) / activeStudentMarks.length
            ).toFixed(1)
          )
        : 0;

    const anyFailed = activeStudentMarks.some((m) => !m.passed);
    const overallAvgGpa =
      activeStudentMarks.length > 0
        ? anyFailed
          ? 0
          : Number(
              Math.min(
                maxGpaScale,
                activeStudentMarks.reduce((s, m) => s + (Number(m.gpa) || 0), 0) /
                  activeStudentMarks.length
              ).toFixed(2)
            )
        : 0;

    const trendDeltaPct =
      timelinePoints.length >= 2
        ? Number(
            (
              timelinePoints[timelinePoints.length - 1].studentPct -
              timelinePoints[timelinePoints.length - 2].studentPct
            ).toFixed(1)
          )
        : null;

    const vsClassDeltaPct =
      subjectPoints.length > 0
        ? Number(
            (
              subjectPoints.reduce((s, p) => s + p.deltaPct, 0) / subjectPoints.length
            ).toFixed(1)
          )
        : 0;

    return {
      timelinePoints,
      subjectPoints,
      overallAvgPct,
      overallAvgGpa,
      trendDeltaPct,
      vsClassDeltaPct,
      totalMarksEntries: allStudentMarks.length,
    };
  }, [selectedStudent, marks, sortedExams, examMap, selectedExamId, maxGpaScale]);

  const effectiveStudentView: 'timeline' | 'subjects' =
    studentChartMode === 'auto'
      ? studentProgress.timelinePoints.length >= 2
        ? 'timeline'
        : 'subjects'
      : studentChartMode;

  const studentChartData = useMemo<
    {
      xLabel: string;
      tooltipTitle: string;
      studentPct: number;
      classPct: number;
      studentGpa: number;
      classGpa: number;
      date?: string;
      obtained?: number;
      fullMarks?: number;
      grade?: string;
    }[]
  >(() => {
    if (effectiveStudentView === 'timeline') {
      return studentProgress.timelinePoints.map((pt) => ({
        xLabel: pt.label,
        tooltipTitle: pt.examTitle,
        studentPct: pt.studentPct,
        classPct: pt.classPct,
        studentGpa: pt.studentGpa,
        classGpa: pt.classGpa,
        date: pt.date,
      }));
    }
    return studentProgress.subjectPoints.map((pt) => ({
      xLabel: pt.shortName,
      tooltipTitle: pt.subjectName,
      studentPct: pt.studentPct,
      classPct: pt.classPct,
      studentGpa: pt.studentGpa,
      classGpa: pt.classGpa,
      obtained: pt.obtained,
      fullMarks: pt.fullMarks,
      grade: pt.grade,
    }));
  }, [effectiveStudentView, studentProgress.timelinePoints, studentProgress.subjectPoints]);

  // Chart theme tokens matching PerformanceOverviewCard
  const axisColor = darkMode ? '#94a3b8' : '#64748b';
  const gridColor = darkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.22)';
  const tooltipCardClass =
    'rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2.5 shadow-lg text-xs min-w-[175px]';

  return (
    <div className="space-y-5">
      {/* Top Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedExamId}
            onChange={(e) => onSelectExam(e.target.value)}
            aria-label={language === 'bn' ? 'পরীক্ষা নির্বাচন' : 'Select examination'}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <option value="All">{language === 'bn' ? 'সকল পরীক্ষা' : 'All Examinations'}</option>
            {sortedExams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>

          <select
            value={selectedClass}
            onChange={(e) => onSelectClass(e.target.value)}
            aria-label={language === 'bn' ? 'শ্রেণি নির্বাচন' : 'Select class'}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
            {CLASSES_LIST.map((c) => (
              <option key={c} value={c}>
                {language === 'bn' ? CLASS_BN[c] || c : c}
              </option>
            ))}
          </select>
        </div>

        {canEnterMarks && onOpenEnterMarks && (
          <button
            type="button"
            onClick={onOpenEnterMarks}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5" />
            {language === 'bn' ? 'নম্বর এন্ট্রি করুন' : 'Enter Marks'}
          </button>
        )}
      </div>

      {/* KPI Metric Strip */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'মূল্যায়িত উত্তরপত্র' : 'Graded Scripts'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
            {kpiSummary.totalScripts}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `${kpiSummary.distinctStudents} জন শিক্ষার্থী`
              : `${kpiSummary.distinctStudents} students assessed`}
          </p>
        </div>

        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সামগ্রিক পাসের হার' : 'Overall Pass Rate'}
          </p>
          <p
            className={`mt-1 font-mono tabular-nums text-xl font-bold ${
              kpiSummary.passRate >= 80
                ? 'text-emerald-700 dark:text-emerald-400'
                : kpiSummary.passRate >= 60
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {kpiSummary.passRate}%
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `উত্তীর্ণ ${kpiSummary.passedScripts} · অনুত্তীর্ণ ${kpiSummary.failedScripts}`
              : `${kpiSummary.passedScripts} passed · ${kpiSummary.failedScripts} failed`}
          </p>
        </div>

        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'গড় নম্বর ও জিপিএ' : 'Mean Score & GPA'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-xl font-bold text-blue-700 dark:text-blue-400">
            {kpiSummary.avgPct}%
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            GPA {kpiSummary.avgGpa.toFixed(2)} / {maxGpaScale.toFixed(1)}
          </p>
        </div>

        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'শীর্ষ ও মনোযোগের বিষয়' : 'Top & Focus Subject'}
          </p>
          {kpiSummary.topSubject ? (
            <>
              <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400 truncate">
                {shortSubjectLabel(kpiSummary.topSubject.subject)}{' '}
                <span className="font-mono tabular-nums">({kpiSummary.topSubject.avg}%)</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {kpiSummary.focusSubject ? (
                  <>
                    {language === 'bn' ? 'সর্বনিম্ন: ' : 'Focus: '}
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      {shortSubjectLabel(kpiSummary.focusSubject.subject)} (
                      {kpiSummary.focusSubject.avg}%)
                    </span>
                  </>
                ) : (
                  language === 'bn' ? 'একটি বিষয় মূল্যায়িত' : 'Single subject recorded'
                )}
              </p>
            </>
          ) : (
            <p className="mt-1 font-mono text-sm text-slate-400">—</p>
          )}
        </div>
      </div>

      {/* Empty State when no marks match filters */}
      {filteredMarks.length === 0 ? (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto">
            <BarChart3 className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {language === 'bn'
              ? 'বিশ্লেষণের জন্য এখনো কোনো নম্বর পাওয়া যায়নি'
              : 'No examination marks available for this filter'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {language === 'bn'
              ? 'গ্রেড বিন্যাস, বিষয়ভিত্তিক প্রবণতা এবং শিক্ষার্থীর অগ্রগতি চার্ট দেখতে অন্য পরীক্ষা/শ্রেণি নির্বাচন করুন অথবা নতুন নম্বর এন্ট্রি করুন।'
              : 'Switch the class or examination filter above, or enter subject marks to generate live grade distributions and trend analytics.'}
          </p>
          {canEnterMarks && onOpenEnterMarks && (
            <button
              type="button"
              onClick={onOpenEnterMarks}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" />
              {language === 'bn' ? 'স্মার্ট নম্বর এন্ট্রি' : 'Enter Marks'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Row 1: Grade Distribution (5 cols) + Subject Performance Trends (7 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* CHART 1: Grade Distribution */}
            <section className="lg:col-span-5 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    {language === 'bn' ? 'গ্রেড বিন্যাস' : 'Grade Distribution'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {language === 'bn'
                      ? `সক্রিয় গ্রেডিং স্কেল অনুযায়ী ফলাফল বণ্টন`
                      : `Distribution across active grading scale bands`}
                  </p>
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGradeBasis('scripts')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      gradeBasis === 'scripts'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {language === 'bn' ? 'বিষয়ভিত্তিক' : 'Scripts'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGradeBasis('students')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      gradeBasis === 'students'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {language === 'bn' ? 'শিক্ষার্থী' : 'Students'}
                  </button>
                </div>
              </div>

              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={gradeDistribution.rows}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="grade"
                      tick={{ fill: axisColor, fontSize: 11, fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: axisColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: darkMode ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload as (typeof gradeDistribution.rows)[number];
                        return (
                          <div className={tooltipCardClass}>
                            <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-200/80 dark:border-slate-700/80">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {language === 'bn' ? `গ্রেড ${d.grade}` : `Grade ${d.grade}`}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {d.range}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="flex justify-between">
                                <span className="text-slate-500 dark:text-slate-400">
                                  {gradeBasis === 'scripts'
                                    ? language === 'bn'
                                      ? 'উত্তরপত্র সংখ্যা'
                                      : 'Scripts'
                                    : language === 'bn'
                                    ? 'শিক্ষার্থী সংখ্যা'
                                    : 'Students'}
                                </span>
                                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                  {d.count} ({d.share}%)
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500 dark:text-slate-400">GPA</span>
                                <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                                  {d.gpa.toFixed(2)}
                                </span>
                              </div>
                              {d.remarks && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                  {d.remarks}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={36}>
                      {gradeDistribution.rows.map((entry) => (
                        <Cell key={entry.grade} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {language === 'bn' ? 'শীর্ষ গ্রেড (A/A+): ' : 'Top Band (A/A+): '}
                  <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {gradeDistribution.topTierPct}%
                  </strong>
                </span>
                <span>
                  {language === 'bn' ? 'মোট নমুনা: ' : 'Total: '}
                  <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {gradeDistribution.totalBase}
                  </strong>
                  {' · '}
                  {language === 'bn' ? 'অনুত্তীর্ণ (F): ' : 'Fail (F): '}
                  <strong className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    {gradeDistribution.failCount}
                  </strong>
                </span>
              </div>
            </section>

            {/* CHART 2: Subject Performance Trends */}
            <section className="lg:col-span-7 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    {language === 'bn' ? 'বিষয়ভিত্তিক পারফরম্যান্স ট্রেন্ড' : 'Subject Performance Trends'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {subjectChartMode === 'benchmark'
                      ? language === 'bn'
                        ? `গড় নম্বর (%) ও পাসের হার (%) · পাস সীমা ${examConfig.overallPassPercent}%`
                        : `Average score (%) vs pass rate (%) · Pass threshold ${examConfig.overallPassPercent}%`
                      : language === 'bn'
                      ? 'সময়ের সাথে বিভিন্ন পরীক্ষায় প্রধান বিষয়গুলোর গড় নম্বর (%)'
                      : 'Chronological average score (%) of top subjects across examinations'}
                  </p>
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSubjectChartMode('benchmark')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      subjectChartMode === 'benchmark'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {language === 'bn' ? 'বিষয় তুলনা' : 'Benchmark'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubjectChartMode('timeline')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      subjectChartMode === 'timeline'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {language === 'bn' ? 'পরীক্ষাভিত্তিক ট্রেন্ড' : 'Across Exams'}
                  </button>
                </div>
              </div>

              <div className="h-[250px] w-full">
                {subjectChartMode === 'benchmark' ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={subjectBenchmarkData}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis
                        dataKey="shortName"
                        tick={{ fill: axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine
                        y={examConfig.overallPassPercent}
                        stroke={darkMode ? '#f59e0b' : '#d97706'}
                        strokeDasharray="4 4"
                        strokeOpacity={0.75}
                      />
                      <Tooltip
                        cursor={{ fill: darkMode ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as (typeof subjectBenchmarkData)[number];
                          return (
                            <div className={tooltipCardClass}>
                              <p className="font-bold text-slate-900 dark:text-white pb-1.5 mb-1.5 border-b border-slate-200/80 dark:border-slate-700/80">
                                {row.subjectName}
                              </p>
                              <div className="space-y-1">
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {language === 'bn' ? 'গড় নম্বর' : 'Average Score'}
                                  </span>
                                  <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                                    {row.avgScore}%
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {language === 'bn' ? 'পাসের হার' : 'Pass Rate'}
                                  </span>
                                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                                    {row.passRate}%
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {language === 'bn' ? 'সর্বোচ্চ / সর্বনিম্ন' : 'High / Low'}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                    {row.highest}% / {row.lowest}%
                                  </span>
                                </div>
                                <div className="flex justify-between gap-4">
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {language === 'bn' ? 'গড় জিপিএ · খাতা' : 'Avg GPA · Scripts'}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {row.avgGpa.toFixed(2)} · {row.count}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Legend
                        iconType="circle"
                        wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                      />
                      <Bar
                        dataKey="avgScore"
                        name={language === 'bn' ? 'গড় নম্বর (%)' : 'Avg Score (%)'}
                        fill="#2563eb"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={32}
                      />
                      <Line
                        type="monotone"
                        dataKey="passRate"
                        name={language === 'bn' ? 'পাসের হার (%)' : 'Pass Rate (%)'}
                        stroke="#10b981"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#10b981', strokeWidth: 0 }}
                        activeDot={{ r: 5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={subjectTimeline.points}
                      margin={{ top: 8, right: 14, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: axisColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine
                        y={examConfig.overallPassPercent}
                        stroke={darkMode ? '#f59e0b' : '#d97706'}
                        strokeDasharray="4 4"
                        strokeOpacity={0.7}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as Record<string, string | number | null>;
                          return (
                            <div className={tooltipCardClass}>
                              <p className="font-bold text-slate-900 dark:text-white pb-1 mb-1.5 border-b border-slate-200/80 dark:border-slate-700/80">
                                {String(row.examTitle || row.label)}
                              </p>
                              <div className="space-y-1">
                                {payload.map((entry) => (
                                  <div
                                    key={String(entry.dataKey)}
                                    className="flex items-center justify-between gap-4"
                                  >
                                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: entry.color }}
                                      />
                                      {shortSubjectLabel(String(entry.name || entry.dataKey))}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                      {entry.value}%
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Legend
                        iconType="circle"
                        wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                        formatter={(val) => shortSubjectLabel(String(val))}
                      />
                      {subjectTimeline.topSubjects.map((subj, idx) => (
                        <Line
                          key={subj}
                          type="monotone"
                          dataKey={subj}
                          name={subj}
                          stroke={SUBJECT_LINE_COLORS[idx % SUBJECT_LINE_COLORS.length]}
                          strokeWidth={2.5}
                          connectNulls
                          dot={{ r: 4 }}
                          activeDot={{ r: 6 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {language === 'bn'
                    ? `মূল্যায়িত বিষয়: ${subjectBenchmarkData.length}টি`
                    : `Subjects tracked: ${subjectBenchmarkData.length}`}
                </span>
                {subjectChartMode === 'timeline' && subjectTimeline.points.length < 2 && (
                  <span className="text-amber-700 dark:text-amber-400">
                    {language === 'bn'
                      ? 'একাধিক পরীক্ষার নম্বর যুক্ত হলে ধারাবাহিক ট্রেন্ড লাইন প্রসারিত হবে'
                      : 'Add marks for a second examination to extend the multi-term trend'}
                  </span>
                )}
                {subjectChartMode === 'benchmark' && (
                  <span>
                    {language === 'bn'
                      ? `ড্যাশ লাইন: পাস সীমা (${examConfig.overallPassPercent}%)`
                      : `Dashed line: Pass mark (${examConfig.overallPassPercent}%)`}
                  </span>
                )}
              </div>
            </section>
          </div>

          {/* Row 2: Student Progress Report Over Time */}
          <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  {language === 'bn'
                    ? 'শিক্ষার্থীর ধারাবাহিক অগ্রগতি প্রতিবেদন'
                    : 'Student Progress Report Over Time'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {language === 'bn'
                    ? 'শ্রেণির গড়ের সাথে তুলনামূলক পারফরম্যান্স, বিষয়ভিত্তিক ঘাটতি ও তাৎক্ষণিক মার্কশিট'
                    : 'Track individual trajectory against class average benchmarks with subject-level deltas'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  aria-label={language === 'bn' ? 'শিক্ষার্থী নির্বাচন' : 'Select student'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 max-w-[260px]"
                >
                  {selectableStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {language === 'bn' ? st.nameBn : st.nameEn} ·{' '}
                      {language === 'bn' ? `রোল ${st.roll}` : `Roll ${st.roll}`} ·{' '}
                      {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className}
                    </option>
                  ))}
                </select>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStudentChartMode('timeline')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      effectiveStudentView === 'timeline'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {language === 'bn' ? 'পরীক্ষা ট্রেন্ড' : 'Exam Timeline'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudentChartMode('subjects')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      effectiveStudentView === 'subjects'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {language === 'bn' ? 'বিষয় বিশ্লেষণ' : 'By Subject'}
                  </button>
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStudentMetric('pct')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      studentMetric === 'pct'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    %
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudentMetric('gpa')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      studentMetric === 'gpa'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    GPA
                  </button>
                </div>

                {selectedStudent && (
                  <button
                    type="button"
                    onClick={() => onOpenReportCard(selectedStudent)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'মার্কশিট' : 'Report Card'}
                  </button>
                )}
              </div>
            </div>

            {!selectedStudent || studentProgress.totalMarksEntries === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'নির্বাচিত শিক্ষার্থীর এখনো কোনো পরীক্ষার নম্বর এন্ট্রি হয়নি।'
                  : 'No recorded examination marks found for the selected student yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left 7 cols: Progress Trajectory Chart */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {language === 'bn' ? selectedStudent.nameBn : selectedStudent.nameEn}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {selectedStudent.studentCode} ·{' '}
                        {language === 'bn'
                          ? CLASS_BN[selectedStudent.className] || selectedStudent.className
                          : selectedStudent.className}{' '}
                        ({selectedStudent.section}) ·{' '}
                        {language === 'bn'
                          ? `রোল ${selectedStudent.roll}`
                          : `Roll ${selectedStudent.roll}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {language === 'bn' ? 'গড় নম্বর' : 'Mean Score'}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {studentProgress.overallAvgPct}%
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          GPA
                        </span>
                        <span className="text-sm font-bold text-blue-700 dark:text-blue-400">
                          {studentProgress.overallAvgGpa.toFixed(2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          {studentProgress.trendDeltaPct !== null
                            ? language === 'bn'
                              ? 'পূর্ববর্তী পরীক্ষা থেকে'
                              : 'Exam Trend'
                            : language === 'bn'
                            ? 'শ্রেণির গড় থেকে'
                            : 'vs Class Avg'}
                        </span>
                        {(() => {
                          const delta =
                            studentProgress.trendDeltaPct !== null
                              ? studentProgress.trendDeltaPct
                              : studentProgress.vsClassDeltaPct;
                          const positive = delta >= 0;
                          return (
                            <span
                              className={`inline-flex items-center gap-0.5 text-sm font-bold ${
                                positive
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {positive ? (
                                <TrendingUp className="w-3.5 h-3.5" />
                              ) : (
                                <TrendingDown className="w-3.5 h-3.5" />
                              )}
                              {positive ? '+' : ''}
                              {delta}%
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={studentChartData}
                        margin={{ top: 10, right: 14, left: -16, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="studentProgressFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.24} />
                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis
                          dataKey="xLabel"
                          tick={{ fill: axisColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={studentMetric === 'pct' ? [0, 100] : [0, maxGpaScale]}
                          tickFormatter={(v) => (studentMetric === 'pct' ? `${v}%` : Number(v).toFixed(1))}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0].payload as (typeof studentChartData)[number];
                            const sVal =
                              studentMetric === 'pct'
                                ? `${row.studentPct}%`
                                : `${row.studentGpa.toFixed(2)}`;
                            const cVal =
                              studentMetric === 'pct'
                                ? `${row.classPct}%`
                                : `${row.classGpa.toFixed(2)}`;
                            return (
                              <div className={tooltipCardClass}>
                                <p className="font-bold text-slate-900 dark:text-white pb-1 mb-1.5 border-b border-slate-200/80 dark:border-slate-700/80">
                                  {row.tooltipTitle}
                                </p>
                                <div className="space-y-1">
                                  <div className="flex justify-between gap-4">
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {language === 'bn' ? 'শিক্ষার্থী' : 'Student'}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400">
                                      {sVal}
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-slate-500 dark:text-slate-400">
                                      {language === 'bn' ? 'শ্রেণির গড়' : 'Class Avg'}
                                    </span>
                                    <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                                      {cVal}
                                    </span>
                                  </div>
                                  {row.date && (
                                    <p className="text-[11px] text-slate-500 pt-0.5">
                                      {formatBDDate(row.date, language)}
                                    </p>
                                  )}
                                  {row.obtained !== undefined && row.fullMarks !== undefined && (
                                    <div className="flex justify-between gap-4 pt-0.5">
                                      <span className="text-slate-500 dark:text-slate-400">
                                        {language === 'bn' ? 'নম্বর / গ্রেড' : 'Marks / Grade'}
                                      </span>
                                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                        {row.obtained}/{row.fullMarks} ·{' '}
                                        <strong>{row.grade}</strong>
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend
                          iconType="circle"
                          wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                        />
                        <Area
                          type="monotone"
                          dataKey={studentMetric === 'pct' ? 'studentPct' : 'studentGpa'}
                          name={
                            language === 'bn'
                              ? studentMetric === 'pct'
                                ? 'শিক্ষার্থীর নম্বর (%)'
                                : 'শিক্ষার্থীর GPA'
                              : studentMetric === 'pct'
                              ? 'Student Score (%)'
                              : 'Student GPA'
                          }
                          stroke="#2563eb"
                          strokeWidth={2.5}
                          fill="url(#studentProgressFill)"
                          dot={{ r: 4, fill: '#2563eb', strokeWidth: 0 }}
                          activeDot={{ r: 6 }}
                        />
                        <Line
                          type="monotone"
                          dataKey={studentMetric === 'pct' ? 'classPct' : 'classGpa'}
                          name={
                            language === 'bn'
                              ? studentMetric === 'pct'
                                ? 'শ্রেণির গড় (%)'
                                : 'শ্রেণির গড় GPA'
                              : studentMetric === 'pct'
                              ? 'Class Average (%)'
                              : 'Class Average GPA'
                          }
                          stroke={darkMode ? '#94a3b8' : '#64748b'}
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          dot={{ r: 3, fill: darkMode ? '#94a3b8' : '#64748b', strokeWidth: 0 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  {studentProgress.timelinePoints.length < 2 && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === 'bn'
                        ? 'বর্তমানে ১টি পরীক্ষার রেকর্ড রয়েছে — বিষয়ভিত্তিক তুলনা দেখানো হচ্ছে। ২য় পরীক্ষার নম্বর যুক্ত হলেই ধারাবাহিক সময়রেখা স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
                        : 'Currently 1 examination recorded for this student — showing subject mastery vs class average. Enter marks for a second exam to unlock multi-term timeline trends.'}
                    </p>
                  )}
                </div>

                {/* Right 5 cols: Subject-by-Subject Progress Table */}
                <div className="lg:col-span-5 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">{language === 'bn' ? 'বিষয়' : 'Subject'}</th>
                        <th className="py-2 px-2 text-right">{language === 'bn' ? 'প্রাপ্ত' : 'Score'}</th>
                        <th className="py-2 px-2 text-right">{language === 'bn' ? 'শ্রেণি গড়' : 'Class'}</th>
                        <th className="py-2 px-2 text-right">{language === 'bn' ? 'পার্থক্য' : 'Delta'}</th>
                        <th className="py-2 pl-2 text-right">{language === 'bn' ? 'গ্রেড' : 'Grade'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {studentProgress.subjectPoints.map((row, idx) => (
                        <tr
                          key={`${row.examTitle}-${row.subjectName}-${idx}`}
                          className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-2.5 pr-2">
                            <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                              {row.subjectName}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                              {row.examTitle}
                            </p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {row.obtained}/{row.fullMarks}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.classPct}%
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold ${
                              row.deltaPct >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {row.deltaPct >= 0 ? '+' : ''}
                            {row.deltaPct}%
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            <span
                              className={`font-mono font-bold ${
                                row.passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {row.grade}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
