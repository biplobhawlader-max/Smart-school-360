import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Pause,
  Play,
} from 'lucide-react';
import { ASSETS } from '../lib/seedData';
import { Language, PublicPortalEvent } from '../types';

export interface HeroSlideItem {
  id: string;
  src: string;
  captionBn: string;
  captionEn: string;
}

type TransitionVariant =
  | 'hero-anim-slide-left'
  | 'hero-anim-slide-right'
  | 'hero-anim-zoom-in'
  | 'hero-anim-zoom-out'
  | 'hero-anim-curtain-right'
  | 'hero-anim-curtain-up'
  | 'hero-anim-iris'
  | 'hero-anim-diagonal'
  | 'hero-anim-blur-rise'
  | 'hero-anim-tilt-depth';

const TRANSITION_POOL: TransitionVariant[] = [
  'hero-anim-slide-left',
  'hero-anim-slide-right',
  'hero-anim-zoom-in',
  'hero-anim-zoom-out',
  'hero-anim-curtain-right',
  'hero-anim-curtain-up',
  'hero-anim-iris',
  'hero-anim-diagonal',
  'hero-anim-blur-rise',
  'hero-anim-tilt-depth',
];

function pickRandomTransition(previous?: TransitionVariant): TransitionVariant {
  const candidates = previous
    ? TRANSITION_POOL.filter((item) => item !== previous)
    : TRANSITION_POOL;
  return candidates[Math.floor(Math.random() * candidates.length)] || 'hero-anim-zoom-out';
}

interface PublicHeroSliderProps {
  schoolDisplayName: string;
  schoolNameEn: string;
  eiinLabel: string;
  academicYear: string;
  admissionOpen?: boolean;
  language: Language;
  publicEvents?: PublicPortalEvent[];
  onOpenTvMode: () => void;
}

const SLIDE_INTERVAL_MS = 5200;

