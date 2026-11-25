import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  DAYS_BN,
  DAYS_OF_WEEK,
  formatBDDate,
  getTodayISO,
  SECTIONS_LIST,
  toBnDigits,
} from '../lib/utils';
import { StaffMember, SubstituteAssignment } from '../types';

const REASONS: Array<{
  value: SubstituteAssignment['reason'];
  bn: string;
  en: string;
}> = [
  { value: 'Sick Leave', bn: 'অসুস্থতাজনিত ছুটি', en: 'Sick Leave' },
  { value: 'Casual Leave', bn: 'নৈমিত্তিক ছুটি', en: 'Casual Leave' },
  { value: 'Training', bn: 'প্রশিক্ষণ / সেমিনার', en: 'Training' },
  { value: 'Exam Duty', bn: 'পরীক্ষার ডিউটি', en: 'Exam Duty' },
  { value: 'Other', bn: 'অন্যান্য', en: 'Other' },
];

function getWeekdayName(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 'Sunday';
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const name = names[d.getDay()] || 'Sunday';
  return DAYS_OF_WEEK.includes(name) ? name : 'Sunday';
}

function normalizeWaPhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

export const SubstituteTeacherPanel: React.FC = () => {
  const {
    data,
    language,
    effectiveRole,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const canManage = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );
  const isAdmin = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [selectedDay, setSelectedDay] = useState<string>(() => getWeekdayName(getTodayISO()));
  const [manualAbsentTeacherId, setManualAbsentTeacherId] = useState<string>('');
  const [selectedSubBySlot, setSelectedSubBySlot] = useState<Record<string, string>>({});
  const [reasonBySlot, setReasonBySlot] = useState<
    Record<string, SubstituteAssignment['reason']>
  >({});
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);
  const [manualModal, setManualModal] = useState(false);

  const [manualForm, setManualForm] = useState({
    period: '10:15 - 11:00',
    className: 'Class 9',
    section: 'A',
    subjectName: data.academics[0]?.subjectName || 'পদার্থবিজ্ঞান (Physics)',
    roomNo: 'Room 204',
    absentTeacherId: data.staff[0]?.id || '',
    substituteTeacherId: data.staff[1]?.id || data.staff[0]?.id || '',
    reason: 'Casual Leave' as SubstituteAssignment['reason'],
    notes: '',
  });

  const activeTeachers = useMemo<StaffMember[]>(() => {
    return data.staff
      .filter((s) => s.status !== 'Resigned')
      .sort((a, b) => {
        const aScore = a.role === 'teacher' ? 0 : 1;
        const bScore = b.role === 'teacher' ? 0 : 1;
        if (aScore !== bScore) return aScore - bScore;
        return a.nameEn.localeCompare(b.nameEn);
      });
  }, [data.staff]);

  // Detect teachers absent or on leave on selectedDate
  const absentTeacherIds = useMemo(() => {
    const ids = new Set<string>();
    const names = new Set<string>();

    // 1. From staff attendance records on selectedDate
    data.attendance.forEach((a) => {
      if (
        a.targetType === 'staff' &&
        a.date === selectedDate &&
        (a.status === 'Absent' || a.status === 'Leave')
      ) {
        ids.add(a.targetId);
        names.add(a.targetName.trim().toLowerCase());
      }
    });

    // 2. From approved leave requests overlapping selectedDate
    data.leaves.forEach((lv) => {
      if (
        lv.status === 'Approved' &&
        lv.fromDate <= selectedDate &&
        lv.toDate >= selectedDate
      ) {
        names.add(lv.staffName.trim().toLowerCase());
      }
    });

    // 3. Staff marked 'On Leave'
    activeTeachers.forEach((t) => {
      if (t.status === 'On Leave') {
        ids.add(t.id);
      }
      if (
        names.has(t.nameBn.trim().toLowerCase()) ||
        names.has(t.nameEn.trim().toLowerCase())
      ) {
        ids.add(t.id);
      }
    });

    // 4. Optional manual selection for quick planning
    if (manualAbsentTeacherId) {
      ids.add(manualAbsentTeacherId);
    }

    return ids;
  }, [data.attendance, data.leaves, activeTeachers, selectedDate, manualAbsentTeacherId]);

  const absentTeachers = useMemo(
    () => activeTeachers.filter((t) => absentTeacherIds.has(t.id)),
    [activeTeachers, absentTeacherIds]
  );

  // Substitutions already created for selectedDate
  const dateSubstitutions = useMemo(
    () =>
      data.substitutions
        .filter((s) => s.date === selectedDate)
        .sort((a, b) => a.period.localeCompare(b.period)),
    [data.substitutions, selectedDate]
  );

  // Find routine slots belonging to absent teachers on selectedDay
  const uncoveredSlots = useMemo(() => {
    if (absentTeachers.length === 0) return [];
    const absentNameMap = new Map<string, StaffMember>();
    absentTeachers.forEach((t) => {
      absentNameMap.set(t.nameBn.trim().toLowerCase(), t);
      absentNameMap.set(t.nameEn.trim().toLowerCase(), t);
    });

    return data.routines
      .filter((r) => {
        if (r.day !== selectedDay) return false;
        const key = r.teacherName.trim().toLowerCase();
        return absentNameMap.has(key);
      })
      .map((slot) => {
        const absentTeacher = absentNameMap.get(slot.teacherName.trim().toLowerCase());
        const existingProxy = dateSubstitutions.find(
          (sub) =>
            sub.status !== 'Cancelled' &&
            sub.period === slot.period &&
            sub.className === slot.className &&
            (sub.section || 'A') === (slot.section || 'A')
        );

        // Compute free teachers for this exact day & period
        const busyNames = new Set<string>();
        data.routines.forEach((other) => {
          if (other.day === selectedDay && other.period === slot.period) {
            busyNames.add(other.teacherName.trim().toLowerCase());
          }
        });
        dateSubstitutions.forEach((sub) => {
          if (sub.status !== 'Cancelled' && sub.period === slot.period) {
            busyNames.add(sub.substituteTeacherName.trim().toLowerCase());
          }
        });

        const freeTeachers = activeTeachers.filter((t) => {
          if (absentTeacherIds.has(t.id)) return false;
          if (busyNames.has(t.nameBn.trim().toLowerCase())) return false;
          if (busyNames.has(t.nameEn.trim().toLowerCase())) return false;
          return true;
        });

        return {
          slot,
          absentTeacher,
          existingProxy,
          freeTeachers,
        };
      })
      .sort((a, b) => a.slot.period.localeCompare(b.slot.period));
  }, [absentTeachers, data.routines, selectedDay, dateSubstitutions, activeTeachers, absentTeacherIds]);

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setSelectedDay(getWeekdayName(nextDate));
  };

  const handleAssignFromSlot = async (item: (typeof uncoveredSlots)[number]) => {
    if (!canManage) return;
    const chosenId =
      selectedSubBySlot[item.slot.id] || item.freeTeachers[0]?.id || '';
    const subTeacher = activeTeachers.find((t) => t.id === chosenId);
    if (!subTeacher) {
      pushToast({
        title: language === 'bn' ? 'বদলি শিক্ষক নির্বাচন করুন' : 'Select a substitute teacher',
        type: 'warning',
      });
      return;
    }

    const reason = reasonBySlot[item.slot.id] || 'Casual Leave';
    setSavingSlotId(item.slot.id);
    try {
      await createRecord('substitutions', {
        date: selectedDate,
        day: selectedDay,
        period: item.slot.period,
        className: item.slot.className,
        section: item.slot.section || 'A',
        subjectName: item.slot.subjectName,
        roomNo: item.slot.roomNo || '',
        absentTeacherId: item.absentTeacher?.id || '',
        absentTeacherName: item.slot.teacherName,
        substituteTeacherId: subTeacher.id,
        substituteTeacherName: language === 'bn' ? subTeacher.nameBn : subTeacher.nameEn,
        reason,
        status: 'Assigned',
        notes: '',
      });
      await logAudit(
        'ASSIGN_SUBSTITUTE',
        'Academics',
        `Assigned ${subTeacher.nameEn} to cover ${item.slot.teacherName} (${item.slot.className}, ${item.slot.period} on ${selectedDate})`
      );
      pushToast({
        title: language === 'bn' ? 'বদলি শিক্ষক নির্ধারিত হয়েছে' : 'Substitute Teacher Assigned',
        message: `${subTeacher.nameBn} → ${item.slot.className} (${item.slot.period})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingSlotId(null);
    }
  };

  const handleCreateManualProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    const abs = activeTeachers.find((t) => t.id === manualForm.absentTeacherId);
    const sub = activeTeachers.find((t) => t.id === manualForm.substituteTeacherId);
    if (!abs || !sub) return;
    if (abs.id === sub.id) {
      pushToast({
        title:
          language === 'bn'
            ? 'অনুপস্থিত ও বদলি শিক্ষক একই হতে পারবেন না'
            : 'Absent and substitute teacher cannot be the same',
        type: 'warning',
      });
      return;
    }

    try {
      await createRecord('substitutions', {
        date: selectedDate,
        day: selectedDay,
        period: manualForm.period.trim().slice(0, 40),
        className: manualForm.className,
        section: manualForm.section,
        subjectName: manualForm.subjectName.trim().slice(0, 100),
        roomNo: manualForm.roomNo.trim().slice(0, 30),
        absentTeacherId: abs.id,
        absentTeacherName: language === 'bn' ? abs.nameBn : abs.nameEn,
        substituteTeacherId: sub.id,
        substituteTeacherName: language === 'bn' ? sub.nameBn : sub.nameEn,
        reason: manualForm.reason,
        status: 'Assigned',
        notes: manualForm.notes.trim().slice(0, 250),
      });
      await logAudit(
        'ASSIGN_SUBSTITUTE',
        'Academics',
        `Manual proxy: ${sub.nameEn} covering ${abs.nameEn} for ${manualForm.className} (${manualForm.period})`
      );
      pushToast({
        title: language === 'bn' ? 'প্রক্সি ক্লাস সংরক্ষিত হয়েছে' : 'Proxy Assignment Saved',
        type: 'success',
      });
      setManualModal(false);
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleUpdateStatus = async (
    sub: SubstituteAssignment,
    nextStatus: SubstituteAssignment['status']
  ) => {
    try {
      await updateRecord('substitutions', sub.id, { status: nextStatus });
      pushToast({
        title:
          language === 'bn'
            ? `স্ট্যাটাস হালনাগাদ: ${nextStatus}`
            : `Proxy marked ${nextStatus}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const buildNotifyMsg = (sub: SubstituteAssignment) => {
    const school =
      language === 'bn'
        ? data.school?.nameBn || 'Smart School 360'
        : data.school?.nameEn || 'Smart School 360';
    if (language === 'bn') {
      return `সম্মানিত ${sub.substituteTeacherName}, ${school}-এ ${formatBDDate(sub.date, 'bn')} তারিখে ${sub.period} পিরিয়ডে ${CLASS_BN[sub.className] || sub.className} (${sub.section || 'A'}) - ${sub.subjectName} (${sub.roomNo || 'কক্ষ'}) ক্লাসটি ${sub.absentTeacherName}-এর বদলি হিসেবে পরিচালনার জন্য অনুরোধ করা হলো। ধন্যবাদ।`;
    }
    return `Dear ${sub.substituteTeacherName}, please cover ${sub.className} (${sub.section || 'A'}) - ${sub.subjectName} (${sub.roomNo || 'Room'}) during ${sub.period} on ${sub.date} at ${school} on behalf of ${sub.absentTeacherName}. Thank you.`;
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({
        title: language === 'bn' ? 'বার্তা কপি হয়েছে' : 'Message copied',
        type: 'success',
      });
    } catch {
      pushToast({ title: 'Copy ready', message: text.slice(0, 80), type: 'info' });
    }
  };

  const stats = useMemo(() => {
    const uncoveredCount = uncoveredSlots.filter((u) => !u.existingProxy).length;
    const assignedToday = dateSubstitutions.filter((s) => s.status === 'Assigned').length;
    const completedToday = dateSubstitutions.filter((s) => s.status === 'Completed').length;
    return {
      absentCount: absentTeachers.length,
      uncoveredCount,
      assignedToday,
      completedToday,
    };
  }, [absentTeachers.length, uncoveredSlots, dateSubstitutions]);

  return (
    <div className="space-y-6">
      {/* Top Controls & KPI Strip */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'বদলি শিক্ষক (Substitute / Proxy) ম্যানেজমেন্ট'
                  : 'Substitute Teacher & Daily Proxy Arrangement'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'অনুপস্থিত শিক্ষকের রুটিন স্বয়ংক্রিয়ভাবে শনাক্ত করে ঐ পিরিয়ডে ফাঁকা থাকা শিক্ষকদের তালিকা থেকে ১ ক্লিকে প্রক্সি নির্ধারণ করুন।'
                  : 'Auto-detects absent teachers from attendance/leave records, suggests free teachers for each period, and dispatches proxy alerts.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="bg-transparent text-slate-900 dark:text-slate-100 font-mono text-xs focus:outline-none"
              />
            </div>

            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-900 dark:text-slate-100"
            >
              {DAYS_OF_WEEK.map((d) => (
                <option key={d} value={d}>
                  {language === 'bn' ? DAYS_BN[d] || d : d}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'প্রক্সি শিট প্রিন্ট' : 'Print Proxy Sheet'}</span>
            </button>

            {canManage && (
              <button
                type="button"
                onClick={() => setManualModal(true)}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'ম্যানুয়াল প্রক্সি যোগ' : 'Add Manual Proxy'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Metric Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'অনুপস্থিত / ছুটিতে শিক্ষক' : 'Absent / On-Leave Staff'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-600 dark:text-rose-400">
              {language === 'bn' ? toBnDigits(stats.absentCount) : stats.absentCount}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'প্রক্সি প্রয়োজন (ফাঁকা পিরিয়ড)' : 'Uncovered Periods'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-600 dark:text-amber-400">
              {language === 'bn' ? toBnDigits(stats.uncoveredCount) : stats.uncoveredCount}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'নির্ধারিত প্রক্সি ক্লাস' : 'Assigned Proxies'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-orange-600 dark:text-orange-400">
              {language === 'bn' ? toBnDigits(stats.assignedToday) : stats.assignedToday}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'সম্পন্ন প্রক্সি ক্লাস' : 'Completed Proxies'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {language === 'bn' ? toBnDigits(stats.completedToday) : stats.completedToday}
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Smart Routine Gap Detector */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserX className="w-4 h-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? `অনুপস্থিত শিক্ষকের ক্লাস ও ফাঁকা শিক্ষক সাজেস্টার (${DAYS_BN[selectedDay] || selectedDay})`
                  : `Absent Teacher Classes & Free Teacher Suggester (${selectedDay})`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'হাজিরা বা ছুটি থেকে স্বয়ংক্রিয় শনাক্ত; প্রয়োজনে নিচ থেকে যেকোনো শিক্ষক নির্বাচন করে তার রুটিন লোড করুন।'
                  : 'Auto-detected from attendance/leave; optionally pick any teacher below to plan cover for their classes.'}
              </p>
            </div>
          </div>

          <select
            value={manualAbsentTeacherId}
            onChange={(e) => setManualAbsentTeacherId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="">
              {language === 'bn' ? '+ অনুপস্থিত শিক্ষক নির্বাচন করুন...' : '+ Plan Cover for Teacher...'}
            </option>
            {activeTeachers.map((t) => (
              <option key={t.id} value={t.id}>
                {language === 'bn' ? t.nameBn : t.nameEn} ({t.employeeCode})
              </option>
            ))}
          </select>
        </div>

        {uncoveredSlots.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 text-slate-400" />
            <span>
              {language === 'bn'
                ? 'এই তারিখে কোনো অনুপস্থিত শিক্ষকের রুটিন পিরিয়ড পাওয়া যায়নি। উপরের ড্রপডাউন থেকে শিক্ষক বেছে নিন অথবা "ম্যানুয়াল প্রক্সি যোগ" ব্যবহার করুন।'
                : 'No uncovered routine slots detected for absent teachers on this day. Select a teacher above or use "Add Manual Proxy".'}
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'পিরিয়ড ও শ্রেণি' : 'Period & Class'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'বিষয় ও অনুপস্থিত শিক্ষক' : 'Subject & Absent Teacher'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'কারণ' : 'Reason'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'উপলব্ধ ফাঁকা শিক্ষক' : 'Available Free Teacher'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'কার্যক্রম' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {uncoveredSlots.map((item) => {
                  const chosenId =
                    selectedSubBySlot[item.slot.id] || item.freeTeachers[0]?.id || '';
                  return (
                    <tr key={item.slot.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-orange-600 dark:text-orange-400">
                          {item.slot.period}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300">
                          {language === 'bn'
                            ? CLASS_BN[item.slot.className] || item.slot.className
                            : item.slot.className}{' '}
                          ({item.slot.section || 'A'}) · {item.slot.roomNo}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {item.slot.subjectName}
                        </p>
                        <p className="text-rose-600 dark:text-rose-400">{item.slot.teacherName}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        {item.existingProxy ? (
                          <span className="text-slate-500">{item.existingProxy.reason}</span>
                        ) : (
                          <select
                            value={reasonBySlot[item.slot.id] || 'Casual Leave'}
                            onChange={(e) =>
                              setReasonBySlot((prev) => ({
                                ...prev,
                                [item.slot.id]: e.target.value as SubstituteAssignment['reason'],
                              }))
                            }
                            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            {REASONS.map((r) => (
                              <option key={r.value} value={r.value}>
                                {language === 'bn' ? r.bn : r.en}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {item.existingProxy ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {item.existingProxy.substituteTeacherName}
                          </span>
                        ) : item.freeTeachers.length === 0 ? (
                          <span className="text-amber-600">
                            {language === 'bn' ? 'কোনো ফাঁকা শিক্ষক নেই' : 'No free teachers'}
                          </span>
                        ) : (
                          <select
                            value={chosenId}
                            onChange={(e) =>
                              setSelectedSubBySlot((prev) => ({
                                ...prev,
                                [item.slot.id]: e.target.value,
                              }))
                            }
                            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            {item.freeTeachers.map((ft) => (
                              <option key={ft.id} value={ft.id}>
                                {language === 'bn' ? ft.nameBn : ft.nameEn} ({ft.department})
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {item.existingProxy ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'নির্ধারিত' : 'Covered'}</span>
                          </span>
                        ) : canManage ? (
                          <button
                            type="button"
                            disabled={savingSlotId === item.slot.id || item.freeTeachers.length === 0}
                            onClick={() => void handleAssignFromSlot(item)}
                            className="btn-3d-orange rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                          >
                            {savingSlotId === item.slot.id
                              ? language === 'bn'
                                ? 'সংরক্ষণ...'
                                : 'Saving...'
                              : language === 'bn'
                              ? 'বদলি নিয়োগ'
                              : 'Assign Proxy'}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Printable Daily Proxy Register */}
      <section className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'bn'
                ? `দৈনিক বদলি শিক্ষক রেজিস্টার — ${formatBDDate(selectedDate, 'bn')} (${DAYS_BN[selectedDay] || selectedDay})`
                : `Daily Substitute Register — ${formatBDDate(selectedDate, 'en')} (${selectedDay})`}
            </h3>
            <p className="text-xs text-slate-500">
              {data.school?.nameBn || 'Smart School 360'} · {dateSubstitutions.length}{' '}
              {language === 'bn' ? 'টি প্রক্সি ক্লাস' : 'proxy assignments'}
            </p>
          </div>
        </div>

        {dateSubstitutions.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {language === 'bn'
              ? 'এই তারিখে এখনো কোনো বদলি শিক্ষক নির্ধারিত হয়নি।'
              : 'No substitute assignments logged for this date yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'পিরিয়ড ও কক্ষ' : 'Period & Room'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শ্রেণি ও বিষয়' : 'Class & Subject'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'অনুপস্থিত → বদলি শিক্ষক' : 'Absent → Substitute'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="no-print py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'নোটিশ / কার্যক্রম' : 'Notify / Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {dateSubstitutions.map((sub) => {
                  const subStaff = data.staff.find(
                    (s) =>
                      s.id === sub.substituteTeacherId ||
                      s.nameBn === sub.substituteTeacherName ||
                      s.nameEn === sub.substituteTeacherName
                  );
                  const waPhone = normalizeWaPhone(subStaff?.phone);
                  const notifyMsg = buildNotifyMsg(sub);
                  return (
                    <tr key={sub.id}>
                      <td className="py-2.5 px-3 font-mono">
                        <p className="font-bold text-slate-900 dark:text-white">{sub.period}</p>
                        <p className="text-[11px] text-slate-500">{sub.roomNo || '—'}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {language === 'bn'
                            ? CLASS_BN[sub.className] || sub.className
                            : sub.className}{' '}
                          ({sub.section || 'A'})
                        </p>
                        <p className="text-[11px] text-slate-500">{sub.subjectName}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-rose-600 dark:text-rose-400 line-through text-[11px]">
                          {sub.absentTeacherName} ({sub.reason})
                        </p>
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          → {sub.substituteTeacherName}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            sub.status === 'Completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : sub.status === 'Cancelled'
                              ? 'text-slate-400'
                              : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {sub.status}
                        </span>
                      </td>
                      <td className="no-print py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopy(notifyMsg)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            title="Copy SMS"
                          >
                            <Copy className="w-3 h-3" />
                            <span>SMS</span>
                          </button>

                          {waPhone && (
                            <a
                              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(notifyMsg)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 font-semibold"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>WA</span>
                            </a>
                          )}

                          {canManage && sub.status === 'Assigned' && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateStatus(sub, 'Completed')}
                              className="rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-2 py-1 font-semibold cursor-pointer"
                            >
                              {language === 'bn' ? 'সম্পন্ন' : 'Done'}
                            </button>
                          )}

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void deleteRecord('substitutions', sub.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Manual Proxy Modal */}
      {manualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'নতুন বদলি (Proxy) ক্লাস যুক্ত করুন' : 'Assign Manual Substitute'}
              </h3>
              <button type="button" onClick={() => setManualModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateManualProxy} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শ্রেণি' : 'Class'}
                  </label>
                  <select
                    value={manualForm.className}
                    onChange={(e) => setManualForm({ ...manualForm, className: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {CLASSES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {language === 'bn' ? CLASS_BN[c] || c : c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শাখা' : 'Section'}
                  </label>
                  <select
                    value={manualForm.section}
                    onChange={(e) => setManualForm({ ...manualForm, section: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {SECTIONS_LIST.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'পিরিয়ড সময় *' : 'Period Time *'}
                  </label>
                  <input
                    required
                    value={manualForm.period}
                    onChange={(e) => setManualForm({ ...manualForm, period: e.target.value })}
                    placeholder="10:15 - 11:00"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'কক্ষ নম্বর' : 'Room No'}
                  </label>
                  <input
                    value={manualForm.roomNo}
                    onChange={(e) => setManualForm({ ...manualForm, roomNo: e.target.value })}
                    placeholder="Room 204"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'বিষয় *' : 'Subject *'}
                </label>
                <input
                  required
                  value={manualForm.subjectName}
                  onChange={(e) => setManualForm({ ...manualForm, subjectName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'অনুপস্থিত শিক্ষক *' : 'Absent Teacher *'}
                </label>
                <select
                  required
                  value={manualForm.absentTeacherId}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, absentTeacherId: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {language === 'bn' ? t.nameBn : t.nameEn} ({t.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'বদলি শিক্ষক *' : 'Substitute Teacher *'}
                </label>
                <select
                  required
                  value={manualForm.substituteTeacherId}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, substituteTeacherId: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {activeTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {language === 'bn' ? t.nameBn : t.nameEn} ({t.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'কারণ' : 'Reason'}
                </label>
                <select
                  value={manualForm.reason}
                  onChange={(e) =>
                    setManualForm({
                      ...manualForm,
                      reason: e.target.value as SubstituteAssignment['reason'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {language === 'bn' ? r.bn : r.en}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-3d-orange rounded-lg px-4 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'সংরক্ষণ করুন' : 'Assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
