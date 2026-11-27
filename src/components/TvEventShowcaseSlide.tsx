import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import {
  EVENT_COLOR_TOKENS,
  getBanglaShortDate,
  getEventCategoryLabel,
  getEventDaysDiff,
  resolveEventBannerUrl,
  TvDisplayEvent,
} from '../lib/academicCalendar';
import { formatBDDate, toBnDigits } from '../lib/utils';
import { Language } from '../types';

interface TvEventShowcaseSlideProps {
  events: TvDisplayEvent[];
  language: Language;
  variant?: 'dark' | 'light';
  paused?: boolean;
  rotateSeconds?: number;
  compact?: boolean;
}

export const TvEventShowcaseSlide: React.FC<TvEventShowcaseSlideProps> = ({
  events,
  language,
  variant = 'dark',
  paused = false,
  rotateSeconds = 7,
  compact = false,
}) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (activeIdx >= events.length && events.length > 0) {
      setActiveIdx(0);
    }
  }, [events.length, activeIdx]);

  useEffect(() => {
    if (paused || events.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % events.length);
    }, Math.max(4, rotateSeconds) * 1000);
    return () => window.clearInterval(id);
  }, [paused, events.length, rotateSeconds]);

  const isDark = variant === 'dark';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-600';
  const strongText = isDark ? 'text-white' : 'text-slate-950';
  const dividerColor = isDark ? 'border-white/10' : 'border-slate-200';

  if (events.length === 0) {
    return (
      <div
        className={`rounded-2xl border ${dividerColor} ${
          isDark ? 'bg-slate-900/60' : 'bg-slate-50'
        } p-10 text-center space-y-3`}
      >
        <div className="w-12 h-12 mx-auto rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
          <CalendarDays className="w-6 h-6" />
        </div>
        <h4 className={`font-display text-xl font-bold ${strongText}`}>
          {language === 'bn'
            ? 'টিভি প্রদর্শনের জন্য কোনো ক্যালেন্ডার ইভেন্ট নির্ধারিত নেই'
            : 'No Calendar Events Queued for TV Broadcast'}
        </h4>
        <p className={`text-sm max-w-md mx-auto ${subtleText}`}>
          {language === 'bn'
            ? 'একাডেমিক ক্যালেন্ডার থেকে নতুন ইভেন্ট তৈরি করে "টিভি মোডে দেখান" চালু করলে এখানে ভিজুয়ালসহ স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
            : 'Add events in the Academic Calendar and enable "Show on TV Mode" to display them here with full visuals.'}
        </p>
      </div>
    );
  }

  const active = events[activeIdx % events.length];
  const theme = EVENT_COLOR_TOKENS[active.colorTheme] || EVENT_COLOR_TOKENS.orange;
  const bannerUrl = resolveEventBannerUrl(active);
  const imageOk = Boolean(bannerUrl && !failedImages[active.id]);
  const countdown = getEventDaysDiff(active.startDate, active.endDate);
  const banglaDate = getBanglaShortDate(active.startDate);
  const title =
    language === 'bn' ? active.titleBn || active.titleEn : active.titleEn || active.titleBn;
  const subtitle =
    language === 'bn'
      ? active.titleEn && active.titleEn !== active.titleBn
        ? active.titleEn
        : ''
      : active.titleBn && active.titleBn !== active.titleEn
      ? active.titleBn
      : '';
  const hasRange = Boolean(active.endDate && active.endDate > active.startDate);

  const dateRangeDisplay = hasRange
    ? `${formatBDDate(active.startDate, language)} — ${formatBDDate(active.endDate, language)}`
    : formatBDDate(active.startDate, language);

  const timeDisplay = active.allDay
    ? language === 'bn'
      ? 'সারা দিনব্যাপী'
      : 'All Day'
    : active.startTime
    ? `${active.startTime}${active.endTime ? ` – ${active.endTime}` : ''}`
    : language === 'bn'
    ? 'নির্ধারিত সময়সূচি'
    : 'Scheduled Time';

  return (
    <div className="space-y-4">
      {/* Cinematic Visual Stage */}
      <div
        className={`relative rounded-2xl overflow-hidden border ${dividerColor} ${
          compact ? 'min-h-[300px]' : 'min-h-[340px] lg:min-h-[390px]'
        } flex flex-col justify-between bg-slate-950`}
      >
        {/* Background High-Res Event Visual or Fallback Gradient Mesh */}
        {imageOk && bannerUrl ? (
          <img
            src={bannerUrl}
            alt={title}
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedImages((prev) => ({
                ...prev,
                [active.id]: true,
              }))
            }
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700"
          />
        ) : (
          <div
            aria-hidden="true"
            className={`absolute inset-0 bg-gradient-to-br ${theme.tvGradient}`}
          >
            <svg
              className="absolute right-6 top-6 w-48 h-48 text-white/5"
              viewBox="0 0 120 120"
              fill="none"
            >
              <rect x="12" y="20" width="96" height="86" rx="14" stroke="currentColor" strokeWidth="4" />
              <line x1="12" y1="44" x2="108" y2="44" stroke="currentColor" strokeWidth="4" />
              <line x1="36" y1="10" x2="36" y2="30" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
              <line x1="84" y1="10" x2="84" y2="30" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            </svg>
          </div>
        )}

        {/* Measured Contrast Scrim for 4.5:1+ WCAG AA Legibility over any photo luminance */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/30"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/35 to-transparent"
        />

        {/* Top Row: Category + Spotlight + Countdown Plate */}
        <div className="relative z-10 p-5 lg:p-7 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs lg:text-sm font-semibold text-white/90">
              <span className={theme.tvAccent}>{getEventCategoryLabel(active, language)}</span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="text-slate-200">{active.audience}</span>
              {active.isHoliday && (
                <>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="text-rose-300">
                    {language === 'bn' ? 'বিদ্যালয় ছুটি' : 'School Holiday'}
                  </span>
                </>
              )}
              {active.tvSpotlight && (
                <>
                  <span aria-hidden="true" className="text-white/40">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'স্পটলাইট' : 'Spotlight'}
                  </span>
                </>
              )}
            </div>
            {banglaDate.dayBn && (
              <p className="text-xs text-slate-300/90 font-medium">
                {language === 'bn'
                  ? `বাংলা তারিখ: ${banglaDate.dayBn} ${banglaDate.monthBn} ${banglaDate.yearBn} বঙ্গাব্দ`
                  : `Bangla Date: ${banglaDate.dayBn} ${banglaDate.monthBn} ${banglaDate.yearBn}`}
              </p>
            )}
          </div>

          {/* Crisp Broadcast Countdown Box */}
          <div className="rounded-xl bg-slate-950/80 backdrop-blur-md border border-white/15 px-4 py-2.5 text-right shrink-0">
            <p className="text-[11px] font-medium text-slate-300">
              {countdown.status === 'live'
                ? language === 'bn'
                  ? 'সরাসরি চলছে'
                  : 'LIVE TODAY'
                : countdown.status === 'upcoming'
                ? language === 'bn'
                  ? 'আসন্ন ইভেন্ট'
                  : 'COUNTDOWN'
                : language === 'bn'
                ? 'সম্পন্ন ইভেন্ট'
                : 'RECENT EVENT'}
            </p>
            <p
              className={`font-mono tabular-nums text-lg lg:text-2xl font-bold leading-tight mt-0.5 ${
                countdown.status === 'live'
                  ? 'text-emerald-400'
                  : countdown.status === 'upcoming'
                  ? 'text-orange-400'
                  : 'text-slate-300'
              }`}
            >
              {language === 'bn' ? countdown.labelBn : countdown.labelEn}
            </p>
          </div>
        </div>

        {/* Bottom Row: Headline, Description & Event Logistics */}
        <div className="relative z-10 p-5 lg:p-7 pt-12 space-y-4">
          <div className="max-w-3xl space-y-1.5">
            <h4 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight text-balance">
              {title}
            </h4>
            {subtitle && (
              <p className="text-sm lg:text-base font-medium text-slate-300">{subtitle}</p>
            )}
            {active.description && (
              <p className="text-sm lg:text-base text-slate-200/95 leading-relaxed line-clamp-2 pt-1">
                {active.description}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-4 text-xs lg:text-sm text-slate-200">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-white">
                <CalendarDays className="w-4 h-4 text-orange-400 shrink-0" />
                {dateRangeDisplay}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Clock className="w-4 h-4 text-orange-400 shrink-0" />
                {timeDisplay}
              </span>
              {active.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-orange-400 shrink-0" />
                  <span className="truncate max-w-[260px]">{active.location}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-orange-400 shrink-0" />
                {active.audience}
              </span>
            </div>

            {events.length > 1 && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono tabular-nums text-xs text-slate-300 mr-1">
                  {language === 'bn'
                    ? `${toBnDigits((activeIdx % events.length) + 1)} / ${toBnDigits(events.length)}`
                    : `${(activeIdx % events.length) + 1} / ${events.length}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setActiveIdx((prev) => (prev - 1 + events.length) % events.length)
                  }
                  aria-label="Previous calendar event"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIdx((prev) => (prev + 1) % events.length)}
                  aria-label="Next calendar event"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Upcoming Visual Strip (clickable preview queue of up to 4 events) */}
      {events.length > 1 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {events.slice(0, 4).map((ev, idx) => {
            const isSelected = idx === activeIdx % events.length;
            const thumb = resolveEventBannerUrl(ev);
            const evTheme = EVENT_COLOR_TOKENS[ev.colorTheme] || EVENT_COLOR_TOKENS.orange;
            const evCount = getEventDaysDiff(ev.startDate, ev.endDate);
            const evTitle =
              language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-orange-500 ring-1 ring-orange-500/60'
                    : isDark
                    ? 'border-white/10 hover:border-white/25 bg-slate-900/70'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="relative h-16 w-full overflow-hidden bg-slate-900">
                  {thumb && !failedImages[ev.id] ? (
                    <img
                      src={thumb}
                      alt={evTitle}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({
                          ...prev,
                          [ev.id]: true,
                        }))
                      }
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className={`w-full h-full bg-gradient-to-br ${evTheme.tvGradient}`} />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                  <span className="absolute bottom-1.5 left-2 right-2 text-[10px] font-mono tabular-nums font-semibold text-orange-300 truncate">
                    {formatBDDate(ev.startDate, language)} ·{' '}
                    {language === 'bn' ? evCount.labelBn : evCount.labelEn}
                  </span>
                </div>
                <div className={`p-2.5 ${isDark ? 'bg-slate-900/90' : 'bg-white'}`}>
                  <p className={`text-xs font-bold truncate ${strongText}`}>{evTitle}</p>
                  <p className={`text-[11px] truncate mt-0.5 ${subtleText}`}>
                    {getEventCategoryLabel(ev, language)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface TvNextEventMiniCardProps {
  event: TvDisplayEvent | null;
  language: Language;
  variant?: 'dark' | 'light';
  onOpenSlide?: () => void;
}

export const TvNextEventMiniCard: React.FC<TvNextEventMiniCardProps> = ({
  event,
  language,
  variant = 'dark',
  onOpenSlide,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (!event) return null;

  const isDark = variant === 'dark';
  const banner = resolveEventBannerUrl(event);
  const theme = EVENT_COLOR_TOKENS[event.colorTheme] || EVENT_COLOR_TOKENS.orange;
  const countdown = getEventDaysDiff(event.startDate, event.endDate);
  const title =
    language === 'bn' ? event.titleBn || event.titleEn : event.titleEn || event.titleBn;

  return (
    <div
      onClick={onOpenSlide}
      role={onOpenSlide ? 'button' : undefined}
      tabIndex={onOpenSlide ? 0 : undefined}
      onKeyDown={
        onOpenSlide
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenSlide();
              }
            }
          : undefined
      }
      className={`rounded-2xl border overflow-hidden ${
        isDark ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200 bg-white'
      } ${onOpenSlide ? 'cursor-pointer hover:border-orange-500/60 transition-colors' : ''}`}
    >
      <div className="relative h-28 w-full bg-slate-950 overflow-hidden">
        {banner && !imgFailed ? (
          <img
            src={banner}
            alt={title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${theme.tvGradient}`} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
        <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 text-orange-300">
            <Tv className="w-3.5 h-3.5" />
            {language === 'bn' ? 'আসন্ন ক্যালেন্ডার ইভেন্ট' : 'Next Calendar Event'}
          </span>
          <span className="font-mono tabular-nums text-white bg-slate-950/70 px-2 py-0.5 rounded-md">
            {language === 'bn' ? countdown.labelBn : countdown.labelEn}
          </span>
        </div>
        <div className="absolute bottom-2.5 left-3 right-3">
          <p className="text-sm font-bold text-white truncate">{title}</p>
          <p className="text-[11px] text-slate-300 font-mono tabular-nums truncate">
            {formatBDDate(event.startDate, language)}
            {event.location ? ` · ${event.location}` : ''}
          </p>
        </div>
      </div>
    </div>
  );
};
