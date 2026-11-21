import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Camera,
  CheckCheck,
  Printer,
  QrCode,
  Radio,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { QrAttendanceModal } from '../components/QrAttendanceModal';
import { QrAttendanceScanner } from '../components/QrAttendanceScanner';
import { CLASS_BN, CLASSES_LIST, formatBDDate, getTodayISO } from '../lib/utils';
import { AttendanceRecord } from '../types';

export const AttendanceModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, logAudit, pushToast, effectiveRole } = useSchool();
  const [tab, setTab] = useState<'students' | 'staff' | 'qr'>('students');
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [selectedClass, setSelectedClass] = useState('All');
  const [qrInput, setQrInput] = useState('');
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
    method: AttendanceRecord['method'] = 'Manual'
  ) => {
    const docId = `att_${selectedDate}_${targetId}`.replace(/[^a-zA-Z0-9_-]/g, '');
    const existing = attendanceMap.get(`${targetType}_${targetId}`);

    try {
      if (existing) {
        await updateRecord('attendance', existing.id, { status, method });
      } else {
        await createRecord(
          'attendance',
          {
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
          },
          docId
        );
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
      for (const st of classStudents) {
        await markStatus('student', st.id, st.studentCode, st.nameBn, st.className, st.section, 'Present', 'Manual');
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
    const student = data.students.find((s) => s.studentCode.toLowerCase() === code);
    if (!student) {
      pushToast({
        title: language === 'bn' ? 'শিক্ষার্থী আইডি পাওয়া যায়নি' : 'Student code not found',
        message: qrInput,
        type: 'warning',
      });
      return;
    }
    await markStatus('student', student.id, student.studentCode, student.nameBn, student.className, student.section, 'Present', 'QR');
    pushToast({
      title: language === 'bn' ? `QR চেক-ইন সম্পন্ন: ${student.nameBn}` : `QR Check-in Recorded: ${student.nameEn}`,
      type: 'success',
    });
    setQrInput('');
  };

  const summary = useMemo(() => {
    const list = classStudents.map((s) => attendanceMap.get(`student_${s.id}`)?.status || 'Unmarked');
    const present = list.filter((x) => x === 'Present').length;
    const late = list.filter((x) => x === 'Late').length;
    const absent = list.filter((x) => x === 'Absent').length;
    const leave = list.filter((x) => x === 'Leave').length;
    const pct = classStudents.length > 0 ? Math.round(((present + late) / classStudents.length) * 100) : 0;
    return { present, late, absent, leave, pct };
  }, [classStudents, attendanceMap]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'স্মার্ট উপস্থিতি ব্যবস্থাপনা' : 'Smart Attendance Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `তারিখ: ${formatBDDate(selectedDate, 'bn')} · উপস্থিতি হার ${summary.pct}% · অনুপস্থিতিতে স্বয়ংক্রিয় অভিভাবক নোটিফিকেশন`
              : `Date: ${formatBDDate(selectedDate, 'en')} · Rate ${summary.pct}% · Auto guardian absence alerts active`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {[
              { id: 'students', label: language === 'bn' ? 'শিক্ষার্থী হাজিরা' : 'Students', icon: Users },
              { id: 'qr', label: language === 'bn' ? 'QR স্ক্যানার' : 'QR Scanner', icon: Camera },
              { id: 'staff', label: language === 'bn' ? 'শিক্ষক/কর্মী' : 'Staff', icon: CheckCheck },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="no-print inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-3.5 py-2 text-xs font-semibold shadow-sm shadow-blue-600/20 transition-all whitespace-nowrap cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            {language === 'bn' ? 'QR উপস্থিতি' : 'QR Attendance'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {language === 'bn' ? 'হাজিরা শিট প্রিন্ট' : 'Print Sheet'}
          </button>
        </div>
      </div>

      {/* Controls & Summary Bar */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono"
          />
          {(tab === 'students' || tab === 'qr') && (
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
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

      {tab === 'students' && (
        <div className="print-surface glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{language === 'bn' ? 'রোল ও আইডি' : 'Roll & ID'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student Name'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'মাধ্যম' : 'Method'}</th>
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
                      <td className="px-4 py-3 text-xs text-slate-500 font-mono">
                        {rec?.method || '—'}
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
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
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
                <div className="flex items-center gap-2.5 text-blue-700 dark:text-blue-400">
                  <QrCode className="w-5 h-5" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? 'QR কোড তাৎক্ষণিক চেক-ইন' : 'Instant QR Code Check-In'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'দৈনিক QR মোডাল খুলুন' : 'Open Daily QR Modal'}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? 'শিক্ষার্থীর আইডি কার্ডের QR কোড স্ক্যান করুন অথবা নিচে শিক্ষার্থী কোড লিখে এন্টার চাপুন। সাথে সাথে উপস্থিতি ক্লাউডে রেকর্ড হবে।'
                  : 'Scan a student ID QR code (keyboard wedge scanner supported) or type the Student ID below to log instant QR attendance.'}
              </p>
              <form onSubmit={handleQrCheckIn} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="SS360-2026-0901"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
                <button
                  type="submit"
                  disabled={!canMark}
                  className="rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  {language === 'bn' ? 'চেক-ইন করুন' : 'Check In'}
                </button>
              </form>
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 mb-2">
                  {language === 'bn' ? 'দ্রুত পরীক্ষার জন্য আইডি ক্লিক করুন:' : 'Quick Student IDs:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.students.slice(0, 5).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setQrInput(s.studentCode)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {s.studentCode}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
              <div className="flex items-center gap-2.5 text-indigo-700 dark:text-indigo-400">
                <Radio className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'RFID ও বায়োমেট্রিক ইন্টিগ্রেশন আর্কিটেকচার' : 'RFID Hardware Integration Architecture'}
                </h3>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? 'এই সিস্টেমটি ZKTeco / UHF RFID গেট রিডার ওয়েবহুকের জন্য প্রস্তুত। হার্ডওয়্যার ডিভাইস সংযুক্ত না থাকায় কোনো কাল্পনিক স্ক্যান দেখানো হচ্ছে না।'
                  : 'Ready to connect ZKTeco or UHF RFID gate terminals via HTTPS webhook. No hardware device is currently paired.'}
              </p>
              <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs font-mono space-y-1.5 text-slate-600 dark:text-slate-300">
                <p>Status: <span className="text-amber-600 dark:text-amber-400 font-semibold">Webhook Ready (Hardware Offline)</span></p>
                <p>Payload Schema: &#123; schoolId, studentCode, timestamp, readerId &#125;</p>
                <p className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 pt-1">
                  <BellRing className="w-3.5 h-3.5" /> Auto-Guardian Absence Alert: Active
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'staff' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">{language === 'bn' ? 'কর্মী কোড' : 'Code'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'নাম ও পদবি' : 'Name & Designation'}</th>
                  <th className="px-4 py-3 text-right">{language === 'bn' ? 'উপস্থিতি' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.staff.map((emp) => {
                  const currentStatus = attendanceMap.get(`staff_${emp.id}`)?.status;
                  return (
                    <tr key={emp.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{emp.employeeCode}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{language === 'bn' ? emp.nameBn : emp.nameEn}</p>
                        <p className="text-xs text-slate-500">{emp.designation}</p>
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
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                                currentStatus === status
                                  ? 'bg-blue-700 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {status}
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
