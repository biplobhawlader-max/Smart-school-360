import React, { useMemo, useState } from 'react';
import {
  Award,
  BookMarked,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  formatBDDate,
  getTodayISO,
  SECTIONS_LIST,
  toBnDigits,
} from '../lib/utils';
import { StudentDiaryEntry } from '../types';

const ENTRY_TYPES: Array<{
  value: StudentDiaryEntry['entryType'];
  bn: string;
  en: string;
}> = [
  { value: 'Homework', bn: 'বাড়ির কাজ (Homework)', en: 'Homework' },
  { value: 'Classwork', bn: 'শ্রেণির কাজ (Classwork)', en: 'Classwork' },
  { value: 'Achievement', bn: 'প্রশংসা / কৃতিত্ব', en: 'Achievement' },
  { value: 'Behavior', bn: 'আচরণগত নোট / সতর্কতা', en: 'Behavior Note' },
  { value: 'Parent Note', bn: 'অভিভাবক নোট', en: 'Parent Note' },
];

const BEHAVIOR_CATEGORIES: Array<NonNullable<StudentDiaryEntry['behaviorCategory']>> = [
  'General',
  'Academic Effort',
  'Discipline',
  'Punctuality',
  'Leadership',
  'Uniform',
  'Attendance',
];

function normalizeWaPhone(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

export const StudentDiaryBehaviorPanel: React.FC = () => {
  const {
    data,
    language,
    profile,
    effectiveRole,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const canCreate = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );
  const isAdmin = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const [typeFilter, setTypeFilter] = useState<'All' | StudentDiaryEntry['entryType']>('All');
  const [classFilter, setClassFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    date: getTodayISO(),
    entryType: 'Homework' as StudentDiaryEntry['entryType'],
    className: 'Class 9',
    section: 'A',
    studentId: '',
    subjectName: data.academics[0]?.subjectName || 'পদার্থবিজ্ঞান (Physics)',
    title: '',
    description: '',
    behaviorCategory: 'General' as NonNullable<StudentDiaryEntry['behaviorCategory']>,
    meritPoints: 0,
  });

  const classStudents = useMemo(
    () =>
      data.students
        .filter((s) => s.status === 'Active' && s.className === form.className)
        .sort((a, b) => a.roll - b.roll),
    [data.students, form.className]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.studentDiary
      .filter((item) => {
        if (typeFilter !== 'All' && item.entryType !== typeFilter) return false;
        if (classFilter !== 'All' && item.className !== classFilter) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.studentName || '').toLowerCase().includes(q) ||
          (item.subjectName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.studentDiary, typeFilter, classFilter, searchQuery]);

  const stats = useMemo(() => {
    const today = getTodayISO();
    const todayHomework = data.studentDiary.filter(
      (d) => d.date === today && (d.entryType === 'Homework' || d.entryType === 'Classwork')
    ).length;
    const positiveMerit = data.studentDiary
      .filter((d) => d.meritPoints > 0)
      .reduce((s, d) => s + d.meritPoints, 0);
    const behaviorAlerts = data.studentDiary.filter((d) => d.meritPoints < 0).length;
    const unacknowledged = data.studentDiary.filter((d) => !d.guardianAcknowledged).length;
    return {
      total: data.studentDiary.length,
      todayHomework,
      positiveMerit,
      behaviorAlerts,
      unacknowledged,
    };
  }, [data.studentDiary]);

  // Merit & Conduct Leaderboard aggregated by student
  const conductBoard = useMemo(() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        className: string;
        section: string;
        netPoints: number;
        positiveCount: number;
        warningCount: number;
      }
    >();

    for (const entry of data.studentDiary) {
      if (!entry.studentId) continue;
      const existing = map.get(entry.studentId);
      if (!existing) {
        map.set(entry.studentId, {
          studentId: entry.studentId,
          studentName: entry.studentName || 'Student',
          className: entry.className,
          section: entry.section || 'A',
          netPoints: entry.meritPoints,
          positiveCount: entry.meritPoints > 0 ? 1 : 0,
          warningCount: entry.meritPoints < 0 ? 1 : 0,
        });
      } else {
        existing.netPoints += entry.meritPoints;
        if (entry.meritPoints > 0) existing.positiveCount += 1;
        if (entry.meritPoints < 0) existing.warningCount += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.netPoints - a.netPoints);
  }, [data.studentDiary]);

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setSaving(true);
    try {
      const targetStudent = form.studentId
        ? data.students.find((s) => s.id === form.studentId)
        : undefined;
      const safeMerit = Math.max(-20, Math.min(20, Math.round(Number(form.meritPoints) || 0)));

      await createRecord('student_diary', {
        date: form.date || getTodayISO(),
        entryType: form.entryType,
        className: form.className,
        section: targetStudent?.section || form.section,
        studentId: targetStudent?.id || '',
        studentName: targetStudent
          ? language === 'bn'
            ? targetStudent.nameBn
            : targetStudent.nameEn
          : '',
        subjectName: form.subjectName.trim().slice(0, 100),
        title: form.title.trim().slice(0, 160),
        description: form.description.trim().slice(0, 1000),
        teacherName: (profile?.displayName || data.staff[0]?.nameBn || 'Teacher').slice(0, 120),
        behaviorCategory: form.behaviorCategory,
        meritPoints: safeMerit,
        guardianAcknowledged: false,
        acknowledgedBy: '',
      });

      await logAudit(
        'CREATE_DIARY_ENTRY',
        'Academics',
        `Posted ${form.entryType}: "${form.title.trim()}" for ${
          targetStudent ? targetStudent.nameEn : `${form.className} (${form.section})`
        } (Merit ${safeMerit >= 0 ? `+${safeMerit}` : safeMerit})`
      );

      pushToast({
        title:
          language === 'bn'
            ? 'ডায়েরি / আচরণ রেকর্ড প্রকাশিত হয়েছে'
            : 'Diary & Conduct Entry Published',
        type: 'success',
      });
      setModalOpen(false);
      setForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        studentId: '',
        meritPoints: 0,
      }));
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledge = async (entry: StudentDiaryEntry) => {
    try {
      await updateRecord('student_diary', entry.id, {
        guardianAcknowledged: true,
        acknowledgedBy: (profile?.displayName || 'Guardian').slice(0, 120),
      });
      pushToast({
        title:
          language === 'bn'
            ? 'অভিভাবক স্বীকৃতি (Seen) সংরক্ষিত হয়েছে'
            : 'Diary Entry Acknowledged',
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

  const buildShareText = (entry: StudentDiaryEntry) => {
    const school =
      language === 'bn'
        ? data.school?.nameBn || 'Smart School 360'
        : data.school?.nameEn || 'Smart School 360';
    const target = entry.studentName
      ? `${entry.studentName} (${CLASS_BN[entry.className] || entry.className})`
      : `${CLASS_BN[entry.className] || entry.className} (${entry.section || 'A'})`;
    const meritTxt =
      entry.meritPoints !== 0
        ? ` | Merit: ${entry.meritPoints > 0 ? `+${entry.meritPoints}` : entry.meritPoints}`
        : '';
    if (language === 'bn') {
      return `${school} ডেইলি ডায়েরি (${formatBDDate(entry.date, 'bn')}) — ${target} | [${entry.entryType}] ${entry.title}: ${entry.description}${meritTxt} — শিক্ষক: ${entry.teacherName}`;
    }
    return `${school} Daily Diary (${entry.date}) — ${target} | [${entry.entryType}] ${entry.title}: ${entry.description}${meritTxt} — By ${entry.teacherName}`;
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({
        title: language === 'bn' ? 'ডায়েরি বার্তা কপি হয়েছে' : 'Diary note copied',
        type: 'success',
      });
    } catch {
      pushToast({ title: 'Copied', message: text.slice(0, 90), type: 'info' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI Row */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'ডেইলি স্টুডেন্ট ডায়েরি, হোমওয়ার্ক ও আচরণগত রেকর্ড'
                  : 'Daily Student Diary, Homework & Behavior Log'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'দৈনিক হোমওয়ার্ক, ক্লাসওয়ার্ক, শিক্ষার্থীদের মেরিট পয়েন্ট (+/−) এবং অভিভাবকের ডিজিটাল স্বীকৃতি (Seen) এক জায়গায়।'
                  : 'Track daily class homework, student merit/conduct points (+/−), WhatsApp parent alerts, and digital guardian acknowledgements.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {conductBoard.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportToCSV(
                    `student_conduct_merit_${getTodayISO()}.csv`,
                    ['Student', 'Class', 'Section', 'Net Merit Points', 'Achievements', 'Warnings'],
                    conductBoard.map((c) => [
                      c.studentName,
                      c.className,
                      c.section,
                      c.netPoints,
                      c.positiveCount,
                      c.warningCount,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'মেরিট CSV' : 'Export Merit CSV'}</span>
              </button>
            )}

            {canCreate && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {language === 'bn' ? 'নতুন ডায়েরি / আচরণ নোট' : 'Post Diary / Conduct Entry'}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'আজকের হোমওয়ার্ক / ক্লাস' : "Today's Homework"}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? toBnDigits(stats.todayHomework) : stats.todayHomework}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'মোট অর্জিত মেরিট পয়েন্ট' : 'Merit Points Awarded'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-600 dark:text-emerald-400">
              +{language === 'bn' ? toBnDigits(stats.positiveMerit) : stats.positiveMerit}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'আচরণগত সতর্কতা' : 'Behavior Warnings'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-600 dark:text-rose-400">
              {language === 'bn' ? toBnDigits(stats.behaviorAlerts) : stats.behaviorAlerts}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'অভিভাবকের দেখা বাকি' : 'Pending Parent Seen'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-600 dark:text-amber-400">
              {language === 'bn' ? toBnDigits(stats.unacknowledged) : stats.unacknowledged}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 gap-1">
          {(['All', 'Homework', 'Classwork', 'Achievement', 'Behavior', 'Parent Note'] as const).map(
            (t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1.5 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                  typeFilter === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t === 'All'
                  ? language === 'bn'
                    ? 'সব'
                    : 'All'
                  : ENTRY_TYPES.find((x) => x.value === t)?.[language === 'bn' ? 'bn' : 'en'] || t}
              </button>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'bn' ? 'শিরোনাম বা শিক্ষার্থী...' : 'Search diary...'}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          >
            <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
            {CLASSES_LIST.map((c) => (
              <option key={c} value={c}>
                {language === 'bn' ? CLASS_BN[c] || c : c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Split: Feed + Merit Scoreboard */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Diary & Conduct Entries Feed */}
        <div className="lg:col-span-2 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800">
          {filteredEntries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {language === 'bn'
                ? 'এখনো কোনো ডেইলি ডায়েরি বা আচরণগত নোট যুক্ত করা হয়নি। উপরের বাটনে ক্লিক করে প্রথম এন্ট্রি যুক্ত করুন।'
                : 'No diary or behavior entries found. Click "Post Diary / Conduct Entry" to log the first update.'}
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const linkedStudent = entry.studentId
                ? data.students.find((s) => s.id === entry.studentId)
                : undefined;
              const waPhone = normalizeWaPhone(linkedStudent?.guardianPhone);
              const shareText = buildShareText(entry);

              return (
                <div key={entry.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span
                          className={
                            entry.meritPoints < 0 || entry.entryType === 'Behavior'
                              ? 'text-rose-600 dark:text-rose-400'
                              : entry.meritPoints > 0 || entry.entryType === 'Achievement'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-orange-600 dark:text-orange-400'
                          }
                        >
                          {entry.entryType}
                        </span>
                        {' · '}
                        <span>
                          {language === 'bn'
                            ? CLASS_BN[entry.className] || entry.className
                            : entry.className}
                          {entry.section ? ` (${entry.section})` : ''}
                        </span>
                        {entry.studentName ? ` · ${entry.studentName}` : ''}
                        {entry.subjectName ? ` · ${entry.subjectName}` : ''}
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {entry.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      {entry.meritPoints !== 0 && (
                        <span
                          className={`font-bold ${
                            entry.meritPoints > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {entry.meritPoints > 0 ? `+${entry.meritPoints}` : entry.meritPoints} pts
                        </span>
                      )}
                      <span className="text-slate-500">
                        {formatBDDate(entry.date, language)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {entry.description}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500">
                      {language === 'bn' ? 'শিক্ষক:' : 'By'} {entry.teacherName}
                      {entry.behaviorCategory && entry.behaviorCategory !== 'General'
                        ? ` · ${entry.behaviorCategory}`
                        : ''}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {entry.guardianAcknowledged ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {language === 'bn' ? 'অভিভাবক দেখেছেন' : 'Seen'}
                            {entry.acknowledgedBy ? ` (${entry.acknowledgedBy})` : ''}
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAcknowledge(entry)}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-800 px-2 py-1 font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{language === 'bn' ? 'দেখেছি (Seen)' : 'Acknowledge'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopy(shareText)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
                      </button>

                      {waPhone && (
                        <a
                          href={`https://wa.me/${waPhone}?text=${encodeURIComponent(shareText)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void deleteRecord('student_diary', entry.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Merit & Conduct Scoreboard */}
        <aside className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
            <Award className="w-4 h-4 text-orange-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'শিক্ষার্থী মেরিট ও আচরণ স্কোর' : 'Student Merit & Conduct'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {language === 'bn'
                  ? 'ব্যক্তিগত আচরণগত রেকর্ডের নিট পয়েন্ট'
                  : 'Net merit balance from conduct logs'}
              </p>
            </div>
          </div>

          {conductBoard.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              {language === 'bn'
                ? 'কোনো শিক্ষার্থীর ব্যক্তিগত আচরণ/কৃতিত্ব রেকর্ড যুক্ত করলে এখানে স্কোর দেখা যাবে।'
                : 'Log an individual achievement or behavior entry to track student merit points.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {conductBoard.slice(0, 10).map((row, idx) => (
                <div key={row.studentId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {idx + 1}. {row.studentName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {language === 'bn' ? CLASS_BN[row.className] || row.className : row.className} ({row.section})
                      {' · '}
                      +{row.positiveCount} / -{row.warningCount}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      row.netPoints > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : row.netPoints < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {row.netPoints > 0 ? `+${row.netPoints}` : row.netPoints}
                  </span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Create Diary / Behavior Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'নতুন ডেইলি ডায়েরি / আচরণ নোট যোগ করুন'
                  : 'New Student Diary / Conduct Record'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleCreateEntry} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'ধরন' : 'Entry Type'}
                  </label>
                  <select
                    value={form.entryType}
                    onChange={(e) => {
                      const next = e.target.value as StudentDiaryEntry['entryType'];
                      setForm((prev) => ({
                        ...prev,
                        entryType: next,
                        meritPoints:
                          next === 'Achievement'
                            ? 5
                            : next === 'Behavior'
                            ? -3
                            : 0,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {ENTRY_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {language === 'bn' ? t.bn : t.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শ্রেণি' : 'Class'}
                  </label>
                  <select
                    value={form.className}
                    onChange={(e) => setForm({ ...form, className: e.target.value, studentId: '' })}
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
                    value={form.section}
                    onChange={(e) => setForm({ ...form, section: e.target.value })}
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
                    {language === 'bn' ? 'নির্দিষ্ট শিক্ষার্থী (ঐচ্ছিক)' : 'Specific Student (Optional)'}
                  </label>
                  <select
                    value={form.studentId}
                    onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="">
                      {language === 'bn' ? '— পুরো শ্রেণি/শাখা —' : '— Whole Class / Section —'}
                    </option>
                    {classStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        #{st.roll} {language === 'bn' ? st.nameBn : st.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'বিষয়' : 'Subject'}
                  </label>
                  <input
                    value={form.subjectName}
                    onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                    placeholder="Mathematics / Physics"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'আচরণ ক্যাটাগরি' : 'Conduct Category'}
                  </label>
                  <select
                    value={form.behaviorCategory}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        behaviorCategory: e.target.value as NonNullable<
                          StudentDiaryEntry['behaviorCategory']
                        >,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {BEHAVIOR_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'মেরিট পয়েন্ট (−২০ থেকে +২০)' : 'Merit Points (-20 to +20)'}
                  </label>
                  <select
                    value={form.meritPoints}
                    onChange={(e) => setForm({ ...form, meritPoints: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                  >
                    <option value={10}>+10 (Outstanding)</option>
                    <option value={5}>+5 (Good / Merit)</option>
                    <option value={2}>+2 (Positive Effort)</option>
                    <option value={0}>0 (Standard Diary / Homework)</option>
                    <option value={-2}>-2 (Minor Reminder)</option>
                    <option value={-5}>-5 (Discipline Warning)</option>
                    <option value={-10}>-10 (Serious Conduct Alert)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'শিরোনাম *' : 'Title *'}
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: অধ্যায় ৩ অনুশীলনী ৩.২ সমাধান / বিজ্ঞান মেলায় প্রথম স্থান'
                      : 'e.g. Chapter 3 Exercise 3.2 / Science Fair 1st Place'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'বিস্তারিত বিবরণ *' : 'Description *'}
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={
                    language === 'bn'
                      ? 'শিক্ষার্থী ও অভিভাবকের জন্য স্পষ্ট নির্দেশনা বা মন্তব্য লিখুন...'
                      : 'Write clear homework instructions or conduct remarks...'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-3d-orange rounded-lg px-4 py-2 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving
                    ? language === 'bn'
                      ? 'প্রকাশ হচ্ছে...'
                      : 'Publishing...'
                    : language === 'bn'
                    ? 'প্রকাশ করুন'
                    : 'Publish Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
