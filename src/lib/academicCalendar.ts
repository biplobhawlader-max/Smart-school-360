import {
  AcademicEvent,
  AcademicEventCategory,
  AcademicEventColor,
  AcademicEventVisualPreset,
  Language,
  PublicPortalEvent,
} from '../types';
import { ASSETS } from './seedData';
import { getTodayISO, toBnDigits } from './utils';

export const CALENDAR_VISUAL_ASSETS = {
  sports: '/src/assets/images/calendar_sports_day_1795630904480.jpg',
  cultural: '/src/assets/images/calendar_cultural_fest_1795630914295.jpg',
  science: '/src/assets/images/calendar_science_fair_1795630927563.jpg',
  academic: '/src/assets/images/calendar_exam_academic_1795630904145.jpg',
  campus: ASSETS.campusHero,
} as const;

export const VISUAL_PRESET_META: Array<{
  id: AcademicEventVisualPreset;
  labelBn: string;
  labelEn: string;
  image?: string;
}> = [
  { id: 'auto', labelBn: 'অটো (ক্যাটাগরি অনুযায়ী)', labelEn: 'Auto (By Category)' },
  {
    id: 'sports',
    labelBn: 'বার্ষিক ক্রীড়া ও মাঠ',
    labelEn: 'Sports & Athletics',
    image: CALENDAR_VISUAL_ASSETS.sports,
  },
  {
    id: 'cultural',
    labelBn: 'সাংস্কৃতিক ও উৎসব',
    labelEn: 'Cultural Festival',
    image: CALENDAR_VISUAL_ASSETS.cultural,
  },
  {
    id: 'science',
    labelBn: 'বিজ্ঞান ও প্রযুক্তি মেলা',
    labelEn: 'Science & STEM Fair',
    image: CALENDAR_VISUAL_ASSETS.science,
  },
  {
    id: 'academic',
    labelBn: 'পরীক্ষা ও একাডেমিক হল',
    labelEn: 'Exam & Study Hall',
    image: CALENDAR_VISUAL_ASSETS.academic,
  },
  {
    id: 'campus',
    labelBn: 'বিদ্যালয় ক্যাম্পাস',
    labelEn: 'School Campus',
    image: CALENDAR_VISUAL_ASSETS.campus,
  },
  { id: 'none', labelBn: 'শুধু গ্রেডিয়েন্ট ব্যাকড্রপ', labelEn: 'Clean Gradient Only' },
];

export const EVENT_CATEGORY_META: Record<
  AcademicEventCategory,
  {
    labelBn: string;
    labelEn: string;
    defaultColor: AcademicEventColor;
    defaultVisual: AcademicEventVisualPreset;
  }
> = {
  Holiday: {
    labelBn: 'সরকারি / বিদ্যালয় ছুটি',
    labelEn: 'Holiday',
    defaultColor: 'rose',
    defaultVisual: 'campus',
  },
  Exam: {
    labelBn: 'পরীক্ষা ও মূল্যায়ন',
    labelEn: 'Examination',
    defaultColor: 'blue',
    defaultVisual: 'academic',
  },
  Academic: {
    labelBn: 'একাডেমিক ও বিজ্ঞান',
    labelEn: 'Academic & STEM',
    defaultColor: 'teal',
    defaultVisual: 'science',
  },
  Cultural: {
    labelBn: 'সাংস্কৃতিক ও উৎসব',
    labelEn: 'Cultural Festival',
    defaultColor: 'orange',
    defaultVisual: 'cultural',
  },
  Sports: {
    labelBn: 'ক্রীড়া ও প্রতিযোগিতা',
    labelEn: 'Sports & Athletics',
    defaultColor: 'emerald',
    defaultVisual: 'sports',
  },
  Meeting: {
    labelBn: 'অভিভাবক ও শিক্ষক সভা',
    labelEn: 'PTA / Meeting',
    defaultColor: 'violet',
    defaultVisual: 'campus',
  },
  National: {
    labelBn: 'জাতীয় দিবস',
    labelEn: 'National Day',
    defaultColor: 'amber',
    defaultVisual: 'cultural',
  },
  Custom: {
    labelBn: 'কাস্টম ইভেন্ট',
    labelEn: 'Custom Event',
    defaultColor: 'slate',
    defaultVisual: 'campus',
  },
};

