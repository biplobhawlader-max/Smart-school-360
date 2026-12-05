import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Camera,
  CheckCheck,
  Clock,
  Fingerprint,
  MessageSquareWarning,
  Printer,
  QrCode,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { AttendanceAlertCenter } from '../components/AttendanceAlertCenter';
import { BiometricAttendancePanel } from '../components/BiometricAttendancePanel';
import { CampusSecurityPanel } from '../components/CampusSecurityPanel';
import { QrAttendanceModal } from '../components/QrAttendanceModal';
import { QrAttendanceScanner } from '../components/QrAttendanceScanner';
import { CLASS_BN, CLASSES_LIST, formatBDDate, getTodayISO } from '../lib/utils';
import { AttendanceRecord } from '../types';

function nowShortTime(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export const AttendanceModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, logAudit, pushToast, effectiveRole } = useSchool();
  const [tab, setTab] = useState<'students' | 'qr' | 'biometric' | 'alerts' | 'security' | 'staff'>('students');
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [selectedClass, setSelectedClass] = useState('All');
  const [qrInput, setQrInput] = useState('');
  const [qrScanAction, setQrScanAction] = useState<'checkin' | 'checkout'>('checkin');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const canMark = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(effectiveRole);

  const classStudents = useMemo(
    () =>
      data.students.filter(
        (s) => s.status === 'Active' && (selectedClass === 'All' || s.className === selectedClass)
      ),
    [data.students, selectedClass]
  );

  const attendanceMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of data.attendance) {
      if (rec.date === selectedDate) {
        map.set(`${rec.targetType}_${rec.targetId}`, rec);
      }
    }
    return map;
  }, [data.attendance, selectedDate]);

  const markStatus = async (
    targetType: 'student' | 'staff',
    targetId: string,
    targetCode: string,
    targetName: string,
    className: string,
    section: string,
    status: AttendanceRecord['status'],
    method: AttendanceRecord['method'] = 'Manual',
    timeOverride?: { checkInTime?: string; checkOutTime?: string }
  ) => {
    const docId = `att_${selectedDate}_${targetId}`.replace(/[^a-zA-Z0-9_-]/g, '');
    const existing = attendanceMap.get(`${targetType}_${targetId}`);
    const checkInTime =
      timeOverride?.checkInTime ??
      (status === 'Present' || status === 'Late' ? existing?.checkInTime || nowShortTime() : existing?.checkInTime);

    try {
      if (existing) {
        const patch: Record<string, unknown> = { status, method };
        if (checkInTime) patch.checkInTime = checkInTime;
        if (timeOverride?.checkOutTime) patch.checkOutTime = timeOverride.checkOutTime;
        await updateRecord('attendance', existing.id, patch);
      } else {
        const payload: Record<string, unknown> = {
          date: selectedDate,
          targetType,
          targetId,
          targetCode,
          targetName,
          className,
          section,
          status,
          method,
          remarks: status === 'Absent' ? 'অভিভাবককে স্বয়ংক্রিয় সতর্কবার্তা পাঠানো হয়েছে' : '',
        };
        if (checkInTime) payload.checkInTime = checkInTime;
        if (timeOverride?.checkOutTime) payload.checkOutTime = timeOverride.checkOutTime;
        await createRecord('attendance', payload, docId);
      }

      // Automatic real-time absence notification for guardian dashboard
      if (targetType === 'student' && status === 'Absent') {
        await createRecord('notices', {
          title:
            language === 'bn'
              ? `অনুপস্থিতি সতর্কবার্তা — ${targetName}`
              : `Absence Alert — ${targetName}`,
          content:
            language === 'bn'
              ? `${targetName} (${targetCode}, ${className}) আজ ${formatBDDate(selectedDate, 'bn')} তারিখে বিদ্যালয়ে অনুপস্থিত রয়েছে।`
              : `${targetName} (${targetCode}, ${className}) was marked absent on ${formatBDDate(selectedDate, 'en')}.`,
          category: 'Attendance',
          audience: `${className} Parents`,
          authorName: 'Smart Attendance System',
          date: selectedDate,
          isRead: false,
        });
      }
    } catch (err) {
      pushToast({ title: 'Attendance Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleBulkPresent = async () => {
    if (!canMark || classStudents.length === 0) return;
    setBusy(true);
    try {
      const batchTime = nowShortTime();
      for (const st of classStudents) {
        await markStatus(
          'student',
          st.id,
          st.studentCode,
          st.nameBn,
          st.className,
          st.section,
          'Present',
          'Manual',
          { checkInTime: batchTime }
        );
      }
      await logAudit('BULK_ATTENDANCE', 'Attendance', `Marked ${classStudents.length} students Present for ${selectedDate}`);
      pushToast({
        title: language === 'bn' ? `${classStudents.length} জন শিক্ষার্থী উপস্থিত হিসেবে সংরক্ষিত` : `Marked ${classStudents.length} students Present`,
        type: 'success',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = qrInput.trim().toLowerCase();
    if (!code) return;

    const currentTime = nowShortTime();
    const student = data.students.find((s) => s.studentCode.toLowerCase() === code);
    if (student) {
      if (qrScanAction === 'checkout') {
        const existing = attendanceMap.get(`student_${student.id}`);
        if (existing) {
          await updateRecord('attendance', existing.id, { checkOutTime: currentTime });
          pushToast({
            title: language === 'bn' ? `প্রস্থান (Check-Out): ${student.nameBn}` : `Checked Out: ${student.nameEn}`,
            message: `OUT: ${currentTime}`,
            type: 'success',
          });
        } else {
          pushToast({
            title: language === 'bn' ? 'প্রথমে চেক-ইন প্রয়োজন' : 'No Check-In record found today',
            type: 'warning',
          });
        }
      } else {
        await markStatus(
          'student',
          student.id,
          student.studentCode,
          student.nameBn,
          student.className,
          student.section,
          'Present',
          'QR',
          { checkInTime: currentTime }
        );
        pushToast({
          title: language === 'bn' ? `QR চেক-ইন সম্পন্ন: ${student.nameBn}` : `QR Check-in Recorded: ${student.nameEn}`,
          message: `IN: ${currentTime}`,
          type: 'success',
        });
      }
      setQrInput('');
      return;
    }

    const emp = data.staff.find((st) => st.employeeCode.toLowerCase() === code);
    if (emp) {
      if (qrScanAction === 'checkout') {
        const existing = attendanceMap.get(`staff_${emp.id}`);
        if (existing) {
          await updateRecord('attendance', existing.id, { checkOutTime: currentTime });
          pushToast({
            title: language === 'bn' ? `শিক্ষক/কর্মী প্রস্থান: ${emp.nameBn}` : `Staff Checked Out: ${emp.nameEn}`,
            message: `OUT: ${currentTime}`,
            type: 'success',
          });
        }
      } else {
        await markStatus(
          'staff',
          emp.id,
          emp.employeeCode,
          emp.nameBn,
          emp.department,
          'Staff',
          'Present',
          'QR',
          { checkInTime: currentTime }
        );
        pushToast({
          title: language === 'bn' ? `শিক্ষক/কর্মী চেক-ইন: ${emp.nameBn}` : `Staff Checked In: ${emp.nameEn}`,
          message: `IN: ${currentTime}`,
          type: 'success',
        });
      }
      setQrInput('');
      return;
    }

    pushToast({
      title: language === 'bn' ? 'শিক্ষার্থী বা কর্মী আইডি পাওয়া যায়নি' : 'Student or Staff ID not found',
      message: qrInput,
      type: 'warning',
    });
  };

  const summary = useMemo(() => {
    const list = classStudents.map((s) => attendanceMap.get(`student_${s.id}`)?.status || 'Unmarked');
    const present = list.filter((x) => x === 'Present').length;
    const late = list.filter((x) => x === 'Late').length;
    const absent = list.filter((x) => x === 'Absent').length;
    const leave = list.filter((x) => x === 'Leave').length;
    const pct = classStudents.length > 0 ? Math.round(((present + late) / classStudents.length) * 100) : 0;
    const insideVisitors = data.visitors.filter((v) => v.status === 'Inside').length;
    return { present, late, absent, leave, pct, alertCount: absent + late, insideVisitors };
  }, [classStudents, attendanceMap, data.visitors]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'স্মার্ট উপস্থিতি ও ক্যাম্পাস নিরাপত্তা' : 'Smart Attendance & Campus Security'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `তারিখ: ${formatBDDate(selectedDate, 'bn')} · উপস্থিতি হার ${summary.pct}% · QR গেট স্ক্যান, অনুপস্থিতি অ্যালার্ট ও ভিজিটর/গেট পাস`
              : `Date: ${formatBDDate(selectedDate, 'en')} · Rate ${summary.pct}% · QR Gate Scanner, Guardian Alerts & Visitor/Gate Pass`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-0.5">
            {[
              { id: 'students', label: language === 'bn' ? 'শিক্ষার্থী হাজিরা' : 'Students', icon: Users },
              { id: 'qr', label: language === 'bn' ? 'QR গেট স্ক্যানার' : 'QR Scanner', icon: Camera },
              {
                id: 'biometric',
                label: language === 'bn' ? 'ZKTeco / ফিঙ্গারপ্রিন্ট' : 'ZKTeco / Fingerprint',
                icon: Fingerprint,
                badge: data.biometricDevices.length,
              },
              {
                id: 'alerts',
                label: language === 'bn' ? 'অনুপস্থিতি অ্যালার্ট' : 'Alerts',
                icon: MessageSquareWarning,
                badge: summary.alertCount,
              },
              {
                id: 'security',
                label: language === 'bn' ? 'ভিজিটর ও গেট পাস' : 'Visitor & Gate Pass',
                icon: ShieldCheck,
                badge: summary.insideVisitors,
              },
              { id: 'staff', label: language === 'bn' ? 'শিক্ষক/কর্মী' : 'Staff', icon: CheckCheck },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                      tab === item.id ? 'bg-white/25 text-white' : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="no-print inline-flex items-center gap-1.5 rounded-xl glass-control text-orange-700 dark:text-orange-300 px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            {language === 'bn' ? 'দৈনিক QR' : 'Daily QR'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {language === 'bn' ? 'প্রিন্ট' : 'Print'}
          </button>
        </div>
      </div>

      {/* Controls & Summary Bar (for Attendance & Alerts Tabs) */}
      {tab !== 'security' && (
        <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
            />
            {(tab === 'students' || tab === 'qr' || tab === 'alerts') && (
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] : c}</option>
                ))}
              </select>
            )}
            {tab === 'students' && canMark && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkPresent()}
                className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange disabled:opacity-60 px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {language === 'bn' ? 'সবাইকে উপস্থিত করুন' : 'Bulk Mark Present'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {language === 'bn' ? 'উপস্থিত:' : 'Present:'} {summary.present}
            </span>
            <span className="text-red-600 dark:text-red-400 font-semibold">
              {language === 'bn' ? 'অনুপস্থিত:' : 'Absent:'} {summary.absent}
            </span>
            <span className="text-amber-600 dark:text-amber-400 font-semibold">
              {language === 'bn' ? 'বিলম্ব:' : 'Late:'} {summary.late}
            </span>
            <span className="text-blue-600 dark:text-blue-400 font-semibold">
              {language === 'bn' ? 'ছুটি:' : 'Leave:'} {summary.leave}
            </span>
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{language === 'bn' ? 'রোল ও আইডি' : 'Roll & ID'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'ইন / আউট ও মাধ্যম' : 'In / Out & Method'}</th>
                  <th className="px-4 py-3 text-right">{language === 'bn' ? 'উপস্থিতি নির্বাচন' : 'Attendance Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {classStudents.map((st) => {
                  const rec = attendanceMap.get(`student_${st.id}`);
                  const currentStatus = rec?.status;
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono tabular-nums text-xs">
                        <span className="font-bold text-slate-900 dark:text-white">#{st.roll}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="text-slate-500">{st.studentCode}</span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {language === 'bn' ? st.nameBn : st.nameEn}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className} ({st.section})
                      </td>
                      <td className="px-4 py-3 text-xs font-mono">
                        {rec ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]">
                              {rec.method}
                            </span>
                            {rec.checkInTime && (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-[11px]">
                                <Clock className="w-3 h-3" /> {rec.checkInTime}
                              </span>
                            )}
                            {rec.checkOutTime && (
                              <span className="text-slate-500 text-[11px]">→ {rec.checkOutTime}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {(['Present', 'Absent', 'Late', 'Leave'] as const).map((status) => {
                            const active = currentStatus === status;
                            const activeStyle =
                              status === 'Present'
                                ? 'bg-emerald-600 text-white'
                                : status === 'Absent'
                                ? 'bg-red-600 text-white'
                                : status === 'Late'
                                ? 'bg-amber-600 text-white'
                                : 'bg-blue-600 text-white';
                            return (
                              <button
                                key={status}
                                type="button"
                                disabled={!canMark}
                                onClick={() =>
                                  void markStatus(
                                    'student',
                                    st.id,
                                    st.studentCode,
                                    st.nameBn,
                                    st.className,
                                    st.section,
                                    status
                                  )
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                  active
                                    ? activeStyle
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                              >
                                {language === 'bn'
                                  ? status === 'Present'
                                    ? 'উপস্থিত'
                                    : status === 'Absent'
                                    ? 'অনুপস্থিত'
                                    : status === 'Late'
                                    ? 'বিলম্ব'
                                    : 'ছুটি'
                                  : status}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="space-y-6">
          <QrAttendanceScanner
            selectedDate={selectedDate}
            selectedClass={selectedClass}
            attendanceMap={attendanceMap}
            onOpenDailyQrModal={() => setQrModalOpen(true)}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-orange-700 dark:text-orange-400">
                  <QrCode className="w-5 h-5" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? 'USB বারকোড / ম্যানুয়াল আইডি গেট স্ক্যান' : 'USB Barcode / Manual ID Gate Scan'}
                  </h3>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setQrScanAction('checkin')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      qrScanAction === 'checkin' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {language === 'bn' ? 'প্রবেশ (In)' : 'Check-In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrScanAction('checkout')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      qrScanAction === 'checkout' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {language === 'bn' ? 'প্রস্থান (Out)' : 'Check-Out'}
                  </button>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? 'শিক্ষার্থী বা শিক্ষকের আইডি কার্ড USB বারকোড/QR স্ক্যানারে ধরুন অথবা কোড লিখে এন্টার চাপুন। ইন-টাইম ও আউট-টাইম তাৎক্ষণিক সংরক্ষিত হবে।'
                  : 'Scan a Student or Staff ID card with a USB barcode/QR wedge scanner or enter the ID below to record Check-In / Check-Out timestamps.'}
              </p>
              <form onSubmit={handleQrCheckIn} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="SS360-2026-0901 / EMP-2026-001"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
                <button
                  type="submit"
                  disabled={!canMark}
                  className="rounded-lg btn-3d-orange disabled:opacity-50 px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  {qrScanAction === 'checkin'
                    ? language === 'bn'
                      ? 'চেক-ইন'
                      : 'Check In'
                    : language === 'bn'
                    ? 'চেক-আউট'
                    : 'Check Out'}
                </button>
              </form>
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 mb-2">
                  {language === 'bn' ? 'দ্রুত পরীক্ষার জন্য শিক্ষার্থী/শিক্ষক আইডি ক্লিক করুন:' : 'Quick Test IDs (Students & Staff):'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.students.slice(0, 4).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setQrInput(s.studentCode)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {s.studentCode}
                    </button>
                  ))}
                  {data.staff.slice(0, 2).map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => setQrInput(emp.employeeCode)}
                      className="rounded-lg border border-orange-200 dark:border-orange-800/60 px-2.5 py-1 text-xs font-mono text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-900/20 cursor-pointer"
                    >
                      {emp.employeeCode}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
              <div className="flex items-center gap-2.5 text-indigo-700 dark:text-indigo-400">
                <Fingerprint className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'ZKTeco বায়োমেট্রিক ও RFID হাব' : 'ZKTeco Biometric & RFID Hub'}
                </h3>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? 'ZKTeco ফিঙ্গারপ্রিন্ট / ফেস / RFID টার্মিনাল যুক্ত করতে, ADMS ক্লাউড পুশ সেটআপ করতে অথবা USB লগ (.dat / .csv) আপলোড করতে ZKTeco / ফিঙ্গারপ্রিন্ট ট্যাবে যান।'
                  : 'Pair ZKTeco terminals, configure ADMS cloud push, download the LAN bridge script, or upload USB .dat/.csv logs in the ZKTeco / Fingerprint tab.'}
              </p>
              <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs font-mono space-y-1.5 text-slate-600 dark:text-slate-300">
                <p>
                  Registered Terminals:{' '}
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {data.biometricDevices.length}
                  </span>
                </p>
                <p>Protocols: ZKTeco ADMS (/iclock/cdata), REST Webhook, USB .dat/.csv</p>
                <p className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 pt-1">
                  <BellRing className="w-3.5 h-3.5" /> Auto-Guardian Absence Alert & Gate Pass Verification: Active
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('biometric')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Fingerprint className="w-3.5 h-3.5" />
                {language === 'bn' ? 'ZKTeco / ফিঙ্গারপ্রিন্ট হাব খুলুন' : 'Open ZKTeco / Fingerprint Hub'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'biometric' && (
        <BiometricAttendancePanel
          selectedDate={selectedDate}
          attendanceMap={attendanceMap}
        />
      )}

      {tab === 'alerts' && (
        <AttendanceAlertCenter
          selectedDate={selectedDate}
          selectedClass={selectedClass}
          attendanceMap={attendanceMap}
        />
      )}

      {tab === 'security' && <CampusSecurityPanel />}

      {tab === 'staff' && (
        <div className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">{language === 'bn' ? 'কর্মী কোড' : 'Code'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'নাম ও পদবি' : 'Name & Designation'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'ইন / আউট সময়' : 'In / Out Time'}</th>
                  <th className="px-4 py-3 text-right">{language === 'bn' ? 'উপস্থিতি' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.staff.map((emp) => {
                  const rec = attendanceMap.get(`staff_${emp.id}`);
                  const currentStatus = rec?.status;
                  return (
                    <tr key={emp.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{emp.employeeCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{language === 'bn' ? emp.nameBn : emp.nameEn}</p>
                        <p className="text-xs text-slate-500">{emp.designation}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono">
                        {rec?.checkInTime ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {rec.checkInTime}
                            {rec.checkOutTime ? ` → ${rec.checkOutTime}` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {(['Present', 'Absent', 'Late', 'Leave'] as const).map((status) => (
                            <button
                              key={status}
                              type="button"
                              disabled={!canMark}
                              onClick={() =>
                                void markStatus('staff', emp.id, emp.employeeCode, emp.nameBn, emp.department, 'Staff', status)
                              }
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                currentStatus === status
                                  ? 'btn-3d-orange'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {language === 'bn'
                                ? status === 'Present'
                                  ? 'উপস্থিত'
                                  : status === 'Absent'
                                  ? 'অনুপস্থিত'
                                  : status === 'Late'
                                  ? 'বিলম্ব'
                                  : 'ছুটি'
                                : status}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <QrAttendanceModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        selectedDate={selectedDate}
        initialClass={selectedClass}
        attendanceMap={attendanceMap}
      />
    </div>
  );
};
