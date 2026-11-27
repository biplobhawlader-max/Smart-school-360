import React, { useEffect, useMemo, useState } from 'react';
import {
  Cake,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Gift,
  Sparkles,
} from 'lucide-react';
import {
  BIRTHDAY_BACKDROP_ASSET,
  BIRTHDAY_GROUP_META,
  BirthdayCelebrant,
  BirthdayGroup,
  collectBirthdayCelebrants,
  formatBirthdayBanglaDate,
  formatBirthdayCountdown,
  formatBirthdayMonthDay,
} from '../lib/birthdays';
import { toBnDigits } from '../lib/utils';
import { Language, StaffMember, Student } from '../types';

type BirthdayFilter = 'all' | BirthdayGroup;

interface TvBirthdayWishPanelProps {
  staff: StaffMember[];
  students: Student[];
  schoolName: string;
  language: Language;
  variant?: 'dark' | 'light';
  paused?: boolean;
  rotateSeconds?: number;
  compact?: boolean;
  referenceDate?: Date;
}

const FILTER_TABS: Array<{ id: BirthdayFilter; bn: string; en: string }> = [
  { id: 'all', bn: 'সবাই', en: 'All' },
  { id: 'teacher', bn: 'শিক্ষক', en: 'Teachers' },
  { id: 'officer', bn: 'কর্মকর্তা', en: 'Officers' },
  { id: 'employee', bn: 'কর্মচারী', en: 'Staff' },
  { id: 'student', bn: 'শিক্ষার্থী', en: 'Students' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '★';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const TvBirthdayWishPanel: React.FC<TvBirthdayWishPanelProps> = ({
  staff,
  students,
  schoolName,
  language,
  variant = 'dark',
  paused = false,
  rotateSeconds = 6,
  compact = false,
  referenceDate,
}) => {
  const [activeFilter, setActiveFilter] = useState<BirthdayFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualSelectionId, setManualSelectionId] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});
  const [failedFallbacks, setFailedFallbacks] = useState<Record<string, boolean>>({});

  // Keep day-key stable so birthday calculation refreshes automatically across midnight
  const dayKey = referenceDate
    ? `${referenceDate.getFullYear()}-${referenceDate.getMonth()}-${referenceDate.getDate()}`
    : `${new Date().getFullYear()}-${new Date().getMonth()}-${new Date().getDate()}`;

  const allCelebrants = useMemo<BirthdayCelebrant[]>(() => {
    return collectBirthdayCelebrants(staff, students, referenceDate || new Date());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, students, dayKey]);

  const groupCounts = useMemo(() => {
    const counts: Record<BirthdayFilter, number> = {
      all: allCelebrants.length,
      teacher: 0,
      officer: 0,
      employee: 0,
      student: 0,
    };
    for (const c of allCelebrants) {
      counts[c.group] += 1;
    }
    return counts;
  }, [allCelebrants]);

  const filteredCelebrants = useMemo(() => {
    if (activeFilter === 'all') return allCelebrants;
    return allCelebrants.filter((c) => c.group === activeFilter);
  }, [allCelebrants, activeFilter]);

  // Celebrants eligible for the main spotlight rotation:
  // If any celebrant has a birthday today in the active filter, cycle today's celebrants;
  // otherwise cycle up to 6 nearest upcoming celebrants so the stage stays rich and celebratory.
  const spotlightPool = useMemo(() => {
    const todays = filteredCelebrants.filter((c) => c.isToday);
    if (todays.length > 0) return todays;
    return filteredCelebrants.slice(0, 6);
  }, [filteredCelebrants]);

  const todayTotalCount = useMemo(
    () => allCelebrants.filter((c) => c.isToday).length,
    [allCelebrants]
  );

  useEffect(() => {
    setActiveIndex(0);
    setManualSelectionId(null);
  }, [activeFilter, spotlightPool.length]);

  useEffect(() => {
    if (paused || spotlightPool.length <= 1) return;
    const id = window.setInterval(() => {
      setManualSelectionId(null);
      setActiveIndex((prev) => (prev + 1) % spotlightPool.length);
    }, Math.max(4, rotateSeconds) * 1000);
    return () => window.clearInterval(id);
  }, [paused, spotlightPool.length, rotateSeconds]);

  const isDark = variant === 'dark';
  const shellBorder = isDark ? 'border-amber-400/20' : 'border-amber-200/90';
  const shellBg = isDark ? 'bg-slate-900/95' : 'bg-white';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-600';
  const strongText = isDark ? 'text-white' : 'text-slate-950';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  const activeCelebrant: BirthdayCelebrant | null = useMemo(() => {
    if (manualSelectionId) {
      const found = filteredCelebrants.find((c) => c.id === manualSelectionId);
      if (found) return found;
    }
    return spotlightPool.length > 0 ? spotlightPool[activeIndex % spotlightPool.length] : null;
  }, [manualSelectionId, filteredCelebrants, spotlightPool, activeIndex]);

  const queueItems = useMemo(() => {
    return filteredCelebrants.slice(0, compact ? 3 : 4);
  }, [filteredCelebrants, compact]);

  const renderAvatar = (person: BirthdayCelebrant, sizeClass: string, textSize: string) => {
    const primarySrc = !failedPhotos[person.id] && person.photoUrl ? person.photoUrl : '';
    const fallbackSrc =
      !failedFallbacks[person.id] && person.fallbackAvatar ? person.fallbackAvatar : '';
    const src = primarySrc || fallbackSrc;

    if (src) {
      return (
        <img
          src={src}
          alt={language === 'bn' ? person.nameBn : person.nameEn}
          referrerPolicy="no-referrer"
          onError={() => {
            if (primarySrc) {
              setFailedPhotos((prev) => ({ ...prev, [person.id]: true }));
            } else {
              setFailedFallbacks((prev) => ({ ...prev, [person.id]: true }));
            }
          }}
          className={`${sizeClass} rounded-full object-cover object-top`}
        />
      );
    }

    return (
      <div
        className={`${sizeClass} rounded-full bg-gradient-to-br from-amber-500/30 via-orange-600/35 to-slate-900 flex items-center justify-center font-display font-bold text-amber-200 ${textSize}`}
      >
        {getInitials(person.nameEn || person.nameBn)}
      </div>
    );
  };

  return (
    <aside
      aria-label={language === 'bn' ? 'প্রতিষ্ঠানের বার্থডে উইশ প্যানেল' : 'Campus Birthday Wishes Panel'}
      className={`rounded-2xl border ${shellBorder} ${shellBg} overflow-hidden flex flex-col justify-between h-full`}
    >
      {/* Top Ceremonial Arch Stage */}
      <div
        className={`relative overflow-hidden bg-slate-950 ${
          compact ? 'min-h-[285px]' : 'min-h-[360px] lg:min-h-[390px]'
        } flex flex-col justify-between`}
      >
        {/* Bespoke Royal Velvet & Golden Marigold Arch Backdrop */}
        {!backdropFailed ? (
          <img
            src={BIRTHDAY_BACKDROP_ASSET}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-top opacity-90"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-amber-950/80 via-slate-950 to-slate-950"
          />
        )}

        {/* Measured Contrast Scrim for 7:1+ Legibility inside the Arch */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(2,6,23,0.45)_0%,rgba(2,6,23,0.82)_100%)]"
        />

        {/* Delicate Inner Gold Hairline Frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-xl border border-amber-300/20"
        />

        {/* Stage Top Header Row (Zero Pills — Clean Editorial Typography) */}
        <div className="relative z-10 px-5 pt-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Cake className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-200 tracking-wide truncate">
                {language === 'bn' ? 'জন্মদিনের শুভেচ্ছা প্যানেল' : 'Birthday Wish Pavilion'}
              </p>
              <p className="text-[11px] text-slate-300/90 truncate">
                {todayTotalCount > 0
                  ? language === 'bn'
                    ? `আজ ${toBnDigits(todayTotalCount)} জনের শুভ জন্মদিন`
                    : `${todayTotalCount} celebrating today`
                  : language === 'bn'
                  ? 'শিক্ষক · কর্মকর্তা · কর্মচারী · শিক্ষার্থী'
                  : 'Teachers · Officers · Staff · Students'}
              </p>
            </div>
          </div>

          {spotlightPool.length > 1 && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-mono tabular-nums text-[11px] text-amber-200/80 mr-1">
                {language === 'bn'
                  ? `${toBnDigits((activeIndex % spotlightPool.length) + 1)}/${toBnDigits(spotlightPool.length)}`
                  : `${(activeIndex % spotlightPool.length) + 1}/${spotlightPool.length}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setManualSelectionId(null);
                  setActiveIndex((prev) => (prev - 1 + spotlightPool.length) % spotlightPool.length);
                }}
                aria-label="Previous birthday wish"
                className="p-1 rounded-lg bg-white/10 hover:bg-amber-400/25 text-amber-100 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualSelectionId(null);
                  setActiveIndex((prev) => (prev + 1) % spotlightPool.length);
                }}
                aria-label="Next birthday wish"
                className="p-1 rounded-lg bg-white/10 hover:bg-amber-400/25 text-amber-100 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Centerpiece Celebrant Portrait & Ceremonial Wish */}
        {activeCelebrant ? (
          <div
            key={activeCelebrant.id}
            className="relative z-10 px-6 py-5 flex-1 flex flex-col items-center justify-center text-center transition-opacity duration-300"
          >
            {/* Gold-Framed Portrait Medallion */}
            <div className="relative mb-3.5">
              <div
                aria-hidden="true"
                className="absolute -inset-2 rounded-full bg-amber-400/20 blur-md"
              />
              <div
                className={`relative rounded-full p-1 bg-gradient-to-tr from-amber-500 via-yellow-200 to-amber-500 shadow-lg`}
              >
                <div className="rounded-full p-0.5 bg-slate-950">
                  {renderAvatar(
                    activeCelebrant,
                    compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28',
                    'text-2xl'
                  )}
                </div>
              </div>
            </div>

            {/* Clean Unboxed Status & Category Line */}
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-semibold">
              <span className={activeCelebrant.isToday ? 'text-amber-300' : 'text-orange-300'}>
                {formatBirthdayCountdown(activeCelebrant.daysUntil, language)}
              </span>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span className={BIRTHDAY_GROUP_META[activeCelebrant.group].accentText}>
                {language === 'bn'
                  ? BIRTHDAY_GROUP_META[activeCelebrant.group].labelBn
                  : BIRTHDAY_GROUP_META[activeCelebrant.group].labelEn}
              </span>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatBirthdayMonthDay(
                  activeCelebrant.birthMonth,
                  activeCelebrant.birthDay,
                  language
                )}
                {(() => {
                  const bnDt = formatBirthdayBanglaDate(activeCelebrant.nextBirthdayIso);
                  return bnDt && language === 'bn' ? ` (${bnDt})` : '';
                })()}
              </span>
            </div>

            {/* Ceremonial Greeting */}
            <p className="mt-2 font-display text-xs sm:text-sm font-semibold text-amber-300/95 tracking-wide flex items-center justify-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {activeCelebrant.isToday
                  ? language === 'bn'
                    ? 'শুভ জন্মদিন'
                    : 'Happy Birthday'
                  : language === 'bn'
                  ? 'আসন্ন জন্মদিনের আগাম শুভেচ্ছা'
                  : 'Warm Birthday Wishes Ahead'}
              </span>
            </p>

            {/* Celebrant Name & Role/Class */}
            <h4 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white leading-snug text-balance">
              {language === 'bn' ? activeCelebrant.nameBn : activeCelebrant.nameEn}
            </h4>
            {activeCelebrant.nameBn !== activeCelebrant.nameEn && (
              <p className="text-xs text-slate-300/85 font-medium mt-0.5">
                {language === 'bn' ? activeCelebrant.nameEn : activeCelebrant.nameBn}
              </p>
            )}
            <p className="mt-1 text-xs text-amber-100/85 font-medium">
              {language === 'bn' ? activeCelebrant.subtitleBn : activeCelebrant.subtitleEn}
              {activeCelebrant.sourceType === 'staff' && activeCelebrant.departmentOrClassEn
                ? ` · ${
                    language === 'bn'
                      ? activeCelebrant.departmentOrClassBn
                      : activeCelebrant.departmentOrClassEn
                  }`
                : ''}
            </p>

            {/* Decorative Gold Hairline Divider */}
            <div
              aria-hidden="true"
              className="my-3.5 flex items-center justify-center gap-2 w-full max-w-[200px]"
            >
              <span className="h-px flex-1 bg-gradient-to-r from-transparent to-amber-300/55" />
              <Gift className="w-3.5 h-3.5 text-amber-300/80" />
              <span className="h-px flex-1 bg-gradient-to-l from-transparent to-amber-300/55" />
            </div>

            {/* Poetic Institutional Wish Message */}
            <p className="text-xs sm:text-[13px] text-amber-50/90 leading-relaxed max-w-xs mx-auto line-clamp-3">
              “{language === 'bn' ? activeCelebrant.wishBn : activeCelebrant.wishEn}”
            </p>
            <p className="mt-2.5 text-[11px] font-semibold text-amber-300/90 tracking-wide">
              — {schoolName} {language === 'bn' ? 'পরিবার' : 'Family'}
            </p>
          </div>
        ) : (
          <div className="relative z-10 px-6 py-10 flex-1 flex flex-col items-center justify-center text-center space-y-2.5">
            <div className="w-12 h-12 rounded-full border border-amber-300/30 bg-amber-500/10 flex items-center justify-center text-amber-300">
              <CalendarHeart className="w-6 h-6" />
            </div>
            <h4 className="font-display text-lg font-bold text-white">
              {activeFilter === 'all'
                ? language === 'bn'
                  ? 'জন্মদিনের তথ্য এখনো যুক্ত হয়নি'
                  : 'No Birthdays Recorded Yet'
                : language === 'bn'
                ? `${BIRTHDAY_GROUP_META[activeFilter].pluralBn} ক্যাটাগরিতে জন্মতারিখ নেই`
                : `No Birthdays in ${BIRTHDAY_GROUP_META[activeFilter].pluralEn}`}
            </h4>
            <p className="text-xs text-slate-300/90 max-w-xs leading-relaxed">
              {language === 'bn'
                ? 'শিক্ষার্থী বা শিক্ষক-কর্মী প্রোফাইলে জন্মতারিখ যুক্ত করলে এখানে স্বয়ংক্রিয়ভাবে নান্দনিক জন্মদিনের শুভেচ্ছা প্রদর্শিত হবে।'
                : 'Add Date of Birth in Student or Teacher/Staff profiles to automatically showcase daily birthday wishes here.'}
            </p>
          </div>
        )}
      </div>

      {/* Interactive Category Filter Bar & Celebrant Roster */}
      <div className={`p-4 space-y-3 border-t ${dividerClass}`}>
        {/* Category Segmented Filter Tabs */}
        <div
          role="tablist"
          aria-label={language === 'bn' ? 'বার্থডে গ্রুপ ফিল্টার' : 'Birthday group filter'}
          className={`grid grid-cols-5 gap-1 p-1 rounded-xl ${
            isDark ? 'bg-slate-950/90 border border-white/10' : 'bg-slate-100 border border-slate-200/80'
          }`}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            const count = groupCounts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFilter(tab.id)}
                className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                  active
                    ? isDark
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                      : 'bg-white text-amber-800 shadow-xs border border-amber-200'
                    : `${subtleText} hover:text-amber-500`
                }`}
              >
                <span>{language === 'bn' ? tab.bn : tab.en}</span>
                {count > 0 && (
                  <span className="ml-1 font-mono tabular-nums opacity-75">
                    {language === 'bn' ? toBnDigits(count) : count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Clickable Today & Upcoming Birthday Queue */}
        {queueItems.length > 0 ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold px-1 pb-1">
              <span className={subtleText}>
                {language === 'bn' ? 'আজ ও আসন্ন জন্মদিন' : 'Today & Upcoming Birthdays'}
              </span>
              <span className={`font-mono tabular-nums ${subtleText}`}>
                {language === 'bn'
                  ? `মোট ${toBnDigits(filteredCelebrants.length)} জন`
                  : `${filteredCelebrants.length} tracked`}
              </span>
            </div>

            <div className={`divide-y ${dividerClass}`}>
              {queueItems.map((person) => {
                const isSelected = activeCelebrant?.id === person.id;
                const meta = BIRTHDAY_GROUP_META[person.group];
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => {
                      const idxInPool = spotlightPool.findIndex((p) => p.id === person.id);
                      if (idxInPool >= 0) {
                        setManualSelectionId(null);
                        setActiveIndex(idxInPool);
                      } else {
                        setManualSelectionId(person.id);
                      }
                    }}
                    className={`w-full py-2 px-2 rounded-lg flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? isDark
                          ? 'bg-amber-500/12'
                          : 'bg-amber-50'
                        : isDark
                        ? 'hover:bg-white/5'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`rounded-full p-0.5 shrink-0 ${
                        person.isToday
                          ? 'bg-gradient-to-tr from-amber-500 to-yellow-300'
                          : isDark
                          ? 'bg-slate-700'
                          : 'bg-slate-200'
                      }`}
                    >
                      {renderAvatar(person, 'w-9 h-9', 'text-xs')}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-bold truncate ${strongText}`}>
                        {language === 'bn' ? person.nameBn : person.nameEn}
                      </p>
                      <p className={`text-[11px] truncate ${subtleText}`}>
                        <span className={isDark ? meta.accentText : meta.accentLightText}>
                          {language === 'bn' ? meta.labelBn : meta.labelEn}
                        </span>
                        {' · '}
                        {language === 'bn' ? person.subtitleBn : person.subtitleEn}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono tabular-nums text-[11px] font-bold ${
                          person.isToday
                            ? 'text-amber-500 dark:text-amber-300'
                            : person.isTomorrow
                            ? 'text-orange-500 dark:text-orange-300'
                            : subtleText
                        }`}
                      >
                        {person.isToday
                          ? language === 'bn'
                            ? 'আজ!'
                            : 'Today!'
                          : formatBirthdayMonthDay(person.birthMonth, person.birthDay, language)}
                      </p>
                      <p className={`font-mono tabular-nums text-[10px] ${subtleText}`}>
                        {person.isToday
                          ? language === 'bn'
                            ? 'শুভ জন্মদিন'
                            : 'Live'
                          : formatBirthdayCountdown(person.daysUntil, language)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className={`text-center text-xs py-2 ${subtleText}`}>
            {language === 'bn'
              ? 'সব ক্যাটাগরির জন্মদিন দেখতে “সবাই” নির্বাচন করুন।'
              : 'Select “All” to view birthdays across all groups.'}
          </p>
        )}
      </div>
    </aside>
  );
};