export const EVENT_COLOR_TOKENS: Record<
  AcademicEventColor,
  {
    labelBn: string;
    labelEn: string;
    swatch: string;
    cellBg: string;
    cellText: string;
    accentText: string;
    tvGradient: string;
    tvAccent: string;
    ring: string;
  }
> = {
  orange: {
    labelBn: 'কমলা (Sunset)',
    labelEn: 'Sunset Orange',
    swatch: 'bg-orange-500',
    cellBg: 'bg-orange-500/15 dark:bg-orange-500/25',
    cellText: 'text-orange-800 dark:text-orange-200',
    accentText: 'text-orange-600 dark:text-orange-400',
    tvGradient: 'from-orange-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-orange-400',
    ring: 'ring-orange-500',
  },
  emerald: {
    labelBn: 'সবুজ (Emerald)',
    labelEn: 'Emerald Green',
    swatch: 'bg-emerald-500',
    cellBg: 'bg-emerald-500/15 dark:bg-emerald-500/25',
    cellText: 'text-emerald-800 dark:text-emerald-200',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    tvGradient: 'from-emerald-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-emerald-400',
    ring: 'ring-emerald-500',
  },
  blue: {
    labelBn: 'নীল (Royal Blue)',
    labelEn: 'Royal Blue',
    swatch: 'bg-blue-500',
    cellBg: 'bg-blue-500/15 dark:bg-blue-500/25',
    cellText: 'text-blue-800 dark:text-blue-200',
    accentText: 'text-blue-600 dark:text-blue-400',
    tvGradient: 'from-blue-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-blue-400',
    ring: 'ring-blue-500',
  },
  rose: {
    labelBn: 'লাল (Crimson)',
    labelEn: 'Crimson Rose',
    swatch: 'bg-rose-500',
    cellBg: 'bg-rose-500/15 dark:bg-rose-500/25',
    cellText: 'text-rose-800 dark:text-rose-200',
    accentText: 'text-rose-600 dark:text-rose-400',
    tvGradient: 'from-rose-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-rose-400',
    ring: 'ring-rose-500',
  },
  amber: {
    labelBn: 'সোনালি (Amber)',
    labelEn: 'Golden Amber',
    swatch: 'bg-amber-500',
    cellBg: 'bg-amber-500/15 dark:bg-amber-500/25',
    cellText: 'text-amber-900 dark:text-amber-200',
    accentText: 'text-amber-600 dark:text-amber-400',
    tvGradient: 'from-amber-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-amber-400',
    ring: 'ring-amber-500',
  },
  violet: {
    labelBn: 'বেগুনি (Violet)',
    labelEn: 'Royal Violet',
    swatch: 'bg-violet-500',
    cellBg: 'bg-violet-500/15 dark:bg-violet-500/25',
    cellText: 'text-violet-800 dark:text-violet-200',
    accentText: 'text-violet-600 dark:text-violet-400',
    tvGradient: 'from-violet-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-violet-400',
    ring: 'ring-violet-500',
  },
  teal: {
    labelBn: 'টিল (Teal)',
    labelEn: 'Ocean Teal',
    swatch: 'bg-teal-500',
    cellBg: 'bg-teal-500/15 dark:bg-teal-500/25',
    cellText: 'text-teal-800 dark:text-teal-200',
    accentText: 'text-teal-600 dark:text-teal-400',
    tvGradient: 'from-teal-950/90 via-slate-950/85 to-slate-950',
    tvAccent: 'text-teal-400',
    ring: 'ring-teal-500',
  },
  slate: {
    labelBn: 'স্ল্যাট (Neutral)',
    labelEn: 'Slate Neutral',
    swatch: 'bg-slate-500',
    cellBg: 'bg-slate-500/15 dark:bg-slate-500/30',
    cellText: 'text-slate-800 dark:text-slate-200',
    accentText: 'text-slate-600 dark:text-slate-300',
    tvGradient: 'from-slate-900/95 via-slate-950/90 to-slate-950',
    tvAccent: 'text-slate-300',
    ring: 'ring-slate-500',
  },
};