export const PublicHeroSlider: React.FC<PublicHeroSliderProps> = ({
  schoolDisplayName,
  schoolNameEn,
  eiinLabel,
  academicYear,
  admissionOpen = true,
  language,
  publicEvents = [],
  onOpenTvMode,
}) => {
  const slides = useMemo<HeroSlideItem[]>(() => {
    const base: HeroSlideItem[] = [...ASSETS.campusHeroSlides];
    const seen = new Set(base.map((s) => s.src));

    // Automatically append any custom uploaded visual event banners from the Academic Calendar
    publicEvents.forEach((ev) => {
      const url = ev.bannerImageUrl?.trim();
      if (url && !seen.has(url) && base.length < 8) {
        seen.add(url);
        base.push({
          id: `event_${ev.id}`,
          src: url,
          captionBn: ev.titleBn || ev.titleEn || 'ক্যাম্পাস ইভেন্ট',
          captionEn: ev.titleEn || ev.titleBn || 'Campus Event',
        });
      }
    });

    return base;
  }, [publicEvents]);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [transitionClass, setTransitionClass] = useState<TransitionVariant>(() =>
    pickRandomTransition()
  );
  const [transitionEpoch, setTransitionEpoch] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});

  // Clamp index if slide count changes
  useEffect(() => {
    if (currentIdx >= slides.length) {
      setCurrentIdx(0);
      setPrevIdx(null);
    }
  }, [slides.length, currentIdx]);

  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (slides.length <= 1) return;
      const normalized = ((nextIndex % slides.length) + slides.length) % slides.length;
      if (normalized === currentIdx) return;

      setPrevIdx(currentIdx);
      setCurrentIdx(normalized);
      setTransitionClass((last) => pickRandomTransition(last));
      setTransitionEpoch((n) => n + 1);
    },
    [currentIdx, slides.length]
  );

  const handleNext = useCallback(() => {
    goToSlide(currentIdx + 1);
  }, [currentIdx, goToSlide]);

  const handlePrev = useCallback(() => {
    goToSlide(currentIdx - 1);
  }, [currentIdx, goToSlide]);

  // Preload upcoming slide for zero-flicker transitions
  useEffect(() => {
    if (slides.length <= 1) return;
    const nextSlide = slides[(currentIdx + 1) % slides.length];
    if (!nextSlide?.src) return;
    const img = new Image();
    img.src = nextSlide.src;
  }, [currentIdx, slides]);

  // Auto-advance timer (pauses cleanly when hovered or manually paused)
  const isPlaying = !paused && !hovered && slides.length > 1;
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setPrevIdx((_) => currentIdx);
      setCurrentIdx((idx) => (idx + 1) % slides.length);
      setTransitionClass((last) => pickRandomTransition(last));
      setTransitionEpoch((n) => n + 1);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentIdx, slides.length]);

  const activeSlide = slides[currentIdx] || slides[0];
  const previousSlide = prevIdx !== null ? slides[prevIdx] : null;

  const markFailed = (src: string) => {
    setFailedSrcs((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  };

  const renderFallback = (caption?: string) => (
    <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-orange-950 flex flex-col items-center justify-center p-8 text-center">
      <Building2 className="w-14 h-14 text-orange-400 mb-3" />
      <p className="font-display text-xl font-bold text-white">{schoolDisplayName}</p>
      <p className="text-xs text-slate-300 mt-1">{caption || eiinLabel}</p>
    </div>
  );

  const activeCaption = activeSlide
    ? language === 'bn'
      ? activeSlide.captionBn
      : activeSlide.captionEn
    : '';

  return (
    <div
      className="relative w-full min-h-[320px] lg:min-h-[430px] rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 select-none group"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-roledescription="carousel"
      aria-label={language === 'bn' ? 'ক্যাম্পাস ফটো স্লাইডার' : 'Campus photo slider'}
    >
      {/* Underlying previous slide so cross-transitions never flash empty */}
      {previousSlide && (
        <div className="absolute inset-0 z-0" aria-hidden="true">
          {!failedSrcs[previousSlide.src] ? (
            <img
              src={previousSlide.src}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => markFailed(previousSlide.src)}
              className="w-full h-full object-cover"
            />
          ) : (
            renderFallback()
          )}
        </div>
      )}

      {/* Active slide with randomized transition animation + subtle ambient Ken Burns drift */}
      {activeSlide && (
        <div
          key={`${activeSlide.id}_${transitionEpoch}`}
          className={`absolute inset-0 z-10 will-change-transform ${
            transitionEpoch > 0 ? transitionClass : ''
          }`}
        >
          {!failedSrcs[activeSlide.src] ? (
            <img
              src={activeSlide.src}
              alt={`${schoolNameEn} — ${activeSlide.captionEn}`}
              referrerPolicy="no-referrer"
              onError={() => markFailed(activeSlide.src)}
              className={`w-full h-full object-cover ${
                isPlaying ? 'hero-ken-burns' : ''
              }`}
            />
          ) : (
            renderFallback(activeCaption)
          )}
        </div>
      )}

      {/* Top Subtle Scrim & Minimal Slider Controls */}
      <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-3 p-4 sm:p-5 bg-gradient-to-b from-slate-950/60 via-slate-950/20 to-transparent">
        <div className="text-xs font-medium text-white/90 truncate drop-shadow-xs">
          <span className="font-mono tabular-nums text-orange-300">
            {String(currentIdx + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
          </span>
          {activeCaption && (
            <>
              <span aria-hidden="true" className="mx-2 text-white/50">
                ·
              </span>
              <span>{activeCaption}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handlePrev}
            aria-label={language === 'bn' ? 'পূর্ববর্তী ছবি' : 'Previous slide'}
            className="w-8 h-8 rounded-lg bg-slate-950/45 hover:bg-slate-950/70 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={
              paused
                ? language === 'bn'
                  ? 'স্লাইডার চালু করুন'
                  : 'Play slideshow'
                : language === 'bn'
                ? 'স্লাইডার বিরতি দিন'
                : 'Pause slideshow'
            }
            className="w-8 h-8 rounded-lg bg-slate-950/45 hover:bg-slate-950/70 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label={language === 'bn' ? 'পরবর্তী ছবি' : 'Next slide'}
            className="w-8 h-8 rounded-lg bg-slate-950/45 hover:bg-slate-950/70 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Measured Contrast Scrim + Institutional Title + TV Mode CTA + Progress Indicators */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent pt-20 pb-5 px-6 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-orange-300">
              {admissionOpen
                ? language === 'bn'
                  ? `ভর্তি চলছে · শিক্ষাবর্ষ ${academicYear}`
                  : `Admissions Open · Session ${academicYear}`
                : language === 'bn'
                ? `শিক্ষাবর্ষ ${academicYear}`
                : `Academic Session ${academicYear}`}
            </p>
            <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white truncate">
              {schoolDisplayName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenTvMode}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/20 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Monitor className="w-3.5 h-3.5" />
            {language === 'bn' ? 'রিসেপশন টিভি মোড' : 'Reception TV Mode'}
          </button>
        </div>

        {/* Interactive Segmented Slide Progress Track */}
        <div
          className="mt-4 flex items-center gap-1.5"
          role="tablist"
          aria-label={language === 'bn' ? 'স্লাইড সূচক' : 'Slide indicators'}
        >
          {slides.map((slide, idx) => {
            const isActive = idx === currentIdx;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={language === 'bn' ? slide.captionBn : slide.captionEn}
                onClick={() => goToSlide(idx)}
                className="relative h-1.5 flex-1 rounded-full bg-white/25 hover:bg-white/40 overflow-hidden transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
              >
                {isActive && (
                  <span
                    key={`bar_${transitionEpoch}_${isPlaying ? 'run' : 'stop'}`}
                    style={{
                      animationDuration: `${SLIDE_INTERVAL_MS}ms`,
                      animationPlayState: isPlaying ? 'running' : 'paused',
                    }}
                    className={`block h-full w-full rounded-full bg-orange-400 ${
                      isPlaying ? 'hero-progress-bar' : ''
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
