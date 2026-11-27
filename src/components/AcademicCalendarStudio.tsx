import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cake,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  Grid,
  Image as ImageIcon,
  List,
  Loader2,
  MapPin,
  Monitor,
  Moon,
  Pause,
  Play,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  buildBangladeshAcademicPack,
  EVENT_CATEGORY_META,
  EVENT_COLOR_TOKENS,
  exportEventsToICS,
  getBanglaShortDate,
  getEventCategoryLabel,
  getEventDaysDiff,
  resolveEventBannerUrl,
  sortEventsForTv,
  TvDisplayEvent,
  VISUAL_PRESET_META,
} from '../lib/academicCalendar';
import { formatBDDate, formatNumber, getTodayISO, toBnDigits } from '../lib/utils';
import {
  AcademicEvent,
  AcademicEventCategory,
  AcademicEventColor,
  AcademicEventVisualPreset,
} from '../types';
import { TvBirthdayWishPanel } from './TvBirthdayWishPanel';
import { TvBroadcastClock } from './TvBroadcastClock';
import { TvEventShowcaseSlide } from './TvEventShowcaseSlide';

type CalendarViewMode = 'month' | 'timeline' | 'year';
type WeekStartOption = 0 | 6 | 1; // 0 = Sunday (BD standard), 6 = Saturday, 1 = Monday
type WeekendPreset = 'fri_sat' | 'fri_only' | 'sat_sun';

interface CalendarPrefs {
  weekStart: WeekStartOption;
  weekendPreset: WeekendPreset;
  showBanglaDates: boolean;
  showExamOverlay: boolean;
  compactCells: boolean;
}

const PREFS_KEY = 'ss360_academic_calendar_prefs_v1';

const DEFAULT_PREFS: CalendarPrefs = {
  weekStart: 0, // Sunday start (Bangladesh school standard)
  weekendPreset: 'fri_sat',
  showBanglaDates: true,
  showExamOverlay: true,
  compactCells: false,
};

const MONTH_NAMES_BN = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAY_SHORT: Array<{ dayIndex: number; bn: string; en: string }> = [
  { dayIndex: 0, bn: 'রবি', en: 'Sun' },
  { dayIndex: 1, bn: 'সোম', en: 'Mon' },
  { dayIndex: 2, bn: 'মঙ্গল', en: 'Tue' },
  { dayIndex: 3, bn: 'বুধ', en: 'Wed' },
  { dayIndex: 4, bn: 'বৃহঃ', en: 'Thu' },
  { dayIndex: 5, bn: 'শুক্র', en: 'Fri' },
  { dayIndex: 6, bn: 'শনি', en: 'Sat' },
];

const ALL_CATEGORIES: AcademicEventCategory[] = [
  'Holiday',
  'Exam',
  'Academic',
  'Cultural',
  'Sports',
  'Meeting',
  'National',
  'Custom',
];

const ALL_COLORS: AcademicEventColor[] = [
  'orange',
  'emerald',
  'blue',
  'rose',
  'amber',
  'violet',
  'teal',
  'slate',
];

const AUDIENCE_PRESETS = [
  'All',
  'Students & Guardians',
  'Students',
  'Teachers & Staff',
  'Guardians & Teachers',
  'Class 9–10',
  'Class 6–8',
];

function isWeekendDay(dayOfWeek: number, preset: WeekendPreset): boolean {
  if (preset === 'fri_sat') return dayOfWeek === 5 || dayOfWeek === 6;
  if (preset === 'fri_only') return dayOfWeek === 5;
  return dayOfWeek === 0 || dayOfWeek === 6;
}

