import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileBarChart2,
  Globe,
  IdCard,
  Languages,
  LayoutDashboard,
  Library,
  Moon,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { NAV_LABELS } from '../i18n';
import { CLASS_BN, formatBDDate, formatBDT } from '../lib/utils';
import { ModuleKey, Student } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  allowedModules: ModuleKey[];
  onNavigate: (mod: ModuleKey) => void;
  onOpenPublicPortal: () => void;
}

type SearchScope = 'all' | 'modules' | 'students' | 'staff' | 'records' | 'notices';

interface CommandResultItem {
  id: string;
  scope: Exclude<SearchScope, 'all'>;
  groupLabel: string;
  title: string;
  subtitle: string;
  metaRight?: string;
  icon: React.FC<{ className?: string }>;
  studentPreview?: Student;
  onSelect: () => void;
}

const MODULE_KEYWORDS: Record<ModuleKey, string> = {
  dashboard: 'home overview summary ড্যাশবোর্ড হোম',
  campuses: 'campus branch multi campus transfer broadcast group ক্যাম্পাস শাখা মাল্টিক্যাম্পাস স্থানান্তর ব্রডকাস্ট',
  students: 'student learner roll admission roster শিক্ষার্থী ছাত্র ছাত্রী রোল',
  staff: 'teacher hr payroll salary leave employee শিক্ষক কর্মী বেতন ছুটি',
  attendance: 'qr present absent late visitor gate pass হাজিরা উপস্থিতি অনুপস্থিতি ভিজিটর গেট পাস',
  academics: 'routine syllabus subject substitute proxy diary behavior রুটিন সিলেবাস বদলি ডায়েরি আচরণ',
  exams: 'exam mark gpa grade tabulation marksheet transcript পরীক্ষা নম্বর ফলাফল রেজাল্ট',
  cards: 'id card admit card seat plan আইডি কার্ড অ্যাডমিট সিটপ্লান',
  certificates: 'testimonial tc transfer character studentship qr verify সনদ প্রশংসাপত্র টিসি যাচাই',
  admissions: 'online admission merit list tv notice board ভর্তি মেধালিস্ট টিভি',
  finance: 'fee invoice due bkash nagad waiver scholarship receipt expense ফি বকেয়া বিকাশ নগদ রিসিপ্ট',
  lms: 'quiz mcq homework video lecture notes কুইজ হোমওয়ার্ক লেকচার',
  notices: 'notice announcement message sms alert নোটিশ বিজ্ঞপ্তি বার্তা',
  reports: 'report analytics heatmap at risk export pdf excel csv রিপোর্ট অ্যানালিটিক্স হিটম্যাপ ঝুঁকি',
  operations: 'library book transport bus inventory stock লাইব্রেরি বই বাস পরিবহন স্টোর',
  ai: 'gemini ai assistant question paper এআই প্রশ্নপত্র',
  settings: 'settings role admin user invite school eiin সেটিংস এডমিন রোল',
};

const MODULE_ICONS: Record<ModuleKey, React.FC<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  campuses: Building2,
  students: Users,
  staff: UserCheck,
  attendance: ClipboardCheck,
  academics: CalendarDays,
  exams: Award,
  cards: IdCard,
  certificates: ScrollText,
  admissions: UserPlus,
  finance: Wallet,
  lms: BookOpen,
  notices: Bell,
  reports: FileBarChart2,
  operations: Library,
  ai: Sparkles,
  settings: Settings,
};