export type TvDisplayEvent = Pick<
  AcademicEvent,
  | 'id'
  | 'titleBn'
  | 'titleEn'
  | 'description'
  | 'startDate'
  | 'endDate'
  | 'startTime'
  | 'endTime'
  | 'allDay'
  | 'category'
  | 'customCategoryLabel'
  | 'colorTheme'
  | 'visualPreset'
  | 'bannerImageUrl'
  | 'location'
  | 'audience'
  | 'isHoliday'
  | 'tvSpotlight'
>;

export function resolveEventBannerUrl(
  event: Pick<TvDisplayEvent, 'bannerImageUrl' | 'visualPreset' | 'category'>
): string | null {
  if (event.bannerImageUrl && event.bannerImageUrl.trim()) {
    return event.bannerImageUrl.trim();
  }
  const preset = event.visualPreset || 'auto';
  if (preset === 'none') return null;
  if (preset !== 'auto' && preset in CALENDAR_VISUAL_ASSETS) {
    return CALENDAR_VISUAL_ASSETS[preset as keyof typeof CALENDAR_VISUAL_ASSETS];
  }
  const catDefault = EVENT_CATEGORY_META[event.category]?.defaultVisual || 'campus';
  if (catDefault in CALENDAR_VISUAL_ASSETS) {
    return CALENDAR_VISUAL_ASSETS[catDefault as keyof typeof CALENDAR_VISUAL_ASSETS];
  }
  return CALENDAR_VISUAL_ASSETS.campus;
}

export function getEventCategoryLabel(
  event: Pick<TvDisplayEvent, 'category' | 'customCategoryLabel'>,
  lang: Language
): string {
  if (event.category === 'Custom' && event.customCategoryLabel?.trim()) {
    return event.customCategoryLabel.trim();
  }
  const meta = EVENT_CATEGORY_META[event.category];
  if (!meta) return event.category;
  return lang === 'bn' ? meta.labelBn : meta.labelEn;
}

export function getEventDaysDiff(startDateIso: string, endDateIso?: string, refIso?: string): {
  status: 'live' | 'upcoming' | 'past';
  daysUntil: number;
  labelBn: string;
  labelEn: string;
} {
  const todayStr = refIso || getTodayISO();
  const effectiveEnd = endDateIso && endDateIso >= startDateIso ? endDateIso : startDateIso;

  const parseUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    return Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  };

  const todayMs = parseUtc(todayStr);
  const startMs = parseUtc(startDateIso);
  const endMs = parseUtc(effectiveEnd);

  if (todayMs >= startMs && todayMs <= endMs) {
    return {
      status: 'live',
      daysUntil: 0,
      labelBn: 'আজ চলছে',
      labelEn: 'Happening Today',
    };
  }
  if (todayMs < startMs) {
    const days = Math.round((startMs - todayMs) / 86400000);
    if (days === 1) {
      return {
        status: 'upcoming',
        daysUntil: 1,
        labelBn: 'আগামীকাল',
        labelEn: 'Tomorrow',
      };
    }
    return {
      status: 'upcoming',
      daysUntil: days,
      labelBn: `${toBnDigits(days)} দিন বাকি`,
      labelEn: `In ${days} days`,
    };
  }
  const daysAgo = Math.round((todayMs - endMs) / 86400000);
  return {
    status: 'past',
    daysUntil: -daysAgo,
    labelBn: `${toBnDigits(daysAgo)} দিন আগে`,
    labelEn: `${daysAgo}d ago`,
  };
}

