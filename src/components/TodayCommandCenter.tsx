import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  BookText,
  Bus,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  FileBarChart2,
  FileCheck2,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, DAYS_BN, formatBDDate, formatBDT, formatNumber, getTodayISO } from '../lib/utils';
import { ModuleKey, Student } from '../types';

interface TodayCommandCenterProps {
  onNavigate: (module: ModuleKey) => void;
  selectedChild?: Student;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function buildWhatsAppHref(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('88')
    ? digits
    : digits.startsWith('0')
    ? `88${digits}`
    : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export const TodayCommandCenter: React.FC<TodayCommandCenterProps> = ({
  onNavigate,
  selectedChild,
}) => {
  const {
    data,
    language,
    effectiveRole,
    firebaseUser,
    currentMember,
    updateRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const [busyId, setBusyId] = useState<string | null>(null);
  const today = getTodayISO();
  const todayWeekday = WEEKDAY_NAMES[new Date().getDay()] || 'Sunday';
  const isWeekendBD = todayWeekday === 'Friday' || todayWeekday === 'Saturday';
  const scheduleDay = isWeekendBD ? 'Sunday' : todayWeekday;

  const isAdminTier = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(
    effectiveRole
  );

  // --- Real-time operational metrics ---
  const todayStudentAttendance = useMemo(
    () => data.attendance.filter((a) => a.targetType === 'student' && a.date === today),
    [data.attendance, today]
  );

  const absentTodayRecords = useMemo(
    () => todayStudentAttendance.filter((a) => a.status === 'Absent'),
    [todayStudentAttendance]
  );

  const pendingLeaves = useMemo(
    () => data.leaves.filter((l) => l.status === 'Pending'),
    [data.leaves]
  );

  const pendingPaymentVerifications = useMemo(
    () => data.fees.filter((f) => f.verificationStatus === 'Pending Verification'),
    [data.fees]
  );

  const overdueFees = useMemo(
    () =>
      data.fees.filter(
        (f) => f.status === 'Overdue' || (f.status !== 'Paid' && f.dueDate && f.dueDate < today)
      ),
    [data.fees, today]
  );

  const pendingAdmissions = useMemo(
    () =>
      data.admissions.filter((a) => a.status === 'Submitted' || a.status === 'Under Review'),
    [data.admissions]
  );

  const todaySubstitutions = useMemo(
    () => data.substitutions.filter((s) => s.date === today && s.status !== 'Cancelled'),
    [data.substitutions, today]
  );

  const activeVisitorsInside = useMemo(
    () => data.visitors.filter((v) => v.status === 'Inside'),
    [data.visitors]
  );

  const todayGatePasses = useMemo(
    () => data.gatePasses.filter((g) => g.issueDate === today && g.status !== 'Cancelled'),
    [data.gatePasses, today]
  );

  // Lightweight live At-Risk student count matching PredictiveAnalyticsPanel signals
  const highRiskStudentCount = useMemo(() => {
    let count = 0;
    for (const s of data.students) {
      if (s.status !== 'Active') continue;
      let score = 0;
      const att = data.attendance.filter((a) => a.targetType === 'student' && a.targetId === s.id);
      if (att.length > 0) {
        const present = att.filter((a) => a.status === 'Present' || a.status === 'Late').length;
        const pct = (present / att.length) * 100;
        if (pct < 75) score += 35;
        else if (pct < 85) score += 15;
      }
      const marks = data.marks.filter((m) => m.studentId === s.id);
      const failed = marks.filter((m) => !m.passed).length;
      if (failed >= 2) score += 40;
      else if (failed === 1) score += 22;
      const due = data.fees
        .filter((f) => f.studentId === s.id && f.status === 'Overdue')
        .reduce((sum, f) => sum + Math.max(0, f.amount - f.paidAmount), 0);
      if (due > 0) score += 15;
      const demerits = data.studentDiary
        .filter((d) => d.studentId === s.id && d.meritPoints < 0)
        .reduce((sum, d) => sum + Math.abs(d.meritPoints), 0);
      if (demerits >= 3) score += 15;
      if (score >= 45) count += 1;
    }
    return count;
  }, [data.students, data.attendance, data.marks, data.fees, data.studentDiary]);

  // 1-Click Leave Approve/Reject handler (Admin & HR Manager)
  const handleLeaveDecision = async (leaveId: string, staffName: string, decision: 'Approved' | 'Rejected') => {
    setBusyId(leaveId);
    try {
      await updateRecord('leaves', leaveId, { status: decision });
      await logAudit('LEAVE_DECISION', 'Command Center', `${decision} leave request for ${staffName}`);
      pushToast({
        title:
          decision === 'Approved'
            ? language === 'bn'
              ? `${staffName}-এর ছুটি অনুমোদিত হয়েছে`
              : `Approved leave for ${staffName}`
            : language === 'bn'
            ? `${staffName}-এর ছুটি প্রত্যাখ্যান করা হয়েছে`
            : `Rejected leave for ${staffName}`,
        type: decision === 'Approved' ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আপডেট ব্যর্থ হয়েছে' : 'Failed to update leave',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  // 1-Click Diary Seen Acknowledgement (Parent / Student)
  const handleAcknowledgeDiary = async (entryId: string) => {
    setBusyId(entryId);
    try {
      const ackName = (
        currentMember?.name ||
        firebaseUser?.displayName ||
        firebaseUser?.email ||
        'Guardian'
      ).slice(0, 120);
      await updateRecord('student_diary', entryId, {
        guardianAcknowledged: true,
        acknowledgedBy: ackName,
      });
      pushToast({
        title: language === 'bn' ? 'ডায়েরি দেখা নিশ্চিত করা হয়েছে' : 'Diary entry marked as seen',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ করা যায়নি' : 'Could not acknowledge entry',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const targetStudent = selectedChild || data.students[0];

  const studentDiaryFeed = useMemo(() => {
    if (!targetStudent) return [];
    return [...data.studentDiary]
      .filter(
        (d) =>
          d.studentId === targetStudent.id ||
          (!d.studentId &&
            d.className === targetStudent.className &&
            (!d.section || d.section === targetStudent.section))
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 4);
  }, [data.studentDiary, targetStudent]);

  const todaySchedule = useMemo(() => {
    if (!targetStudent) return [];
    const exact = data.routines.filter(
      (r) =>
        r.className === targetStudent.className &&
        r.day.toLowerCase() === scheduleDay.toLowerCase()
    );
    return (exact.length > 0 ? exact : data.routines.filter((r) => r.className === targetStudent.className)).slice(
      0,
      4
    );
  }, [data.routines, targetStudent, scheduleDay]);

  // Absent students enriched with guardian phone for instant 1-click WhatsApp outreach
  const absentStudentsEnriched = useMemo(() => {
    return absentTodayRecords
      .map((rec) => {
        const student = data.students.find((s) => s.id === rec.targetId);
        return {
          id: rec.id,
          name: student ? (language === 'bn' ? student.nameBn : student.nameEn) : rec.targetName,
          className: student?.className || rec.className || '',
          section: student?.section || rec.section || '',
          guardianPhone: student?.guardianPhone || '',
          guardianName: student?.guardianName || '',
        };
      })
      .slice(0, 4);
  }, [absentTodayRecords, data.students, language]);

  // =========================================================================
  // 1. PARENT & STUDENT TODAY'S COMMAND CENTER
  // =========================================================================
  if (effectiveRole === 'parent' || effectiveRole === 'student') {
    const studentTodayAtt = targetStudent
      ? data.attendance.find(
          (a) => a.targetType === 'student' && a.targetId === targetStudent.id && a.date === today
        )
      : undefined;

    const pendingFeeInvoices = targetStudent
      ? data.fees.filter((f) => f.studentId === targetStudent.id && f.status !== 'Paid')
      : [];

    const unacknowledgedCount = studentDiaryFeed.filter((d) => !d.guardianAcknowledged).length;

    return (
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              {language === 'bn'
                ? `আজকের কমান্ড সেন্টার · ${formatBDDate(today, 'bn')} (${DAYS_BN[todayWeekday] || todayWeekday})`
                : `Today's Command Center · ${formatBDDate(today, 'en')} (${todayWeekday})`}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-slate-950 dark:text-white">
              {effectiveRole === 'parent'
                ? language === 'bn'
                  ? 'আজকের উপস্থিতি, ডায়েরি ও করণীয়'
                  : "Today's Attendance, Diary & Actions"
                : language === 'bn'
                ? 'আজকের ক্লাস, হোমওয়ার্ক ও প্রস্তুতি'
                : "Today's Classes, Homework & Tasks"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {language === 'bn' ? 'রেজাল্ট কার্ড' : 'Result Card'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('lms')}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {language === 'bn' ? 'অনলাইন কুইজ ও ডায়েরি' : 'Quizzes & Diary'}
            </button>
            {effectiveRole === 'parent' && (
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="btn-3d-orange rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {language === 'bn' ? 'ফি ও রিসিপ্ট' : 'Fees & Receipts'}
              </button>
            )}
          </div>
        </div>

        {/* Today's Live Status Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{language === 'bn' ? 'আজকের হাজিরা' : "Today's Attendance"}</span>
              <ClipboardCheck className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </div>
            <p
              className={`mt-2 font-display text-base font-bold ${
                studentTodayAtt?.status === 'Absent'
                  ? 'text-rose-600 dark:text-rose-400'
                  : studentTodayAtt?.status === 'Late'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {studentTodayAtt
                ? studentTodayAtt.status
                : language === 'bn'
                ? 'এখনও এন্ট্রি হয়নি'
                : 'Not Marked Yet'}
            </p>
            <p className="mt-1 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {studentTodayAtt?.checkInTime
                ? `${language === 'bn' ? 'প্রবেশ:' : 'In:'} ${studentTodayAtt.checkInTime}${
                    studentTodayAtt.checkOutTime ? ` · Out: ${studentTodayAtt.checkOutTime}` : ''
                  }`
                : studentTodayAtt?.method || (language === 'bn' ? 'QR / শ্রেণি হাজিরা' : 'QR / Class Roll')}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>{language === 'bn' ? 'অদেখা ডায়েরি ও হোমওয়ার্ক' : 'Unseen Diary & Homework'}</span>
              <BookText className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            </div>
            <p className="mt-2 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {formatNumber(unacknowledgedCount, language)}{' '}
              <span className="font-sans text-xs font-medium text-slate-500 dark:text-slate-400">
                / {formatNumber(studentDiaryFeed.length, language)} {language === 'bn' ? 'সাম্প্রতিক' : 'recent'}
              </span>
            </p>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              {unacknowledgedCount > 0
                ? language === 'bn'
                  ? 'নিচ থেকে ১ ক্লিকে "দেখেছি" নিশ্চিত করুন'
                  : 'Mark as seen in 1 click below'
                : language === 'bn'
                ? 'সব ডায়েরি দেখা সম্পন্ন'
                : 'All recent diary notes acknowledged'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>
                {effectiveRole === 'parent'
                  ? language === 'bn'
                    ? 'অপরিশোধিত ফি ইনভয়েস'
                    : 'Pending Fee Invoices'
                  : language === 'bn'
                  ? 'আজকের নির্ধারিত ক্লাস'
                  : 'Scheduled Classes'}
              </span>
              {effectiveRole === 'parent' ? (
                <Wallet className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              ) : (
                <CalendarClock className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              )}
            </div>
            {effectiveRole === 'parent' ? (
              <>
                <p className="mt-2 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatNumber(pendingFeeInvoices.length, language)}{' '}
                  <span className="font-sans text-xs font-medium text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'টি ইনভয়েস' : 'invoices'}
                  </span>
                </p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  {pendingFeeInvoices.length > 0
                    ? language === 'bn'
                      ? 'bKash/Nagad TrxID জমা দিতে ফি মডিউলে যান'
                      : 'Submit bKash/Nagad TrxID in Finance'
                    : language === 'bn'
                    ? 'কোনো বকেয়া নেই'
                    : 'No pending dues'}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatNumber(todaySchedule.length, language)}{' '}
                  <span className="font-sans text-xs font-medium text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'টি পিরিয়ড' : 'periods'}
                  </span>
                </p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? DAYS_BN[scheduleDay] || scheduleDay : scheduleDay}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Interactive Diary Feed + Today's Class Schedule */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {language === 'bn' ? 'সর্বশেষ দৈনিক ডায়েরি ও হোমওয়ার্ক' : 'Latest Daily Diary & Homework'}
              </h4>
              <button
                type="button"
                onClick={() => onNavigate('lms')}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'সম্পূর্ণ ডায়েরি' : 'Open Full Diary'}
              </button>
            </div>

            {studentDiaryFeed.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                {language === 'bn'
                  ? 'এখনও কোনো ডায়েরি এন্ট্রি যুক্ত হয়নি।'
                  : 'No diary entries posted for this class yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {studentDiaryFeed.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-3 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-orange-700 dark:text-orange-400">
                          {entry.entryType}
                        </span>
                        {entry.subjectName && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{entry.subjectName}</span>
                          </>
                        )}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatBDDate(entry.date, language)}
                        </span>
                        {entry.meritPoints !== 0 && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span
                              className={`font-mono font-semibold ${
                                entry.meritPoints > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {entry.meritPoints > 0 ? `+${entry.meritPoints}` : entry.meritPoints} pts
                            </span>
                          </>
                        )}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                        {entry.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {entry.description}
                      </p>
                    </div>

                    {effectiveRole === 'parent' && (
                      <div className="shrink-0">
                        {entry.guardianAcknowledged ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {language === 'bn' ? 'দেখেছি' : 'Seen'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === entry.id}
                            onClick={() => void handleAcknowledgeDiary(entry.id)}
                            className="rounded-lg border border-orange-300 dark:border-orange-700 px-2.5 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/40 cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            {busyId === entry.id
                              ? '...'
                              : language === 'bn'
                              ? 'দেখেছি ✓'
                              : 'Mark Seen'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {language === 'bn'
                ? `${DAYS_BN[scheduleDay] || scheduleDay}-এর ক্লাস রুটিন`
                : `${scheduleDay} Class Schedule`}
            </h4>
            {todaySchedule.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                {language === 'bn' ? 'রুটিন তথ্য পাওয়া যায়নি।' : 'No class periods scheduled.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {todaySchedule.map((slot) => (
                  <div
                    key={slot.id}
                    className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {slot.subjectName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {slot.teacherName} · {slot.roomNo}
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {slot.period}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // 2. TEACHER TODAY'S COMMAND CENTER
  // =========================================================================
  if (effectiveRole === 'teacher') {
    const todayRoutine = data.routines.filter(
      (r) => r.day.toLowerCase() === scheduleDay.toLowerCase()
    );
    const routineToShow = (todayRoutine.length > 0 ? todayRoutine : data.routines).slice(0, 5);
    const todayDiaryCount = data.studentDiary.filter((d) => d.date === today).length;

    return (
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              {language === 'bn'
                ? `শিক্ষকের আজকের কমান্ড সেন্টার · ${formatBDDate(today, 'bn')} (${DAYS_BN[todayWeekday] || todayWeekday})`
                : `Teacher Today's Command Center · ${formatBDDate(today, 'en')} (${todayWeekday})`}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-slate-950 dark:text-white">
              {language === 'bn'
                ? 'আজকের ক্লাস, প্রক্সি ডিউটি ও দৈনন্দিন কাজ'
                : "Today's Classes, Proxy Duties & Daily Actions"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              {language === 'bn' ? '১-ক্লিক হাজিরা' : 'Take Attendance'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('academics')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <BookText className="w-3.5 h-3.5" />
              {language === 'bn' ? 'ডায়েরি ও বদলি' : 'Diary & Proxy'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              {language === 'bn' ? 'নম্বর এন্ট্রি' : 'Enter Marks'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('lms')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {language === 'bn' ? 'অনলাইন কুইজ' : 'MCQ Quiz'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Today's Periods & Substitute Duties */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                {language === 'bn'
                  ? `${DAYS_BN[scheduleDay] || scheduleDay}-এর নির্ধারিত পিরিয়ড (${formatNumber(routineToShow.length, 'bn')})`
                  : `${scheduleDay} Teaching Periods (${routineToShow.length})`}
              </span>
              {todaySubstitutions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('academics')}
                  className="font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  {language === 'bn'
                    ? `${formatNumber(todaySubstitutions.length, 'bn')}টি বদলি ক্লাস আছে`
                    : `${todaySubstitutions.length} proxy duties today`}
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {routineToShow.map((slot) => (
                <div
                  key={slot.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {slot.subjectName} ·{' '}
                      <span className="font-normal text-slate-600 dark:text-slate-300">
                        {language === 'bn' ? CLASS_BN[slot.className] || slot.className : slot.className} ({slot.section || 'A'})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {slot.teacherName} · {slot.roomNo}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {slot.period}
                  </span>
                </div>
              ))}
              {routineToShow.length === 0 && (
                <p className="text-xs text-slate-500 py-4">
                  {language === 'bn' ? 'আজ কোনো ক্লাস রুটিন পাওয়া যায়নি।' : 'No periods scheduled today.'}
                </p>
              )}
            </div>
          </div>

          {/* Right: Daily Teaching Signals */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3 content-start">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'আজ অনুপস্থিত' : 'Absent Today'}
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatNumber(absentTodayRecords.length, language)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {language === 'bn' ? 'হাজিরা অ্যালার্ট দেখুন' : 'View absence alerts'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('academics')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'আজকের ডায়েরি এন্ট্রি' : "Today's Diary Posts"}
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(todayDiaryCount, language)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {language === 'bn' ? 'হোমওয়ার্ক/আচরণ লিখুন' : 'Post homework note'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('lms')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'কুইজ সাবমিশন' : 'Quiz Submissions'}
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatNumber(data.quizAttempts.length, language)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {language === 'bn' ? 'স্কোরবোর্ড দেখুন' : 'View scoreboard'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 transition-colors cursor-pointer"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'এআই সহায়ক' : 'AI Teaching Aid'}
              </p>
              <p className="mt-1.5 text-sm font-bold text-orange-600 dark:text-orange-400 inline-flex items-center gap-1">
                <Sparkles className="w-4 h-4" />
                {language === 'bn' ? 'প্রশ্ন ও লেসন' : 'Papers & Plans'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {language === 'bn' ? 'তাৎক্ষণিক তৈরি করুন' : 'Generate instantly'}
              </p>
            </button>
          </div>
        </div>
      </section>
    );
  }

  // =========================================================================
  // 3. SPECIALIST ROLE COMMAND STRIP (Accountant / Librarian / HR / Transport)
  // =========================================================================
  if (!isAdminTier) {
    const overdueBooks = data.bookTransactions.filter((t) => t.status === 'Overdue').length;
    const issuedBooks = data.bookTransactions.filter((t) => t.status === 'Issued').length;
    const pendingPayrolls = data.payroll.filter((p) => p.status === 'Pending').length;
    const totalBusCapacity = data.transport.reduce((s, r) => s + r.capacity, 0);
    const totalBusAllocated = data.transport.reduce((s, r) => s + r.allocatedStudents, 0);
    const overdueAmount = overdueFees.reduce(
      (sum, f) => sum + Math.max(0, f.amount - f.paidAmount),
      0
    );

    return (
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              {language === 'bn'
                ? `আজকের করণীয় কমান্ড সেন্টার · ${formatBDDate(today, 'bn')}`
                : `Today's Operations Command Center · ${formatBDDate(today, 'en')}`}
            </p>
            <h3 className="mt-0.5 font-display text-lg font-bold text-slate-950 dark:text-white">
              {effectiveRole === 'accountant'
                ? language === 'bn'
                  ? 'দৈনিক ফি আদায়, bKash/Nagad যাচাই ও বকেয়া'
                  : 'Daily Fee Collection, Payment Verification & Dues'
                : effectiveRole === 'librarian'
                ? language === 'bn'
                  ? 'লাইব্রেরি বই ইস্যু, ফেরত ও ওভারডিউ জরিমানা'
                  : 'Library Circulation, Returns & Overdue Books'
                : effectiveRole === 'hr_manager'
                ? language === 'bn'
                  ? 'স্টাফ ছুটির অনুমোদন ও মাসিক বেতন ব্যবস্থাপনা'
                  : 'Staff Leave Approvals & Monthly Payroll Queue'
                : language === 'bn'
                ? 'স্কুল বাস রুট, আসন বরাদ্দ ও পরিবহন তদারকি'
                : 'School Bus Routes, Capacity & Fleet Operations'}
            </h3>
          </div>

          <button
            type="button"
            onClick={() =>
              onNavigate(
                effectiveRole === 'accountant'
                  ? 'finance'
                  : effectiveRole === 'hr_manager'
                  ? 'staff'
                  : 'operations'
              )
            }
            className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            {language === 'bn' ? 'মূল মডিউল খুলুন' : 'Open Primary Desk'}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {effectiveRole === 'accountant' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 cursor-pointer"
            >
              <p className="text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'পেন্ডিং bKash/Nagad যাচাই' : 'Pending Payment Verifications'}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {formatNumber(pendingPaymentVerifications.length, language)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 cursor-pointer"
            >
              <p className="text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'বকেয়া ইনভয়েস (Overdue)' : 'Overdue Fee Invoices'}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatNumber(overdueFees.length, language)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 hover:border-orange-400/60 cursor-pointer"
            >
              <p className="text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মোট ওভারডিউ বকেয়া' : 'Total Overdue Amount'}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatBDT(overdueAmount, language)}
              </p>
            </button>
          </div>
        )}

        {effectiveRole === 'librarian' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-slate-500">{language === 'bn' ? 'মোট বই টাইটেল' : 'Book Titles'}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(data.libraryBooks.length, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-slate-500">{language === 'bn' ? 'বর্তমানে ইস্যুকৃত' : 'Currently Issued'}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-orange-600 dark:text-orange-400">
                {formatNumber(issuedBooks, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-slate-500">{language === 'bn' ? 'ফেরত বাকি (Overdue)' : 'Overdue Returns'}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatNumber(overdueBooks, language)}
              </p>
            </div>
          </div>
        )}

        {effectiveRole === 'hr_manager' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
                <p className="text-slate-500">{language === 'bn' ? 'অপেক্ষমাণ ছুটি' : 'Pending Leaves'}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {formatNumber(pendingLeaves.length, language)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
                <p className="text-slate-500">{language === 'bn' ? 'বকেয়া বেতন স্লিপ' : 'Pending Payrolls'}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {formatNumber(pendingPayrolls, language)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
                <p className="text-slate-500">{language === 'bn' ? 'সক্রিয় শিক্ষক ও কর্মী' : 'Active Staff'}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatNumber(data.staff.filter((s) => s.status === 'Active').length, language)}
                </p>
              </div>
            </div>

            {pendingLeaves.length > 0 && (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {pendingLeaves.slice(0, 3).map((leave) => (
                  <div key={leave.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {leave.staffName} · <span className="font-normal text-slate-500">{leave.leaveType}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {formatBDDate(leave.fromDate, language)} — {formatBDDate(leave.toDate, language)} · {leave.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === leave.id}
                        onClick={() => void handleLeaveDecision(leave.id, leave.staffName, 'Approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {language === 'bn' ? 'অনুমোদন' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === leave.id}
                        onClick={() => void handleLeaveDecision(leave.id, leave.staffName, 'Rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {effectiveRole === 'transport_manager' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <div className="flex items-center justify-between text-slate-500">
                <span>{language === 'bn' ? 'সক্রিয় বাস রুট' : 'Active Bus Routes'}</span>
                <Bus className="w-4 h-4 text-orange-600" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(data.transport.length, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-slate-500">{language === 'bn' ? 'আসন ব্যবহার' : 'Seat Occupancy'}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {totalBusCapacity > 0 ? Math.round((totalBusAllocated / totalBusCapacity) * 100) : 0}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-slate-500">{language === 'bn' ? 'বরাদ্দকৃত শিক্ষার্থী' : 'Allocated Students'}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(totalBusAllocated, language)} / {formatNumber(totalBusCapacity, language)}
              </p>
            </div>
          </div>
        )}
      </section>
    );
  }

  // =========================================================================
  // 4. PRINCIPAL / ADMIN / SUPER ADMIN TODAY'S COMMAND CENTER
  // =========================================================================
  const actionCards = [
    {
      id: 'absent',
      label: language === 'bn' ? 'আজকের অনুপস্থিতি অ্যালার্ট' : "Today's Absence Alerts",
      count: absentTodayRecords.length,
      detail:
        absentTodayRecords.length > 0
          ? language === 'bn'
            ? 'অভিভাবকদের WhatsApp/SMS পাঠান'
            : 'Send guardian WhatsApp/SMS alerts'
          : language === 'bn'
          ? 'আজ কোনো অনুপস্থিতি রেকর্ড নেই'
          : 'No absences recorded today',
      tone:
        absentTodayRecords.length > 0
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-emerald-700 dark:text-emerald-400',
      icon: ClipboardCheck,
      target: 'attendance' as ModuleKey,
    },
    {
      id: 'bkash',
      label: language === 'bn' ? 'পেন্ডিং bKash/Nagad যাচাই' : 'Pending Payment Verify',
      count: pendingPaymentVerifications.length,
      detail:
        pendingPaymentVerifications.length > 0
          ? language === 'bn'
            ? 'TrxID মিলিয়ে রিসিপ্ট অনুমোদন করুন'
            : 'Verify TrxID & confirm receipts'
          : language === 'bn'
          ? 'সব পেমেন্ট যাচাই সম্পন্ন'
          : 'All mobile payments verified',
      tone:
        pendingPaymentVerifications.length > 0
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-700 dark:text-emerald-400',
      icon: CreditCard,
      target: 'finance' as ModuleKey,
    },
    {
      id: 'admissions',
      label: language === 'bn' ? 'নতুন ভর্তি আবেদন' : 'Pending Admissions',
      count: pendingAdmissions.length,
      detail:
        pendingAdmissions.length > 0
          ? language === 'bn'
            ? 'অ্যাডমিট কার্ড ও মেধালিস্ট যাচাই'
            : 'Review applications & merit list'
          : language === 'bn'
          ? 'কোনো অপেক্ষমাণ আবেদন নেই'
          : 'No unreviewed applications',
      tone:
        pendingAdmissions.length > 0
          ? 'text-orange-600 dark:text-orange-400'
          : 'text-slate-700 dark:text-slate-300',
      icon: UserPlus,
      target: 'admissions' as ModuleKey,
    },
    {
      id: 'sub_leaves',
      label: language === 'bn' ? 'বদলি শিক্ষক ও ছুটির আবেদন' : 'Proxy & Leave Queue',
      count: pendingLeaves.length + todaySubstitutions.length,
      detail:
        language === 'bn'
          ? `${formatNumber(pendingLeaves.length, 'bn')} ছুটি · ${formatNumber(todaySubstitutions.length, 'bn')} আজকের প্রক্সি`
          : `${pendingLeaves.length} pending leaves · ${todaySubstitutions.length} proxy classes`,
      tone:
        pendingLeaves.length > 0
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-slate-800 dark:text-slate-200',
      icon: UserCheck,
      target: 'academics' as ModuleKey,
    },
    {
      id: 'at_risk',
      label: language === 'bn' ? 'অ্যাট-রিস্ক শিক্ষার্থী সতর্কতা' : 'At-Risk Student Alert',
      count: highRiskStudentCount,
      detail:
        highRiskStudentCount > 0
          ? language === 'bn'
            ? 'হিটম্যাপ ও কাউন্সিলিং অ্যাকশন নিন'
            : 'Inspect heatmap & log counseling'
          : language === 'bn'
          ? 'উচ্চ ঝুঁকিপূর্ণ শিক্ষার্থী নেই'
          : 'No high-risk alerts detected',
      tone:
        highRiskStudentCount > 0
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-emerald-700 dark:text-emerald-400',
      icon: AlertTriangle,
      target: 'reports' as ModuleKey,
    },
    {
      id: 'security',
      label: language === 'bn' ? 'ক্যাম্পাস ভিজিটর ও গেট পাস' : 'Campus Visitors & Gate Pass',
      count: activeVisitorsInside.length + todayGatePasses.length,
      detail:
        language === 'bn'
          ? `${formatNumber(activeVisitorsInside.length, 'bn')} ভিতরে · ${formatNumber(todayGatePasses.length, 'bn')} গেট পাস`
          : `${activeVisitorsInside.length} inside · ${todayGatePasses.length} passes today`,
      tone: 'text-slate-800 dark:text-slate-200',
      icon: ShieldCheck,
      target: 'attendance' as ModuleKey,
    },
  ];

  const quickShortcuts: Array<{ labelBn: string; labelEn: string; mod: ModuleKey; icon: React.ComponentType<{ className?: string }> }> = [
    { labelBn: 'QR হাজিরা', labelEn: 'QR Attendance', mod: 'attendance', icon: ClipboardCheck },
    { labelBn: 'ফি আদায়', labelEn: 'Collect Fee', mod: 'finance', icon: Wallet },
    { labelBn: 'বদলি শিক্ষক', labelEn: 'Substitutes', mod: 'academics', icon: Users },
    { labelBn: 'সনদ ইস্যু', labelEn: 'Certificates', mod: 'certificates', icon: FileCheck2 },
    { labelBn: 'নোটিশ প্রকাশ', labelEn: 'Post Notice', mod: 'notices', icon: Bell },
    { labelBn: 'রিস্ক হিটম্যাপ', labelEn: 'Risk Heatmap', mod: 'reports', icon: FileBarChart2 },
  ];

  return (
    <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      {/* Header + 1-Click Daily Workflow Strip */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            {language === 'bn'
              ? `আজকের কমান্ড সেন্টার · ${formatBDDate(today, 'bn')} (${DAYS_BN[todayWeekday] || todayWeekday})`
              : `Today's Command Center · ${formatBDDate(today, 'en')} (${todayWeekday})`}
          </p>
          <h2 className="mt-0.5 font-display text-lg font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'এক স্ক্রিনে আজকের জরুরি কাজ, অনুমোদন ও সতর্কতা'
              : "Today's Priority Actions, Approvals & Live Campus Signals"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quickShortcuts.map((sc) => {
            const Icon = sc.icon;
            return (
              <button
                key={sc.mod + sc.labelEn}
                type="button"
                onClick={() => onNavigate(sc.mod)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 hover:border-orange-400 dark:hover:border-orange-500 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                {language === 'bn' ? sc.labelBn : sc.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6 Live Action Signal Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {actionCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="group text-left rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-white dark:hover:bg-slate-900 hover:border-orange-300 dark:hover:border-orange-700/70 p-4 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  {card.label}
                </span>
                <Icon className="w-4 h-4 text-slate-400 group-hover:text-orange-600 dark:group-hover:text-orange-400 shrink-0 transition-colors" />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className={`font-mono text-2xl font-bold tabular-nums ${card.tone}`}>
                  {formatNumber(card.count, language)}
                </span>
                <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5 whitespace-nowrap">
                  {language === 'bn' ? 'খুলুন' : 'Open'}
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {card.detail}
              </p>
            </button>
          );
        })}
      </div>

      {/* Inline Actionable Rows: Only shown when there are live pending leaves or today's absent students */}
      {(pendingLeaves.length > 0 || absentStudentsEnriched.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          {/* Direct 1-Click Leave Approvals */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {language === 'bn'
                  ? `অপেক্ষমাণ ছুটির আবেদন (${formatNumber(pendingLeaves.length, 'bn')})`
                  : `Pending Staff Leave Requests (${pendingLeaves.length})`}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'সব দেখুন' : 'View All'}
              </button>
            </div>
            {pendingLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {language === 'bn' ? 'কোনো ছুটির আবেদন অপেক্ষমাণ নেই।' : 'No pending leave requests.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {pendingLeaves.slice(0, 3).map((leave) => (
                  <div
                    key={leave.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {leave.staffName} ·{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {leave.leaveType}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                        {formatBDDate(leave.fromDate, language)} — {formatBDDate(leave.toDate, language)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === leave.id}
                        onClick={() => void handleLeaveDecision(leave.id, leave.staffName, 'Approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        {language === 'bn' ? 'অনুমোদন' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === leave.id}
                        onClick={() => void handleLeaveDecision(leave.id, leave.staffName, 'Rejected')}
                        aria-label="Reject leave"
                        className="inline-flex items-center justify-center rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 p-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Today's Absent Students with 1-Click WhatsApp Guardian Alert */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {language === 'bn'
                  ? `আজকের অনুপস্থিত শিক্ষার্থী (${formatNumber(absentTodayRecords.length, 'bn')})`
                  : `Students Absent Today (${absentTodayRecords.length})`}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'অ্যালার্ট সেন্টার' : 'Alert Center'}
              </button>
            </div>
            {absentStudentsEnriched.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {language === 'bn'
                  ? 'আজ এখন পর্যন্ত কোনো শিক্ষার্থী অনুপস্থিত চিহ্নিত হয়নি।'
                  : 'No students marked absent so far today.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {absentStudentsEnriched.map((item) => {
                  const msg =
                    language === 'bn'
                      ? `আসসালামু আলাইকুম, ${data.school?.nameBn || 'বিদ্যালয়'} থেকে জানানো যাচ্ছে যে আপনার সন্তান ${item.name} (${item.className}) আজ (${formatBDDate(today, 'bn')}) বিদ্যালয়ে অনুপস্থিত রয়েছে।`
                      : `Notice from ${data.school?.nameEn || 'School'}: Your ward ${item.name} (${item.className}) is marked absent today (${today}).`;
                  return (
                    <div
                      key={item.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {language === 'bn' ? CLASS_BN[item.className] || item.className : item.className}
                          {item.section ? ` (${item.section})` : ''}
                          {item.guardianName ? ` · ${item.guardianName}` : ''}
                        </p>
                      </div>
                      {item.guardianPhone ? (
                        <a
                          href={buildWhatsAppHref(item.guardianPhone, msg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0"
                        >
                          WhatsApp
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('attendance')}
                          className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {language === 'bn' ? 'দেখুন' : 'View'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
