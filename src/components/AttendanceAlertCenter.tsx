import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  Copy,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, formatBDDate } from '../lib/utils';
import { AttendanceRecord, Student } from '../types';

interface AttendanceAlertCenterProps {
  selectedDate: string;
  selectedClass: string;
  attendanceMap: Map<string, AttendanceRecord>;
}

interface AlertTemplates {
  absentBn: string;
  absentEn: string;
  lateBn: string;
  lateEn: string;
}

const DEFAULT_TEMPLATES: AlertTemplates = {
  absentBn:
    'আসসালামু আলাইকুম {guardianName}, আপনার সন্তান {studentName} (শ্রেণি: {class}, রোল: {roll}) আজ {date} তারিখে বিদ্যালয়ে অনুপস্থিত রয়েছে। অনুপস্থিতির কারণ জানাতে অনুগ্রহ করে বিদ্যালয়ে যোগাযোগ করুন। — {schoolName}',
  absentEn:
    'Dear {guardianName}, your child {studentName} (Class: {class}, Roll: {roll}) is marked ABSENT today ({date}). Please contact the school office regarding the absence. — {schoolName}',
  lateBn:
    'আসসালামু আলাইকুম {guardianName}, আপনার সন্তান {studentName} (শ্রেণি: {class}, রোল: {roll}) আজ {date} তারিখে বিলম্বে ({time}) বিদ্যালয়ে প্রবেশ করেছে। নিয়মিত সময়মতো উপস্থিতি নিশ্চিত করার অনুরোধ রইল। — {schoolName}',
  lateEn:
    'Dear {guardianName}, your child {studentName} (Class: {class}, Roll: {roll}) arrived LATE today ({date}) at {time}. Please ensure timely arrival. — {schoolName}',
};

const TEMPLATE_STORAGE_KEY = 'ss360_att_alert_templates_v1';

const PLACEHOLDERS = [
  '{guardianName}',
  '{studentName}',
  '{class}',
  '{roll}',
  '{date}',
  '{time}',
  '{schoolName}',
];

function normalizeBDWhatsAppNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`;
  return digits;
}

function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeBDWhatsAppNumber(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

function buildSmsUrl(phone: string, message: string): string {
  const clean = phone.replace(/[^\d+]/g, '');
  return `sms:${clean}?body=${encodeURIComponent(message)}`;
}

export const AttendanceAlertCenter: React.FC<AttendanceAlertCenterProps> = ({
  selectedDate,
  selectedClass,
  attendanceMap,
}) => {
  const { data, language, createRecord, logAudit, pushToast, effectiveRole } = useSchool();

  const canSend = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(
    effectiveRole
  );

  const [statusFilter, setStatusFilter] = useState<'all' | 'Absent' | 'Late'>('all');
  const [search, setSearch] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateLang, setTemplateLang] = useState<'bn' | 'en'>(language);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);

  const [templates, setTemplates] = useState<AlertTemplates>(() => {
    try {
      const saved = localStorage.getItem(TEMPLATE_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_TEMPLATES, ...(JSON.parse(saved) as Partial<AlertTemplates>) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_TEMPLATES;
  });

  const sentStorageKey = `ss360_sent_alerts_${selectedDate}`;
  const [sentIds, setSentIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(sentStorageKey);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const saveTemplates = (next: AlertTemplates) => {
    setTemplates(next);
    try {
      localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const markAlertDispatched = (studentId: string) => {
    setSentIds((prev) => {
      if (prev.includes(studentId)) return prev;
      const next = [...prev, studentId];
      try {
        localStorage.setItem(sentStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const schoolName =
    templateLang === 'bn'
      ? data.school?.nameBn || data.school?.nameEn || 'Smart School 360'
      : data.school?.nameEn || data.school?.nameBn || 'Smart School 360';

  const alertRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: Array<{ student: Student; record: AttendanceRecord }> = [];
    for (const st of data.students) {
      if (st.status !== 'Active') continue;
      if (selectedClass !== 'All' && st.className !== selectedClass) continue;
      const rec = attendanceMap.get(`student_${st.id}`);
      if (!rec || (rec.status !== 'Absent' && rec.status !== 'Late')) continue;
      if (statusFilter !== 'all' && rec.status !== statusFilter) continue;
      if (
        q &&
        !st.nameBn.toLowerCase().includes(q) &&
        !st.nameEn.toLowerCase().includes(q) &&
        !st.studentCode.toLowerCase().includes(q) &&
        !String(st.roll).includes(q) &&
        !st.guardianPhone.toLowerCase().includes(q)
      ) {
        continue;
      }
      list.push({ student: st, record: rec });
    }
    return list.sort((a, b) => a.student.className.localeCompare(b.student.className) || a.student.roll - b.student.roll);
  }, [data.students, selectedClass, attendanceMap, statusFilter, search]);

  const counts = useMemo(() => {
    let absent = 0;
    let late = 0;
    let unmarked = 0;
    for (const st of data.students) {
      if (st.status !== 'Active') continue;
      if (selectedClass !== 'All' && st.className !== selectedClass) continue;
      const rec = attendanceMap.get(`student_${st.id}`);
      if (!rec) unmarked += 1;
      else if (rec.status === 'Absent') absent += 1;
      else if (rec.status === 'Late') late += 1;
    }
    return { absent, late, unmarked };
  }, [data.students, selectedClass, attendanceMap]);

  const formatMessageForStudent = (student: Student, record: AttendanceRecord): string => {
    const rawTemplate =
      record.status === 'Late'
        ? templateLang === 'bn'
          ? templates.lateBn
          : templates.lateEn
        : templateLang === 'bn'
        ? templates.absentBn
        : templates.absentEn;

    const studentName = templateLang === 'bn' ? student.nameBn : student.nameEn;
    const classLabel =
      templateLang === 'bn'
        ? `${CLASS_BN[student.className] || student.className} (${student.section})`
        : `${student.className} (${student.section})`;
    const dateLabel = formatBDDate(selectedDate, templateLang);
    const timeLabel = record.checkInTime || (templateLang === 'bn' ? 'নির্ধারিত সময়ের পর' : 'after cutoff');

    return rawTemplate
      .replaceAll('{guardianName}', student.guardianName || (templateLang === 'bn' ? 'অভিভাবক' : 'Guardian'))
      .replaceAll('{studentName}', studentName)
      .replaceAll('{class}', classLabel)
      .replaceAll('{roll}', String(student.roll))
      .replaceAll('{date}', dateLabel)
      .replaceAll('{time}', timeLabel)
      .replaceAll('{schoolName}', schoolName);
  };

  const handleCopySingle = async (student: Student, record: AttendanceRecord) => {
    const msg = formatMessageForStudent(student, record);
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(student.id);
      markAlertDispatched(student.id);
      pushToast({
        title: language === 'bn' ? 'অ্যালার্ট মেসেজ কপি হয়েছে' : 'Alert message copied',
        message: `${student.guardianName} (${student.guardianPhone})`,
        type: 'success',
      });
      setTimeout(() => setCopiedId((curr) => (curr === student.id ? null : curr)), 2200);
    } catch {
      pushToast({
        title: language === 'bn' ? 'কপি করা যায়নি' : 'Clipboard copy failed',
        type: 'warning',
      });
    }
  };

  const handleCopyAllBatch = async () => {
    if (alertRows.length === 0) return;
    const bundle = alertRows
      .map(
        ({ student, record }, idx) =>
          `${idx + 1}. ${student.guardianName} (${student.guardianPhone}) [${record.status}]\n${formatMessageForStudent(
            student,
            record
          )}`
      )
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(bundle);
      alertRows.forEach(({ student }) => markAlertDispatched(student.id));
      await logAudit(
        'ATTENDANCE_ALERT_BATCH_COPY',
        'Attendance',
        `Prepared ${alertRows.length} guardian SMS/WhatsApp alerts for ${selectedDate}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${alertRows.length} জন অভিভাবকের অ্যালার্ট কপি হয়েছে`
            : `Copied ${alertRows.length} guardian alerts`,
        type: 'success',
      });
    } catch {
      pushToast({ title: 'Copy failed', type: 'warning' });
    }
  };

  const handleBroadcastPortalNotice = async () => {
    if (!canSend || alertRows.length === 0) return;
    setBroadcasting(true);
    try {
      const absentNames = alertRows
        .filter((r) => r.record.status === 'Absent')
        .map((r) => `${r.student.nameBn} (#${r.student.roll}, ${r.student.className})`)
        .slice(0, 12);
      const lateNames = alertRows
        .filter((r) => r.record.status === 'Late')
        .map((r) => `${r.student.nameBn} (${r.record.checkInTime || 'Late'})`)
        .slice(0, 12);

      const contentParts: string[] = [];
      if (absentNames.length > 0) {
        contentParts.push(
          language === 'bn'
            ? `অনুপস্থিত (${counts.absent} জন): ${absentNames.join(', ')}`
            : `Absent (${counts.absent}): ${absentNames.join(', ')}`
        );
      }
      if (lateNames.length > 0) {
        contentParts.push(
          language === 'bn'
            ? `বিলম্বে উপস্থিত (${counts.late} জন): ${lateNames.join(', ')}`
            : `Late Arrivals (${counts.late}): ${lateNames.join(', ')}`
        );
      }

      await createRecord('notices', {
        title:
          language === 'bn'
            ? `দৈনিক অনুপস্থিতি ও বিলম্ব অ্যালার্ট — ${formatBDDate(selectedDate, 'bn')}`
            : `Daily Absence & Late Alert — ${formatBDDate(selectedDate, 'en')}`,
        content: contentParts.join('\n').slice(0, 1900),
        category: 'Attendance',
        audience: selectedClass === 'All' ? 'All Parents' : `${selectedClass} Parents`,
        authorName: 'Smart Attendance Alert Center',
        date: selectedDate,
        isRead: false,
      });

      await logAudit(
        'ATTENDANCE_ALERT_PORTAL_BROADCAST',
        'Attendance',
        `Broadcast portal absence/late notice for ${alertRows.length} students on ${selectedDate}`
      );
      pushToast({
        title:
          language === 'bn'
            ? 'অভিভাবক নোটিশ বোর্ডে অ্যালার্ট প্রকাশিত হয়েছে'
            : 'Published alert summary to guardian notice board',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Broadcast Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top KPI & Quick Actions Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-4 border border-rose-200/70 dark:border-rose-900/40 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'আজ অনুপস্থিত' : 'Absent Today'}
            </p>
            <p className="text-2xl font-display font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
              {counts.absent}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 border border-amber-200/70 dark:border-amber-900/40 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'বিলম্বে উপস্থিত' : 'Late Arrivals'}
            </p>
            <p className="text-2xl font-display font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
              {counts.late}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'অ্যালার্ট পাঠানো হয়েছে' : 'Alerts Dispatched'}
            </p>
            <p className="text-2xl font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {alertRows.filter((r) => sentIds.includes(r.student.id)).length} / {alertRows.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Controls & Template Customizer */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  language === 'bn' ? 'নাম, রোল বা অভিভাবকের মোবাইল...' : 'Search student, roll or phone...'
                }
                className="w-full rounded-xl glass-control pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
              {(
                [
                  { id: 'all', bn: 'সব অ্যালার্ট', en: 'All' },
                  { id: 'Absent', bn: 'অনুপস্থিত', en: 'Absent' },
                  { id: 'Late', bn: 'বিলম্ব', en: 'Late' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {language === 'bn' ? opt.bn : opt.en}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setTemplateLang('bn')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                  templateLang === 'bn'
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                বাংলা SMS
              </button>
              <button
                type="button"
                onClick={() => setTemplateLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                  templateLang === 'en'
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                English SMS
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {language === 'bn' ? 'টেমপ্লেট এডিট' : 'Edit Templates'}
            </button>
            <button
              type="button"
              disabled={alertRows.length === 0}
              onClick={() => void handleCopyAllBatch()}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300 disabled:opacity-50 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {language === 'bn' ? `সব কপি (${alertRows.length})` : `Copy All (${alertRows.length})`}
            </button>
            {canSend && (
              <button
                type="button"
                disabled={alertRows.length === 0 || broadcasting}
                onClick={() => void handleBroadcastPortalNotice()}
                className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-3.5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                {broadcasting
                  ? language === 'bn'
                    ? 'প্রকাশ হচ্ছে...'
                    : 'Publishing...'
                  : language === 'bn'
                  ? 'পোর্টালে নোটিশ পাঠান'
                  : 'Post Portal Notice'}
              </button>
            )}
          </div>
        </div>

        {/* Editable Templates Drawer */}
        {showTemplates && (
          <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'ডাইনামিক ট্যাগ:' : 'Dynamic Tags:'}
                </span>
                {PLACEHOLDERS.map((tag) => (
                  <code
                    key={tag}
                    className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-700 dark:text-orange-300 font-mono"
                  >
                    {tag}
                  </code>
                ))}
              </div>
              <button
                type="button"
                onClick={() => saveTemplates(DEFAULT_TEMPLATES)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-600 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {language === 'bn' ? 'ডিফল্ট রিসেট' : 'Reset Defaults'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-rose-700 dark:text-rose-400 mb-1">
                  {templateLang === 'bn' ? 'অনুপস্থিতি অ্যালার্ট টেমপ্লেট (বাংলা)' : 'Absent Alert Template (English)'}
                </label>
                <textarea
                  rows={3}
                  value={templateLang === 'bn' ? templates.absentBn : templates.absentEn}
                  onChange={(e) =>
                    saveTemplates({
                      ...templates,
                      [templateLang === 'bn' ? 'absentBn' : 'absentEn']: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">
                  {templateLang === 'bn' ? 'বিলম্ব অ্যালার্ট টেমপ্লেট (বাংলা)' : 'Late Arrival Template (English)'}
                </label>
                <textarea
                  rows={3}
                  value={templateLang === 'bn' ? templates.lateBn : templates.lateEn}
                  onChange={(e) =>
                    saveTemplates({
                      ...templates,
                      [templateLang === 'bn' ? 'lateBn' : 'lateEn']: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs leading-relaxed"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Alert Queue List */}
      {alertRows.length === 0 ? (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
            <CheckCheck className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {language === 'bn' ? 'আজ কোনো অনুপস্থিতি বা বিলম্ব অ্যালার্ট নেই' : 'No Absent or Late Alerts for This Date'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {counts.unmarked > 0
              ? language === 'bn'
                ? `এখনও ${counts.unmarked} জন শিক্ষার্থীর হাজিরা নেওয়া বাকি আছে। শিক্ষার্থী হাজিরা বা QR স্ক্যানার থেকে অনুপস্থিত/বিলম্ব চিহ্নিত করলে এখানে অ্যালার্ট তালিকা তৈরি হবে।`
                : `${counts.unmarked} students are still unmarked. Mark students Absent or Late to populate guardian alerts here.`
              : language === 'bn'
              ? 'নির্বাচিত তারিখে সকল শিক্ষার্থী সময়মতো উপস্থিত রয়েছে।'
              : 'All students in the selected class are marked Present on time.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {alertRows.map(({ student, record }) => {
            const msg = formatMessageForStudent(student, record);
            const isSent = sentIds.includes(student.id);
            const waUrl = buildWhatsAppUrl(student.guardianPhone, msg);
            const smsUrl = buildSmsUrl(student.guardianPhone, msg);

            return (
              <div
                key={student.id}
                className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center gap-4"
              >
                {/* Student & Guardian Meta */}
                <div className="lg:w-72 shrink-0 flex items-start gap-3">
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt={student.nameEn}
                      className="w-11 h-11 rounded-xl object-cover ring-2 ring-white/80 dark:ring-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl icon-3d-orange flex items-center justify-center text-sm font-bold shrink-0">
                      {student.nameBn.slice(0, 1)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {language === 'bn' ? student.nameBn : student.nameEn}
                      </p>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          record.status === 'Absent'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {record.status === 'Absent'
                          ? language === 'bn'
                            ? 'অনুপস্থিত'
                            : 'Absent'
                          : language === 'bn'
                          ? `বিলম্ব${record.checkInTime ? ` (${record.checkInTime})` : ''}`
                          : `Late${record.checkInTime ? ` (${record.checkInTime})` : ''}`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      #{student.roll} · {language === 'bn' ? CLASS_BN[student.className] || student.className : student.className} ({student.section})
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-orange-600 dark:text-orange-400 shrink-0" />
                      <span className="truncate font-medium">{student.guardianName}</span>
                      <span className="font-mono text-[11px] text-slate-500">· {student.guardianPhone}</span>
                    </p>
                  </div>
                </div>

                {/* Live Formatted Message Preview */}
                <div className="flex-1 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {msg}
                </div>

                {/* One-Click Dispatch Buttons */}
                <div className="flex flex-wrap lg:flex-col items-stretch gap-2 lg:w-44 shrink-0">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => markAlertDispatched(student.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold transition-colors shadow-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={smsUrl}
                      onClick={() => markAlertDispatched(student.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl glass-control px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      SMS
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopySingle(student, record)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl glass-control px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {copiedId === student.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          {language === 'bn' ? 'কপি' : 'Copied'}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          {language === 'bn' ? 'কপি' : 'Copy'}
                        </>
                      )}
                    </button>
                  </div>
                  {isSent && (
                    <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCheck className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'পাঠানো হয়েছে' : 'Dispatched'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
