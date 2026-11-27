import { getBanglaShortDate } from './academicCalendar';
import { ASSETS } from './seedData';
import { CLASS_BN, toBnDigits } from './utils';
import { Language, StaffMember, Student } from '../types';

export type BirthdayGroup = 'teacher' | 'officer' | 'employee' | 'student';

export interface BirthdayCelebrant {
  id: string;
  sourceType: 'staff' | 'student';
  group: BirthdayGroup;
  nameBn: string;
  nameEn: string;
  subtitleBn: string;
  subtitleEn: string;
  departmentOrClassBn: string;
  departmentOrClassEn: string;
  code: string;
  dob: string; // YYYY-MM-DD
  birthMonth: number; // 1..12
  birthDay: number; // 1..31
  daysUntil: number; // 0 = today, 1 = tomorrow, 2..365 = upcoming
  isToday: boolean;
  isTomorrow: boolean;
  nextBirthdayIso: string;
  photoUrl: string;
  fallbackAvatar: string;
  wishBn: string;
  wishEn: string;
}

export const BIRTHDAY_BACKDROP_ASSET =
  '/src/assets/images/birthday_wish_backdrop_1795758692670.jpg';

export const BIRTHDAY_GROUP_META: Record<
  BirthdayGroup,
  {
    labelBn: string;
    labelEn: string;
    pluralBn: string;
    pluralEn: string;
    accentText: string;
    accentLightText: string;
    ringColor: string;
    priority: number;
  }
> = {
  teacher: {
    labelBn: 'শিক্ষক',
    labelEn: 'Teacher',
    pluralBn: 'শিক্ষকবৃন্দ',
    pluralEn: 'Teachers',
    accentText: 'text-amber-300',
    accentLightText: 'text-amber-700',
    ringColor: 'ring-amber-400/70',
    priority: 1,
  },
  officer: {
    labelBn: 'কর্মকর্তা',
    labelEn: 'Officer',
    pluralBn: 'কর্মকর্তাবৃন্দ',
    pluralEn: 'Officers',
    accentText: 'text-orange-300',
    accentLightText: 'text-orange-700',
    ringColor: 'ring-orange-400/70',
    priority: 2,
  },
  employee: {
    labelBn: 'কর্মচারী',
    labelEn: 'Employee',
    pluralBn: 'কর্মচারীবৃন্দ',
    pluralEn: 'Employees',
    accentText: 'text-emerald-300',
    accentLightText: 'text-emerald-700',
    ringColor: 'ring-emerald-400/70',
    priority: 3,
  },
  student: {
    labelBn: 'শিক্ষার্থী',
    labelEn: 'Student',
    pluralBn: 'শিক্ষার্থীবৃন্দ',
    pluralEn: 'Students',
    accentText: 'text-sky-300',
    accentLightText: 'text-sky-700',
    ringColor: 'ring-sky-400/70',
    priority: 4,
  },
};

const WISH_TEMPLATES: Record<BirthdayGroup, Array<{ bn: string; en: string }>> = {
  teacher: [
    {
      bn: 'জ্ঞানের আলো ছড়িয়ে দেওয়া প্রিয় শিক্ষকের জন্মদিনে জানাই গভীর শ্রদ্ধা, সুস্বাস্থ্য ও অফুরন্ত শুভেচ্ছা।',
      en: 'Warmest birthday wishes to a guiding mentor whose wisdom illuminates our classrooms every day.',
    },
    {
      bn: 'আপনার আদর্শ, প্রজ্ঞা ও স্নেহ আমাদের শিক্ষার্থীদের পথচলার অনুপ্রেরণা। শুভ জন্মদিন, শ্রদ্ধেয় শিক্ষক।',
      en: 'May this year bring you enduring health, joy, and fulfillment for all the lives you inspire.',
    },
    {
      bn: 'মানুষ গড়ার কারিগর হিসেবে আপনার অবদান চিরস্মরণীয়। জন্মদিনে প্রতিষ্ঠানের পক্ষ থেকে সশ্রদ্ধ অভিনন্দন।',
      en: 'Celebrating a dedicated educator with deep gratitude and best wishes for a luminous year ahead.',
    },
  ],
  officer: [
    {
      bn: 'আপনার নিষ্ঠা, দূরদর্শিতা ও দক্ষ ব্যবস্থাপনা আমাদের প্রতিষ্ঠানের শক্তি। জন্মদিনে রইল আন্তরিক শুভকামনা।',
      en: 'Wishing you a joyful birthday filled with continued success, good health, and lasting fulfillment.',
    },
    {
      bn: 'প্রতিষ্ঠানের অগ্রযাত্রায় আপনার নিরলস নেতৃত্ব প্রশংসনীয়। সুন্দর ও আনন্দময় হোক আপনার জন্মদিন।',
      en: 'Grateful for your dedicated leadership and service to our campus community. Happy Birthday!',
    },
  ],
  employee: [
    {
      bn: 'প্রতিষ্ঠানের প্রতিটি কাজে আপনার আন্তরিক সেবা ও নিষ্ঠার জন্য কৃতজ্ঞতা। জন্মদিনে রইল প্রাণঢালা শুভেচ্ছা।',
      en: 'Thank you for your warm dedication and everyday care for our institution. Wishing you a wonderful birthday!',
    },
    {
      bn: 'সুখ, শান্তি ও সুস্থতায় ভরে উঠুক আপনার আগামীর প্রতিটি দিন। প্রতিষ্ঠানের পক্ষ থেকে জানাই শুভ জন্মদিন।',
      en: 'May your birthday and the year ahead be blessed with peace, happiness, and good health.',
    },
  ],
  student: [
    {
      bn: 'স্বপ্ন, মেধা আর সম্ভাবনার ডানায় উড়ে চলো সাফল্যের শিখরে। প্রিয় শিক্ষার্থী, তোমাকে জানাই শুভ জন্মদিন!',
      en: 'May your curiosity grow brighter and every dream take flight. Wishing you a joyful birthday!',
    },
    {
      bn: 'নতুন বছর বয়ে আনুক অফুরন্ত আনন্দ, কৃতিত্ব ও আলোকিত ভবিষ্যৎ। জন্মদিনের অনেক অনেক শুভেচ্ছা!',
      en: 'Celebrating your special day with pride—wishing you excellence, laughter, and bright horizons ahead.',
    },
    {
      bn: 'সুন্দর মন, সৃজনশীলতা আর অধ্যবসায়ে এগিয়ে যাও বহুদূর। প্রতিষ্ঠানের পক্ষ থেকে রইল শুভ জন্মদিনের ভালোবাসা।',
      en: 'Keep shining with kindness, courage, and determination. Have a truly memorable birthday!',
    },
  ],
};

function stableHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Classifies a staff member into Teacher (শিক্ষক), Officer (কর্মকর্তা), or Employee (কর্মচারী).
 */
export function classifyStaffGroup(staff: StaffMember): Exclude<BirthdayGroup, 'student'> {
  const role = (staff.role || '').toLowerCase();
  const desig = (staff.designation || '').toLowerCase();
  const dept = (staff.department || '').toLowerCase();

  // Support / general employee indicators
  const employeeKeywords = [
    'assistant staff',
    'office assistant',
    'peon',
    'guard',
    'security',
    'driver',
    'cleaner',
    'mlss',
    'attendant',
    'caretaker',
    'gardener',
    'support',
    'helper',
    'কর্মচারী',
    'পিয়ন',
    'দপ্তরি',
    'ড্রাইভার',
    'নিরাপত্তা',
  ];
  if (employeeKeywords.some((k) => desig.includes(k) || dept.includes(k))) {
    return 'employee';
  }

  // Officer / administrative management indicators
  if (
    ['admin', 'accountant', 'librarian', 'hr_manager', 'transport_manager'].includes(role) ||
    [
      'officer',
      'manager',
      'registrar',
      'accountant',
      'librarian',
      'coordinator',
      'controller',
      'executive',
      'admin',
      'কর্মকর্তা',
      'হিসাবরক্ষক',
      'গ্রন্থাগারিক',
    ].some((k) => desig.includes(k))
  ) {
    return 'officer';
  }

  // Teaching & academic leadership indicators
  if (
    ['teacher', 'principal', 'vice_principal'].includes(role) ||
    [
      'teacher',
      'lecturer',
      'professor',
      'principal',
      'instructor',
      'faculty',
      'শিক্ষক',
      'প্রভাষক',
      'অধ্যক্ষ',
      'উপাধ্যক্ষ',
    ].some((k) => desig.includes(k))
  ) {
    return 'teacher';
  }

  return 'employee';
}

