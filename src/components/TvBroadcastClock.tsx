import React, { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { Language } from '../types';

type ClockStyleMode = 'hybrid' | 'flip' | 'minimal';

interface TvBroadcastClockProps {
  now: Date;
  language: Language;
  variant?: 'dark' | 'light';
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toLocaleDigits(input: string, language: Language): string {
  if (language !== 'bn') return input;
  return input.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const BANGLA_MONTHS = [
  { bn: 'বৈশাখ', en: 'Boishakh', days: 31 },
  { bn: 'জ্যৈষ্ঠ', en: 'Joishtho', days: 31 },
  { bn: 'আষাঢ়', en: 'Asharh', days: 31 },
  { bn: 'শ্রাবণ', en: 'Srabon', days: 31 },
  { bn: 'ভাদ্র', en: 'Bhadro', days: 31 },
  { bn: 'আশ্বিন', en: 'Ashwin', days: 31 },
  { bn: 'কার্তিক', en: 'Kartik', days: 30 },
  { bn: 'অগ্রহায়ণ', en: 'Agrahayan', days: 30 },
  { bn: 'পৌষ', en: 'Poush', days: 30 },
  { bn: 'মাঘ', en: 'Magh', days: 30 },
  { bn: 'ফাল্গুন', en: 'Falgun', days: 29 },
  { bn: 'চৈত্র', en: 'Chaitra', days: 30 },
];

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Computes the official Revised Bangladesh Bangla Academy Calendar date (Pohela Boishakh = April 14).
 */
function getBanglaCalendarDate(date: Date, language: Language): string {
  const gYear = date.getFullYear();
  const gMonth = date.getMonth(); // 0-indexed
  const gDay = date.getDate();

  const isBeforePohelaBoishakh = gMonth < 3 || (gMonth === 3 && gDay < 14);
  const startGregorianYear = isBeforePohelaBoishakh ? gYear - 1 : gYear;
  const banglaYear = startGregorianYear - 593;

  const pohelaBoishakhUtc = Date.UTC(startGregorianYear, 3, 14);
  const currentUtc = Date.UTC(gYear, gMonth, gDay);
  let dayOffset = Math.max(0, Math.floor((currentUtc - pohelaBoishakhUtc) / 86400000));

  // Falgun falls in Feb/Mar of (startGregorianYear + 1)
  const falgunHas30 = isGregorianLeapYear(startGregorianYear + 1);

  let monthIdx = 0;
  for (let i = 0; i < BANGLA_MONTHS.length; i++) {
    const monthDays = i === 10 && falgunHas30 ? 30 : BANGLA_MONTHS[i].days;
    if (dayOffset < monthDays) {
      monthIdx = i;
      break;
    }
    dayOffset -= monthDays;
    monthIdx = i;
  }

  const banglaDay = dayOffset + 1;
  const monthLabel = BANGLA_MONTHS[monthIdx][language];

  if (language === 'bn') {
    return `${toLocaleDigits(String(banglaDay), 'bn')} ${monthLabel} ${toLocaleDigits(String(banglaYear), 'bn')} বঙ্গাব্দ`;
  }
  return `${banglaDay} ${monthLabel} ${banglaYear} BS`;
}

function getDayPhaseLabel(hour24: number, language: Language): string {
  if (language === 'bn') {
    if (hour24 >= 4 && hour24 < 6) return 'ভোর';
    if (hour24 >= 6 && hour24 < 12) return 'সকাল';
    if (hour24 >= 12 && hour24 < 15) return 'দুপুর';
    if (hour24 >= 15 && hour24 < 18) return 'বিকাল';
    if (hour24 >= 18 && hour24 < 20) return 'সন্ধ্যা';
    return 'রাত';
  }
  return hour24 >= 12 ? 'PM' : 'AM';
}

const CLOCK_STYLE_STORAGE_KEY = 'ss360_tv_clock_style_v1';

export const TvBroadcastClock: React.FC<TvBroadcastClockProps> = ({
  now,
  language,
  variant = 'dark',
}) => {
  const [styleMode, setStyleMode] = useState<ClockStyleMode>(() => {
    try {
      const saved = localStorage.getItem(CLOCK_STYLE_STORAGE_KEY);
      if (saved === 'hybrid' || saved === 'flip' || saved === 'minimal') return saved;
    } catch {
      // ignore storage errors
    }
    return 'hybrid';
  });

  const cycleStyle = () => {
    setStyleMode((prev) => {
      const next: ClockStyleMode =
        prev === 'hybrid' ? 'flip' : prev === 'flip' ? 'minimal' : 'hybrid';
      try {
        localStorage.setItem(CLOCK_STYLE_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const hours24 = now.getHours();
  const hours12 = hours24 % 12 || 12;
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();

  const hourStr = toLocaleDigits(pad2(hours12), language);
  const minuteStr = toLocaleDigits(pad2(minutes), language);
  const secondStr = toLocaleDigits(pad2(seconds), language);
  const meridiem = hours24 >= 12 ? 'PM' : 'AM';
  const dayPhase = getDayPhaseLabel(hours24, language);

  // Analog hand angles
  const secondDeg = seconds * 6;
  const minuteDeg = minutes * 6 + seconds * 0.1;
  const hourDeg = (hours24 % 12) * 30 + minutes * 0.5;

  // Outer second-sweep arc math (radius 44 -> circumference 276.46)
  const arcCircumference = 2 * Math.PI * 44;
  const arcOffset = arcCircumference * (1 - seconds / 60);

  const dateKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${language}`;
  const { gregorianDate, banglaDate } = useMemo(() => {
    const greg = now.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const bangla = getBanglaCalendarDate(now, language);
    return { gregorianDate: greg, banglaDate: bangla };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey]);

  const isDark = variant === 'dark';

  const containerClass = isDark
    ? 'bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-stone-950/95 border-white/12 shadow-[0_12px_36px_-14px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : 'bg-gradient-to-br from-white via-orange-50/40 to-amber-50/30 border-slate-200/90 shadow-[0_10px_28px_-12px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.95)]';

  const plateClass = isDark
    ? 'bg-gradient-to-b from-slate-800/95 via-slate-900 to-slate-950 border-white/10 text-white shadow-[0_6px_14px_-6px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)]'
    : 'bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border-slate-700/70 text-white shadow-[0_6px_14px_-6px_rgba(15,23,42,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]';

  const subtleText = isDark ? 'text-slate-400' : 'text-slate-600';
  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const dividerBorder = isDark ? 'border-white/10' : 'border-slate-200';
  const accentText = isDark ? 'text-orange-400' : 'text-orange-600';

  const styleTooltip =
    language === 'bn'
      ? styleMode === 'hybrid'
        ? 'ঘড়ির স্টাইল বদলান (বর্তমানে: এনালগ + ডিজিটাল)'
        : styleMode === 'flip'
        ? 'ঘড়ির স্টাইল বদলান (বর্তমানে: স্প্লিট-ফ্ল্যাপ ডিজিটাল)'
        : 'ঘড়ির স্টাইল বদলান (বর্তমানে: ক্লাসিক মিনিমাল)'
      : `Switch clock style (${styleMode})`;

  return (
    <div
      className={`relative rounded-2xl border px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center gap-3.5 lg:gap-4 transition-colors ${containerClass}`}
    >
      {/* Precision Horological Analog Dial (shown in Hybrid mode) */}
      {styleMode === 'hybrid' && (
        <div className="relative w-14 h-14 lg:w-[68px] lg:h-[68px] shrink-0">
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
            aria-hidden="true"
          >
            {/* Outer Bezel */}
            <circle
              cx="50"
              cy="50"
              r="47.5"
              fill={isDark ? '#0b1120' : '#0f172a'}
              stroke={isDark ? 'rgba(255,255,255,0.14)' : 'rgba(148,163,184,0.45)'}
              strokeWidth="1.5"
            />
            {/* Subtle Inner Track */}
            <circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="2.4"
            />
            {/* Live Second Sweep Progress Arc */}
            <circle
              cx="50"
              cy="50"
              r="44"
              fill="none"
              stroke="#f97316"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray={arcCircumference}
              strokeDashoffset={arcOffset}
              transform="rotate(-90 50 50)"
              style={{ transition: 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />

            {/* 12 Precision Hour Baton Indices */}
            {Array.from({ length: 12 }).map((_, i) => {
              const isQuarter = i % 3 === 0;
              return (
                <line
                  key={i}
                  x1="50"
                  y1={isQuarter ? 10 : 12}
                  x2="50"
                  y2={isQuarter ? 18 : 16.5}
                  stroke={isQuarter ? '#fb923c' : 'rgba(226,232,240,0.55)'}
                  strokeWidth={isQuarter ? 2.4 : 1.3}
                  strokeLinecap="round"
                  transform={`rotate(${i * 30} 50 50)`}
                />
              );
            })}

            {/* Hour Hand */}
            <line
              x1="50"
              y1="54"
              x2="50"
              y2="27"
              stroke="#f8fafc"
              strokeWidth="3.4"
              strokeLinecap="round"
              transform={`rotate(${hourDeg} 50 50)`}
            />

            {/* Minute Hand */}
            <line
              x1="50"
              y1="56"
              x2="50"
              y2="18.5"
              stroke="#e2e8f0"
              strokeWidth="2.3"
              strokeLinecap="round"
              transform={`rotate(${minuteDeg} 50 50)`}
            />

            {/* Counterweighted Broadcast Second Hand */}
            <g transform={`rotate(${secondDeg} 50 50)`}>
              <line
                x1="50"
                y1="61"
                x2="50"
                y2="15"
                stroke="#f97316"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <circle cx="50" cy="61" r="2" fill="#f97316" />
            </g>

            {/* Center Pinion Cap */}
            <circle cx="50" cy="50" r="3.4" fill="#fb923c" />
            <circle cx="50" cy="50" r="1.4" fill="#0f172a" />
          </svg>
        </div>
      )}

      {/* Digital Time Display */}
      {styleMode === 'minimal' ? (
        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-mono tabular-nums text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight ${primaryText}`}
          >
            {hourStr}
            <span
              className={`mx-0.5 transition-opacity duration-200 ${
                seconds % 2 === 0 ? 'opacity-100' : 'opacity-35'
              } ${accentText}`}
            >
              :
            </span>
            {minuteStr}
          </span>
          <span className={`font-mono tabular-nums text-sm lg:text-lg font-bold ${accentText}`}>
            {secondStr}
          </span>
          <span className={`text-[11px] lg:text-xs font-semibold ml-0.5 ${subtleText}`}>
            {language === 'bn' ? dayPhase : meridiem}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          {/* Hour Split-Flap Plate */}
          <div
            className={`relative rounded-xl border px-2.5 py-1.5 lg:px-3 lg:py-2 min-w-[46px] lg:min-w-[58px] text-center overflow-hidden ${plateClass}`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/55"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/[0.04]"
            />
            <span className="relative font-mono tabular-nums text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-none">
              {hourStr}
            </span>
          </div>

          {/* Rhythmic Colon */}
          <div
            aria-hidden="true"
            className={`flex flex-col gap-1.5 px-0.5 transition-opacity duration-200 ${
              seconds % 2 === 0 ? 'opacity-100' : 'opacity-30'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
          </div>

          {/* Minute Split-Flap Plate */}
          <div
            className={`relative rounded-xl border px-2.5 py-1.5 lg:px-3 lg:py-2 min-w-[46px] lg:min-w-[58px] text-center overflow-hidden ${plateClass}`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/55"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/[0.04]"
            />
            <span className="relative font-mono tabular-nums text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-none">
              {minuteStr}
            </span>
          </div>

          {/* Stacked Seconds + Meridiem / Bangla Day Phase */}
          <div className="flex flex-col justify-between pl-1 min-w-[38px] lg:min-w-[44px]">
            <span className={`font-mono tabular-nums text-sm lg:text-lg font-extrabold leading-none ${accentText}`}>
              {secondStr}
            </span>
            <span className={`mt-1 text-[10px] lg:text-[11px] font-bold leading-none whitespace-nowrap ${subtleText}`}>
              {language === 'bn' ? `${dayPhase} · ${meridiem}` : meridiem}
            </span>
          </div>
        </div>
      )}

      {/* Editorial Dual Calendar Block (Gregorian + Official Bangla Calendar বঙ্গাব্দ) */}
      <div className={`hidden sm:flex flex-col justify-center pl-3.5 border-l ${dividerBorder} min-w-0`}>
        <div className={`text-xs lg:text-sm font-semibold leading-snug whitespace-nowrap ${primaryText}`}>
          {gregorianDate}
        </div>
        <div className={`mt-0.5 text-[11px] lg:text-xs font-medium whitespace-nowrap flex items-center gap-1.5 ${accentText}`}>
          <span>{banglaDate}</span>
          <span aria-hidden="true" className={subtleText}>·</span>
          <span className={`font-mono text-[10px] ${subtleText}`}>BST</span>
        </div>
      </div>

      {/* Interactive Style Cycle Button */}
      <button
        type="button"
        onClick={cycleStyle}
        title={styleTooltip}
        aria-label={styleTooltip}
        className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
          isDark
            ? 'border-white/10 text-slate-400 hover:text-orange-400 hover:bg-white/5'
            : 'border-slate-200 text-slate-500 hover:text-orange-600 hover:bg-slate-100'
        }`}
      >
        <Clock className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