const RECENT_MODULES_KEY = 'ss360_recent_modules_v1';

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  allowedModules,
  onNavigate,
  onOpenPublicPortal,
}) => {
  const { data, language, setLanguage, darkMode, toggleDarkMode } = useSchool();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [inspectedStudent, setInspectedStudent] = useState<Student | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const [recentModules, setRecentModules] = useState<ModuleKey[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_MODULES_KEY);
      return saved ? (JSON.parse(saved) as ModuleKey[]) : ['dashboard', 'attendance', 'finance', 'reports'];
    } catch {
      return ['dashboard', 'attendance', 'finance', 'reports'];
    }
  });

  const rememberAndNavigate = (mod: ModuleKey) => {
    const next = [mod, ...recentModules.filter((m) => m !== mod)].slice(0, 5);
    setRecentModules(next);
    try {
      localStorage.setItem(RECENT_MODULES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    onNavigate(mod);
    onClose();
  };

  useEffect(() => {
    if (open) {
      setQuery('');
      setScope('all');
      setSelectedIndex(0);
      setInspectedStudent(null);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allowedSet = useMemo(() => new Set<ModuleKey>(allowedModules), [allowedModules]);

  const results = useMemo<CommandResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const items: CommandResultItem[] = [];

    // 1. Modules & Quick Actions
    if (scope === 'all' || scope === 'modules') {
      const orderedModules = q
        ? allowedModules
        : [
            ...recentModules.filter((m) => allowedSet.has(m)),
            ...allowedModules.filter((m) => !recentModules.includes(m)),
          ];

      for (const mod of orderedModules) {
        const labelBn = NAV_LABELS[mod].bn;
        const labelEn = NAV_LABELS[mod].en;
        const keywords = MODULE_KEYWORDS[mod] || '';
        const haystack = `${mod} ${labelBn} ${labelEn} ${keywords}`.toLowerCase();
        if (!q || haystack.includes(q)) {
          items.push({
            id: `mod-${mod}`,
            scope: 'modules',
            groupLabel: language === 'bn' ? 'মডিউল ও নেভিগেশন' : 'Modules & Navigation',
            title: language === 'bn' ? labelBn : labelEn,
            subtitle: language === 'bn' ? labelEn : labelBn,
            metaRight:
              !q && recentModules.includes(mod)
                ? language === 'bn'
                  ? 'সাম্প্রতিক'
                  : 'Recent'
                : undefined,
            icon: MODULE_ICONS[mod],
            onSelect: () => rememberAndNavigate(mod),
          });
        }
      }

      // Utility Quick Commands
      const utilCommands: Array<{
        id: string;
        titleBn: string;
        titleEn: string;
        subBn: string;
        subEn: string;
        keywords: string;
        icon: React.FC<{ className?: string }>;
        action: () => void;
      }> = [
        {
          id: 'act-public-portal',
          titleBn: 'পাবলিক স্কুল পোর্টাল দেখুন',
          titleEn: 'Preview Public School Portal',
          subBn: 'ওয়েবসাইট, পাবলিক নোটিশ, অনলাইন ভর্তি ও QR যাচাই',
          subEn: 'Public website, live notices, online admission & QR verification',
          keywords: 'public website portal tv verify qr পাবলিক পোর্টাল ওয়েবসাইট',
          icon: Globe,
          action: () => {
            onClose();
            onOpenPublicPortal();
          },
        },
        {
          id: 'act-lang',
          titleBn: language === 'bn' ? 'ভাষা পরিবর্তন করুন (English)' : 'Switch Language to বাংলা',
          titleEn: language === 'bn' ? 'Switch Language to English' : 'Switch Language to Bangla',
          subBn: 'তাৎক্ষণিক বাংলা / English ইন্টারফেস পরিবর্তন',
          subEn: 'Instantly switch interface between Bangla and English',
          keywords: 'language bangla english ভাষা বাংলা ইংরেজি',
          icon: Languages,
          action: () => {
            setLanguage(language === 'bn' ? 'en' : 'bn');
            onClose();
          },
        },
        {
          id: 'act-theme',
          titleBn: darkMode ? 'লাইট মোড চালু করুন' : 'ডার্ক মোড চালু করুন',
          titleEn: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
          subBn: 'চোখের আরামের জন্য থিম পরিবর্তন',
          subEn: 'Toggle workspace visual appearance',
          keywords: 'dark light theme mode ডার্ক লাইট থিম',
          icon: darkMode ? Sun : Moon,
          action: () => {
            toggleDarkMode();
            onClose();
          },
        },
      ];

      for (const cmd of utilCommands) {
        if (
          !q ||
          `${cmd.titleBn} ${cmd.titleEn} ${cmd.keywords}`.toLowerCase().includes(q)
        ) {
          items.push({
            id: cmd.id,
            scope: 'modules',
            groupLabel: language === 'bn' ? 'দ্রুত অ্যাকশন' : 'Quick Actions',
            title: language === 'bn' ? cmd.titleBn : cmd.titleEn,
            subtitle: language === 'bn' ? cmd.subBn : cmd.subEn,
            icon: cmd.icon,
            onSelect: cmd.action,
          });
        }
      }
    }

    // 2. Students (respecting module access)
    if ((scope === 'all' || scope === 'students') && allowedSet.has('students')) {
      const matchedStudents = data.students
        .filter((s) => {
          if (!q) return scope === 'students';
          const text =
            `${s.nameBn} ${s.nameEn} ${s.studentCode} ${s.className} ${s.section} ${s.roll} ${s.guardianName} ${s.guardianPhone}`.toLowerCase();
          return text.includes(q);
        })
        .slice(0, scope === 'students' ? 12 : 5);

      for (const s of matchedStudents) {
        items.push({
          id: `stu-${s.id}`,
          scope: 'students',
          groupLabel: language === 'bn' ? 'শিক্ষার্থী' : 'Students',
          title: `${s.nameBn} (${s.nameEn})`,
          subtitle: `${language === 'bn' ? CLASS_BN[s.className] || s.className : s.className} · Sec ${s.section} · Roll ${s.roll} · ${s.studentCode}`,
          metaRight: s.status,
          icon: Users,
          studentPreview: s,
          onSelect: () => setInspectedStudent(s),
        });
      }
    }

    // 3. Staff & Teachers
    if ((scope === 'all' || scope === 'staff') && allowedSet.has('staff')) {
      const matchedStaff = data.staff
        .filter((st) => {
          if (!q) return scope === 'staff';
          const text =
            `${st.nameBn} ${st.nameEn} ${st.employeeCode} ${st.designation} ${st.department} ${st.phone || ''}`.toLowerCase();
          return text.includes(q);
        })
        .slice(0, scope === 'staff' ? 10 : 4);

      for (const st of matchedStaff) {
        items.push({
          id: `stf-${st.id}`,
          scope: 'staff',
          groupLabel: language === 'bn' ? 'শিক্ষক ও কর্মী' : 'Faculty & Staff',
          title: `${st.nameBn} (${st.nameEn})`,
          subtitle: `${st.designation} · ${st.department} · ${st.employeeCode}`,
          metaRight: st.status,
          icon: UserCheck,
          onSelect: () => rememberAndNavigate('staff'),
        });
      }
    }

    // 4. Financial Invoices, Certificates & Admissions
    if (scope === 'all' || scope === 'records') {
      if (allowedSet.has('finance')) {
        const matchedFees = data.fees
          .filter((f) => {
            if (!q) return scope === 'records';
            const text =
              `${f.invoiceNo} ${f.studentName} ${f.studentCode || ''} ${f.className} ${f.category} ${f.trxId || ''} ${f.status}`.toLowerCase();
            return text.includes(q);
          })
          .slice(0, scope === 'records' ? 8 : 3);

        for (const f of matchedFees) {
          const due = Math.max(0, f.amount - f.paidAmount);
          items.push({
            id: `fee-${f.id}`,
            scope: 'records',
            groupLabel: language === 'bn' ? 'ফি ইনভয়েস ও বকেয়া' : 'Fee Invoices',
            title: `${f.invoiceNo} · ${f.studentName}`,
            subtitle: `${f.className} · ${f.category} · ${f.status}`,
            metaRight:
              due > 0
                ? `${language === 'bn' ? 'বকেয়া' : 'Due'} ${formatBDT(due, language)}`
                : formatBDT(f.paidAmount, language),
            icon: Wallet,
            onSelect: () => rememberAndNavigate('finance'),
          });
        }
      }

      if (allowedSet.has('certificates')) {
        const matchedCerts = data.certificates
          .filter((c) => {
            if (!q) return scope === 'records';
            const text =
              `${c.certificateNo} ${c.studentNameBn} ${c.studentNameEn} ${c.certificateType} ${c.className}`.toLowerCase();
            return text.includes(q);
          })
          .slice(0, scope === 'records' ? 6 : 3);

        for (const c of matchedCerts) {
          items.push({
            id: `cert-${c.id}`,
            scope: 'records',
            groupLabel: language === 'bn' ? 'ইস্যুকৃত সনদ' : 'Issued Certificates',
            title: `${c.certificateNo} · ${c.studentNameBn}`,
            subtitle: `${c.certificateType} · ${c.className} · ${formatBDDate(c.issueDate, language)}`,
            metaRight: c.status,
            icon: ScrollText,
            onSelect: () => rememberAndNavigate('certificates'),
          });
        }
      }

      if (allowedSet.has('admissions')) {
        const matchedAdm = data.admissions
          .filter((a) => {
            if (!q) return scope === 'records';
            const text =
              `${a.applicationNo} ${a.applicantNameBn} ${a.applicantNameEn} ${a.targetClass} ${a.guardianPhone}`.toLowerCase();
            return text.includes(q);
          })
          .slice(0, scope === 'records' ? 6 : 3);

        for (const a of matchedAdm) {
          items.push({
            id: `adm-${a.id}`,
            scope: 'records',
            groupLabel: language === 'bn' ? 'ভর্তি আবেদন' : 'Admissions',
            title: `${a.applicationNo} · ${a.applicantNameBn}`,
            subtitle: `${a.targetClass} · ${a.guardianName} · ${a.status}`,
            metaRight: a.paymentStatus,
            icon: UserPlus,
            onSelect: () => rememberAndNavigate('admissions'),
          });
        }
      }
    }

    // 5. Notices
    if ((scope === 'all' || scope === 'notices') && allowedSet.has('notices')) {
      const matchedNotices = data.notices
        .filter((n) => {
          if (!q) return scope === 'notices';
          const text = `${n.title} ${n.content} ${n.category} ${n.authorName}`.toLowerCase();
          return text.includes(q);
        })
        .slice(0, scope === 'notices' ? 8 : 3);

      for (const n of matchedNotices) {
        items.push({
          id: `not-${n.id}`,
          scope: 'notices',
          groupLabel: language === 'bn' ? 'নোটিশ বোর্ড' : 'Notices',
          title: n.title,
          subtitle: `${n.category} · ${formatBDDate(n.date, language)} · ${n.authorName}`,
          icon: Bell,
          onSelect: () => rememberAndNavigate('notices'),
        });
      }
    }

    return items.slice(0, 24);
  }, [
    query,
    scope,
    allowedModules,
    allowedSet,
    recentModules,
    data,
    language,
    darkMode,
    setLanguage,
    toggleDarkMode,
    onClose,
    onOpenPublicPortal,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope]);

  // Keyboard navigation inside open Command Palette
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (inspectedStudent) {
          setInspectedStudent(null);
        } else {
          onClose();
        }
        return;
      }
      if (inspectedStudent) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0
        );
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        results[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, results, selectedIndex, inspectedStudent, onClose]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-cmd-idx="${selectedIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, open]);

  // Student live snapshot when a student is clicked in search results
  const studentSnapshot = useMemo(() => {
    if (!inspectedStudent) return null;
    const att = data.attendance.filter(
      (a) => a.targetType === 'student' && a.targetId === inspectedStudent.id
    );
    const present = att.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const attPct = att.length > 0 ? Math.round((present / att.length) * 100) : null;

    const marks = data.marks.filter((m) => m.studentId === inspectedStudent.id);
    const avgGpa =
      marks.length > 0
        ? (marks.reduce((sum, m) => sum + m.gpa, 0) / marks.length).toFixed(2)
        : null;

    const fees = data.fees.filter((f) => f.studentId === inspectedStudent.id);
    const totalDue = fees.reduce((sum, f) => sum + Math.max(0, f.amount - f.paidAmount), 0);

    return { attPct, attCount: att.length, avgGpa, markCount: marks.length, totalDue };
  }, [inspectedStudent, data.attendance, data.marks, data.fees]);

  if (!open) return null;

  const scopes: Array<{ id: SearchScope; bn: string; en: string }> = [
    { id: 'all', bn: 'সব', en: 'All' },
    { id: 'modules', bn: 'মডিউল', en: 'Modules' },
    ...(allowedSet.has('students') ? [{ id: 'students' as SearchScope, bn: 'শিক্ষার্থী', en: 'Students' }] : []),
    ...(allowedSet.has('staff') ? [{ id: 'staff' as SearchScope, bn: 'শিক্ষক', en: 'Staff' }] : []),
    ...(allowedSet.has('finance') || allowedSet.has('certificates') || allowedSet.has('admissions')
      ? [{ id: 'records' as SearchScope, bn: 'ফি ও সনদ', en: 'Fees & Certs' }]
      : []),
    ...(allowedSet.has('notices') ? [{ id: 'notices' as SearchScope, bn: 'নোটিশ', en: 'Notices' }] : []),
  ];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={language === 'bn' ? 'গ্লোবাল কুইক সার্চ' : 'Global Quick Search'}
        className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
      >
        {/* Top Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (inspectedStudent) setInspectedStudent(null);
            }}
            placeholder={
              language === 'bn'
                ? 'মডিউল, শিক্ষার্থীর নাম/রোল, শিক্ষক, ইনভয়েস বা সনদ নম্বর লিখুন...'
                : 'Search modules, students, roll, staff, invoices, certificates, or notices...'
            }
            className="flex-1 bg-transparent text-sm text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-mono text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-0.5 cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Scope Filter Bar */}
        <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 flex items-center gap-1 overflow-x-auto">
          {scopes.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setScope(s.id);
                setInspectedStudent(null);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scope === s.id
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {s[language]}
            </button>
          ))}
        </div>

        {/* Student Quick-Inspector OR Live Search Results */}
        {inspectedStudent && studentSnapshot ? (
          <div className="p-5 space-y-5 overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {inspectedStudent.studentCode} ·{' '}
                  {language === 'bn'
                    ? CLASS_BN[inspectedStudent.className] || inspectedStudent.className
                    : inspectedStudent.className}{' '}
                  · Sec {inspectedStudent.section} · Roll {inspectedStudent.roll}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-950 dark:text-white">
                  {inspectedStudent.nameBn} ({inspectedStudent.nameEn})
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'অভিভাবক:' : 'Guardian:'} {inspectedStudent.guardianName} ·{' '}
                  <span className="font-mono tabular-nums">{inspectedStudent.guardianPhone}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedStudent(null)}
                className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                {language === 'bn' ? '← সার্চে ফিরুন' : '← Back to results'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-500">
                  {language === 'bn' ? 'উপস্থিতির হার' : 'Attendance'}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                  {studentSnapshot.attPct !== null ? `${studentSnapshot.attPct}%` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-500">
                  {language === 'bn' ? 'গড় GPA' : 'Average GPA'}
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {studentSnapshot.avgGpa || '—'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] text-slate-500">
                  {language === 'bn' ? 'মোট বকেয়া ফি' : 'Total Fee Due'}
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    studentSnapshot.totalDue > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatBDT(studentSnapshot.totalDue, language)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              {allowedSet.has('students') && (
                <button
                  type="button"
                  onClick={() => rememberAndNavigate('students')}
                  className="btn-3d-orange rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'শিক্ষার্থী প্রোফাইল খুলুন' : 'Open Students'}
                </button>
              )}
              {allowedSet.has('attendance') && (
                <button
                  type="button"
                  onClick={() => rememberAndNavigate('attendance')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'উপস্থিতি' : 'Attendance'}
                </button>
              )}
              {allowedSet.has('exams') && (
                <button
                  type="button"
                  onClick={() => rememberAndNavigate('exams')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'পরীক্ষা ও মার্কশিট' : 'Exams & Results'}
                </button>
              )}
              {allowedSet.has('finance') && (
                <button
                  type="button"
                  onClick={() => rememberAndNavigate('finance')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'ফি ও রিসিপ্ট' : 'Fees & Receipts'}
                </button>
              )}
              {allowedSet.has('certificates') && (
                <button
                  type="button"
                  onClick={() => rememberAndNavigate('certificates')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'সনদ ইস্যু' : 'Issue Certificate'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div ref={listRef} className="flex-1 overflow-y-auto py-2">
            {results.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? `"${query}"-এর সাথে মিল আছে এমন কোনো মডিউল বা রেকর্ড পাওয়া যায়নি।`
                  : `No matching modules or records found for "${query}".`}
              </div>
            ) : (
              results.map((item, idx) => {
                const Icon = item.icon;
                const showGroupHeader =
                  idx === 0 || results[idx - 1].groupLabel !== item.groupLabel;
                const isSelected = idx === selectedIndex;

                return (
                  <React.Fragment key={item.id}>
                    {showGroupHeader && (
                      <div className="px-4 pt-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        {item.groupLabel}
                      </div>
                    )}
                    <button
                      type="button"
                      data-cmd-idx={idx}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.onSelect}
                      className={`w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-orange-50 dark:bg-orange-500/15 text-slate-950 dark:text-white'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isSelected
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs sm:text-sm font-semibold truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                      {item.metaRight && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                          {item.metaRight}
                        </span>
                      )}
                      <ArrowRight
                        className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                          isSelected ? 'opacity-100 text-orange-600 dark:text-orange-400' : 'opacity-0'
                        }`}
                      />
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
        )}

        {/* Quiet Keyboard Footer */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>↑↓ {language === 'bn' ? 'নির্বাচন' : 'Navigate'}</span>
            <span aria-hidden="true">·</span>
            <span>Enter {language === 'bn' ? 'খুলুন' : 'Open'}</span>
            <span aria-hidden="true">·</span>
            <span>Esc {language === 'bn' ? 'বন্ধ' : 'Close'}</span>
          </div>
          <span className="font-mono tabular-nums">
            {results.length} {language === 'bn' ? 'ফলাফল' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
};