function parseMonthDay(dob?: string): { month: number; day: number } | null {
  if (!dob) return null;
  const trimmed = dob.trim();
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

function computeNextBirthday(
  month: number,
  day: number,
  referenceDate: Date
): { daysUntil: number; nextIso: string } {
  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const makeValidDate = (year: number) => {
    // Handle Feb 29 gracefully on non-leap years as Feb 28
    const maxDay = new Date(year, month, 0).getDate();
    const safeDay = Math.min(day, maxDay);
    return new Date(year, month - 1, safeDay);
  };

  let next = makeValidDate(todayMidnight.getFullYear());
  if (next.getTime() < todayMidnight.getTime()) {
    next = makeValidDate(todayMidnight.getFullYear() + 1);
  }

  const daysUntil = Math.round((next.getTime() - todayMidnight.getTime()) / 86400000);
  const mm = String(next.getMonth() + 1).padStart(2, '0');
  const dd = String(next.getDate()).padStart(2, '0');
  return {
    daysUntil,
    nextIso: `${next.getFullYear()}-${mm}-${dd}`,
  };
}

/**
 * Builds the sorted institutional birthday roster across all active teachers, officers, employees, and students.
 */
export function collectBirthdayCelebrants(
  staffList: StaffMember[],
  studentList: Student[],
  referenceDate: Date = new Date()
): BirthdayCelebrant[] {
  const items: BirthdayCelebrant[] = [];

  for (const emp of staffList) {
    if (emp.status === 'Resigned') continue;
    const parsed = parseMonthDay(emp.dob);
    if (!parsed) continue;
    const group = classifyStaffGroup(emp);
    const { daysUntil, nextIso } = computeNextBirthday(parsed.month, parsed.day, referenceDate);
    const wishes = WISH_TEMPLATES[group];
    const wish = wishes[stableHash(emp.id) % wishes.length];
    const isLeadership = emp.role === 'principal' || emp.role === 'vice_principal';

    items.push({
      id: `staff_${emp.id}`,
      sourceType: 'staff',
      group,
      nameBn: emp.nameBn || emp.nameEn,
      nameEn: emp.nameEn || emp.nameBn,
      subtitleBn: emp.designation || BIRTHDAY_GROUP_META[group].labelBn,
      subtitleEn: emp.designation || BIRTHDAY_GROUP_META[group].labelEn,
      departmentOrClassBn: emp.department || BIRTHDAY_GROUP_META[group].labelBn,
      departmentOrClassEn: emp.department || BIRTHDAY_GROUP_META[group].labelEn,
      code: emp.employeeCode,
      dob: emp.dob || '',
      birthMonth: parsed.month,
      birthDay: parsed.day,
      daysUntil,
      isToday: daysUntil === 0,
      isTomorrow: daysUntil === 1,
      nextBirthdayIso: nextIso,
      photoUrl: emp.photoUrl || '',
      fallbackAvatar: isLeadership ? ASSETS.principalAvatar : ASSETS.teacherAvatar,
      wishBn: wish.bn,
      wishEn: wish.en,
    });
  }

  for (const st of studentList) {
    if (st.status !== 'Active') continue;
    const parsed = parseMonthDay(st.dob);
    if (!parsed) continue;
    const { daysUntil, nextIso } = computeNextBirthday(parsed.month, parsed.day, referenceDate);
    const wishes = WISH_TEMPLATES.student;
    const wish = wishes[stableHash(st.id) % wishes.length];
    const clsBn = CLASS_BN[st.className] || st.className;

    items.push({
      id: `student_${st.id}`,
      sourceType: 'student',
      group: 'student',
      nameBn: st.nameBn || st.nameEn,
      nameEn: st.nameEn || st.nameBn,
      subtitleBn: `${clsBn} · শাখা ${st.section} · রোল ${toBnDigits(st.roll)}`,
      subtitleEn: `${st.className} · Sec ${st.section} · Roll ${st.roll}`,
      departmentOrClassBn: clsBn,
      departmentOrClassEn: st.className,
      code: st.studentCode,
      dob: st.dob || '',
      birthMonth: parsed.month,
      birthDay: parsed.day,
      daysUntil,
      isToday: daysUntil === 0,
      isTomorrow: daysUntil === 1,
      nextBirthdayIso: nextIso,
      photoUrl: st.photoUrl || '',
      fallbackAvatar: ASSETS.studentAvatar,
      wishBn: wish.bn,
      wishEn: wish.en,
    });
  }

  return items.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    const prioDiff = BIRTHDAY_GROUP_META[a.group].priority - BIRTHDAY_GROUP_META[b.group].priority;
    if (prioDiff !== 0) return prioDiff;
    return a.nameEn.localeCompare(b.nameEn);
  });
}

const MONTH_SHORT_BN = [
  'জানু',
  'ফেব্রু',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টে',
  'অক্টো',
  'নভে',
  'ডিসে',
];

const MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatBirthdayMonthDay(
  month: number,
  day: number,
  language: Language
): string {
  const mIdx = Math.max(0, Math.min(11, month - 1));
  if (language === 'bn') {
    return `${toBnDigits(day)} ${MONTH_SHORT_BN[mIdx]}`;
  }
  return `${day} ${MONTH_SHORT_EN[mIdx]}`;
}

export function formatBirthdayCountdown(daysUntil: number, language: Language): string {
  if (daysUntil === 0) return language === 'bn' ? 'আজ শুভ জন্মদিন' : 'Birthday Today';
  if (daysUntil === 1) return language === 'bn' ? 'আগামীকাল' : 'Tomorrow';
  return language === 'bn' ? `${toBnDigits(daysUntil)} দিন পর` : `In ${daysUntil} days`;
}

export function formatBirthdayBanglaDate(iso: string): string {
  const bn = getBanglaShortDate(iso);
  if (!bn.dayBn) return '';
  return `${bn.dayBn} ${bn.monthBn}`;
}
