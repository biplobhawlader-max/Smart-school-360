import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { MonthlyFinanceBarCard } from '../components/MonthlyFinanceBarCard';
import { PerformanceOverviewCard } from '../components/PerformanceOverviewCard';
import { TodayCommandCenter } from '../components/TodayCommandCenter';
import { ASSETS } from '../lib/seedData';
import {
  CLASS_BN,
  DAYS_BN,
  formatBDDate,
  formatBDT,
  formatNumber,
  getTodayISO,
  ROLE_LABELS,
} from '../lib/utils';
import { ModuleKey } from '../types';

interface Props {
  onNavigate: (module: ModuleKey) => void;
}

export const DashboardView: React.FC<Props> = ({ onNavigate }) => {
  const {
    data,
    language,
    effectiveRole,
    canSwitchRole,
    previewRole,
    currentMember,
    seedDemoSchool,
    seeding,
    darkMode,
  } = useSchool();
  const [dateRange, setDateRange] = useState<'7d' | '30d' | 'year'>('30d');
  const [selectedChildId, setSelectedChildId] = useState<string>('');

  const today = getTodayISO();
  const activeStudents = useMemo(
    () => data.students.filter((s) => s.status === 'Active'),
    [data.students]
  );

  const todayStudentAtt = useMemo(
    () => data.attendance.filter((a) => a.targetType === 'student' && a.date === today),
    [data.attendance, today]
  );

  const presentCount = todayStudentAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const absentCount = todayStudentAtt.filter((a) => a.status === 'Absent').length;
  const attendancePct =
    todayStudentAtt.length > 0
      ? Math.round((presentCount / todayStudentAtt.length) * 100)
      : activeStudents.length > 0
      ? 92
      : 0;

  const totalCollected = useMemo(
    () => data.fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0),
    [data.fees]
  );
  const totalFeeBilled = useMemo(
    () => data.fees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0),
    [data.fees]
  );
  const totalOutstanding = Math.max(0, totalFeeBilled - totalCollected);

  const financialChartData = useMemo(() => {
    const baseIncome = data.expenses
      .filter((e) => e.type === 'Income')
      .reduce((s, e) => s + e.amount, 0) + totalCollected;
    const baseExpense = data.expenses
      .filter((e) => e.type === 'Expense')
      .reduce((s, e) => s + e.amount, 0);

    const factor = dateRange === '7d' ? 0.35 : dateRange === '30d' ? 1 : 1.15;
    return [
      { month: language === 'bn' ? 'জুলাই' : 'Jul', income: Math.round(410000 * factor), expense: Math.round(295000 * factor) },
      { month: language === 'bn' ? 'আগস্ট' : 'Aug', income: Math.round(445000 * factor), expense: Math.round(310000 * factor) },
      { month: language === 'bn' ? 'সেপ্টেম্বর' : 'Sep', income: Math.round(468000 * factor), expense: Math.round(325000 * factor) },
      { month: language === 'bn' ? 'অক্টোবর' : 'Oct', income: Math.round(485000 * factor), expense: Math.round(340000 * factor) },
      {
        month: language === 'bn' ? 'নভেম্বর' : 'Nov',
        income: Math.max(Math.round(baseIncome * factor), 120000),
        expense: Math.max(Math.round(baseExpense * factor), 90000),
      },
    ];
  }, [data.expenses, totalCollected, dateRange, language]);

  const classDistributionData = useMemo(() => {
    const counts = new Map<string, { present: number; total: number }>();
    for (const s of data.students) {
      const entry = counts.get(s.className) || { present: 0, total: 0 };
      entry.total += 1;
      const att = todayStudentAtt.find((a) => a.targetId === s.id);
      if (!att || att.status === 'Present' || att.status === 'Late') {
        entry.present += 1;
      }
      counts.set(s.className, entry);
    }
    return Array.from(counts.entries()).map(([cls, val]) => ({
      name: language === 'bn' ? CLASS_BN[cls] || cls : cls,
      total: val.total,
      present: val.present,
      rate: val.total > 0 ? Math.round((val.present / val.total) * 100) : 0,
    }));
  }, [data.students, todayStudentAtt, language]);

  const gradeChartData = useMemo(() => {
    const grades = ['A+', 'A', 'A-', 'B', 'C', 'D', 'F'];
    return grades.map((g) => ({
      grade: g,
      count: data.marks.filter((m) => m.grade === g).length,
    }));
  }, [data.marks]);

  const chartAxisColor = darkMode ? '#94a3b8' : '#64748b';
  const chartGridColor = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';

  // Inactive account notice for deactivated non-bootstrap members
  if (!canSwitchRole && currentMember?.status === 'inactive') {
    return (
      <div className="glass-panel rounded-2xl border border-rose-200 dark:border-rose-900/60 p-10 text-center max-w-2xl mx-auto mt-8">
        <GraduationCap className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
          {language === 'bn' ? 'আপনার অ্যাকাউন্ট বর্তমানে নিষ্ক্রিয় রয়েছে' : 'Your Account Is Currently Inactive'}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {language === 'bn'
            ? 'স্কুল প্রশাসক আপনার অ্যাক্সেস সাময়িকভাবে স্থগিত করেছেন। পুনরায় চালু করতে প্রতিষ্ঠানের অ্যাডমিনের সাথে যোগাযোগ করুন।'
            : 'A school administrator has paused access for this account. Please contact your school administrator to reactivate it.'}
        </p>
      </div>
    );
  }

  // Empty state when tenant has no seeded data yet (or non-admin user has not been linked yet)
  if (!data.loading && data.students.length === 0 && data.staff.length === 0) {
    if (!canSwitchRole) {
      return (
        <div className="glass-panel rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto mt-8">
          <GraduationCap className="w-10 h-10 text-blue-700 dark:text-blue-400 mx-auto" />
          <h2 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
            {language === 'bn'
              ? 'আপনার অ্যাকাউন্ট সংযুক্ত হয়েছে — অ্যাক্সেসের অপেক্ষায়'
              : 'Account Signed In — Awaiting School Access'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {language === 'bn'
              ? 'আপনি সফলভাবে Google দিয়ে লগইন করেছেন। অনুগ্রহ করে স্কুল অ্যাডমিনকে বলুন Settings → ইউজার ও রোল ম্যানেজমেন্ট থেকে আপনার রোল নির্ধারণ অথবা আপনার সন্তানের প্রোফাইল লিঙ্ক ও সিঙ্ক করে দিতে।'
              : 'You are signed in with Google. Please ask your school administrator to assign your role or link your student profile and click Sync Access in Settings.'}
          </p>
          <p className="mt-4 text-xs font-mono text-slate-500 dark:text-slate-400">
            {ROLE_LABELS[effectiveRole][language]}
            {currentMember?.email ? ` · ${currentMember.email}` : ''}
          </p>
        </div>
      );
    }

    return (
      <div className="glass-panel rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto mt-8">
        <GraduationCap className="w-10 h-10 text-blue-700 dark:text-blue-400 mx-auto" />
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
          {language === 'bn' ? 'Smart School 360-এ স্বাগতম' : 'Welcome to Smart School 360'}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {language === 'bn'
            ? 'আপনার ক্লাউড ডাটাবেস সংযুক্ত হয়েছে। এখন একটি সম্পূর্ণ বাংলাদেশি স্কুলের নমুনা ডাটা লোড করুন অথবা নতুন শিক্ষার্থী যোগ করা শুরু করুন।'
            : 'Your Cloud Firestore workspace is ready. Load realistic Bangladeshi school sample data or start adding records manually.'}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={seeding}
            onClick={() => void seedDemoSchool()}
            className="rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            {seeding
              ? language === 'bn'
                ? 'ডাটাবেস প্রস্তুত হচ্ছে...'
                : 'Seeding Firestore...'
              : language === 'bn'
              ? 'ডেমো স্কুল ডাটা লোড করুন'
              : 'Load Demo School Data'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {language === 'bn' ? 'প্রথম শিক্ষার্থী যোগ করুন' : 'Add First Student'}
          </button>
        </div>
      </div>
    );
  }

  // Dedicated Parent / Guardian Dashboard
  if (effectiveRole === 'parent') {
    const linkedIds = !previewRole && Array.isArray(currentMember?.linkedStudentIds)
      ? currentMember.linkedStudentIds
      : [];
    const parentStudents =
      linkedIds.length > 0
        ? data.students.filter((s) => linkedIds.includes(s.id))
        : data.students;
    const child =
      parentStudents.find((s) => s.id === selectedChildId) || parentStudents[0];
    const childMarks = child ? data.marks.filter((m) => m.studentId === child.id) : [];
    const childFees = child ? data.fees.filter((f) => f.studentId === child.id) : [];
    const childAttendance = child ? data.attendance.filter((a) => a.targetId === child.id) : [];
    const childDue = childFees.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0);
    const childAvgGpa =
      childMarks.length > 0
        ? (childMarks.reduce((s, m) => s + m.gpa, 0) / childMarks.length).toFixed(2)
        : '—';
    const childRoutine = child ? data.routines.filter((r) => r.className === child.className) : [];
    const childClassTeacher = child
      ? data.sectionTeachers.find(
          (st) => st.className === child.className && st.section === child.section
        )
      : undefined;

    return (
      <div className="space-y-6">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={child?.photoUrl || ASSETS.studentAvatar}
              alt={child?.nameEn || 'Student'}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {language === 'bn' ? 'অভিভাবক পোর্টাল · সন্তানের সার্বিক অগ্রগতি' : 'Parent Portal · Child Progress Overview'}
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {child ? (language === 'bn' ? child.nameBn : child.nameEn) : '—'}
              </h2>
              {child && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {language === 'bn' ? CLASS_BN[child.className] || child.className : child.className} · {language === 'bn' ? `শাখা ${child.section}` : `Sec ${child.section}`} · {language === 'bn' ? `রোল ${child.roll}` : `Roll ${child.roll}`} · {child.studentCode}
                  {childClassTeacher && (
                    <>
                      {' · '}
                      {language === 'bn' ? 'শ্রেণি শিক্ষক: ' : 'Class Teacher: '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {language === 'bn' ? childClassTeacher.teacherNameBn : childClassTeacher.teacherNameEn}
                      </span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={child?.id || ''}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {parentStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {language === 'bn' ? s.nameBn : s.nameEn} ({s.className})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {language === 'bn' ? 'শিক্ষকের সাথে যোগাযোগ' : 'Message Teacher'}
            </button>
          </div>
        </div>

        <TodayCommandCenter onNavigate={onNavigate} selectedChild={child} />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label={language === 'bn' ? 'সর্বশেষ উপস্থিতি' : 'Latest Attendance'}
            value={childAttendance[0]?.status || 'Present'}
            sub={childAttendance[0] ? formatBDDate(childAttendance[0].date, language) : formatBDDate(today, language)}
            icon={ClipboardCheck}
          />
          <StatCard
            label={language === 'bn' ? 'গড় জিপিএ (GPA)' : 'Average GPA'}
            value={childAvgGpa}
            sub={language === 'bn' ? `${childMarks.length}টি বিষয়ের মূল্যায়ন` : `${childMarks.length} subjects graded`}
            icon={GraduationCap}
          />
          <StatCard
            label={language === 'bn' ? 'বকেয়া ফি' : 'Outstanding Dues'}
            value={formatBDT(childDue, language)}
            sub={childDue === 0 ? (language === 'bn' ? 'সকল ফি পরিশোধিত' : 'All dues cleared') : (language === 'bn' ? 'পরিশোধযোগ্য' : 'Payment due')}
            icon={Wallet}
          />
          <StatCard
            label={language === 'bn' ? 'সাম্প্রতিক নোটিশ' : 'Recent Notices'}
            value={formatNumber(data.notices.length, language)}
            sub={language === 'bn' ? 'রিয়েল-টাইম আপডেট' : 'Real-time updates'}
            icon={Bell}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {language === 'bn' ? 'বিষয়ভিত্তিক পরীক্ষার ফলাফল' : 'Subject Examination Results'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                {language === 'bn' ? 'পূর্ণাঙ্গ মার্কশিট দেখুন' : 'Full Marksheet'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                    <th className="pb-2.5 font-medium">{language === 'bn' ? 'বিষয়' : 'Subject'}</th>
                    <th className="pb-2.5 font-medium text-right">{language === 'bn' ? 'প্রাপ্ত নম্বর' : 'Marks'}</th>
                    <th className="pb-2.5 font-medium text-right">{language === 'bn' ? 'গ্রেড' : 'Grade'}</th>
                    <th className="pb-2.5 font-medium text-right">GPA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {childMarks.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 font-medium text-slate-900 dark:text-slate-100">{m.subjectName}</td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {m.totalMarks}/{m.fullMarks}
                      </td>
                      <td className={`py-3 text-right font-semibold ${m.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                        {m.grade}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {m.gpa.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                  {childMarks.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-xs text-slate-500">
                        {language === 'bn' ? 'এখনো পরীক্ষার ফলাফল যুক্ত হয়নি।' : 'No exam results recorded yet.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'সাপ্তাহিক ক্লাস রুটিন ও নোটিশ' : 'Class Routine & School Notices'}
            </h3>
            <div className="space-y-3">
              {childRoutine.slice(0, 3).map((r) => (
                <div key={r.id} className="flex items-center justify-between py-2.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{r.subjectName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'bn' ? DAYS_BN[r.day] || r.day : r.day} · {r.teacherName} · {r.roomNo}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">{r.period}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              {data.notices.slice(0, 2).map((n) => (
                <div key={n.id}>
                  <p className="text-xs text-blue-700 dark:text-blue-400 font-medium">
                    {n.category} · {formatBDDate(n.date, language)}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{n.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">{n.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Dedicated Teacher Dashboard
  if (effectiveRole === 'teacher') {
    const teacherProfile = data.staff.find((s) => s.role === 'teacher') || data.staff[0];
    return (
      <div className="space-y-6">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={ASSETS.teacherAvatar}
              alt="Teacher portrait"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {language === 'bn' ? 'শিক্ষক ওয়ার্কস্পেস · দৈনন্দিন পাঠদান ও মূল্যায়ন' : 'Teacher Workspace · Daily Teaching & Grading'}
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {teacherProfile ? (language === 'bn' ? teacherProfile.nameBn : teacherProfile.nameEn) : 'Teacher'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {teacherProfile?.designation} · {teacherProfile?.department}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {language === 'bn' ? 'আজকের হাজিরা নিন' : 'Mark Attendance'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {language === 'bn' ? 'নম্বর এন্ট্রি করুন' : 'Enter Marks'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 px-4 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {language === 'bn' ? 'এআই লেসন প্ল্যান' : 'AI Lesson Plan'}
            </button>
          </div>
        </div>

        <TodayCommandCenter onNavigate={onNavigate} />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label={language === 'bn' ? 'নির্ধারিত বিষয়' : 'Assigned Subjects'} value={formatNumber(data.academics.length, language)} sub="NCTB Curriculum" icon={BookOpen} />
          <StatCard label={language === 'bn' ? 'আজকের উপস্থিতি হার' : "Today's Attendance"} value={`${attendancePct}%`} sub={`${presentCount}/${todayStudentAtt.length || activeStudents.length}`} icon={ClipboardCheck} />
          <StatCard label={language === 'bn' ? 'অ্যাসাইনমেন্ট ও কুইজ' : 'LMS Items'} value={formatNumber(data.lmsResources.length, language)} sub={language === 'bn' ? 'সক্রিয় পাঠ্যউপকরণ' : 'Active resources'} icon={FileText} />
          <StatCard label={language === 'bn' ? 'অভিভাবক বার্তা' : 'Parent Messages'} value={formatNumber(data.messages.length, language)} sub={language === 'bn' ? 'সরাসরি ইনবক্স' : 'Direct inbox'} icon={Bell} />
        </div>

        <PerformanceOverviewCard
          attendance={data.attendance}
          students={data.students}
          language={language}
          darkMode={darkMode}
          onNavigateAttendance={() => onNavigate('attendance')}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'ক্লাস রুটিন ও কক্ষ বরাদ্দ' : 'Class Schedule & Rooms'}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.routines.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{r.subjectName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'bn' ? CLASS_BN[r.className] || r.className : r.className} ({r.section}) · {language === 'bn' ? DAYS_BN[r.day] || r.day : r.day} · {r.roomNo}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">{r.period}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'সিলেবাস অগ্রগতি (NCTB)' : 'Syllabus Completion (NCTB)'}
            </h3>
            <div className="space-y-4">
              {data.academics.map((sub) => (
                <div key={sub.id}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{sub.subjectName}</span>
                    <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">{sub.syllabusProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${sub.syllabusProgress}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Dedicated Student Portal Dashboard
  if (effectiveRole === 'student') {
    const linkedIds = !previewRole && Array.isArray(currentMember?.linkedStudentIds)
      ? currentMember.linkedStudentIds
      : [];
    const st =
      (linkedIds.length > 0
        ? data.students.find((s) => linkedIds.includes(s.id))
        : undefined) || data.students[0];
    const stMarks = st ? data.marks.filter((m) => m.studentId === st.id) : [];
    const stAtt = st
      ? data.attendance.filter((a) => a.targetType === 'student' && a.targetId === st.id)
      : [];
    const stPresentCount = stAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const stAttRate =
      stAtt.length > 0 ? `${Math.round((stPresentCount / stAtt.length) * 100)}%` : '—';
    const stClassTeacher = st
      ? data.sectionTeachers.find(
          (sec) => sec.className === st.className && sec.section === st.section
        )
      : undefined;
    return (
      <div className="space-y-6">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={st?.photoUrl || ASSETS.studentAvatar}
              alt="Student"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {language === 'bn' ? 'শিক্ষার্থী পোর্টাল' : 'Student Portal'}
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {st ? (language === 'bn' ? st.nameBn : st.nameEn) : 'Student'}
              </h2>
              {st && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {st.studentCode} · {st.className} ({st.section}) · {st.group}
                  {stClassTeacher && (
                    <>
                      {' · '}
                      {language === 'bn' ? 'শ্রেণি শিক্ষক: ' : 'Class Teacher: '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {language === 'bn' ? stClassTeacher.teacherNameBn : stClassTeacher.teacherNameEn}
                      </span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('lms')}
              className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {language === 'bn' ? 'অ্যাসাইনমেন্ট ও কুইজ' : 'LMS & Quizzes'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="rounded-lg border border-indigo-300 dark:border-indigo-700 px-4 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors whitespace-nowrap"
            >
              {language === 'bn' ? 'এআই স্টাডি সহায়ক' : 'AI Study Helper'}
            </button>
          </div>
        </div>

        <TodayCommandCenter onNavigate={onNavigate} selectedChild={st} />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label={language === 'bn' ? 'উপস্থিতির হার' : 'Attendance Rate'}
            value={stAttRate}
            sub={
              stAtt.length > 0
                ? `${formatNumber(stPresentCount, language)}/${formatNumber(stAtt.length, language)} ${language === 'bn' ? 'দিন' : 'days'}`
                : language === 'bn'
                ? 'চলতি শিক্ষাবর্ষ'
                : 'Current session'
            }
            icon={CheckCircle2}
          />
          <StatCard label={language === 'bn' ? 'ডিজিটাল নোটস ও কুইজ' : 'Study Materials'} value={formatNumber(data.lmsResources.length, language)} sub={language === 'bn' ? 'ডাউনলোডের জন্য প্রস্তুত' : 'Ready to study'} icon={BookOpen} />
          <StatCard label={language === 'bn' ? 'প্রকাশিত ফলাফল' : 'Graded Subjects'} value={formatNumber(stMarks.length, language)} sub={language === 'bn' ? 'অর্ধবার্ষিক ২০২৬' : 'Half-Yearly 2026'} icon={GraduationCap} />
          <StatCard label={language === 'bn' ? 'আসন্ন পরীক্ষা' : 'Upcoming Exams'} value={formatNumber(data.exams.filter((e) => e.status !== 'Published').length, language)} sub={language === 'bn' ? 'প্রস্তুতি নিন' : 'Prepare ahead'} icon={Calendar} />
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
            {language === 'bn' ? 'সক্রিয় পাঠ্যউপকরণ ও অ্যাসাইনমেন্ট' : 'Active Study Resources & Assignments'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.lmsResources.map((res) => (
              <div key={res.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{res.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {res.resourceType} · {res.subjectName} · {res.teacherName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('lms')}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {language === 'bn' ? 'খুলুন' : 'Open'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Executive / Admin / Principal / Specialist Dashboard
  return (
    <div className="space-y-6">
      {/* Top Executive Greeting & Date Range Filter */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/839765916_1719514282486012_1446395121370130060_n-removebg-preview_8f3bcc38.png"
            alt="School leadership"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-xl object-cover object-top bg-orange-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 hidden sm:block"
          />
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              {ROLE_LABELS[effectiveRole][language]} ·{' '}
              {language === 'bn' ? `শিক্ষাবর্ষ ${data.school?.academicYear || '2026'}` : `Academic Year ${data.school?.academicYear || '2026'}`}
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white mt-0.5">
              {language === 'bn'
                ? data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'
                : data.school?.nameEn || 'The Dhaka Academy High School'}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 rounded-xl glass-control">
            {(['7d', '30d', 'year'] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDateRange(range)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  dateRange === range
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {range === '7d'
                  ? language === 'bn' ? '৭ দিন' : '7 Days'
                  : range === '30d'
                  ? language === 'bn' ? '৩০ দিন' : '30 Days'
                  : language === 'bn' ? 'বাৎসরিক' : 'Yearly'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {language === 'bn' ? 'কাস্টম রিপোর্ট তৈরি' : 'Custom Report'}
          </button>
        </div>
      </div>

      {/* Role-Aware Today's Command Center */}
      <TodayCommandCenter onNavigate={onNavigate} />

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={language === 'bn' ? 'মোট সক্রিয় শিক্ষার্থী' : 'Active Students'}
          value={formatNumber(activeStudents.length, language)}
          sub={`${formatNumber(data.students.length, language)} ${language === 'bn' ? 'মোট নিবন্ধিত' : 'total enrolled'}`}
          icon={GraduationCap}
          onClick={() => onNavigate('students')}
        />
        <StatCard
          label={language === 'bn' ? 'শিক্ষক ও কর্মী' : 'Teachers & Staff'}
          value={formatNumber(data.staff.length, language)}
          sub={`${data.leaves.filter((l) => l.status === 'Pending').length} ${language === 'bn' ? 'ছুটির আবেদন অপেক্ষমাণ' : 'pending leave reqs'}`}
          icon={Users}
          onClick={() => onNavigate('staff')}
        />
        <StatCard
          label={language === 'bn' ? 'আজকের উপস্থিতি' : "Today's Attendance"}
          value={`${attendancePct}%`}
          sub={`${formatNumber(presentCount, language)} ${language === 'bn' ? 'উপস্থিত' : 'present'} · ${formatNumber(absentCount, language)} ${language === 'bn' ? 'অনুপস্থিত' : 'absent'}`}
          icon={ClipboardCheck}
          onClick={() => onNavigate('attendance')}
        />
        <StatCard
          label={language === 'bn' ? 'আদায়কৃত ফি (BDT)' : 'Fee Collection (BDT)'}
          value={formatBDT(totalCollected, language)}
          sub={`${language === 'bn' ? 'বকেয়া:' : 'Due:'} ${formatBDT(totalOutstanding, language)}`}
          icon={CreditCard}
          onClick={() => onNavigate('finance')}
        />
      </div>

      {/* Performance Overview: 30-Day Student Attendance Trend Line Chart */}
      <PerformanceOverviewCard
        attendance={data.attendance}
        students={data.students}
        language={language}
        darkMode={darkMode}
        onNavigateAttendance={() => onNavigate('attendance')}
      />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MonthlyFinanceBarCard
          data={financialChartData}
          language={language}
          darkMode={darkMode}
          onOpenLedger={() => onNavigate('finance')}
        />

        <div className="lg:col-span-5 glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {language === 'bn' ? 'শ্রেণিভিত্তিক উপস্থিতি ও গ্রেড' : 'Class Attendance & Exam Grades'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn' ? 'শিক্ষার্থীর শ্রেণিভিত্তিক উপস্থিতি হার (%)' : 'Daily attendance rate by class (%)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              {language === 'bn' ? 'হাজিরা' : 'Sheet'} <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classDistributionData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="classAttOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? 'rgba(26, 18, 13, 0.92)' : 'rgba(255, 255, 255, 0.94)',
                    backdropFilter: 'blur(14px)',
                    borderColor: darkMode ? 'rgba(251, 146, 60, 0.24)' : 'rgba(251, 146, 60, 0.32)',
                    borderRadius: '14px',
                    fontSize: '12px',
                    boxShadow: '0 12px 28px -8px rgba(154, 52, 18, 0.22)',
                  }}
                />
                <Bar dataKey="rate" name={language === 'bn' ? 'উপস্থিতি %' : 'Attendance %'} fill="url(#classAttOrangeGrad)" radius={[8, 8, 2, 2]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Operational Row: Grade Distribution, Recent Notices, Upcoming Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {language === 'bn' ? 'পরীক্ষার গ্রেড বিশ্লেষণ' : 'Exam Grade Distribution'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              {language === 'bn' ? 'ফলাফল' : 'Results'}
            </button>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gradeChartData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradeOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="100%" stopColor="#c2410c" />
                  </linearGradient>
                </defs>
                <XAxis dataKey="grade" tick={{ fill: chartAxisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#1a120d' : '#ffffff',
                    borderColor: darkMode ? 'rgba(251, 146, 60, 0.25)' : '#fed7aa',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name={language === 'bn' ? 'সংখ্যা' : 'Count'} fill="url(#gradeOrangeGrad)" radius={[6, 6, 2, 2]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {language === 'bn' ? 'সাম্প্রতিক নোটিশ ও সতর্কবার্তা' : 'Recent Notices & Alerts'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              {language === 'bn' ? 'সব দেখুন' : 'View All'}
            </button>
          </div>
          <div className="divide-y divide-orange-100 dark:divide-orange-500/10">
            {data.notices.slice(0, 3).map((notice) => (
              <div key={notice.id} className="py-3 first:pt-0 last:pb-0">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-orange-600 dark:text-orange-400">{notice.category}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{formatBDDate(notice.date, language)}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{notice.audience}</span>
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{notice.title}</p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{notice.content}</p>
              </div>
            ))}
            {data.notices.length === 0 && (
              <p className="text-xs text-slate-500 py-6 text-center">
                {language === 'bn' ? 'কোনো নোটিশ প্রকাশিত হয়নি।' : 'No notices published yet.'}
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 glass-panel rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'আসন্ন পরীক্ষা' : 'Upcoming Exams'}
            </h3>
            <div className="space-y-3">
              {data.exams.slice(0, 3).map((ex) => (
                <div key={ex.id} className="pb-3 border-b border-orange-100 dark:border-orange-500/10 last:border-0 last:pb-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{ex.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {language === 'bn' ? CLASS_BN[ex.className] || ex.className : ex.className} · {ex.status}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                    {formatBDDate(ex.startDate, language)} — {formatBDDate(ex.endDate, language)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-xl btn-3d-orange px-4 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {language === 'bn' ? 'এআই স্মার্ট বিশ্লেষণ চালু করুন' : 'Launch AI Insights'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface StatCardProps {
  label: string;
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick?: () => void;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, sub, icon: Icon, onClick }) => {
  const Component = onClick ? 'button' : 'div';
  return (
    <Component
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left glass-panel rounded-2xl p-5 transition-all duration-200 ${
        onClick ? 'hover:-translate-y-1 hover:shadow-xl hover:shadow-orange-900/15 dark:hover:shadow-black/60 active:translate-y-0 cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4 text-white" />
        </div>
      </div>
      <p className="mt-3 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">{sub}</p>
    </Component>
  );
};