/**
 * Official revised Bangladesh Bangla Academy Calendar date (বঙ্গাব্দ) for any Gregorian Date.
 */
const BANGLA_MONTHS = [
  'বৈশাখ', 'জ্যৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন',
  'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র',
];

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getBanglaShortDate(isoDate: string): { dayBn: string; monthBn: string; yearBn: string } {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return { dayBn: '', monthBn: '', yearBn: '' };

  const current = Date.UTC(y, m - 1, d);
  const boishakhStartThisYear = Date.UTC(y, 3, 14); // April 14
  const startYear = current >= boishakhStartThisYear ? y : y - 1;
  const boishakhStart = Date.UTC(startYear, 3, 14);
  const banglaYear = startYear - 593;

  const falgunDays = isGregorianLeapYear(startYear + 1) ? 30 : 29;
  const monthLengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, falgunDays, 30];

  let dayOfYear = Math.floor((current - boishakhStart) / 86400000);
  if (dayOfYear < 0) dayOfYear = 0;

  let monthIdx = 0;
  while (monthIdx < 11 && dayOfYear >= monthLengths[monthIdx]) {
    dayOfYear -= monthLengths[monthIdx];
    monthIdx += 1;
  }

  return {
    dayBn: toBnDigits(dayOfYear + 1),
    monthBn: BANGLA_MONTHS[monthIdx] || BANGLA_MONTHS[0],
    yearBn: toBnDigits(banglaYear),
  };
}

/**
 * Sorts TV-enabled events with spotlight & live/upcoming priority first, then nearest date.
 */
export function sortEventsForTv<T extends TvDisplayEvent>(events: T[], refIso?: string): T[] {
  const today = refIso || getTodayISO();
  return [...events].sort((a, b) => {
    const aStatus = getEventDaysDiff(a.startDate, a.endDate, today);
    const bStatus = getEventDaysDiff(b.startDate, b.endDate, today);

    // Live events first, then upcoming, then recent past
    const rank = (s: 'live' | 'upcoming' | 'past') => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
    const rDiff = rank(aStatus.status) - rank(bStatus.status);
    if (rDiff !== 0) return rDiff;

    // Within same bucket, spotlight events come first
    const spotDiff = (b.tvSpotlight ? 1 : 0) - (a.tvSpotlight ? 1 : 0);
    if (spotDiff !== 0) return spotDiff;

    if (aStatus.status === 'past') {
      return b.startDate.localeCompare(a.startDate);
    }
    return a.startDate.localeCompare(b.startDate);
  });
}

/**
 * Curated Bangladesh Smart Academic Calendar Pack for 1-click seeding into Firestore.
 */
