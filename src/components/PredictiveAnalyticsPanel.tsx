import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardPlus,
  Download,
  ExternalLink,
  Grid3X3,
  Lightbulb,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDT,
  getTodayISO,
  toBnDigits,
} from '../lib/utils';

type RiskTier = 'High' | 'Watchlist' | 'On Track';

interface StudentRiskProfile {
  studentId: string;
  studentCode: string;
  nameBn: string;
  nameEn: string;
  className: string;
  section: string;
  roll: number;
  guardianName: string;
  guardianPhone: string;
  attendanceRate: number | null;
  absentCount: number;
  avgGpa: number | null;
  failedSubjects: number;
  quizAvgPct: number | null;
  netMerit: number;
  totalDue: number;
  hasOverdueFee: boolean;
  riskScore: number;
  tier: RiskTier;
  reasonsBn: string[];
  reasonsEn: string[];
}

interface HeatmapCell {
  className: string;
  subjectName: string;
  avgPct: number;
  passRate: number;
  avgGpa: number;
  count: number;
  failCount: number;
  syllabusProgress: number | null;
}

function normalizeWaPhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

export const PredictiveAnalyticsPanel: React.FC = () => {
  const {
    data,
    language,
    darkMode,
    profile,
    effectiveRole,
    createRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const [classFilter, setClassFilter] = useState<string>('All');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskTier>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);
  const [loggingStudentId, setLoggingStudentId] = useState<string | null>(null);

  const canIntervene = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );
  const todayIso = getTodayISO();

  // 1. Compute Predictive At-Risk Profiles for all Active Students
  const riskProfiles = useMemo<StudentRiskProfile[]>(() => {
    const activeStudents = data.students.filter((s) => s.status === 'Active');

    return activeStudents
      .map((st) => {
        // Attendance signal
        const stAtt = data.attendance.filter(
          (a) => a.targetType === 'student' && a.targetId === st.id
        );
        const presentOrLate = stAtt.filter(
          (a) => a.status === 'Present' || a.status === 'Late'
        ).length;
        const absentCount = stAtt.filter((a) => a.status === 'Absent').length;
        const attendanceRate =
          stAtt.length > 0 ? Math.round((presentOrLate / stAtt.length) * 100) : null;

        // Academic marks signal
        const stMarks = data.marks.filter((m) => m.studentId === st.id);
        const failedSubjects = stMarks.filter((m) => !m.passed || m.grade === 'F').length;
        const avgGpa =
          stMarks.length > 0
            ? Number((stMarks.reduce((s, m) => s + m.gpa, 0) / stMarks.length).toFixed(2))
            : null;

        // Online MCQ Quiz signal
        const stQuizzes = data.quizAttempts.filter((q) => q.studentId === st.id);
        const quizAvgPct =
          stQuizzes.length > 0
            ? Math.round(
                stQuizzes.reduce((s, q) => s + q.percentage, 0) / stQuizzes.length
              )
            : null;

        // Behavior / Conduct signal
        const stDiary = data.studentDiary.filter((d) => d.studentId === st.id);
        const netMerit = stDiary.reduce((s, d) => s + d.meritPoints, 0);

        // Fee / Dropout risk signal
        const stFees = data.fees.filter((f) => f.studentId === st.id);
        const totalDue = stFees.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0);
        const hasOverdueFee = stFees.some(
          (f) =>
            f.status === 'Overdue' ||
            (f.status !== 'Paid' && f.dueDate && f.dueDate < todayIso)
        );
        const openInvoiceCount = stFees.filter((f) => f.status !== 'Paid').length;

        // Transparent weighted risk calculation (0 - 100)
        let riskScore = 0;
        const reasonsBn: string[] = [];
        const reasonsEn: string[] = [];

        if (attendanceRate !== null) {
          if (attendanceRate < 65) {
            riskScore += 35;
            reasonsBn.push(`উপস্থিতি অতি কম (${toBnDigits(attendanceRate)}%)`);
            reasonsEn.push(`Critical attendance (${attendanceRate}%)`);
          } else if (attendanceRate < 75) {
            riskScore += 25;
            reasonsBn.push(`উপস্থিতি ৭৫%-এর নিচে (${toBnDigits(attendanceRate)}%)`);
            reasonsEn.push(`Attendance below 75% (${attendanceRate}%)`);
          } else if (attendanceRate < 85) {
            riskScore += 12;
            reasonsBn.push(`উপস্থিতি মাঝারি (${toBnDigits(attendanceRate)}%)`);
            reasonsEn.push(`Moderate attendance (${attendanceRate}%)`);
          }
        }
        if (absentCount >= 2 && attendanceRate === null) {
          riskScore += Math.min(20, absentCount * 6);
        }

        if (failedSubjects > 0) {
          const pts = Math.min(35, 18 + (failedSubjects - 1) * 9);
          riskScore += pts;
          reasonsBn.push(`${toBnDigits(failedSubjects)}টি বিষয়ে অকৃতকার্য`);
          reasonsEn.push(`Failed ${failedSubjects} subject(s)`);
        } else if (avgGpa !== null && avgGpa < 2.5) {
          riskScore += 22;
          reasonsBn.push(`কম জিপিএ (${avgGpa.toFixed(2)})`);
          reasonsEn.push(`Low GPA (${avgGpa.toFixed(2)})`);
        } else if (avgGpa !== null && avgGpa < 3.2) {
          riskScore += 10;
          reasonsBn.push(`জিপিএ উন্নয়ন প্রয়োজন (${avgGpa.toFixed(2)})`);
          reasonsEn.push(`Borderline GPA (${avgGpa.toFixed(2)})`);
        }

        if (quizAvgPct !== null && quizAvgPct < 50) {
          riskScore += 8;
          reasonsBn.push(`MCQ কুইজ গড় ${toBnDigits(quizAvgPct)}%`);
          reasonsEn.push(`Low MCQ average (${quizAvgPct}%)`);
        }

        if (netMerit <= -5) {
          riskScore += 15;
          reasonsBn.push(`আচরণ স্কোর ${netMerit}`);
          reasonsEn.push(`Conduct score ${netMerit}`);
        } else if (netMerit < 0) {
          riskScore += 8;
          reasonsBn.push(`আচরণ সতর্কতা (${netMerit})`);
          reasonsEn.push(`Conduct warning (${netMerit})`);
        }

        if (hasOverdueFee) {
          riskScore += 15;
          reasonsBn.push(`মেয়াদোত্তীর্ণ ফি বকেয়া ${formatBDT(totalDue, 'bn')}`);
          reasonsEn.push(`Overdue fee ${formatBDT(totalDue, 'en')}`);
        } else if (openInvoiceCount >= 2 && totalDue > 0) {
          riskScore += 8;
          reasonsBn.push(`একাধিক বকেয়া বিল (${formatBDT(totalDue, 'bn')})`);
          reasonsEn.push(`Multiple unpaid bills (${formatBDT(totalDue, 'en')})`);
        }

        const clamped = Math.min(100, riskScore);
        const tier: RiskTier =
          clamped >= 45 ? 'High' : clamped >= 20 ? 'Watchlist' : 'On Track';

        return {
          studentId: st.id,
          studentCode: st.studentCode,
          nameBn: st.nameBn,
          nameEn: st.nameEn,
          className: st.className,
          section: st.section,
          roll: st.roll,
          guardianName: st.guardianName,
          guardianPhone: st.guardianPhone,
          attendanceRate,
          absentCount,
          avgGpa,
          failedSubjects,
          quizAvgPct,
          netMerit,
          totalDue,
          hasOverdueFee,
          riskScore: clamped,
          tier,
          reasonsBn,
          reasonsEn,
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore || a.className.localeCompare(b.className));
  }, [data.students, data.attendance, data.marks, data.quizAttempts, data.studentDiary, data.fees, todayIso]);

  const filteredRiskProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return riskProfiles.filter((r) => {
      if (classFilter !== 'All' && r.className !== classFilter) return false;
      if (riskFilter !== 'All' && r.tier !== riskFilter) return false;
      if (!q) return true;
      return (
        r.nameBn.toLowerCase().includes(q) ||
        r.nameEn.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q)
      );
    });
  }, [riskProfiles, classFilter, riskFilter, searchQuery]);

  const kpis = useMemo(() => {
    const highRisk = riskProfiles.filter((r) => r.tier === 'High').length;
    const watchlist = riskProfiles.filter((r) => r.tier === 'Watchlist').length;
    const onTrack = riskProfiles.filter((r) => r.tier === 'On Track').length;
    const overallPassRate =
      data.marks.length > 0
        ? Math.round(
            (data.marks.filter((m) => m.passed).length / data.marks.length) * 100
          )
        : 0;
    const totalDueAtRisk = riskProfiles
      .filter((r) => r.tier !== 'On Track')
      .reduce((s, r) => s + r.totalDue, 0);
    return { highRisk, watchlist, onTrack, overallPassRate, totalDueAtRisk };
  }, [riskProfiles, data.marks]);

  // 2. Subject × Class Performance Heatmap Matrix
  const heatmapData = useMemo(() => {
    const classesSet = new Set<string>();
    const subjectsSet = new Set<string>();
    const cellAgg = new Map<
      string,
      {
        className: string;
        subjectName: string;
        pctSum: number;
        gpaSum: number;
        passCount: number;
        failCount: number;
        count: number;
      }
    >();

    for (const m of data.marks) {
      if (classFilter !== 'All' && m.className !== classFilter) continue;
      classesSet.add(m.className);
      subjectsSet.add(m.subjectName);
      const key = `${m.className}::${m.subjectName}`;
      const pct = m.fullMarks > 0 ? (m.totalMarks / m.fullMarks) * 100 : 0;
      const cur = cellAgg.get(key) || {
        className: m.className,
        subjectName: m.subjectName,
        pctSum: 0,
        gpaSum: 0,
        passCount: 0,
        failCount: 0,
        count: 0,
      };
      cur.pctSum += pct;
      cur.gpaSum += m.gpa;
      if (m.passed) cur.passCount += 1;
      else cur.failCount += 1;
      cur.count += 1;
      cellAgg.set(key, cur);
    }

    const classes = Array.from(classesSet).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
    const subjects = Array.from(subjectsSet).sort();

    const matrix = new Map<string, HeatmapCell>();
    cellAgg.forEach((val, key) => {
      const acad = data.academics.find(
        (a) => a.className === val.className && a.subjectName === val.subjectName
      );
      matrix.set(key, {
        className: val.className,
        subjectName: val.subjectName,
        avgPct: Math.round(val.pctSum / val.count),
        passRate: Math.round((val.passCount / val.count) * 100),
        avgGpa: Number((val.gpaSum / val.count).toFixed(2)),
        count: val.count,
        failCount: val.failCount,
        syllabusProgress: acad ? acad.syllabusProgress : null,
      });
    });

    return { classes, subjects, matrix };
  }, [data.marks, data.academics, classFilter]);

  // 3. Class-Wise Health Chart (Attendance % vs Pass % vs Fee Collection %)
  const classHealthChart = useMemo(() => {
    const classNames = Array.from(
      new Set(data.students.filter((s) => s.status === 'Active').map((s) => s.className))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    return classNames.map((cls) => {
      const attRows = data.attendance.filter(
        (a) => a.targetType === 'student' && a.className === cls
      );
      const attPct =
        attRows.length > 0
          ? Math.round(
              (attRows.filter((a) => a.status === 'Present' || a.status === 'Late').length /
                attRows.length) *
                100
            )
          : 0;

      const markRows = data.marks.filter((m) => m.className === cls);
      const passPct =
        markRows.length > 0
          ? Math.round((markRows.filter((m) => m.passed).length / markRows.length) * 100)
          : 0;

      const feeRows = data.fees.filter((f) => f.className === cls);
      const billed = feeRows.reduce((s, f) => s + f.amount, 0);
      const paid = feeRows.reduce((s, f) => s + f.paidAmount, 0);
      const feePct = billed > 0 ? Math.round((paid / billed) * 100) : 100;

      return {
        name: language === 'bn' ? CLASS_BN[cls] || cls : cls,
        attendance: attPct,
        passRate: passPct,
        feeCollection: feePct,
      };
    });
  }, [data.students, data.attendance, data.marks, data.fees, language]);

  // 4. Real Data-Driven Actionable Insights
  const insights = useMemo(() => {
    const list: Array<{ title: string; detail: string; tone: 'alert' | 'info' | 'good' }> = [];

    // Weakest subject
    const allCells = Array.from(heatmapData.matrix.values());
    if (allCells.length > 0) {
      const weakest = [...allCells].sort((a, b) => a.avgPct - b.avgPct)[0];
      const strongest = [...allCells].sort((a, b) => b.avgPct - a.avgPct)[0];
      if (weakest) {
        list.push({
          tone: weakest.avgPct < 60 ? 'alert' : 'info',
          title:
            language === 'bn'
              ? `সর্বাধিক মনোযোগ প্রয়োজন: ${weakest.subjectName} (${CLASS_BN[weakest.className] || weakest.className})`
              : `Priority Remedial Focus: ${weakest.subjectName} (${weakest.className})`,
          detail:
            language === 'bn'
              ? `গড় নম্বর ${toBnDigits(weakest.avgPct)}% · পাস হার ${toBnDigits(weakest.passRate)}% · ${toBnDigits(weakest.failCount)} জন অকৃতকার্য। অতিরিক্ত রিভিশন ক্লাসের সুপারিশ করা হলো।`
              : `Average ${weakest.avgPct}% · Pass rate ${weakest.passRate}% · ${weakest.failCount} failed. Extra remedial coaching recommended.`,
        });
      }
      if (strongest && strongest !== weakest) {
        list.push({
          tone: 'good',
          title:
            language === 'bn'
              ? `শীর্ষ পারফরম্যান্স: ${strongest.subjectName} (${CLASS_BN[strongest.className] || strongest.className})`
              : `Top Mastery: ${strongest.subjectName} (${strongest.className})`,
          detail:
            language === 'bn'
              ? `গড় নম্বর ${toBnDigits(strongest.avgPct)}% · গড় জিপিএ ${strongest.avgGpa.toFixed(2)} · পাস হার ${toBnDigits(strongest.passRate)}%।`
              : `Average ${strongest.avgPct}% · Mean GPA ${strongest.avgGpa.toFixed(2)} · Pass rate ${strongest.passRate}%.`,
        });
      }
    }

    if (kpis.highRisk > 0) {
      list.push({
        tone: 'alert',
        title:
          language === 'bn'
            ? `${toBnDigits(kpis.highRisk)} জন শিক্ষার্থী উচ্চ ঝুঁকিতে (High Risk)`
            : `${kpis.highRisk} Student(s) Flagged High Risk`,
        detail:
          language === 'bn'
            ? `নিচের তালিকা থেকে সরাসরি অভিভাবককে WhatsApp কাউন্সিলিং নোটিশ পাঠান অথবা স্টুডেন্ট ডায়েরিতে ফলো-আপ নোট যুক্ত করুন।`
            : `Use the table below to launch 1-click WhatsApp parent counseling invites or log a follow-up intervention note in the student diary.`,
      });
    }

    if (kpis.totalDueAtRisk > 0) {
      list.push({
        tone: 'info',
        title:
          language === 'bn'
            ? `ঝুঁকিপূর্ণ শিক্ষার্থীদের বকেয়া ফি: ${formatBDT(kpis.totalDueAtRisk, 'bn')}`
            : `Outstanding Dues Among Flagged Students: ${formatBDT(kpis.totalDueAtRisk, 'en')}`,
        detail:
          language === 'bn'
            ? `আর্থিক চাপ থেকে ঝরে পড়া (Dropout) রোধে প্রয়োজনে স্মার্ট ফাইন্যান্স থেকে স্কলারশিপ বা ফি মওকুফ বিবেচনা করুন।`
            : `Consider reviewing Financial Aid or Fee Waivers in Smart Finance to prevent dropout caused by overdue tuition.`,
      });
    }

    return list;
  }, [heatmapData.matrix, kpis, language]);

  const handleLogCounselingNote = async (st: StudentRiskProfile) => {
    if (!canIntervene) return;
    setLoggingStudentId(st.studentId);
    try {
      const summary = (language === 'bn' ? st.reasonsBn : st.reasonsEn).join(', ') || 'Early monitoring';
      await createRecord('student_diary', {
        date: todayIso,
        entryType: 'Parent Note',
        className: st.className,
        section: st.section,
        studentId: st.studentId,
        studentName: language === 'bn' ? st.nameBn : st.nameEn,
        subjectName: 'Academic Counseling',
        title:
          language === 'bn'
            ? `কাউন্সিলিং ও অভিভাবক ফলো-আপ (${st.tier === 'High' ? 'জরুরি' : 'পর্যবেক্ষণ'})`
            : `Early-Warning Counseling Follow-Up (${st.tier})`,
        description:
          language === 'bn'
            ? `রিস্ক স্কোর ${toBnDigits(st.riskScore)}/১০০। শনাক্তকৃত কারণ: ${summary}। অভিভাবকের সাথে আলোচনা ও বিশেষ যত্নের পরিকল্পনা করা হয়েছে।`
            : `Risk Index ${st.riskScore}/100. Detected factors: ${summary}. Guardian outreach & mentoring plan initiated.`,
        teacherName: (profile?.displayName || 'School Counselor').slice(0, 120),
        behaviorCategory: 'Academic Effort',
        meritPoints: 0,
        guardianAcknowledged: false,
        acknowledgedBy: '',
      });
      await logAudit(
        'LOG_AT_RISK_INTERVENTION',
        'Reports',
        `Logged counseling follow-up for ${st.nameEn} (Risk ${st.riskScore}/100)`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${st.nameBn}-এর কাউন্সিলিং নোট ডায়েরিতে সংরক্ষিত হয়েছে`
            : `Counseling intervention logged for ${st.nameEn}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setLoggingStudentId(null);
    }
  };

  const buildCounselingWaMsg = (st: StudentRiskProfile) => {
    const school =
      language === 'bn'
        ? data.school?.nameBn || 'Smart School 360'
        : data.school?.nameEn || 'Smart School 360';
    const drivers = (language === 'bn' ? st.reasonsBn : st.reasonsEn).join(', ');
    if (language === 'bn') {
      return `সম্মানিত অভিভাবক (${st.guardianName}), ${school} থেকে জানানো যাচ্ছে যে আপনার সন্তান ${st.nameBn} (${CLASS_BN[st.className] || st.className}, রোল ${toBnDigits(st.roll)})-এর সার্বিক উন্নতির জন্য আমাদের বিশেষ মনোযোগ প্রয়োজন (${drivers || 'নিয়মিত পর্যবেক্ষণ'})। অনুগ্রহ করে শ্রেণি শিক্ষকের সাথে সুবিধাজনক সময়ে যোগাযোগ করার জন্য অনুরোধ করা হলো। ধন্যবাদ।`;
    }
    return `Dear ${st.guardianName}, ${school} Academic Support would like to partner with you to support ${st.nameEn} (${st.className}, Roll ${st.roll}) regarding: ${drivers || 'academic progress'}. Kindly meet or call the class teacher at your convenience. Thank you.`;
  };

  const getHeatCellClass = (pct: number) => {
    if (pct >= 80) return 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 border-emerald-500/30';
    if (pct >= 60) return 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-sky-500/30';
    if (pct >= 40) return 'bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-500/30';
    return 'bg-rose-500/20 text-rose-900 dark:text-rose-200 border-rose-500/30';
  };

  const chartAxisColor = darkMode ? '#94a3b8' : '#64748b';
  const chartGridColor = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';

  return (
    <div className="space-y-6">
      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'উচ্চ ঝুঁকিপূর্ণ শিক্ষার্থী (High Risk)' : 'High-Risk Students'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {language === 'bn' ? toBnDigits(kpis.highRisk) : kpis.highRisk}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {language === 'bn' ? 'তাৎক্ষণিক কাউন্সিলিং ও অভিভাবক কল' : 'Immediate counseling recommended'}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'পর্যবেক্ষণ তালিকা (Watchlist)' : 'Watchlist Students'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {language === 'bn' ? toBnDigits(kpis.watchlist) : kpis.watchlist}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {language === 'bn' ? 'প্রাথমিক সতর্কতা সংকেত শনাক্ত' : 'Early warning indicators detected'}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'স্বাভাবিক অগ্রগতি (On Track)' : 'Students On Track'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {language === 'bn' ? toBnDigits(kpis.onTrack) : kpis.onTrack}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            {language === 'bn'
              ? `মোট সক্রিয় শিক্ষার্থী: ${toBnDigits(riskProfiles.length)}`
              : `Out of ${riskProfiles.length} active students`}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সামগ্রিক পরীক্ষা পাসের হার' : 'Overall Exam Pass Rate'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400">
            {language === 'bn' ? `${toBnDigits(kpis.overallPassRate)}%` : `${kpis.overallPassRate}%`}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            {language === 'bn'
              ? `${toBnDigits(data.marks.length)}টি মূল্যায়িত বিষয়`
              : `Across ${data.marks.length} graded records`}
          </p>
        </div>
      </div>

      {/* Actionable Executive Insights Row */}
      {insights.length > 0 && (
        <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'bn'
                ? 'স্বয়ংক্রিয় স্মার্ট ইনসাইটস ও সুপারিশ'
                : 'Automated Smart Insights & Recommendations'}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {insights.map((ins, i) => (
              <div
                key={i}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-1"
              >
                <p
                  className={`text-xs font-bold ${
                    ins.tone === 'alert'
                      ? 'text-rose-600 dark:text-rose-400'
                      : ins.tone === 'good'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-orange-600 dark:text-orange-400'
                  }`}
                >
                  {ins.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {ins.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SECTION 1: SUBJECT × CLASS PERFORMANCE HEATMAP */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Grid3X3 className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'শ্রেণি ও বিষয়ভিত্তিক পারফরম্যান্স হিটম্যাপ'
                  : 'Class × Subject Performance Heatmap'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'কোন শ্রেণির কোন বিষয়ে শিক্ষার্থীরা দুর্বল তা এক নজরে শনাক্ত করুন। যেকোনো ঘরে ক্লিক করলে বিস্তারিত দেখাবে।'
                  : 'Spot weak subjects across every class at a glance. Click any cell to inspect GPA, failure count, and syllabus completion.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500">
            <span className="text-emerald-700 dark:text-emerald-400">80%+ Strong</span>
            <span>·</span>
            <span className="text-sky-700 dark:text-sky-400">60-79% Good</span>
            <span>·</span>
            <span className="text-amber-700 dark:text-amber-400">40-59% Revision</span>
            <span>·</span>
            <span className="text-rose-700 dark:text-rose-400">&lt;40% Critical</span>
          </div>
        </div>

        {heatmapData.classes.length === 0 || heatmapData.subjects.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            {language === 'bn'
              ? 'পরীক্ষার নম্বর (Marks) এন্ট্রি করলে এখানে স্বয়ংক্রিয়ভাবে বিষয় ও শ্রেণিভিত্তিক পারফরম্যান্স হিটম্যাপ তৈরি হবে।'
              : 'Enter exam marks in the Examinations module to populate the live Class × Subject Performance Heatmap.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">
                    {language === 'bn' ? 'শ্রেণি \\ বিষয়' : 'Class \\ Subject'}
                  </th>
                  {heatmapData.subjects.map((sub) => (
                    <th key={sub} className="py-2.5 px-2 text-center font-semibold min-w-[110px]">
                      {sub}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {heatmapData.classes.map((cls) => (
                  <tr key={cls}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {language === 'bn' ? CLASS_BN[cls] || cls : cls}
                    </td>
                    {heatmapData.subjects.map((sub) => {
                      const cell = heatmapData.matrix.get(`${cls}::${sub}`);
                      if (!cell) {
                        return (
                          <td key={sub} className="p-1.5 text-center text-slate-400 font-mono">
                            —
                          </td>
                        );
                      }
                      const isActive =
                        selectedCell?.className === cell.className &&
                        selectedCell?.subjectName === cell.subjectName;
                      return (
                        <td key={sub} className="p-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCell(cell)}
                            className={`w-full rounded-lg border px-2 py-2 text-center transition-transform cursor-pointer ${getHeatCellClass(
                              cell.avgPct
                            )} ${isActive ? 'ring-2 ring-orange-500' : ''}`}
                          >
                            <p className="font-mono tabular-nums font-bold text-xs">
                              {language === 'bn' ? `${toBnDigits(cell.avgPct)}%` : `${cell.avgPct}%`}
                            </p>
                            <p className="font-mono tabular-nums text-[10px] opacity-80">
                              Pass {cell.passRate}%
                            </p>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedCell && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? `${CLASS_BN[selectedCell.className] || selectedCell.className} · ${selectedCell.subjectName}`
                  : `${selectedCell.className} · ${selectedCell.subjectName}`}
              </p>
              <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                Avg: {selectedCell.avgPct}% · GPA: {selectedCell.avgGpa.toFixed(2)} · Pass:{' '}
                {selectedCell.passRate}% · Failed: {selectedCell.failCount}/{selectedCell.count}
                {selectedCell.syllabusProgress !== null
                  ? ` · Syllabus: ${selectedCell.syllabusProgress}%`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCell(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'বন্ধ করুন' : 'Dismiss'}
            </button>
          </div>
        )}
      </section>

      {/* SECTION 2: CLASS-WISE ATTENDANCE VS PASS RATE VS FEE COLLECTION CHART */}
      {classHealthChart.length > 0 && (
        <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'শ্রেণিভিত্তিক উপস্থিতি, পাসের হার ও ফি আদায়ের তুলনামূলক বিশ্লেষণ (%)'
                  : 'Class-Wise Attendance vs. Academic Pass Rate vs. Fee Collection (%)'}
              </h2>
              <p className="text-xs text-slate-500">
                {language === 'bn'
                  ? 'প্রতিটি শ্রেণির সার্বিক স্বাস্থ্য এক চার্টে তুলনা করুন'
                  : 'Compare holistic class performance indicators side by side'}
              </p>
            </div>
          </div>

          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classHealthChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                <XAxis dataKey="name" tick={{ fill: chartAxisColor, fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: chartAxisColor, fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
                    borderColor: darkMode ? '#1e293b' : '#e2e8f0',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="attendance"
                  name={language === 'bn' ? 'উপস্থিতি (%)' : 'Attendance (%)'}
                  fill="#0ea5e9"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="passRate"
                  name={language === 'bn' ? 'পাসের হার (%)' : 'Pass Rate (%)'}
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="feeCollection"
                  name={language === 'bn' ? 'ফি আদায় (%)' : 'Fee Collection (%)'}
                  fill="#f97316"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* SECTION 3: PREDICTIVE AT-RISK STUDENT EARLY WARNING REGISTER */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'প্রেডিক্টিভ অ্যাট-রিস্ক স্টুডেন্ট আর্লি ওয়ার্নিং রেজিস্টার'
                  : 'Predictive At-Risk Student Early Warning Register'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'উপস্থিতি, পরীক্ষার ফলাফল, কুইজ স্কোর, আচরণ ও বকেয়া ফি বিশ্লেষণ করে প্রতিটি শিক্ষার্থীর ঝুঁকি সূচক (০–১০০) নির্ণয় করা হয়েছে।'
                  : 'Weighted risk index (0–100) computed live from attendance, exam marks, MCQ scores, conduct merit, and overdue tuition.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={language === 'bn' ? 'শিক্ষার্থী খুঁজুন...' : 'Search student...'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
              {CLASSES_LIST.map((c) => (
                <option key={c} value={c}>
                  {language === 'bn' ? CLASS_BN[c] || c : c}
                </option>
              ))}
            </select>

            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as typeof riskFilter)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
            >
              <option value="All">{language === 'bn' ? 'সকল ঝুঁকি স্তর' : 'All Risk Tiers'}</option>
              <option value="High">{language === 'bn' ? 'উচ্চ ঝুঁকি (High)' : 'High Risk'}</option>
              <option value="Watchlist">{language === 'bn' ? 'পর্যবেক্ষণ (Watchlist)' : 'Watchlist'}</option>
              <option value="On Track">{language === 'bn' ? 'স্বাভাবিক (On Track)' : 'On Track'}</option>
            </select>

            {filteredRiskProfiles.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    exportToCSV(
                      `at_risk_students_${todayIso}.csv`,
                      ['Code', 'Student', 'Class', 'Roll', 'Risk Score', 'Tier', 'Attendance %', 'Avg GPA', 'Failed', 'Merit', 'Due (BDT)', 'Reasons'],
                      filteredRiskProfiles.map((r) => [
                        r.studentCode,
                        r.nameEn,
                        r.className,
                        r.roll,
                        r.riskScore,
                        r.tier,
                        r.attendanceRate ?? 'N/A',
                        r.avgGpa ?? 'N/A',
                        r.failedSubjects,
                        r.netMerit,
                        r.totalDue,
                        r.reasonsEn.join(' | '),
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToExcel(
                      `at_risk_students_${todayIso}.xls`,
                      'Smart School 360 - Predictive At-Risk Student Register',
                      ['Code', 'Student', 'Class', 'Roll', 'Risk Score', 'Tier', 'Attendance %', 'Avg GPA', 'Failed', 'Due (BDT)', 'Reasons'],
                      filteredRiskProfiles.map((r) => [
                        r.studentCode,
                        r.nameBn,
                        r.className,
                        r.roll,
                        r.riskScore,
                        r.tier,
                        r.attendanceRate ?? 'N/A',
                        r.avgGpa ?? 'N/A',
                        r.failedSubjects,
                        r.totalDue,
                        r.reasonsEn.join(' | '),
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Excel</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-y border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শিক্ষার্থী ও শ্রেণি' : 'Student & Class'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'উপস্থিতি' : 'Attendance'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'জিপিএ / ফেল' : 'GPA / Fail'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'ঝুঁকি সূচক' : 'Risk Index'}</th>
                <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শনাক্তকৃত কারণসমূহ' : 'Detected Risk Drivers'}</th>
                <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'পদক্ষেপ' : 'Intervention'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredRiskProfiles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {language === 'bn'
                      ? 'এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।'
                      : 'No students match this filter.'}
                  </td>
                </tr>
              ) : (
                filteredRiskProfiles.map((st) => {
                  const waPhone = normalizeWaPhone(st.guardianPhone);
                  const drivers = language === 'bn' ? st.reasonsBn : st.reasonsEn;
                  return (
                    <tr key={st.studentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {language === 'bn' ? st.nameBn : st.nameEn}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className} ({st.section}) · #{st.roll} · {st.studentCode}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {st.attendanceRate !== null ? (
                          <span
                            className={
                              st.attendanceRate < 75
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }
                          >
                            {st.attendanceRate}%
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {st.avgGpa !== null ? st.avgGpa.toFixed(2) : '—'}
                        </p>
                        {st.failedSubjects > 0 && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">
                            {st.failedSubjects}F
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <p
                          className={`font-bold ${
                            st.tier === 'High'
                              ? 'text-rose-600 dark:text-rose-400'
                              : st.tier === 'Watchlist'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {st.riskScore}/100
                        </p>
                        <p className="text-[10px] font-sans text-slate-500">{st.tier}</p>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        {drivers.length > 0 ? (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {drivers.join(' · ')}
                          </p>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'কোনো ঝুঁকি নেই' : 'No risk flags'}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canIntervene && st.tier !== 'On Track' && (
                            <button
                              type="button"
                              disabled={loggingStudentId === st.studentId}
                              onClick={() => void handleLogCounselingNote(st)}
                              className="inline-flex items-center gap-1 rounded-md border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/30 px-2 py-1 font-semibold text-orange-700 dark:text-orange-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
                              title={language === 'bn' ? 'ডায়েরিতে কাউন্সিলিং নোট যোগ করুন' : 'Log counseling note in diary'}
                            >
                              <ClipboardPlus className="w-3 h-3" />
                              <span>{language === 'bn' ? 'নোট' : 'Log Note'}</span>
                            </button>
                          )}
                          {waPhone && st.tier !== 'On Track' && (
                            <a
                              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                                buildCounselingWaMsg(st)
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 font-semibold whitespace-nowrap"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {st.tier === 'On Track' && (
                            <span className="text-slate-400">
                              <AlertTriangle className="w-3.5 h-3.5 opacity-0 inline" />—
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
