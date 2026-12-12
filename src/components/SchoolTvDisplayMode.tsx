import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  GraduationCap,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Pause,
  Play,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { sortEventsForTv, TvDisplayEvent } from '../lib/academicCalendar';
import { DEFAULT_SCHOOL_EIIN, DEFAULT_SCHOOL_NAME_BN, DEFAULT_SCHOOL_NAME_EN } from '../lib/firebase';
import { ASSETS } from '../lib/seedData';
import { CLASS_BN, formatBDDate, formatNumber, getTodayISO, toBnDigits } from '../lib/utils';
import { InstitutionLogo } from './InstitutionLogo';
import { TvBirthdayWishPanel } from './TvBirthdayWishPanel';
import { TvBroadcastClock } from './TvBroadcastClock';
import { TvEventShowcaseSlide, TvNextEventMiniCard } from './TvEventShowcaseSlide';

type SlideKey = 'calendar' | 'notices' | 'exams' | 'admissions' | 'honors';

interface SchoolTvDisplayModeProps {
  autoLaunchFullscreen?: boolean;
}

const SLIDE_INTERVAL_OPTIONS = [6, 10, 15];

export const SchoolTvDisplayMode: React.FC<SchoolTvDisplayModeProps> = ({
  autoLaunchFullscreen = false,
}) => {
  const { data, language, pushToast } = useSchool();

  const [isTvOpen, setIsTvOpen] = useState<boolean>(autoLaunchFullscreen);
  const [tvTheme, setTvTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('ss360_tv_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [slideSeconds, setSlideSeconds] = useState<number>(10);
  const [paused, setPaused] = useState<boolean>(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [enabledSlides, setEnabledSlides] = useState<Record<SlideKey, boolean>>({
    calendar: true,
    notices: true,
    exams: true,
    admissions: true,
    honors: true,
  });
  const [customTicker, setCustomTicker] = useState<string>(() => {
    try {
      return localStorage.getItem('ss360_tv_ticker') || '';
    } catch {
      return '';
    }
  });
  const [now, setNow] = useState<Date>(() => new Date());

  // Update digital clock every second
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist TV preferences
  useEffect(() => {
    try {
      localStorage.setItem('ss360_tv_theme', tvTheme);
    } catch {
      // Ignore storage errors
    }
  }, [tvTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('ss360_tv_ticker', customTicker);
    } catch {
      // Ignore storage errors
    }
  }, [customTicker]);

  // Listen for ESC / fullscreen exit
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTvOpen) {
        setIsTvOpen(false);
      } else if (e.key === 'ArrowRight' && isTvOpen) {
        setActiveSlideIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && isTvOpen) {
        setActiveSlideIndex((i) => (i > 0 ? i - 1 : 0));
      } else if (e.key === ' ' && isTvOpen) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTvOpen]);

  const activeSlideKeys = useMemo<SlideKey[]>(() => {
    const list = (['calendar', 'notices', 'exams', 'admissions', 'honors'] as SlideKey[]).filter(
      (key) => enabledSlides[key]
    );
    return list.length > 0 ? list : ['calendar'];
  }, [enabledSlides]);

  const currentSlideKey = activeSlideKeys[activeSlideIndex % activeSlideKeys.length];

  // Auto-cycle slides
  useEffect(() => {
    if (paused || activeSlideKeys.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % activeSlideKeys.length);
    }, slideSeconds * 1000);
    return () => window.clearInterval(id);
  }, [paused, slideSeconds, activeSlideKeys.length]);

  const handleOpenFullscreenTv = useCallback(async () => {
    setIsTvOpen(true);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Iframe or browser policy may restrict native fullscreen; overlay still works seamlessly
    }
  }, []);

  const handleExitTv = useCallback(async () => {
    setIsTvOpen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }, []);

  const handleCopyTvLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?tv=1`;
    try {
      await navigator.clipboard.writeText(url);
      pushToast({
        title: language === 'bn' ? 'টিভি ডিসপ্লে লিংক কপি হয়েছে' : 'TV Display Link Copied',
        message: url,
        type: 'success',
      });
    } catch {
      pushToast({
        title: language === 'bn' ? 'টিভি লিংক' : 'TV Link',
        message: url,
        type: 'info',
      });
    }
  };

  // Real live school telemetry derived strictly from Firestore collections
  const todayIso = getTodayISO();
  const activeStudents = useMemo(
    () => data.students.filter((s) => s.status === 'Active'),
    [data.students]
  );
  const activeStaff = useMemo(
    () => data.staff.filter((s) => s.status === 'Active'),
    [data.staff]
  );
  const visitorsInside = useMemo(
    () => data.visitors.filter((v) => v.status === 'Inside').length,
    [data.visitors]
  );

  const todayStudentAttendance = useMemo(() => {
    const todayRecs = data.attendance.filter(
      (r) => r.date === todayIso && r.targetType === 'student'
    );
    const present = todayRecs.filter((r) => r.status === 'Present').length;
    const late = todayRecs.filter((r) => r.status === 'Late').length;
    const absent = todayRecs.filter((r) => r.status === 'Absent').length;
    const totalMarked = todayRecs.length;
    const denominator = totalMarked > 0 ? totalMarked : activeStudents.length;
    const rate = denominator > 0 ? Math.round(((present + late) / denominator) * 100) : 0;
    return { present, late, absent, totalMarked, rate };
  }, [data.attendance, todayIso, activeStudents.length]);

  const sortedNotices = useMemo(() => {
    return [...data.notices].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.notices]);

  const tvCalendarEvents = useMemo<TvDisplayEvent[]>(() => {
    const explicit = (data.academicEvents || []).filter((ev) => ev.showOnTv !== false);
    if (explicit.length > 0) {
      return sortEventsForTv(explicit);
    }
    // Fallback to upcoming exams as visual calendar items if no custom calendar events yet
    return sortEventsForTv(
      (data.exams || [])
        .filter((ex) => Boolean(ex.startDate))
        .map((ex) => ({
          id: `exam_tv_${ex.id}`,
          titleBn: `${ex.title} (${ex.className})`,
          titleEn: `${ex.title} (${ex.className})`,
          description: `${ex.term} · ${ex.status}`,
          startDate: ex.startDate,
          endDate: ex.endDate || ex.startDate,
          startTime: '10:00',
          endTime: '13:00',
          allDay: false,
          category: 'Exam' as const,
          colorTheme: 'blue' as const,
          visualPreset: 'academic' as const,
          location: ex.className,
          audience: ex.className,
          isHoliday: false,
          tvSpotlight: ex.status === 'Ongoing',
        }))
    );
  }, [data.academicEvents, data.exams]);

  const upcomingExams = useMemo(() => {
    return [...data.exams]
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))
      .slice(0, 6);
  }, [data.exams]);

  const admissionSummary = useMemo(() => {
    const total = data.admissions.length;
    const selected = data.admissions.filter((a) => a.status === 'Selected').length;
    const enrolled = data.admissions.filter((a) => a.status === 'Enrolled').length;
    const pending = data.admissions.filter((a) =>
      ['Submitted', 'Under Review', 'Admit Issued'].includes(a.status)
    ).length;
    return { total, selected, enrolled, pending };
  }, [data.admissions]);

  // Real Top Academic Performers computed from Firestore marks (zero fabricated data)
  const honorRoll = useMemo(() => {
    if (data.marks.length === 0) return [];
    const byStudent = new Map<
      string,
      {
        studentId: string;
        name: string;
        className: string;
        section: string;
        photoUrl?: string;
        totalGpa: number;
        totalMarks: number;
        count: number;
        hasFail: boolean;
      }
    >();

    for (const m of data.marks) {
      const existing = byStudent.get(m.studentId);
      const st = data.students.find((s) => s.id === m.studentId);
      if (!existing) {
        byStudent.set(m.studentId, {
          studentId: m.studentId,
          name: language === 'bn' ? st?.nameBn || m.studentName : st?.nameEn || m.studentName,
          className: st?.className || m.className,
          section: st?.section || m.section || 'A',
          photoUrl: st?.photoUrl,
          totalGpa: m.gpa,
          totalMarks: m.totalMarks,
          count: 1,
          hasFail: !m.passed,
        });
      } else {
        existing.totalGpa += m.gpa;
        existing.totalMarks += m.totalMarks;
        existing.count += 1;
        if (!m.passed) existing.hasFail = true;
      }
    }

    return Array.from(byStudent.values())
      .filter((item) => !item.hasFail && item.count > 0)
      .map((item) => ({
        ...item,
        avgGpa: Number((item.totalGpa / item.count).toFixed(2)),
      }))
      .sort((a, b) => b.avgGpa - a.avgGpa || b.totalMarks - a.totalMarks)
      .slice(0, 6);
  }, [data.marks, data.students, language]);

  const classStrengthList = useMemo(() => {
    const counts = new Map<string, number>();
    activeStudents.forEach((s) => counts.set(s.className, (counts.get(s.className) || 0) + 1));
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(0, 6);
  }, [activeStudents]);

  const schoolName =
    language === 'bn'
      ? data.school?.nameBn || data.school?.nameEn || DEFAULT_SCHOOL_NAME_BN
      : data.school?.nameEn || data.school?.nameBn || DEFAULT_SCHOOL_NAME_EN;
  const eiinText = data.school?.eiin
    ? data.school.eiin.toUpperCase().startsWith('EIIN')
      ? data.school.eiin
      : `EIIN-${data.school.eiin}`
    : DEFAULT_SCHOOL_EIIN;

  const admissionPortalUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?admissions=1`
      : 'https://smartschool360.app/?admissions=1';

  const tickerMessages = useMemo(() => {
    const items: string[] = [];
    if (customTicker.trim()) items.push(customTicker.trim());
    tvCalendarEvents.slice(0, 4).forEach((ev) => {
      const title = language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
      items.push(
        `${title} (${formatBDDate(ev.startDate, language)})${ev.location ? ` · ${ev.location}` : ''}`
      );
    });
    sortedNotices.slice(0, 4).forEach((n) => {
      items.push(`${n.title} — ${n.content.slice(0, 120)}`);
    });
    if (items.length === 0) {
      items.push(
        language === 'bn'
          ? `${schoolName}-এ স্বাগতম। নতুন শিক্ষাবর্ষে অনলাইন ভর্তি কার্যক্রম চলছে।`
          : `Welcome to ${schoolName}. Online admission applications are open for ${data.school?.academicYear || '2026'}.`
      );
    }
    return items;
  }, [customTicker, tvCalendarEvents, sortedNotices, language, schoolName, data.school?.academicYear]);

  const [tickerIndex, setTickerIndex] = useState(0);
  useEffect(() => {
    if (tickerMessages.length <= 1) return;
    const timer = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % tickerMessages.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [tickerMessages.length]);

  const isDarkTv = tvTheme === 'dark';

  const renderTvBoard = (fullscreen: boolean) => {
    const shellSurface = isDarkTv
      ? 'bg-slate-950 text-slate-100'
      : 'bg-slate-50 text-slate-900';
    const panelSurface = isDarkTv
      ? 'bg-slate-900/95 border-slate-800'
      : 'bg-white border-slate-200';
    const subtleText = isDarkTv ? 'text-slate-400' : 'text-slate-600';
    const strongText = isDarkTv ? 'text-white' : 'text-slate-950';
    const dividerColor = isDarkTv ? 'border-slate-800' : 'border-slate-200';

    const slideMeta: Record<SlideKey, { bn: string; en: string; icon: React.FC<{ className?: string }> }> = {
      calendar: {
        bn: 'একাডেমিক ক্যালেন্ডার ও আসন্ন ইভেন্ট',
        en: 'Academic Calendar & Campus Events',
        icon: CalendarDays,
      },
      notices: { bn: 'অফিশিয়াল নোটিশ বোর্ড', en: 'Official Notice Board', icon: Bell },
      exams: { bn: 'আসন্ন পরীক্ষার সময়সূচি', en: 'Upcoming Examinations', icon: CalendarDays },
      admissions: { bn: 'অনলাইন ভর্তি তথ্যকেন্দ্র', en: 'Online Admission Desk', icon: UserPlus },
      honors: {
        bn: honorRoll.length > 0 ? 'কৃতী শিক্ষার্থী ও মেধা সম্মাননা' : 'শ্রেণিভিত্তিক শিক্ষার্থী পরিসংখ্যান',
        en: honorRoll.length > 0 ? 'Academic Honor Roll' : 'Class Enrollment Overview',
        icon: Award,
      },
    };

    const ActiveSlideIcon = slideMeta[currentSlideKey].icon;

    return (
      <div
        className={`${
          fullscreen
            ? 'fixed inset-0 z-[100] flex flex-col overflow-hidden'
            : 'rounded-2xl border overflow-hidden flex flex-col min-h-[620px]'
        } ${shellSurface} ${!fullscreen ? dividerColor : ''}`}
      >
        {/* Top Broadcast Bar (3 clean zones) */}
        <header
          className={`px-6 py-4 border-b ${dividerColor} flex flex-wrap items-center justify-between gap-4 shrink-0`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <InstitutionLogo
              src={data.school?.branding?.logoDataUrl}
              alt={schoolName}
              size="md"
            />
            <div className="min-w-0">
              <h2 className={`font-display text-lg lg:text-2xl font-bold tracking-tight truncate ${strongText}`}>
                {schoolName}
              </h2>
              <p className={`text-xs lg:text-sm ${subtleText} truncate`}>
                {eiinText} · {language === 'bn' ? 'শিক্ষাবর্ষ' : 'Session'} {data.school?.academicYear || '2026'}
                {data.school?.address ? ` · ${data.school.address}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <TvBroadcastClock
              now={now}
              language={language}
              variant={isDarkTv ? 'dark' : 'light'}
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                title={paused ? 'Resume' : 'Pause'}
                className={`p-2 rounded-lg border ${dividerColor} ${subtleText} hover:text-orange-500 transition-colors cursor-pointer`}
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setTvTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                title="Switch TV Theme"
                className={`p-2 rounded-lg border ${dividerColor} ${subtleText} hover:text-orange-500 transition-colors cursor-pointer`}
              >
                {isDarkTv ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              {fullscreen ? (
                <button
                  type="button"
                  onClick={() => void handleExitTv()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Minimize2 className="w-4 h-4" />
                  <span>{language === 'bn' ? 'টিভি মোড বন্ধ' : 'Exit TV'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleOpenFullscreenTv()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                  <span>{language === 'bn' ? 'ফুলস্ক্রিন টিভি' : 'Fullscreen TV'}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Broadcast 12-Column Stage */}
        <div className="flex-1 min-h-0 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-y-auto">
          {/* Primary Spotlight Stage (8 cols) */}
          <section
            className={`lg:col-span-8 rounded-2xl border p-6 lg:p-8 flex flex-col justify-between ${panelSurface}`}
          >
            <div>
              {/* Slide Header & Manual Controls */}
              <div className={`pb-4 mb-6 border-b ${dividerColor} flex flex-wrap items-center justify-between gap-3`}>
                <div className="flex items-center gap-2.5">
                  <ActiveSlideIcon className="w-5 h-5 text-orange-500 shrink-0" />
                  <h3 className={`font-display text-lg lg:text-2xl font-bold ${strongText}`}>
                    {slideMeta[currentSlideKey][language]}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    {activeSlideKeys.map((key, idx) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveSlideIndex(idx)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          key === currentSlideKey
                            ? 'bg-orange-600 text-white'
                            : `${subtleText} hover:text-orange-500`
                        }`}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIndex(
                        (prev) => (prev - 1 + activeSlideKeys.length) % activeSlideKeys.length
                      )
                    }
                    className={`p-1.5 rounded-lg border ${dividerColor} ${subtleText} hover:text-orange-500 cursor-pointer`}
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIndex((prev) => (prev + 1) % activeSlideKeys.length)
                    }
                    className={`p-1.5 rounded-lg border ${dividerColor} ${subtleText} hover:text-orange-500 cursor-pointer`}
                    aria-label="Next slide"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* SLIDE 0: ACADEMIC CALENDAR VISUAL SHOWCASE */}
              {currentSlideKey === 'calendar' && (
                <TvEventShowcaseSlide
                  events={tvCalendarEvents}
                  language={language}
                  variant={isDarkTv ? 'dark' : 'light'}
                  paused={paused}
                  rotateSeconds={Math.max(5, Math.min(slideSeconds, 8))}
                />
              )}

              {/* SLIDE 1: NOTICES */}
              {currentSlideKey === 'notices' && (
                <div className="space-y-6">
                  {sortedNotices.length === 0 ? (
                    <div className={`py-12 text-center text-base ${subtleText}`}>
                      {language === 'bn'
                        ? 'বর্তমানে কোনো প্রকাশিত নোটিশ নেই। নোটিশ মডিউল থেকে নতুন নোটিশ প্রকাশ করলে এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
                        : 'No published notices yet. Publish a notice from the Notices module to display it here automatically.'}
                    </div>
                  ) : (
                    <>
                      {/* Featured Primary Notice */}
                      <div className="space-y-3">
                        <div className={`flex flex-wrap items-center gap-2 text-xs lg:text-sm font-semibold ${
                          sortedNotices[0].category === 'Emergency'
                            ? 'text-rose-500'
                            : 'text-orange-500'
                        }`}>
                          <span>{sortedNotices[0].category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBDDate(sortedNotices[0].date, language)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={subtleText}>{sortedNotices[0].audience}</span>
                        </div>
                        <h4
                          className={`font-display text-2xl lg:text-4xl font-bold leading-snug text-balance ${strongText}`}
                        >
                          {sortedNotices[0].title}
                        </h4>
                        <p className={`text-base lg:text-xl leading-relaxed ${isDarkTv ? 'text-slate-300' : 'text-slate-700'}`}>
                          {sortedNotices[0].content}
                        </p>
                        <p className={`text-xs lg:text-sm ${subtleText}`}>
                          — {sortedNotices[0].authorName}
                        </p>
                      </div>

                      {/* Secondary Recent Notices */}
                      {sortedNotices.length > 1 && (
                        <div className={`pt-5 border-t ${dividerColor} grid grid-cols-1 md:grid-cols-2 gap-5`}>
                          {sortedNotices.slice(1, 3).map((notice) => (
                            <div key={notice.id} className="space-y-1.5">
                              <div className={`text-xs font-medium ${subtleText}`}>
                                <span className="text-orange-500 font-semibold">{notice.category}</span>
                                {' · '}
                                <span className="font-mono tabular-nums">
                                  {formatBDDate(notice.date, language)}
                                </span>
                              </div>
                              <h5 className={`text-base lg:text-lg font-bold leading-snug ${strongText}`}>
                                {notice.title}
                              </h5>
                              <p className={`text-sm line-clamp-2 ${subtleText}`}>{notice.content}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* SLIDE 2: UPCOMING EXAMS */}
              {currentSlideKey === 'exams' && (
                <div>
                  {upcomingExams.length === 0 ? (
                    <div className={`py-12 text-center text-base ${subtleText}`}>
                      {language === 'bn'
                        ? 'কোনো পরীক্ষার সময়সূচি নির্ধারিত নেই।'
                        : 'No scheduled examinations found.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className={`border-b ${dividerColor} text-xs lg:text-sm ${subtleText}`}>
                            <th className="py-3 pr-4 font-semibold">
                              {language === 'bn' ? 'পরীক্ষার নাম' : 'Examination'}
                            </th>
                            <th className="py-3 px-4 font-semibold">
                              {language === 'bn' ? 'শ্রেণি' : 'Class'}
                            </th>
                            <th className="py-3 px-4 font-semibold">
                              {language === 'bn' ? 'সময়কাল' : 'Schedule'}
                            </th>
                            <th className="py-3 pl-4 font-semibold text-right">
                              {language === 'bn' ? 'অবস্থা' : 'Status'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${dividerColor}`}>
                          {upcomingExams.map((ex) => (
                            <tr key={ex.id} className="text-sm lg:text-base">
                              <td className={`py-3.5 pr-4 font-semibold ${strongText}`}>
                                {ex.title}
                                <span className={`block text-xs font-normal ${subtleText}`}>{ex.term}</span>
                              </td>
                              <td className={`py-3.5 px-4 ${isDarkTv ? 'text-slate-300' : 'text-slate-700'}`}>
                                {language === 'bn' ? CLASS_BN[ex.className] || ex.className : ex.className}
                              </td>
                              <td className={`py-3.5 px-4 font-mono tabular-nums text-xs lg:text-sm ${subtleText}`}>
                                {formatBDDate(ex.startDate, language)} — {formatBDDate(ex.endDate, language)}
                              </td>
                              <td className="py-3.5 pl-4 text-right font-semibold text-xs lg:text-sm">
                                <span
                                  className={
                                    ex.status === 'Ongoing'
                                      ? 'text-orange-500'
                                      : ex.status === 'Published'
                                      ? 'text-emerald-500'
                                      : subtleText
                                  }
                                >
                                  {ex.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* SLIDE 3: ONLINE ADMISSION DESK */}
              {currentSlideKey === 'admissions' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                  <div className="md:col-span-8 space-y-5">
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-orange-500">
                        {language === 'bn'
                          ? `শিক্ষাবর্ষ ${toBnDigits(data.school?.academicYear || '2026')} — ডিজিটাল ভর্তি কার্যক্রম`
                          : `Academic Year ${data.school?.academicYear || '2026'} — Digital Admission`}
                      </p>
                      <h4 className={`font-display text-2xl lg:text-4xl font-bold leading-tight text-balance ${strongText}`}>
                        {language === 'bn'
                          ? 'অনলাইনে ভর্তি আবেদন ও মেধাতালিকা সরাসরি যাচাই করুন'
                          : 'Apply Online & Track Merit Results Instantly'}
                      </h4>
                      <p className={`text-sm lg:text-base leading-relaxed ${subtleText}`}>
                        {language === 'bn'
                          ? 'অভিভাবক ও শিক্ষার্থীরা পাশের QR কোড স্ক্যান করে ভর্তি ফরম পূরণ, প্রবেশপত্র সংগ্রহ এবং মেধাতালিকা দেখতে পারবেন।'
                          : 'Guardians and applicants can scan the QR code to submit admission applications, download admit slips, and check merit rankings.'}
                      </p>
                    </div>

                    <div className={`grid grid-cols-3 gap-4 pt-4 border-t ${dividerColor}`}>
                      <div>
                        <p className={`text-xs ${subtleText}`}>
                          {language === 'bn' ? 'মোট আবেদন' : 'Applications'}
                        </p>
                        <p className={`mt-1 font-mono tabular-nums text-2xl lg:text-3xl font-bold ${strongText}`}>
                          {formatNumber(admissionSummary.total, language)}
                        </p>
                      </div>
                      <div>
                        <p className={`text-xs ${subtleText}`}>
                          {language === 'bn' ? 'মেধাতালিকায় নির্বাচিত' : 'Merit Selected'}
                        </p>
                        <p className="mt-1 font-mono tabular-nums text-2xl lg:text-3xl font-bold text-orange-500">
                          {formatNumber(admissionSummary.selected, language)}
                        </p>
                      </div>
                      <div>
                        <p className={`text-xs ${subtleText}`}>
                          {language === 'bn' ? 'চূড়ান্ত ভর্তি' : 'Enrolled'}
                        </p>
                        <p className="mt-1 font-mono tabular-nums text-2xl lg:text-3xl font-bold text-emerald-500">
                          {formatNumber(admissionSummary.enrolled, language)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-4 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="p-4 rounded-2xl bg-white border border-slate-200">
                      <QRCodeSVG value={admissionPortalUrl} size={164} level="M" />
                    </div>
                    <p className={`text-xs font-semibold ${subtleText}`}>
                      {language === 'bn' ? 'অনলাইন ভর্তি পোর্টাল QR' : 'Scan for Admission Portal'}
                    </p>
                  </div>
                </div>
              )}

              {/* SLIDE 4: HONOR ROLL OR CLASS STRENGTH */}
              {currentSlideKey === 'honors' && (
                <div>
                  {honorRoll.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {honorRoll.map((student, idx) => (
                        <div
                          key={student.studentId}
                          className={`p-4 rounded-xl border ${dividerColor} flex items-center gap-3.5`}
                        >
                          <div className="font-mono tabular-nums text-lg font-bold text-orange-500 w-7 shrink-0 text-center">
                            #{language === 'bn' ? toBnDigits(idx + 1) : idx + 1}
                          </div>
                          <img
                            src={student.photoUrl || ASSETS.studentAvatar}
                            alt={student.name}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-300/40"
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`font-bold text-base truncate ${strongText}`}>
                              {student.name}
                            </p>
                            <p className={`text-xs ${subtleText}`}>
                              {language === 'bn'
                                ? CLASS_BN[student.className] || student.className
                                : student.className}{' '}
                              · {student.section}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono tabular-nums text-lg font-bold text-emerald-500">
                              {student.avgGpa.toFixed(2)}
                            </p>
                            <p className={`text-[11px] font-mono tabular-nums ${subtleText}`}>
                              GPA
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      {classStrengthList.map(([cls, count]) => (
                        <div key={cls} className={`p-4 rounded-xl border ${dividerColor}`}>
                          <p className={`text-xs font-semibold ${subtleText}`}>
                            {language === 'bn' ? CLASS_BN[cls] || cls : cls}
                          </p>
                          <p className={`mt-1 font-mono tabular-nums text-2xl font-bold ${strongText}`}>
                            {formatNumber(count, language)}
                          </p>
                          <p className={`text-xs ${subtleText}`}>
                            {language === 'bn' ? 'সক্রিয় শিক্ষার্থী' : 'Active Students'}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Slide Progress Footer */}
            <div className={`pt-5 mt-6 border-t ${dividerColor} flex items-center justify-between text-xs ${subtleText}`}>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {paused
                  ? language === 'bn'
                    ? 'স্লাইড বিরতিতে আছে'
                    : 'Auto-rotation paused'
                  : language === 'bn'
                  ? `প্রতি ${toBnDigits(slideSeconds)} সেকেন্ডে স্বয়ংক্রিয় পরিবর্তন`
                  : `Auto-advancing every ${slideSeconds}s`}
              </span>
              <span className="font-mono tabular-nums">
                {language === 'bn'
                  ? `স্লাইড ${toBnDigits((activeSlideIndex % activeSlideKeys.length) + 1)} / ${toBnDigits(activeSlideKeys.length)}`
                  : `Slide ${(activeSlideIndex % activeSlideKeys.length) + 1} / ${activeSlideKeys.length}`}
              </span>
            </div>
          </section>

          {/* Right Live Campus Telemetry & Birthday Pavilion Column (4 cols) */}
          <aside className="lg:col-span-4 flex flex-col gap-5">
            {/* Birthday Wish Pavilion displayed alongside Calendar Events slide */}
            {currentSlideKey === 'calendar' && (
              <TvBirthdayWishPanel
                staff={data.staff}
                students={data.students}
                schoolName={schoolName}
                language={language}
                variant={isDarkTv ? 'dark' : 'light'}
                paused={paused}
                rotateSeconds={6}
                compact
                referenceDate={now}
              />
            )}

            {/* Persistent Visual Next-Event Card when showing other slides */}
            {currentSlideKey !== 'calendar' && tvCalendarEvents.length > 0 && (
              <TvNextEventMiniCard
                event={tvCalendarEvents[0]}
                language={language}
                variant={isDarkTv ? 'dark' : 'light'}
                onOpenSlide={() => {
                  const calIdx = activeSlideKeys.indexOf('calendar');
                  if (calIdx >= 0) setActiveSlideIndex(calIdx);
                }}
              />
            )}

            {/* Today's Attendance Card */}
            <div className={`rounded-2xl border p-5 space-y-4 ${panelSurface}`}>
              <div className="flex items-center justify-between">
                <h4 className={`text-sm font-bold flex items-center gap-2 ${strongText}`}>
                  <Users className="w-4 h-4 text-orange-500" />
                  {language === 'bn' ? 'আজকের শিক্ষার্থী উপস্থিতি' : "Today's Attendance"}
                </h4>
                <span className={`text-xs font-mono tabular-nums ${subtleText}`}>
                  {formatBDDate(todayIso, language)}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className={`font-mono tabular-nums text-4xl font-bold ${strongText}`}>
                  {language === 'bn'
                    ? `${toBnDigits(todayStudentAttendance.rate)}%`
                    : `${todayStudentAttendance.rate}%`}
                </span>
                <span className={`text-xs ${subtleText}`}>
                  {todayStudentAttendance.totalMarked > 0
                    ? language === 'bn'
                      ? `${toBnDigits(todayStudentAttendance.totalMarked)} জনের হাজিরা গৃহীত`
                      : `${todayStudentAttendance.totalMarked} marked today`
                    : language === 'bn'
                    ? 'আজকের হাজিরা অপেক্ষমাণ'
                    : 'Awaiting today roll call'}
                </span>
              </div>

              <div className={`w-full h-2 rounded-full overflow-hidden ${isDarkTv ? 'bg-slate-800' : 'bg-slate-200'}`}>
                <div
                  className="h-full bg-orange-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, todayStudentAttendance.rate)}%` }}
                />
              </div>

              <div className={`grid grid-cols-3 gap-2 pt-3 border-t ${dividerColor} text-xs`}>
                <div>
                  <span className={subtleText}>{language === 'bn' ? 'উপস্থিত' : 'Present'}</span>
                  <p className="font-mono tabular-nums text-base font-bold text-emerald-500">
                    {formatNumber(todayStudentAttendance.present, language)}
                  </p>
                </div>
                <div>
                  <span className={subtleText}>{language === 'bn' ? 'বিলম্বিত' : 'Late'}</span>
                  <p className="font-mono tabular-nums text-base font-bold text-amber-500">
                    {formatNumber(todayStudentAttendance.late, language)}
                  </p>
                </div>
                <div>
                  <span className={subtleText}>{language === 'bn' ? 'অনুপস্থিত' : 'Absent'}</span>
                  <p className="font-mono tabular-nums text-base font-bold text-rose-500">
                    {formatNumber(todayStudentAttendance.absent, language)}
                  </p>
                </div>
              </div>
            </div>

            {/* Campus Real Counts Grid */}
            <div className={`rounded-2xl border p-5 grid grid-cols-2 gap-4 ${panelSurface}`}>
              <div>
                <p className={`text-xs ${subtleText}`}>
                  {language === 'bn' ? 'মোট শিক্ষার্থী' : 'Active Students'}
                </p>
                <p className={`mt-1 font-mono tabular-nums text-2xl font-bold ${strongText}`}>
                  {formatNumber(activeStudents.length, language)}
                </p>
              </div>
              <div>
                <p className={`text-xs ${subtleText}`}>
                  {language === 'bn' ? 'শিক্ষক ও কর্মী' : 'Teachers & Staff'}
                </p>
                <p className={`mt-1 font-mono tabular-nums text-2xl font-bold ${strongText}`}>
                  {formatNumber(activeStaff.length, language)}
                </p>
              </div>
              <div className={`pt-3 border-t ${dividerColor}`}>
                <p className={`text-xs ${subtleText}`}>
                  {language === 'bn' ? 'ভর্তি আবেদন' : 'Admission Forms'}
                </p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-orange-500">
                  {formatNumber(admissionSummary.total, language)}
                </p>
              </div>
              <div className={`pt-3 border-t ${dividerColor}`}>
                <p className={`text-xs ${subtleText}`}>
                  {language === 'bn' ? 'ক্যাম্পাসে ভিজিটর' : 'Visitors Inside'}
                </p>
                <p className={`mt-1 font-mono tabular-nums text-2xl font-bold ${strongText}`}>
                  {formatNumber(visitorsInside, language)}
                </p>
              </div>
            </div>

            {/* Quick Notice Feed */}
            <div className={`rounded-2xl border p-5 flex-1 ${panelSurface}`}>
              <h4 className={`text-sm font-bold mb-3 ${strongText}`}>
                {language === 'bn' ? 'সাম্প্রতিক ঘোষণাসমূহ' : 'Latest Announcements'}
              </h4>
              {sortedNotices.length === 0 ? (
                <p className={`text-xs ${subtleText}`}>
                  {language === 'bn' ? 'কোনো নোটিশ পাওয়া যায়নি' : 'No notices available'}
                </p>
              ) : (
                <ul className={`divide-y ${dividerColor}`}>
                  {sortedNotices.slice(0, 4).map((n) => (
                    <li key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                      <p className={`text-sm font-semibold line-clamp-1 ${strongText}`}>{n.title}</p>
                      <p className={`text-xs mt-0.5 ${subtleText}`}>
                        {n.category} · {formatBDDate(n.date, language)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>

        {/* Bottom School Announcement Ribbon (Strictly real school notices / custom message) */}
        <footer
          className={`px-6 py-3 border-t ${dividerColor} ${
            isDarkTv ? 'bg-slate-900' : 'bg-orange-50/70'
          } flex items-center gap-4 shrink-0`}
        >
          <span className="text-xs font-bold text-orange-600 dark:text-orange-400 whitespace-nowrap shrink-0">
            {language === 'bn' ? 'ঘোষণা' : 'ANNOUNCEMENT'}
          </span>
          <span aria-hidden="true" className={subtleText}>
            |
          </span>
          <p className={`text-sm lg:text-base font-medium truncate ${strongText}`}>
            {tickerMessages[tickerIndex % tickerMessages.length]}
          </p>
        </footer>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Control Bar for Reception TV Setup */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'স্কুল রিসেপশন টিভি ও ডিজিটাল নোটিশ বোর্ড কন্ট্রোল'
                  : 'School Reception TV & Digital Notice Board Console'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'স্কুলের লবি, রিসেপশন বা করিডোরের স্মার্ট টিভিতে ফুলস্ক্রিন চালু করুন — নোটিশ, পরীক্ষা, উপস্থিতি ও ভর্তি তথ্য লাইভ আপডেট হবে।'
                  : 'Launch fullscreen on lobby or corridor LED TVs — notices, exams, attendance, and admissions stay synced live from Firestore.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyTvLink()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'ডিরেক্ট টিভি লিংক কপি' : 'Copy TV Kiosk Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenFullscreenTv()}
              className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span>{language === 'bn' ? 'ফুলস্ক্রিন টিভি চালু করুন' : 'Launch Fullscreen TV'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-200/70 dark:border-slate-800 text-xs">
          {/* Slide Toggles */}
          <div className="lg:col-span-5 space-y-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'প্রদর্শিত স্লাইড নির্বাচন' : 'Active Broadcast Slides'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['calendar', 'ক্যালেন্ডার ইভেন্ট', 'Calendar Events'],
                  ['notices', 'নোটিশ', 'Notices'],
                  ['exams', 'পরীক্ষা', 'Exams'],
                  ['admissions', 'ভর্তি', 'Admissions'],
                  ['honors', 'মেধা/শ্রেণি', 'Honor Roll'],
                ] as Array<[SlideKey, string, string]>
              ).map(([key, bn, en]) => (
                <label
                  key={key}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-2.5 py-1.5 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={enabledSlides[key]}
                    onChange={() =>
                      setEnabledSlides((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className="accent-orange-600"
                  />
                  <span className="text-slate-800 dark:text-slate-200 font-medium">
                    {language === 'bn' ? bn : en}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Interval & Theme */}
          <div className="lg:col-span-3 space-y-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'স্লাইড সময় ও থিম' : 'Slide Speed & Theme'}
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                {SLIDE_INTERVAL_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSlideSeconds(sec)}
                    className={`px-2 py-1 rounded-md font-mono tabular-nums text-xs font-semibold cursor-pointer ${
                      slideSeconds === sec
                        ? 'bg-orange-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setTvTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {isDarkTv ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                <span>{isDarkTv ? 'Dark' : 'Light'}</span>
              </button>
            </div>
          </div>

          {/* Custom Principal Ticker Announcement */}
          <div className="lg:col-span-4 space-y-1.5">
            <label
              htmlFor="tv-custom-ticker"
              className="font-semibold text-slate-700 dark:text-slate-300 block"
            >
              {language === 'bn' ? 'বিশেষ ঘোষণা বার্তা (নিচের স্ক্রল বার)' : 'Custom Ticker Announcement'}
            </label>
            <input
              id="tv-custom-ticker"
              value={customTicker}
              onChange={(e) => setCustomTicker(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'যেমন: আগামীকাল সকাল ৮টায় অ্যাসেম্বলি অনুষ্ঠিত হবে...'
                  : 'e.g. Morning assembly starts at 8:00 AM tomorrow...'
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Live Embedded Preview */}
      {!isTvOpen && renderTvBoard(false)}

      {/* Fullscreen Kiosk Overlay */}
      {isTvOpen && renderTvBoard(true)}
    </div>
  );
};