export function buildBangladeshAcademicPack(year: number): Array<Omit<PublicPortalEvent, 'id'> & { showOnTv: boolean }> {
  const y = String(year);
  return [
    {
      titleBn: 'শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস',
      titleEn: 'Shaheed Day & International Mother Language Day',
      description: 'প্রভাতফেরি, শহীদ মিনারে পুষ্পস্তবক অর্পণ, আলোচনা সভা ও রচনা প্রতিযোগিতা।',
      startDate: `${y}-02-21`,
      endDate: `${y}-02-21`,
      startTime: '07:30',
      endTime: '11:30',
      allDay: false,
      category: 'National',
      colorTheme: 'rose',
      visualPreset: 'cultural',
      location: 'শহীদ মিনার ও কেন্দ্রীয় অডিটোরিয়াম',
      audience: 'All',
      isHoliday: true,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'বার্ষিক ক্রীড়া প্রতিযোগিতা ও পুরস্কার বিতরণী',
      titleEn: 'Annual Sports Day & Athletics Meet',
      description: 'দৌড়, দীর্ঘ লম্ফ, রিলে রেস, কুচকাওয়াজ এবং হাউস চ্যাম্পিয়নশিপ ট্রফি প্রদান অনুষ্ঠান।',
      startDate: `${y}-03-10`,
      endDate: `${y}-03-11`,
      startTime: '08:30',
      endTime: '15:00',
      allDay: false,
      category: 'Sports',
      colorTheme: 'emerald',
      visualPreset: 'sports',
      location: 'বিদ্যালয় কেন্দ্রীয় খেলার মাঠ',
      audience: 'Students & Guardians',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'মহান স্বাধীনতা ও জাতীয় দিবস',
      titleEn: 'Independence & National Day',
      description: 'জাতীয় পতাকা উত্তোলন, মুক্তিযুদ্ধভিত্তিক চিত্রাঙ্কন প্রতিযোগিতা ও সাংস্কৃতিক অনুষ্ঠান।',
      startDate: `${y}-03-26`,
      endDate: `${y}-03-26`,
      startTime: '08:00',
      endTime: '12:00',
      allDay: false,
      category: 'National',
      colorTheme: 'emerald',
      visualPreset: 'cultural',
      location: 'ক্যাম্পাস প্রাঙ্গণ',
      audience: 'All',
      isHoliday: true,
      showOnTv: true,
      tvSpotlight: false,
    },
    {
      titleBn: 'পহেলা বৈশাখ — বাংলা নববর্ষ উৎসব',
      titleEn: 'Pohela Boishakh — Bengali New Year Festival',
      description: 'বৈশাখী আনন্দ শোভাযাত্রা, লোকসংগীত, আলপনা উৎসব ও ঐতিহ্যবাহী সাংস্কৃতিক পরিবেশনা।',
      startDate: `${y}-04-14`,
      endDate: `${y}-04-14`,
      startTime: '08:30',
      endTime: '13:30',
      allDay: false,
      category: 'Cultural',
      colorTheme: 'orange',
      visualPreset: 'cultural',
      location: 'অডিটোরিয়াম ও মুক্তমঞ্চ',
      audience: 'All',
      isHoliday: true,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'অর্ধবার্ষিক পরীক্ষা ও মূল্যায়ন',
      titleEn: 'Half-Yearly Examination',
      description: '৬ষ্ঠ থেকে ১০ম শ্রেণির সকল বিষয়ের অর্ধবার্ষিক পরীক্ষা। প্রবেশপত্র সাথে আনা বাধ্যতামূলক।',
      startDate: `${y}-06-14`,
      endDate: `${y}-06-25`,
      startTime: '10:00',
      endTime: '13:00',
      allDay: false,
      category: 'Exam',
      colorTheme: 'blue',
      visualPreset: 'academic',
      location: 'একাডেমিক ভবন (কক্ষ ১০১–৩০৮)',
      audience: 'Students',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: false,
    },
    {
      titleBn: 'আন্তঃশ্রেণি বিজ্ঞান ও রোবটিক্স মেলা',
      titleEn: 'Inter-Class Science & STEM Innovation Fair',
      description: 'নবায়নযোগ্য শক্তি, রোবটিক্স, পরিবেশ সুরক্ষা ও স্মার্ট এগ্রি প্রজেক্ট প্রদর্শনী ও বিচারকমণ্ডলীর মূল্যায়ন।',
      startDate: `${y}-08-18`,
      endDate: `${y}-08-19`,
      startTime: '09:30',
      endTime: '15:30',
      allDay: false,
      category: 'Academic',
      colorTheme: 'teal',
      visualPreset: 'science',
      location: 'বিজ্ঞান ভবন ও এক্সিবিশন হল',
      audience: 'Students & Guardians',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'অভিভাবক-শিক্ষক মতবিনিময় সভা (PTA)',
      titleEn: 'Parent-Teacher Conference (PTA)',
      description: 'অর্ধবার্ষিক ফলাফল বিশ্লেষণ, উপস্থিতি প্রতিবেদন এবং বোর্ড পরীক্ষার প্রস্তুতি নিয়ে সরাসরি আলোচনা।',
      startDate: `${y}-09-12`,
      endDate: `${y}-09-12`,
      startTime: '10:00',
      endTime: '13:00',
      allDay: false,
      category: 'Meeting',
      colorTheme: 'violet',
      visualPreset: 'campus',
      location: 'কেন্দ্রীয় মিলনায়তন',
      audience: 'Guardians & Teachers',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: false,
    },
    {
      titleBn: 'বার্ষিক পরীক্ষা শুরু',
      titleEn: 'Annual Final Examination',
      description: 'শিক্ষাবর্ষের চূড়ান্ত বার্ষিক মূল্যায়ন পরীক্ষা। নির্ধারিত আসন বিন্যাস অনুযায়ী উপস্থিত থাকতে হবে।',
      startDate: `${y}-11-26`,
      endDate: `${y}-12-08`,
      startTime: '10:00',
      endTime: '13:00',
      allDay: false,
      category: 'Exam',
      colorTheme: 'blue',
      visualPreset: 'academic',
      location: 'সকল পরীক্ষা কক্ষ',
      audience: 'Students',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'মহান বিজয় দিবস ও সাংস্কৃতিক সন্ধ্যা',
      titleEn: 'Great Victory Day & Cultural Evening',
      description: 'বিজয় র‍্যালি, বীর মুক্তিযোদ্ধা সংবর্ধনা, দেশাত্মবোধক সংগীত ও পুরস্কার বিতরণী।',
      startDate: `${y}-12-16`,
      endDate: `${y}-12-16`,
      startTime: '08:00',
      endTime: '14:00',
      allDay: false,
      category: 'National',
      colorTheme: 'rose',
      visualPreset: 'cultural',
      location: 'ক্যাম্পাস প্রাঙ্গণ ও অডিটোরিয়াম',
      audience: 'All',
      isHoliday: true,
      showOnTv: true,
      tvSpotlight: true,
    },
    {
      titleBn: 'বার্ষিক ফলাফল প্রকাশ ও মেধা পুরস্কার বিতরণ',
      titleEn: 'Annual Result Publication & Merit Award Ceremony',
      description: 'সকল শ্রেণির বার্ষিক ফলাফল প্রকাশ, প্রোগ্রেস রিপোর্ট হস্তান্তর এবং কৃতী শিক্ষার্থীদের সম্মাননা।',
      startDate: `${y}-12-28`,
      endDate: `${y}-12-28`,
      startTime: '10:00',
      endTime: '13:30',
      allDay: false,
      category: 'Academic',
      colorTheme: 'amber',
      visualPreset: 'academic',
      location: 'অডিটোরিয়াম',
      audience: 'Students & Guardians',
      isHoliday: false,
      showOnTv: true,
      tvSpotlight: true,
    },
  ];
}

/**
 * Generates a standard iCalendar (.ics) file for Google Calendar / Apple Calendar / Outlook import.
 */
export function exportEventsToICS(events: AcademicEvent[], schoolName: string): void {
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const formatIcsDate = (iso: string) => iso.replace(/-/g, '');
  const nextDayIcs = (iso: string) => {
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + 1));
    return dt.toISOString().slice(0, 10).replace(/-/g, '');
  };

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smart School 360//Academic Calendar//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${esc(schoolName)} Academic Calendar`,
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  for (const ev of events) {
    const endIso = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@smartschool360`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(ev.startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${nextDayIcs(endIso)}`);
    lines.push(`SUMMARY:${esc(`${ev.titleBn} / ${ev.titleEn}`)}`);
    if (ev.description) lines.push(`DESCRIPTION:${esc(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${esc(ev.location)}`);
    lines.push(`CATEGORIES:${esc(ev.customCategoryLabel || ev.category)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `academic-calendar-${new Date().getFullYear()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