function toIsoDate(y: number, mZeroBased: number, d: number): string {
  const mm = String(mZeroBased + 1).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

function eventCoversDate(ev: { startDate: string; endDate?: string }, iso: string): boolean {
  const end = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
  return iso >= ev.startDate && iso <= end;
}

/**
 * Compresses an uploaded event banner image to a crisp 16:9 JPEG data URL under 42KB for Firestore + TV Mode.
 */
async function compressBannerImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const targetW = 640;
        const targetH = Math.round((img.height / Math.max(1, img.width)) * targetW);
        const clampedH = Math.min(420, Math.max(240, targetH));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = clampedH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        // Center-crop cover draw
        const scale = Math.max(targetW / img.width, clampedH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, (targetW - drawW) / 2, (clampedH - drawH) / 2, drawW, drawH);

        let quality = 0.72;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > 44000 && quality > 0.35) {
          quality -= 0.08;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        if (out.length > 62000) {
          reject(new Error('Image is too large even after compression. Please pick a simpler image.'));
          return;
        }
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface AcademicCalendarStudioProps {
  canEdit: boolean;
}

interface EventFormState {
  titleBn: string;
  titleEn: string;
  description: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  category: AcademicEventCategory;
  customCategoryLabel: string;
  colorTheme: AcademicEventColor;
  visualPreset: AcademicEventVisualPreset;
  bannerImageUrl: string;
  location: string;
  audience: string;
  isHoliday: boolean;
  showOnTv: boolean;
  tvSpotlight: boolean;
}

const emptyForm = (dateIso: string): EventFormState => ({
  titleBn: '',
  titleEn: '',
  description: '',
  startDate: dateIso,
  endDate: dateIso,
  startTime: '09:00',
  endTime: '13:00',
  allDay: false,
  category: 'Cultural',
  customCategoryLabel: '',
  colorTheme: 'orange',
  visualPreset: 'auto',
  bannerImageUrl: '',
  location: '',
  audience: 'All',
  isHoliday: false,
  showOnTv: true,
  tvSpotlight: false,
});

export const AcademicCalendarStudio: React.FC<AcademicCalendarStudioProps> = ({ canEdit }) => {
  const {
    data,
    language,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
    syncPublicPortal,
    effectiveRole,
  } = useSchool();

  const todayIso = getTodayISO();
  const initialDate = useMemo(() => new Date(), []);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [cursorYear, setCursorYear] = useState<number>(initialDate.getFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(initialDate.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [tvOnlyFilter, setTvOnlyFilter] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<CalendarPrefs>(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      if (saved) return { ...DEFAULT_PREFS, ...(JSON.parse(saved) as Partial<CalendarPrefs>) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PREFS;
  });

  // Modal & Action state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [form, setForm] = useState<EventFormState>(() => emptyForm(todayIso));
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [seedingPack, setSeedingPack] = useState(false);
  const [tvPreviewOpen, setTvPreviewOpen] = useState(false);
  const [tvPreviewTheme, setTvPreviewTheme] = useState<'dark' | 'light'>('dark');
  const [tvPreviewPaused, setTvPreviewPaused] = useState(false);
  const [tvPreviewShowBirthdays, setTvPreviewShowBirthdays] = useState(true);
  const [tvClock, setTvClock] = useState<Date>(() => new Date());
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!tvPreviewOpen) return;
    setTvClock(new Date());
    const id = window.setInterval(() => setTvClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [tvPreviewOpen]);

  const canDeleteAll = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const updatePrefs = (patch: Partial<CalendarPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Merge Firestore academicEvents + optional live Exams overlay (tagged as read-only exam overlay)
  type CalendarRenderItem = AcademicEvent & { isExamOverlay?: boolean };

  const allMergedEvents = useMemo<CalendarRenderItem[]>(() => {
    const base: CalendarRenderItem[] = [...(data.academicEvents || [])];
    if (prefs.showExamOverlay) {
      for (const ex of data.exams || []) {
        if (!ex.startDate) continue;
        // Skip if an identical title+startDate custom event already exists
        const duplicate = base.some(
          (ev) => ev.startDate === ex.startDate && (ev.titleEn === ex.title || ev.titleBn === ex.title)
        );
        if (duplicate) continue;
        base.push({
          id: `exam_overlay_${ex.id}`,
          schoolId: ex.schoolId,
          ownerUid: ex.ownerUid,
          linkedUserUids: ex.linkedUserUids,
          titleBn: `${ex.title} (${ex.className})`,
          titleEn: `${ex.title} (${ex.className})`,
          description: `${ex.term} · ${ex.status}`,
          startDate: ex.startDate,
          endDate: ex.endDate || ex.startDate,
          startTime: '10:00',
          endTime: '13:00',
          allDay: false,
          category: 'Exam',
          colorTheme: 'blue',
          visualPreset: 'academic',
          location: ex.className,
          audience: ex.className,
          isHoliday: false,
          showOnTv: true,
          tvSpotlight: ex.status === 'Ongoing',
          isExamOverlay: true,
        });
      }
    }
    return base.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [data.academicEvents, data.exams, prefs.showExamOverlay]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMergedEvents.filter((ev) => {
      const catOk = categoryFilter === 'All' || ev.category === categoryFilter;
      const tvOk = !tvOnlyFilter || ev.showOnTv;
      const searchOk =
        !q ||
        ev.titleBn.toLowerCase().includes(q) ||
        ev.titleEn.toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        (ev.customCategoryLabel || '').toLowerCase().includes(q);
      return catOk && tvOk && searchOk;
    });
  }, [allMergedEvents, categoryFilter, tvOnlyFilter, searchQuery]);

  const tvBroadcastEvents = useMemo<TvDisplayEvent[]>(() => {
    return sortEventsForTv(allMergedEvents.filter((ev) => ev.showOnTv));
  }, [allMergedEvents]);

  // Build ordered weekday headers according to customizable weekStart
  const orderedWeekdays = useMemo(() => {
    const result: Array<{ dayIndex: number; bn: string; en: string }> = [];
    for (let i = 0; i < 7; i++) {
      const idx = (prefs.weekStart + i) % 7;
      result.push(WEEKDAY_SHORT[idx]);
    }
    return result;
  }, [prefs.weekStart]);

  // Build 42-day grid (6 rows x 7 cols) for cursorYear / cursorMonth
  const monthGridCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const firstDow = firstDay.getDay();
    const offset = (firstDow - prefs.weekStart + 7) % 7;
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(cursorYear, cursorMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      dayNum: number;
      inCurrentMonth: boolean;
      dayOfWeek: number;
      isWeekend: boolean;
      isToday: boolean;
      events: CalendarRenderItem[];
      isHoliday: boolean;
      banglaShort: string;
    }> = [];

    for (let i = 0; i < 42; i++) {
      let y = cursorYear;
      let m = cursorMonth;
      let d = 1;
      let inCurrentMonth = true;

      if (i < offset) {
        inCurrentMonth = false;
        m = cursorMonth - 1;
        if (m < 0) {
          m = 11;
          y -= 1;
        }
        d = daysInPrevMonth - (offset - 1 - i);
      } else if (i >= offset + daysInMonth) {
        inCurrentMonth = false;
        m = cursorMonth + 1;
        if (m > 11) {
          m = 0;
          y += 1;
        }
        d = i - (offset + daysInMonth) + 1;
      } else {
        d = i - offset + 1;
      }

      const iso = toIsoDate(y, m, d);
      const dow = new Date(y, m, d).getDay();
      const dayEvents = filteredEvents.filter((ev) => eventCoversDate(ev, iso));
      const isHoliday = dayEvents.some((ev) => ev.isHoliday);
      const bn = prefs.showBanglaDates ? getBanglaShortDate(iso) : { dayBn: '', monthBn: '', yearBn: '' };

      cells.push({
        iso,
        dayNum: d,
        inCurrentMonth,
        dayOfWeek: dow,
        isWeekend: isWeekendDay(dow, prefs.weekendPreset),
        isToday: iso === todayIso,
        events: dayEvents,
        isHoliday,
        banglaShort: bn.dayBn ? `${bn.dayBn} ${bn.monthBn.slice(0, 3)}` : '',
      });
    }
    return cells;
  }, [cursorYear, cursorMonth, prefs.weekStart, prefs.weekendPreset, prefs.showBanglaDates, filteredEvents, todayIso]);

  // Smart Monthly Academic Analytics (Working Days vs Holidays/Weekends)
  const monthAnalytics = useMemo(() => {
    const currentCells = monthGridCells.filter((c) => c.inCurrentMonth);
    const totalDays = currentCells.length;
    const holidayOrWeekend = currentCells.filter((c) => c.isWeekend || c.isHoliday).length;
    const workingDays = Math.max(0, totalDays - holidayOrWeekend);
    const monthPrefix = `${cursorYear}-${String(cursorMonth + 1).padStart(2, '0')}`;
    const eventsInMonth = filteredEvents.filter(
      (ev) =>
        ev.startDate.startsWith(monthPrefix) ||
        (ev.endDate && ev.endDate.startsWith(monthPrefix))
    ).length;

    return {
      totalDays,
      workingDays,
      holidayOrWeekend,
      eventsInMonth,
      tvQueueCount: tvBroadcastEvents.length,
    };
  }, [monthGridCells, cursorYear, cursorMonth, filteredEvents, tvBroadcastEvents.length]);

  const selectedDayEvents = useMemo(
    () => filteredEvents.filter((ev) => eventCoversDate(ev, selectedDate)),
    [filteredEvents, selectedDate]
  );

  const selectedDayBangla = useMemo(() => getBanglaShortDate(selectedDate), [selectedDate]);

  // Navigation handlers
  const goPrevMonth = () => {
    if (cursorMonth === 0) {
      setCursorMonth(11);
      setCursorYear((y) => y - 1);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (cursorMonth === 11) {
      setCursorMonth(0);
      setCursorYear((y) => y + 1);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setSelectedDate(todayIso);
  };

  const openCreateModal = (dateIso?: string) => {
    setEditingEventId(null);
    setForm(emptyForm(dateIso || selectedDate || todayIso));
    setEditorOpen(true);
  };

  const openEditModal = (ev: AcademicEvent) => {
    setEditingEventId(ev.id);
    setForm({
      titleBn: ev.titleBn || '',
      titleEn: ev.titleEn || '',
      description: ev.description || '',
      startDate: ev.startDate || todayIso,
      endDate: ev.endDate || ev.startDate || todayIso,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '13:00',
      allDay: Boolean(ev.allDay),
      category: ev.category || 'Academic',
      customCategoryLabel: ev.customCategoryLabel || '',
      colorTheme: ev.colorTheme || 'orange',
      visualPreset: ev.visualPreset || 'auto',
      bannerImageUrl: ev.bannerImageUrl || '',
      location: ev.location || '',
      audience: ev.audience || 'All',
      isHoliday: Boolean(ev.isHoliday),
      showOnTv: ev.showOnTv !== false,
      tvSpotlight: Boolean(ev.tvSpotlight),
    });
    setEditorOpen(true);
  };

  const handleDuplicateEvent = (ev: AcademicEvent) => {
    setEditingEventId(null);
    setForm({
      titleBn: `${ev.titleBn} (কপি)`,
      titleEn: `${ev.titleEn} (Copy)`,
      description: ev.description || '',
      startDate: ev.startDate,
      endDate: ev.endDate || ev.startDate,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '13:00',
      allDay: Boolean(ev.allDay),
      category: ev.category,
      customCategoryLabel: ev.customCategoryLabel || '',
      colorTheme: ev.colorTheme,
      visualPreset: ev.visualPreset || 'auto',
      bannerImageUrl: ev.bannerImageUrl || '',
      location: ev.location || '',
      audience: ev.audience || 'All',
      isHoliday: Boolean(ev.isHoliday),
      showOnTv: ev.showOnTv !== false,
      tvSpotlight: Boolean(ev.tvSpotlight),
    });
    setEditorOpen(true);
  };

  const handleCategoryChange = (cat: AcademicEventCategory) => {
    const meta = EVENT_CATEGORY_META[cat];
    setForm((prev) => ({
      ...prev,
      category: cat,
      colorTheme: meta.defaultColor,
      isHoliday: cat === 'Holiday' || cat === 'National' ? true : prev.isHoliday,
    }));
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: language === 'bn' ? 'সঠিক ছবি নির্বাচন করুন' : 'Please select an image file',
        type: 'error',
      });
      return;
    }
    setUploadingBanner(true);
    try {
      const compressed = await compressBannerImage(file);
      setForm((prev) => ({ ...prev, bannerImageUrl: compressed }));
      pushToast({
        title: language === 'bn' ? 'ইভেন্ট ব্যানার যুক্ত হয়েছে' : 'Custom banner uploaded',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ছবি আপলোড ব্যর্থ' : 'Banner upload failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setUploadingBanner(false);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
    }
  };

  const syncPortalSilently = () => {
    if (['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole)) {
      window.setTimeout(() => {
        void syncPublicPortal().catch(() => {
          // Best-effort live sync to public TV
        });
      }, 450);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const titleBn = (form.titleBn.trim() || form.titleEn.trim()).slice(0, 160);
    const titleEn = (form.titleEn.trim() || form.titleBn.trim()).slice(0, 160);
    if (!titleBn || !form.startDate) {
      pushToast({
        title: language === 'bn' ? 'ইভেন্টের শিরোনাম ও তারিখ আবশ্যক' : 'Event title and date are required',
        type: 'warning',
      });
      return;
    }

    const safeEndDate =
      form.endDate && form.endDate >= form.startDate ? form.endDate.slice(0, 20) : form.startDate.slice(0, 20);

    const payload: Record<string, unknown> = {
      titleBn,
      titleEn,
      description: form.description.trim().slice(0, 800),
      startDate: form.startDate.slice(0, 20),
      endDate: safeEndDate,
      startTime: form.allDay ? '' : form.startTime.slice(0, 20),
      endTime: form.allDay ? '' : form.endTime.slice(0, 20),
      allDay: Boolean(form.allDay),
      category: form.category,
      customCategoryLabel:
        form.category === 'Custom' ? form.customCategoryLabel.trim().slice(0, 60) : '',
      colorTheme: form.colorTheme,
      visualPreset: form.visualPreset,
      bannerImageUrl: form.bannerImageUrl.slice(0, 65000),
      location: form.location.trim().slice(0, 120),
      audience: (form.audience.trim() || 'All').slice(0, 80),
      isHoliday: Boolean(form.isHoliday),
      showOnTv: Boolean(form.showOnTv),
      tvSpotlight: Boolean(form.tvSpotlight),
    };

    setSaving(true);
    try {
      if (editingEventId) {
        await updateRecord('academic_events', editingEventId, payload);
        await logAudit('UPDATE_CALENDAR_EVENT', 'Academics', `Updated calendar event: ${titleEn} (${form.startDate})`);
        pushToast({
          title: language === 'bn' ? 'ক্যালেন্ডার ইভেন্ট হালনাগাদ হয়েছে' : 'Calendar event updated',
          message: form.showOnTv
            ? language === 'bn'
              ? 'টিভি মোডে ভিজুয়ালসহ লাইভ আপডেট হয়েছে।'
              : 'Synced live for TV Mode display.'
            : undefined,
          type: 'success',
        });
      } else {
        await createRecord('academic_events', payload);
        await logAudit('CREATE_CALENDAR_EVENT', 'Academics', `Created calendar event: ${titleEn} (${form.startDate})`);
        pushToast({
          title: language === 'bn' ? 'নতুন ক্যালেন্ডার ইভেন্ট যুক্ত হয়েছে' : 'New calendar event added',
          message: form.showOnTv
            ? language === 'bn'
              ? 'টিভি মোডে ভিজুয়ালসহ প্রদর্শনের জন্য প্রস্তুত।'
              : 'Ready for visual display in TV Mode.'
            : undefined,
          type: 'success',
        });
      }
      setSelectedDate(form.startDate);
      setEditorOpen(false);
      syncPortalSilently();
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ ব্যর্থ হয়েছে' : 'Save failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTvBroadcast = async (ev: AcademicEvent) => {
    try {
      const nextVal = !ev.showOnTv;
      await updateRecord('academic_events', ev.id, { showOnTv: nextVal });
      pushToast({
        title: nextVal
          ? language === 'bn'
            ? 'টিভি মোডে চালু করা হয়েছে'
            : 'Enabled for TV Mode'
          : language === 'bn'
          ? 'টিভি মোড থেকে সরানো হয়েছে'
          : 'Hidden from TV Mode',
        message: language === 'bn' ? ev.titleBn : ev.titleEn,
        type: 'info',
      });
      syncPortalSilently();
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleToggleSpotlight = async (ev: AcademicEvent) => {
    try {
      const nextVal = !ev.tvSpotlight;
      await updateRecord('academic_events', ev.id, { tvSpotlight: nextVal, showOnTv: true });
      pushToast({
        title: nextVal
          ? language === 'bn'
            ? 'টিভি স্পটলাইটে পিন করা হয়েছে'
            : 'Pinned as TV Spotlight'
          : language === 'bn'
          ? 'স্পটলাইট সরানো হয়েছে'
          : 'Removed TV Spotlight',
        type: 'success',
      });
      syncPortalSilently();
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleDeleteEvent = async (ev: AcademicEvent) => {
    try {
      await deleteRecord('academic_events', ev.id);
      await logAudit('DELETE_CALENDAR_EVENT', 'Academics', `Deleted calendar event: ${ev.titleEn}`);
      pushToast({
        title: language === 'bn' ? 'ইভেন্ট মুছে ফেলা হয়েছে' : 'Calendar event deleted',
        type: 'info',
      });
      syncPortalSilently();
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleLoadBangladeshPack = async () => {
    setSeedingPack(true);
    try {
      const templates = buildBangladeshAcademicPack(cursorYear);
      let added = 0;
      for (const tpl of templates) {
        const exists = data.academicEvents.some(
          (ev) => ev.startDate === tpl.startDate && ev.titleEn === tpl.titleEn
        );
        if (exists) continue;
        await createRecord('academic_events', {
          titleBn: tpl.titleBn,
          titleEn: tpl.titleEn,
          description: tpl.description || '',
          startDate: tpl.startDate,
          endDate: tpl.endDate || tpl.startDate,
          startTime: tpl.startTime || '',
          endTime: tpl.endTime || '',
          allDay: Boolean(tpl.allDay),
          category: tpl.category,
          customCategoryLabel: '',
          colorTheme: tpl.colorTheme,
          visualPreset: tpl.visualPreset || 'auto',
          bannerImageUrl: '',
          location: tpl.location || '',
          audience: tpl.audience || 'All',
          isHoliday: Boolean(tpl.isHoliday),
          showOnTv: Boolean(tpl.showOnTv),
          tvSpotlight: Boolean(tpl.tvSpotlight),
        });
        added += 1;
      }
      await logAudit(
        'SEED_CALENDAR_PACK',
        'Academics',
        `Loaded Bangladesh ${cursorYear} Academic Calendar Pack (${added} events added)`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${toBnDigits(added)}টি বাংলাদেশ একাডেমিক ইভেন্ট যুক্ত হয়েছে`
            : `Loaded ${added} Bangladesh academic events`,
        message:
          added === 0
            ? language === 'bn'
              ? `${toBnDigits(cursorYear)} সালের সব ইভেন্ট ইতিমধ্যেই ক্যালেন্ডারে রয়েছে।`
              : `All ${cursorYear} template events are already in your calendar.`
            : language === 'bn'
            ? 'সব ইভেন্ট ভিজুয়ালসহ টিভি মোডের জন্য প্রস্তুত।'
            : 'All events are ready with visuals for TV Mode.',
        type: added > 0 ? 'success' : 'info',
      });
      if (added > 0) syncPortalSilently();
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'টেমপ্লেট লোড ব্যর্থ' : 'Pack import failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSeedingPack(false);
    }
  };

  const monthHeading =
    language === 'bn'
      ? `${MONTH_NAMES_BN[cursorMonth]} ${toBnDigits(cursorYear)}`
      : `${MONTH_NAMES_EN[cursorMonth]} ${cursorYear}`;

  const previewBannerInModal = resolveEventBannerUrl({
    bannerImageUrl: form.bannerImageUrl,
    visualPreset: form.visualPreset,
    category: form.category,
  });

  return (
    <div className="space-y-5">
      {/* Top Smart Header & Actions */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {language === 'bn'
                  ? 'স্মার্ট ডায়নামিক একাডেমিক ক্যালেন্ডার ও টিভি ভিজুয়াল স্টুডিও'
                  : 'Smart Dynamic Academic Calendar & TV Visual Studio'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'বাংলা ও ইংরেজি তারিখ, কাস্টম ছুটির দিন, ইভেন্ট পোস্টার এবং সরাসরি টিভি মোড ভিজুয়াল ব্রডকাস্ট।'
                  : 'Gregorian & Bangla calendar dates, customizable weekends, custom event visuals, and live TV Mode broadcasting.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTvPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
              <span>{language === 'bn' ? 'টিভি মোড প্রিভিউ' : 'TV Mode Preview'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportEventsToICS(
                  data.academicEvents,
                  data.school?.nameEn || "Dreamer's School & College"
                )
              }
              disabled={data.academicEvents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.ICS</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{language === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={seedingPack}
                  onClick={() => void handleLoadBangladeshPack()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300/80 dark:border-orange-500/40 bg-orange-50/80 dark:bg-orange-500/10 px-3.5 py-2 text-xs font-semibold text-orange-800 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-500/20 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {seedingPack ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {language === 'bn'
                      ? `BD ${toBnDigits(cursorYear)} প্যাক লোড`
                      : `Load BD ${cursorYear} Pack`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDate)}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{language === 'bn' ? 'নতুন ইভেন্ট যোগ করুন' : 'Add Event'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4-Column Live Academic Analytics Strip (Zero pills, tabular numerals) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200/70 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'মাসের কার্যদিবস' : 'Working Days (Month)'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-950 dark:text-white">
              {formatNumber(monthAnalytics.workingDays, language)}
              <span className="text-xs font-normal text-slate-500 ml-1">
                / {formatNumber(monthAnalytics.totalDays, language)}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'সাপ্তাহিক ও সরকারি ছুটি' : 'Holidays & Weekends'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-rose-600 dark:text-rose-400">
              {formatNumber(monthAnalytics.holidayOrWeekend, language)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'এই মাসের ইভেন্ট' : 'Events This Month'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-blue-700 dark:text-blue-400">
              {formatNumber(monthAnalytics.eventsInMonth, language)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'টিভি মোডে সক্রিয় ভিজুয়াল' : 'Active TV Broadcasts'}
            </p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-orange-600 dark:text-orange-400">
              {formatNumber(monthAnalytics.tvQueueCount, language)}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive View Switcher, Search, Filter & Customization Controls */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date Navigator */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {language === 'bn' ? 'আজ' : 'Today'}
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white ml-1 whitespace-nowrap">
              {viewMode === 'year'
                ? language === 'bn'
                  ? `শিক্ষাবর্ষ ${toBnDigits(cursorYear)}`
                  : `Year ${cursorYear}`
                : monthHeading}
            </h3>
          </div>

          {/* View Mode Segmented Control + Customize Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
              {(
                [
                  { id: 'month', bn: 'মাসিক গ্রিড', en: 'Month', icon: Calendar },
                  { id: 'timeline', bn: 'ভিজুয়াল টাইমলাইন', en: 'Timeline', icon: List },
                  { id: 'year', bn: 'বার্ষিক ১২ মাস', en: 'Year', icon: Grid },
                ] as const
              ).map((v) => {
                const Icon = v.icon;
                const active = viewMode === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setViewMode(v.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-orange-700 dark:text-orange-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? v.bn : v.en}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowPrefs((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                showPrefs
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'কাস্টমাইজ' : 'Customize'}</span>
            </button>
          </div>
        </div>

        {/* Search & Category Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'ইভেন্ট, ছুটি বা ভেন্যু খুঁজুন...'
                  : 'Search events, holidays, or venues...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/50"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <option value="All">{language === 'bn' ? 'সব ক্যাটাগরি' : 'All Categories'}</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {language === 'bn' ? EVENT_CATEGORY_META[cat].labelBn : EVENT_CATEGORY_META[cat].labelEn}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setTvOnlyFilter((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tvOnlyFilter
                ? 'border-orange-500 bg-orange-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'শুধু টিভি ইভেন্ট' : 'TV Queue Only'}</span>
          </button>
        </div>

        {/* Expandable Dynamic Calendar Customization Drawer */}
        {showPrefs && (
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {language === 'bn' ? 'সপ্তাহের শুরু' : 'Week Starts On'}
              </label>
              <select
                value={prefs.weekStart}
                onChange={(e) =>
                  updatePrefs({ weekStart: Number(e.target.value) as WeekStartOption })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                <option value={0}>
                  {language === 'bn' ? 'রবিবার (বাংলাদেশ স্ট্যান্ডার্ড)' : 'Sunday (BD Standard)'}
                </option>
                <option value={6}>{language === 'bn' ? 'শনিবার' : 'Saturday'}</option>
                <option value={1}>{language === 'bn' ? 'সোমবার' : 'Monday'}</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {language === 'bn' ? 'সাপ্তাহিক ছুটি' : 'Weekly Off Days'}
              </label>
              <select
                value={prefs.weekendPreset}
                onChange={(e) =>
                  updatePrefs({ weekendPreset: e.target.value as WeekendPreset })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                <option value="fri_sat">
                  {language === 'bn' ? 'শুক্রবার ও শনিবার' : 'Friday & Saturday'}
                </option>
                <option value="fri_only">
                  {language === 'bn' ? 'শুধুমাত্র শুক্রবার' : 'Friday Only'}
                </option>
                <option value="sat_sun">
                  {language === 'bn' ? 'শনিবার ও রবিবার' : 'Saturday & Sunday'}
                </option>
              </select>
            </div>

            <div className="flex flex-col justify-center gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={prefs.showBanglaDates}
                  onChange={(e) => updatePrefs({ showBanglaDates: e.target.checked })}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>{language === 'bn' ? 'বাংলা তারিখ (বঙ্গাব্দ) দেখান' : 'Show Bangla Dates'}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={prefs.showExamOverlay}
                  onChange={(e) => updatePrefs({ showExamOverlay: e.target.checked })}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>
                  {language === 'bn' ? 'পরীক্ষা মডিউল স্বয়ংক্রিয় সিঙ্ক' : 'Auto-Sync Exams Module'}
                </span>
              </label>
            </div>

            <div className="flex flex-col justify-center gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={prefs.compactCells}
                  onChange={(e) => updatePrefs({ compactCells: e.target.checked })}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>{language === 'bn' ? 'কম্প্যাক্ট গ্রিড মোড' : 'Compact Grid Density'}</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* VIEW 1: MONTHLY INTERACTIVE GRID + DAY INSPECTOR */}
      {viewMode === 'month' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* 7-Column Calendar Grid (8 cols) */}
          <div className="xl:col-span-8 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90">
              {orderedWeekdays.map((wd) => {
                const weekend = isWeekendDay(wd.dayIndex, prefs.weekendPreset);
                return (
                  <div
                    key={wd.dayIndex}
                    className={`py-2.5 text-center text-xs font-bold ${
                      weekend
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {language === 'bn' ? wd.bn : wd.en}
                  </div>
                );
              })}
            </div>

            {/* 42 Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {monthGridCells.map((cell) => {
                const isSelected = cell.iso === selectedDate;
                return (
                  <div
                    key={cell.iso}
                    onClick={() => setSelectedDate(cell.iso)}
                    className={`group relative p-1.5 sm:p-2 transition-colors cursor-pointer ${
                      prefs.compactCells ? 'min-h-[76px]' : 'min-h-[96px] sm:min-h-[108px]'
                    } ${
                      !cell.inCurrentMonth
                        ? 'bg-slate-50/50 dark:bg-slate-950/40 opacity-50'
                        : cell.isHoliday
                        ? 'bg-rose-50/55 dark:bg-rose-950/20'
                        : cell.isWeekend
                        ? 'bg-slate-50/80 dark:bg-slate-900/45'
                        : 'bg-white/70 dark:bg-slate-900/20 hover:bg-orange-50/40 dark:hover:bg-orange-500/5'
                    } ${isSelected ? 'ring-2 ring-inset ring-orange-500' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="flex items-baseline gap-1 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-lg font-mono tabular-nums text-xs font-bold shrink-0 ${
                            cell.isToday
                              ? 'bg-orange-600 text-white'
                              : cell.isHoliday || cell.isWeekend
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {language === 'bn' ? toBnDigits(cell.dayNum) : cell.dayNum}
                        </span>
                        {prefs.showBanglaDates && cell.banglaShort && (
                          <span className="hidden sm:inline text-[10px] text-slate-400 dark:text-slate-500 truncate">
                            {cell.banglaShort}
                          </span>
                        )}
                      </div>

                      {canEdit && cell.inCurrentMonth && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateModal(cell.iso);
                          }}
                          title={language === 'bn' ? 'এই তারিখে ইভেন্ট যোগ করুন' : 'Add event on this day'}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 transition-opacity cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Event Bars inside cell */}
                    <div className="mt-1.5 space-y-1">
                      {cell.events.slice(0, prefs.compactCells ? 2 : 3).map((ev) => {
                        const tok = EVENT_COLOR_TOKENS[ev.colorTheme] || EVENT_COLOR_TOKENS.orange;
                        const label =
                          language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
                        return (
                          <div
                            key={ev.id}
                            className={`rounded-md px-1.5 py-0.5 text-[10px] sm:text-[11px] font-semibold truncate flex items-center gap-1 ${tok.cellBg} ${tok.cellText}`}
                            title={label}
                          >
                            {ev.showOnTv && <Tv className="w-2.5 h-2.5 shrink-0 opacity-80" />}
                            <span className="truncate">{label}</span>
                          </div>
                        );
                      })}
                      {cell.events.length > (prefs.compactCells ? 2 : 3) && (
                        <p className="text-[10px] font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400 pl-1">
                          +{cell.events.length - (prefs.compactCells ? 2 : 3)}{' '}
                          {language === 'bn' ? 'আরও' : 'more'}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Day Inspector & Visual Preview Panel (4 cols) */}
          <aside className="xl:col-span-4 space-y-4">
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold text-orange-600 dark:text-orange-400 font-mono tabular-nums">
                    {formatBDDate(selectedDate, language)}
                  </p>
                  {selectedDayBangla.dayBn && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {selectedDayBangla.dayBn} {selectedDayBangla.monthBn}{' '}
                      {selectedDayBangla.yearBn} {language === 'bn' ? 'বঙ্গাব্দ' : '(Bangla)'}
                    </p>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDate)}
                    className="inline-flex items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'যোগ করুন' : 'Add'}</span>
                  </button>
                )}
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <CalendarDays className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    {language === 'bn' ? 'এই তারিখে কোনো ইভেন্ট নেই' : 'No events on this date'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'উপরের "যোগ করুন" বাটনে ক্লিক করে নতুন ইভেন্ট বা ছুটি যুক্ত করুন।'
                      : 'Click "Add" above to schedule a holiday, exam, or campus event.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {selectedDayEvents.map((ev) => {
                    const banner = resolveEventBannerUrl(ev);
                    const tok = EVENT_COLOR_TOKENS[ev.colorTheme] || EVENT_COLOR_TOKENS.orange;
                    const count = getEventDaysDiff(ev.startDate, ev.endDate);
                    const title =
                      language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
                    return (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900/70"
                      >
                        <div className="relative h-32 w-full bg-slate-900 overflow-hidden">
                          {banner && !failedThumbs[ev.id] ? (
                            <img
                              src={banner}
                              alt={title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbs((prev) => ({ ...prev, [ev.id]: true }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className={`w-full h-full bg-gradient-to-br ${tok.tvGradient}`} />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-orange-300">
                                {getEventCategoryLabel(ev, language)} ·{' '}
                                {language === 'bn' ? count.labelBn : count.labelEn}
                              </p>
                              <h4 className="text-sm font-bold text-white truncate">{title}</h4>
                            </div>
                          </div>
                        </div>

                        <div className="p-3.5 space-y-2.5 text-xs">
                          {ev.description && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              {ev.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="w-3.5 h-3.5" />
                              {ev.allDay
                                ? language === 'bn'
                                  ? 'সারা দিন'
                                  : 'All Day'
                                : `${ev.startTime || '09:00'}${ev.endTime ? ` – ${ev.endTime}` : ''}`}
                            </span>
                            {ev.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" />
                                {ev.location}
                              </span>
                            )}
                          </div>

                          {!ev.isExamOverlay && canEdit && (
                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleTvBroadcast(ev)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                    ev.showOnTv
                                      ? 'bg-orange-600 text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  <Tv className="w-3 h-3" />
                                  {ev.showOnTv
                                    ? language === 'bn'
                                      ? 'টিভি চালু'
                                      : 'On TV'
                                    : language === 'bn'
                                    ? 'টিভি বন্ধ'
                                    : 'TV Off'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleSpotlight(ev)}
                                  title={language === 'bn' ? 'টিভি স্পটলাইট পিন' : 'Pin TV Spotlight'}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                    ev.tvSpotlight
                                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <Sparkles className="w-3 h-3" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(ev)}
                                  aria-label="Edit event"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateEvent(ev)}
                                  aria-label="Duplicate event"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                {canDeleteAll && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteEvent(ev)}
                                    aria-label="Delete event"
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Upcoming TV Broadcast Queue Mini-List */}
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-2">
                  <Tv className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  {language === 'bn' ? 'টিভি ব্রডকাস্ট কিউ' : 'TV Broadcast Queue'}
                </h4>
                <button
                  type="button"
                  onClick={() => setTvPreviewOpen(true)}
                  className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'প্রিভিউ' : 'Preview'}
                </button>
              </div>
              {tvBroadcastEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'কোনো ইভেন্ট এখনো টিভি মোডে যুক্ত হয়নি। উপরের "BD প্যাক লোড" বাটনে ক্লিক করুন।'
                    : 'No events queued for TV yet. Load the BD Pack or add your first event.'}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tvBroadcastEvents.slice(0, 5).map((ev) => {
                    const count = getEventDaysDiff(ev.startDate, ev.endDate);
                    const title =
                      language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
                    return (
                      <li
                        key={ev.id}
                        onClick={() => {
                          setSelectedDate(ev.startDate);
                          const [y, m] = ev.startDate.split('-').map(Number);
                          if (y && m) {
                            setCursorYear(y);
                            setCursorMonth(m - 1);
                          }
                        }}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 cursor-pointer hover:text-orange-600 dark:hover:text-orange-400"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatBDDate(ev.startDate, language)} ·{' '}
                            {getEventCategoryLabel(ev, language)}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-orange-600 dark:text-orange-400 whitespace-nowrap shrink-0">
                          {language === 'bn' ? count.labelBn : count.labelEn}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* VIEW 2: VISUAL TIMELINE / AGENDA CARDS */}
      {viewMode === 'timeline' && (
        <div className="space-y-4">
          {filteredEvents.length === 0 ? (
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-12 text-center space-y-3">
              <CalendarDays className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'কোনো ক্যালেন্ডার ইভেন্ট পাওয়া যায়নি' : 'No Academic Events Found'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {language === 'bn'
                  ? 'নতুন ইভেন্ট তৈরি করুন অথবা ১ ক্লিকে বাংলাদেশ একাডেমিক ক্যালেন্ডার প্যাক লোড করুন।'
                  : 'Create a custom event or load the curated Bangladesh Academic Calendar Pack in one click.'}
              </p>
              {canEdit && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadBangladeshPack()}
                    className="rounded-xl border border-orange-400 px-4 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300 cursor-pointer"
                  >
                    {language === 'bn' ? 'BD একাডেমিক প্যাক লোড করুন' : 'Load BD Academic Pack'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateModal(todayIso)}
                    className="btn-3d-orange rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {language === 'bn' ? 'নতুন ইভেন্ট তৈরি করুন' : 'Create First Event'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredEvents.map((ev) => {
                const banner = resolveEventBannerUrl(ev);
                const tok = EVENT_COLOR_TOKENS[ev.colorTheme] || EVENT_COLOR_TOKENS.orange;
                const count = getEventDaysDiff(ev.startDate, ev.endDate);
                const bnDate = getBanglaShortDate(ev.startDate);
                const title =
                  language === 'bn' ? ev.titleBn || ev.titleEn : ev.titleEn || ev.titleBn;
                return (
                  <article
                    key={ev.id}
                    className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {/* 16:9 Event Visual */}
                      <div className="relative aspect-[16/9] w-full bg-slate-900 overflow-hidden">
                        {banner && !failedThumbs[ev.id] ? (
                          <img
                            src={banner}
                            alt={title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedThumbs((prev) => ({ ...prev, [ev.id]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className={`w-full h-full bg-gradient-to-br ${tok.tvGradient}`} />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-white bg-slate-950/70 backdrop-blur-xs px-2.5 py-1 rounded-md">
                            {getEventCategoryLabel(ev, language)}
                          </span>
                          <span className="font-mono tabular-nums text-orange-300 bg-slate-950/75 backdrop-blur-xs px-2.5 py-1 rounded-md">
                            {language === 'bn' ? count.labelBn : count.labelEn}
                          </span>
                        </div>
                        <div className="absolute bottom-3 left-3 right-3">
                          <p className="text-xs font-mono tabular-nums text-slate-200">
                            {formatBDDate(ev.startDate, language)}
                            {ev.endDate && ev.endDate > ev.startDate
                              ? ` — ${formatBDDate(ev.endDate, language)}`
                              : ''}
                            {bnDate.dayBn ? ` · ${bnDate.dayBn} ${bnDate.monthBn}` : ''}
                          </p>
                          <h3 className="font-display text-base font-bold text-white leading-snug line-clamp-2 mt-0.5">
                            {title}
                          </h3>
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5 text-xs">
                        {ev.description && (
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                            {ev.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5" />
                            {ev.allDay
                              ? language === 'bn'
                                ? 'সারা দিন'
                                : 'All Day'
                              : `${ev.startTime || '09:00'}${ev.endTime ? ` – ${ev.endTime}` : ''}`}
                          </span>
                          {ev.location && (
                            <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </span>
                          )}
                          {ev.isHoliday && (
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              · {language === 'bn' ? 'বিদ্যালয় ছুটি' : 'Holiday'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!ev.isExamOverlay && canEdit && (
                      <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleTvBroadcast(ev)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              ev.showOnTv
                                ? 'bg-orange-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Tv className="w-3 h-3" />
                            {ev.showOnTv
                              ? language === 'bn'
                                ? 'টিভি চালু'
                                : 'On TV'
                              : language === 'bn'
                              ? 'টিভি বন্ধ'
                              : 'TV Off'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleSpotlight(ev)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              ev.tvSpotlight
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{language === 'bn' ? 'স্পটলাইট' : 'Pin'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(ev)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            aria-label="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canDeleteAll && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteEvent(ev)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                              aria-label="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: 12-MONTH YEAR-AT-A-GLANCE */}
      {viewMode === 'year' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 12 }, (_, mIdx) => {
            const firstDow = new Date(cursorYear, mIdx, 1).getDay();
            const offset = (firstDow - prefs.weekStart + 7) % 7;
            const daysInMonth = new Date(cursorYear, mIdx + 1, 0).getDate();
            const monthPrefix = `${cursorYear}-${String(mIdx + 1).padStart(2, '0')}`;
            const monthEvents = filteredEvents.filter(
              (ev) =>
                ev.startDate.startsWith(monthPrefix) ||
                (ev.endDate && ev.endDate.startsWith(monthPrefix))
            );

            return (
              <div
                key={mIdx}
                onClick={() => {
                  setCursorMonth(mIdx);
                  setViewMode('month');
                }}
                className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 hover:border-orange-500/60 transition-colors cursor-pointer space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                    {language === 'bn' ? MONTH_NAMES_BN[mIdx] : MONTH_NAMES_EN[mIdx]}
                  </h4>
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                    {formatNumber(monthEvents.length, language)}{' '}
                    {language === 'bn' ? 'ইভেন্ট' : 'events'}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
                  {orderedWeekdays.map((wd) => (
                    <span
                      key={wd.dayIndex}
                      className="text-slate-400 dark:text-slate-500 font-semibold py-0.5"
                    >
                      {(language === 'bn' ? wd.bn : wd.en).slice(0, 2)}
                    </span>
                  ))}
                  {Array.from({ length: offset }, (_, k) => (
                    <span key={`empty_${k}`} />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, dIdx) => {
                    const dNum = dIdx + 1;
                    const iso = toIsoDate(cursorYear, mIdx, dNum);
                    const dayEvs = monthEvents.filter((ev) => eventCoversDate(ev, iso));
                    const isHol = dayEvs.some((ev) => ev.isHoliday);
                    const hasEv = dayEvs.length > 0;
                    const isTd = iso === todayIso;
                    return (
                      <span
                        key={iso}
                        className={`font-mono tabular-nums rounded py-0.5 leading-tight ${
                          isTd
                            ? 'bg-orange-600 text-white font-bold'
                            : isHol
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold'
                            : hasEv
                            ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {language === 'bn' ? toBnDigits(dNum) : dNum}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CUSTOM EVENT CREATOR / EDITOR MODAL */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl glass-elevated p-6 my-8 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  {editingEventId
                    ? language === 'bn'
                      ? 'ক্যালেন্ডার ইভেন্ট সম্পাদনা'
                      : 'Edit Calendar Event'
                    : language === 'bn'
                    ? 'নতুন একাডেমিক ইভেন্ট ও টিভি ভিজুয়াল'
                    : 'Create Academic Event & TV Visual'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'ক্যালেন্ডারে সংরক্ষণের সাথে সাথে টিভি মোডে ভিজুয়ালসহ প্রদর্শিত হবে।'
                    : 'Saved to Cloud Firestore and broadcast with visuals in TV Mode.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ইভেন্টের নাম (বাংলা) *' : 'Event Title (Bangla) *'}
                  </label>
                  <input
                    required
                    value={form.titleBn}
                    onChange={(e) => setForm({ ...form, titleBn: e.target.value })}
                    placeholder="যেমন: বার্ষিক বিজ্ঞান ও রোবটিক্স মেলা"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ইভেন্টের নাম (English)' : 'Event Title (English)'}
                  </label>
                  <input
                    value={form.titleEn}
                    onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                    placeholder="e.g. Annual Science & Robotics Fair"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শুরুর তারিখ *' : 'Start Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        startDate: e.target.value,
                        endDate: prev.endDate < e.target.value ? e.target.value : prev.endDate,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শেষ তারিখ' : 'End Date'}
                  </label>
                  <input
                    type="date"
                    value={form.endDate}
                    min={form.startDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শুরুর সময়' : 'Start Time'}
                  </label>
                  <input
                    type="time"
                    disabled={form.allDay}
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono disabled:opacity-45"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শেষ সময়' : 'End Time'}
                  </label>
                  <input
                    type="time"
                    disabled={form.allDay}
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono disabled:opacity-45"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ক্যাটাগরি' : 'Category'}
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => handleCategoryChange(e.target.value as AcademicEventCategory)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {language === 'bn' ? EVENT_CATEGORY_META[c].labelBn : EVENT_CATEGORY_META[c].labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                {form.category === 'Custom' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'কাস্টম ক্যাটাগরি নাম' : 'Custom Category Name'}
                    </label>
                    <input
                      value={form.customCategoryLabel}
                      onChange={(e) => setForm({ ...form, customCategoryLabel: e.target.value })}
                      placeholder={language === 'bn' ? 'যেমন: শিক্ষা সফর' : 'e.g. Study Tour'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'ভেন্যু / স্থান' : 'Location / Venue'}
                    </label>
                    <input
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                      placeholder={language === 'bn' ? 'অডিটোরিয়াম / খেলার মাঠ' : 'Auditorium / Main Field'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'অংশগ্রহণকারী' : 'Target Audience'}
                  </label>
                  <select
                    value={form.audience}
                    onChange={(e) => setForm({ ...form, audience: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {AUDIENCE_PRESETS.map((aud) => (
                      <option key={aud} value={aud}>
                        {aud}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {form.category === 'Custom' && (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ভেন্যু / স্থান' : 'Location / Venue'}
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder={language === 'bn' ? 'অডিটোরিয়াম / খেলার মাঠ' : 'Auditorium / Main Field'}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'বিবরণ (টিভি মোডে দেখাবে)' : 'Description (Shown in TV Mode)'}
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={
                    language === 'bn'
                      ? 'ইভেন্টের মূল আকর্ষণ, সময়সূচি বা বিশেষ নির্দেশনা লিখুন...'
                      : 'Event highlights, schedule details, or instructions...'
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {/* Color Swatches */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'ক্যালেন্ডার ও টিভি থিম কালার' : 'Calendar & TV Color Theme'}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {ALL_COLORS.map((col) => {
                    const tok = EVENT_COLOR_TOKENS[col];
                    const selected = form.colorTheme === col;
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setForm({ ...form, colorTheme: col })}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          selected
                            ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${tok.swatch}`} />
                        <span>{language === 'bn' ? tok.labelBn.split(' ')[0] : col}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Visual Banner Studio for TV Mode */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/60 dark:bg-slate-900/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    {language === 'bn'
                      ? 'টিভি মোড ভিজুয়াল ব্যানার নির্বাচন বা আপলোড'
                      : 'TV Mode Visual Banner Preset or Custom Upload'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={bannerInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleBannerUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingBanner}
                      onClick={() => bannerInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-semibold hover:border-orange-500 cursor-pointer"
                    >
                      {uploadingBanner ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {language === 'bn' ? 'কাস্টম পোস্টার আপলোড' : 'Upload Custom Poster'}
                      </span>
                    </button>
                    {form.bannerImageUrl && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, bannerImageUrl: '' })}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        {language === 'bn' ? 'রিমুভ' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Preset Thumbnails */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {VISUAL_PRESET_META.filter((p) => p.id !== 'none').map((preset) => {
                    const selected = !form.bannerImageUrl && form.visualPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, visualPreset: preset.id, bannerImageUrl: '' })
                        }
                        className={`rounded-lg overflow-hidden border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-orange-500 ring-2 ring-orange-500/40'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {preset.image ? (
                          <img
                            src={preset.image}
                            alt={preset.labelEn}
                            referrerPolicy="no-referrer"
                            className="w-full h-11 object-cover"
                          />
                        ) : (
                          <div className="w-full h-11 bg-gradient-to-br from-orange-500/20 to-slate-800/30 flex items-center justify-center text-[10px] font-bold text-slate-700 dark:text-slate-200">
                            AUTO
                          </div>
                        )}
                        <p className="px-1.5 py-1 text-[10px] font-semibold truncate text-slate-700 dark:text-slate-200">
                          {language === 'bn' ? preset.labelBn.split(' ')[0] : preset.labelEn.split(' ')[0]}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Live TV Banner Mini-Preview */}
                <div className="relative h-28 rounded-xl overflow-hidden bg-slate-950 border border-white/10">
                  {previewBannerInModal ? (
                    <img
                      src={previewBannerInModal}
                      alt="TV Preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${
                        EVENT_COLOR_TOKENS[form.colorTheme].tvGradient
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 text-white">
                    <p className="text-[10px] font-semibold text-orange-300">
                      {language === 'bn' ? 'টিভি মোড লাইভ প্রিভিউ' : 'TV Mode Live Preview'} ·{' '}
                      {formatBDDate(form.startDate, language)}
                    </p>
                    <p className="font-display text-sm font-bold truncate">
                      {(language === 'bn' ? form.titleBn || form.titleEn : form.titleEn || form.titleBn) ||
                        (language === 'bn' ? 'ইভেন্টের শিরোনাম এখানে দেখাবে' : 'Event Title Preview')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Behavior & Broadcast Checkboxes */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={form.allDay}
                    onChange={(e) => setForm({ ...form, allDay: e.target.checked })}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  <span>{language === 'bn' ? 'সারা দিনব্যাপী' : 'All-Day Event'}</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-rose-700 dark:text-rose-300">
                  <input
                    type="checkbox"
                    checked={form.isHoliday}
                    onChange={(e) => setForm({ ...form, isHoliday: e.target.checked })}
                    className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>{language === 'bn' ? 'বিদ্যালয় ছুটি (Holiday)' : 'Mark as School Holiday'}</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-orange-700 dark:text-orange-300">
                  <input
                    type="checkbox"
                    checked={form.showOnTv}
                    onChange={(e) => setForm({ ...form, showOnTv: e.target.checked })}
                    className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  <span>{language === 'bn' ? 'টিভি মোডে ভিজুয়ালসহ দেখান' : 'Broadcast on TV Mode'}</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-amber-700 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={form.tvSpotlight}
                    onChange={(e) =>
                      setForm({ ...form, tvSpotlight: e.target.checked, showOnTv: e.target.checked ? true : form.showOnTv })
                    }
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>{language === 'bn' ? 'টিভি স্পটলাইট পিন' : 'Pin TV Spotlight'}</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {editingEventId
                      ? language === 'bn'
                        ? 'আপডেট সংরক্ষণ করুন'
                        : 'Save Changes'
                      : language === 'bn'
                      ? 'ক্যালেন্ডারে যুক্ত করুন'
                      : 'Add to Calendar'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULLSCREEN LIVE TV MODE PREVIEW OVERLAY (Event Showcase + Birthday Wish Panel) */}
      {tvPreviewOpen && (
        <div
          className={`fixed inset-0 z-[110] flex flex-col justify-between p-5 lg:p-8 overflow-y-auto ${
            tvPreviewTheme === 'dark'
              ? 'bg-slate-950 text-slate-100'
              : 'bg-slate-50 text-slate-900'
          }`}
        >
          {/* Top Broadcast Header */}
          <header
            className={`flex flex-wrap items-center justify-between gap-4 pb-4 border-b ${
              tvPreviewTheme === 'dark' ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-orange-500 dark:text-orange-400">
                {language === 'bn'
                  ? 'একাডেমিক ক্যালেন্ডার ও জন্মদিনের শুভেচ্ছা — লাইভ টিভি ডিসপ্লে প্রিভিউ'
                  : 'Academic Calendar & Birthday Pavilion — Live TV Broadcast Preview'}
              </p>
              <h2
                className={`font-display text-xl lg:text-2xl font-bold mt-0.5 truncate ${
                  tvPreviewTheme === 'dark' ? 'text-white' : 'text-slate-950'
                }`}
              >
                {language === 'bn'
                  ? data.school?.nameBn || "Dreamer's School & College"
                  : data.school?.nameEn || "Dreamer's School & College"}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <TvBroadcastClock
                now={tvClock}
                language={language}
                variant={tvPreviewTheme}
              />

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTvPreviewShowBirthdays((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tvPreviewShowBirthdays
                      ? tvPreviewTheme === 'dark'
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                        : 'border-amber-400 bg-amber-50 text-amber-800'
                      : tvPreviewTheme === 'dark'
                      ? 'border-white/15 text-slate-300 hover:border-white/30'
                      : 'border-slate-300 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  <Cake className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'বার্থডে উইশ' : 'Birthdays'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTvPreviewPaused((p) => !p)}
                  title={tvPreviewPaused ? 'Resume' : 'Pause'}
                  aria-label={tvPreviewPaused ? 'Resume rotation' : 'Pause rotation'}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    tvPreviewTheme === 'dark'
                      ? 'border-white/15 text-slate-300 hover:text-orange-400'
                      : 'border-slate-300 text-slate-700 hover:text-orange-600'
                  }`}
                >
                  {tvPreviewPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => setTvPreviewTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  title="Switch TV Theme"
                  aria-label="Switch TV Theme"
                  className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                    tvPreviewTheme === 'dark'
                      ? 'border-white/15 text-slate-300 hover:text-orange-400'
                      : 'border-slate-300 text-slate-700 hover:text-orange-600'
                  }`}
                >
                  {tvPreviewTheme === 'dark' ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setTvPreviewOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  <span>{language === 'bn' ? 'প্রিভিউ বন্ধ করুন' : 'Close Preview'}</span>
                </button>
              </div>
            </div>
          </header>

          {/* 12-Column Broadcast Stage: Visual Event Showcase + Aesthetic Birthday Wish Panel */}
          <div className="py-6 flex-1 flex items-center">
            <div className="max-w-[1600px] w-full mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
              <div className={tvPreviewShowBirthdays ? 'xl:col-span-8 flex flex-col justify-center' : 'xl:col-span-12 max-w-6xl w-full mx-auto'}>
                <TvEventShowcaseSlide
                  events={tvBroadcastEvents}
                  language={language}
                  variant={tvPreviewTheme}
                  paused={tvPreviewPaused}
                  rotateSeconds={7}
                />
              </div>

              {tvPreviewShowBirthdays && (
                <div className="xl:col-span-4 flex flex-col">
                  <TvBirthdayWishPanel
                    staff={data.staff}
                    students={data.students}
                    schoolName={
                      language === 'bn'
                        ? data.school?.nameBn || "Dreamer's School & College"
                        : data.school?.nameEn || "Dreamer's School & College"
                    }
                    language={language}
                    variant={tvPreviewTheme}
                    paused={tvPreviewPaused}
                    rotateSeconds={6}
                    referenceDate={tvClock}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
