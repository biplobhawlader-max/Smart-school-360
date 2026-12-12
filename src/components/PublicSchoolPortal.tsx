import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  MapPin,
  Menu,
  Monitor,
  Moon,
  Pause,
  Phone,
  Play,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UserPlus,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useSchool } from '../context/SchoolContext';
import {
  DEFAULT_SCHOOL_EIIN,
  DEFAULT_SCHOOL_EMAIL,
  DEFAULT_SCHOOL_ID,
  DEFAULT_SCHOOL_NAME_BN,
  DEFAULT_SCHOOL_NAME_EN,
  resolveGlobalSchoolName,
} from '../lib/firebase';
import {
  fetchPublicPortalSnapshotFromServer,
  lookupPublicVerification,
  normalizeVerificationCode,
  PENDING_PUBLIC_ADMISSION_KEY,
  PendingPublicAdmissionDraft,
  savePendingLoginCampus,
  subscribePublicPortalSnapshot,
} from '../lib/publicPortalSync';
import { sortEventsForTv } from '../lib/academicCalendar';
import { ASSETS } from '../lib/seedData';
import { CLASS_BN, CLASSES_LIST, formatBDDate, getTodayISO } from '../lib/utils';
import {
  PublicCampusDirectoryItem,
  PublicPortalEvent,
  PublicPortalNotice,
  PublicPortalSnapshot,
  PublicVerificationDoc,
} from '../types';
import { InstitutionLogo } from './InstitutionLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { PublicHeroSlider } from './PublicHeroSlider';
import { TvBroadcastClock } from './TvBroadcastClock';
import { TvEventShowcaseSlide, TvNextEventMiniCard } from './TvEventShowcaseSlide';

export type PublicPortalSection = 'home' | 'notices' | 'admissions' | 'verify';

interface PublicSchoolPortalProps {
  initialSection?: PublicPortalSection;
  initialVerifyCode?: string;
  autoLaunchTv?: boolean;
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
}

const DEFAULT_PUBLIC_SNAPSHOT: Omit<PublicPortalSnapshot, 'ownerUid' | 'linkedUserUids'> = {
  schoolId: DEFAULT_SCHOOL_ID,
  nameBn: DEFAULT_SCHOOL_NAME_BN,
  nameEn: DEFAULT_SCHOOL_NAME_EN,
  eiin: DEFAULT_SCHOOL_EIIN,
  boardName: 'মাধ্যমিক ও উচ্চমাধ্যমিক শিক্ষা বোর্ড, ঢাকা',
  establishedYear: '1998',
  address: 'বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা-১২০৯',
  phone: '+880 1711-004582',
  email: DEFAULT_SCHOOL_EMAIL,
  academicYear: '2026',
  principalNameBn: 'অধ্যক্ষ মোঃ আবদুর রহমান',
  principalNameEn: 'Principal Md. Abdur Rahman',
  principalMessageBn:
    'মানসম্মত শিক্ষা, নৈতিক মূল্যবোধ এবং আধুনিক ডিজিটাল ব্যবস্থাপনার সমন্বয়ে প্রতিটি শিক্ষার্থীকে আগামীর যোগ্য নাগরিক হিসেবে গড়ে তোলাই আমাদের লক্ষ্য। অভিভাবক, শিক্ষক ও প্রশাসনের স্বচ্ছ সংযোগ আমাদের বিদ্যালয়কে একটি আধুনিক মডেল শিক্ষা প্রতিষ্ঠানে পরিণত করেছে।',
  principalMessageEn:
    'Our mission is to unite academic rigor, moral character, and transparent digital governance so every student thrives. Real-time attendance, board-standard assessment, and open guardian collaboration set the benchmark for a model institution.',
  admissionOpen: true,
  admissionDeadline: '2026-12-31',
  admissionFeeDefault: 500,
  admissionClasses: ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
  stats: {
    totalStudents: 1240,
    totalTeachers: 48,
    passRatePercent: 98,
    activeClasses: 10,
  },
  publicNotices: [],
  publicEvents: [],
  sampleVerificationCodes: [],
};

export const PublicSchoolPortal: React.FC<PublicSchoolPortalProps> = ({
  initialSection = 'home',
  initialVerifyCode = '',
  autoLaunchTv = false,
  isPreviewMode = false,
  onExitPreview,
}) => {
  const {
    firebaseUser,
    data,
    schoolId,
    signIn,
    signInWithCredentials,
    authLoading,
    authError,
    clearAuthError,
    language,
    setLanguage,
    darkMode,
    toggleDarkMode,
    createRecord,
    pushToast,
    syncPublicPortal,
    actualRole,
  } = useSchool();

  const [section, setSection] = useState<PublicPortalSection>(
    initialVerifyCode ? 'verify' : initialSection
  );
  const [tvMode, setTvMode] = useState<boolean>(autoLaunchTv);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [principalImgFailed, setPrincipalImgFailed] = useState(false);

  // Live Public Snapshot from Firestore (falls back cleanly to live authenticated data in preview mode or defaults)
  const [publicSnapshot, setPublicSnapshot] = useState<PublicPortalSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(true);
  const [syncingPortal, setSyncingPortal] = useState(false);

  // Notice Board filters
  const [noticeCategory, setNoticeCategory] = useState<string>('All');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [selectedNotice, setSelectedNotice] = useState<PublicPortalNotice | null>(null);

  // Verification Portal state
  const [verifyInput, setVerifyInput] = useState(initialVerifyCode);
  const [verifying, setVerifying] = useState(false);
  const [verifyChecked, setVerifyChecked] = useState(false);
  const [verifiedDoc, setVerifiedDoc] = useState<PublicVerificationDoc | null>(null);

  // Public Online Admission state
  const [admForm, setAdmForm] = useState({
    applicantNameBn: '',
    applicantNameEn: '',
    targetClass: 'Class 6',
    group: 'General' as 'General' | 'Science' | 'Humanities' | 'Business Studies',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    dob: '',
    bloodGroup: 'B+',
    guardianName: '',
    guardianPhone: '',
    guardianRelation: 'Father',
    address: '',
    previousSchool: '',
    previousGpa: '',
    paymentMethod: 'bKash' as 'Cash' | 'bKash' | 'Nagad' | 'Bank' | 'Unpaid',
    paymentTrxId: '',
  });
  const [admError, setAdmError] = useState('');
  const [admSubmitting, setAdmSubmitting] = useState(false);
  const [admSubmittedCode, setAdmSubmittedCode] = useState('');
  const [trackInput, setTrackInput] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackResult, setTrackResult] = useState<PublicVerificationDoc | null>(null);
  const [trackSearched, setTrackSearched] = useState(false);

  // TV Mode clock & carousel
  const [tvClock, setTvClock] = useState<Date>(() => new Date());
  const [tvChannel, setTvChannel] = useState<'events' | 'notices'>('events');
  const [tvSlideIdx, setTvSlideIdx] = useState(0);
  const [tvPaused, setTvPaused] = useState(false);

  // Honor ?campus=<id> query parameter initially AND allow public visitors to switch between active campuses freely
  const [selectedCampusId, setSelectedCampusId] = useState<string>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('campus')?.trim();
      return raw && /^[a-zA-Z0-9_-]{3,80}$/.test(raw) ? raw : DEFAULT_SCHOOL_ID;
    } catch {
      return DEFAULT_SCHOOL_ID;
    }
  });
  const [mainDirectorySnapshot, setMainDirectorySnapshot] = useState<PublicPortalSnapshot | null>(
    null
  );

  // Outside preview mode, never leak another Chrome tab's admin localStorage branch campus into the public homepage
  const activePortalSchoolId = isPreviewMode
    ? schoolId || DEFAULT_SCHOOL_ID
    : selectedCampusId || DEFAULT_SCHOOL_ID;

  const handleSelectPublicCampus = (nextCampusId: string) => {
    const cleanId = nextCampusId.trim();
    if (!cleanId || !/^[a-zA-Z0-9_-]{3,128}$/.test(cleanId)) return;
    setSelectedCampusId(cleanId);
    savePendingLoginCampus(cleanId);
    try {
      const url = new URL(window.location.href);
      if (cleanId === DEFAULT_SCHOOL_ID) {
        url.searchParams.delete('campus');
      } else {
        url.searchParams.set('campus', cleanId);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history update restrictions
    }
  };

  // Subscribe to Main Campus public directory when viewing a branch so visitors can always switch across all campuses
  useEffect(() => {
    if (activePortalSchoolId === DEFAULT_SCHOOL_ID) {
      setMainDirectorySnapshot(null);
      return;
    }
    let active = true;
    const unsub = subscribePublicPortalSnapshot(DEFAULT_SCHOOL_ID, (snap) => {
      if (active) setMainDirectorySnapshot(snap);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [activePortalSchoolId]);

  const campusDirectoryOptions = useMemo<PublicCampusDirectoryItem[]>(() => {
    const rawList =
      (activePortalSchoolId === DEFAULT_SCHOOL_ID
        ? publicSnapshot?.campusDirectory
        : mainDirectorySnapshot?.campusDirectory) ||
      publicSnapshot?.campusDirectory ||
      [];

    const byId = new Map<string, PublicCampusDirectoryItem>();
    for (const item of rawList) {
      if (item && typeof item.schoolId === 'string' && item.schoolId.trim()) {
        byId.set(item.schoolId, item);
      }
    }

    if (!byId.has(DEFAULT_SCHOOL_ID)) {
      const mainRef =
        activePortalSchoolId === DEFAULT_SCHOOL_ID ? publicSnapshot : mainDirectorySnapshot;
      byId.set(DEFAULT_SCHOOL_ID, {
        schoolId: DEFAULT_SCHOOL_ID,
        nameBn: resolveGlobalSchoolName(mainRef?.nameBn, DEFAULT_SCHOOL_NAME_BN),
        nameEn: resolveGlobalSchoolName(mainRef?.nameEn, DEFAULT_SCHOOL_NAME_EN),
        campusCode: 'MAIN',
        campusCity: '',
        isMainCampus: true,
      });
    }

    if (activePortalSchoolId && !byId.has(activePortalSchoolId) && publicSnapshot) {
      byId.set(activePortalSchoolId, {
        schoolId: activePortalSchoolId,
        nameBn: resolveGlobalSchoolName(publicSnapshot.nameBn, DEFAULT_SCHOOL_NAME_BN),
        nameEn: resolveGlobalSchoolName(publicSnapshot.nameEn, DEFAULT_SCHOOL_NAME_EN),
        campusCode: 'BRANCH',
        campusCity: '',
        isMainCampus: false,
      });
    }

    return Array.from(byId.values()).sort((a, b) => {
      const aMain = a.schoolId === DEFAULT_SCHOOL_ID || a.isMainCampus ? 0 : 1;
      const bMain = b.schoolId === DEFAULT_SCHOOL_ID || b.isMainCampus ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return (a.nameEn || a.nameBn).localeCompare(b.nameEn || b.nameBn);
    });
  }, [activePortalSchoolId, publicSnapshot, mainDirectorySnapshot]);

  // Subscribe to live non-PII public_portal/{activePortalSchoolId} + refresh from server on tab focus
  useEffect(() => {
    setLoadingSnapshot(true);
    let active = true;
    const unsub = subscribePublicPortalSnapshot(
      activePortalSchoolId,
      (snap) => {
        if (active) setPublicSnapshot(snap);
      },
      () => {
        if (active) setLoadingSnapshot(false);
      }
    );

    const refreshFromServer = () => {
      if (document.visibilityState === 'hidden') return;
      void fetchPublicPortalSnapshotFromServer(activePortalSchoolId).then((fresh) => {
        if (active && fresh) {
          setPublicSnapshot(fresh);
          setLoadingSnapshot(false);
        }
      });
    };

    window.addEventListener('focus', refreshFromServer);
    document.addEventListener('visibilitychange', refreshFromServer);

    return () => {
      active = false;
      unsub();
      window.removeEventListener('focus', refreshFromServer);
      document.removeEventListener('visibilitychange', refreshFromServer);
    };
  }, [activePortalSchoolId]);

  // Auto-run verification if ?verify=CODE was present in URL
  useEffect(() => {
    if (!initialVerifyCode) return;
    setSection('verify');
    setVerifyInput(initialVerifyCode);
    void runVerificationLookup(initialVerifyCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialVerifyCode]);

  // TV clock & auto-rotate
  useEffect(() => {
    if (!tvMode) return;
    const clockId = window.setInterval(() => setTvClock(new Date()), 1000);
    return () => window.clearInterval(clockId);
  }, [tvMode]);

  const effectivePortal = useMemo(() => {
    // If logged in and viewing the matching campus, merge fresh live collection data seamlessly
    if (firebaseUser && data.school && data.school.id === activePortalSchoolId) {
      const liveNotices: PublicPortalNotice[] = [...data.notices]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 12)
        .map((n) => ({
          id: n.id,
          title: n.title,
          content: n.content,
          category: n.category,
          date: n.date,
          authorName: n.authorName,
        }));
      const activeStudents = data.students.filter((s) => s.status === 'Active').length;
      const activeTeachers = data.staff.filter((s) => s.status === 'Active').length;
      const passed = data.marks.filter((m) => m.passed).length;
      const snapshotPassRate = Number(publicSnapshot?.stats?.passRatePercent ?? 0);
      const passRate =
        data.marks.length > 0
          ? Math.round((passed / data.marks.length) * 100)
          : snapshotPassRate > 0 && snapshotPassRate <= 100
          ? snapshotPassRate
          : DEFAULT_PUBLIC_SNAPSHOT.stats!.passRatePercent;
      const liveSampleCodes = [
        ...data.certificates.slice(0, 2).map((c) => c.certificateNo),
        ...data.fees.filter((f) => f.paidAmount > 0).slice(0, 2).map((f) => f.invoiceNo),
        ...data.admissions.slice(0, 2).map((a) => a.applicationNo),
      ].slice(0, 6);

      const liveEvents: PublicPortalEvent[] = sortEventsForTv(
        (data.academicEvents || []).filter((ev) => ev.showOnTv !== false)
      )
        .slice(0, 15)
        .map((ev) => ({
          id: ev.id,
          titleBn: ev.titleBn,
          titleEn: ev.titleEn,
          description: ev.description,
          startDate: ev.startDate,
          endDate: ev.endDate,
          startTime: ev.startTime,
          endTime: ev.endTime,
          allDay: ev.allDay,
          category: ev.category,
          customCategoryLabel: ev.customCategoryLabel,
          colorTheme: ev.colorTheme,
          visualPreset: ev.visualPreset,
          bannerImageUrl: ev.bannerImageUrl,
          location: ev.location,
          audience: ev.audience,
          isHoliday: ev.isHoliday,
          tvSpotlight: ev.tvSpotlight,
        }));

      const snapshotStudents = Number(publicSnapshot?.stats?.totalStudents ?? 0);
      const snapshotTeachers = Number(publicSnapshot?.stats?.totalTeachers ?? 0);

      return {
        ...DEFAULT_PUBLIC_SNAPSHOT,
        ...publicSnapshot,
        nameBn: resolveGlobalSchoolName(data.school.nameBn, DEFAULT_SCHOOL_NAME_BN),
        nameEn: resolveGlobalSchoolName(data.school.nameEn, DEFAULT_SCHOOL_NAME_EN),
        eiin: data.school.eiin || DEFAULT_PUBLIC_SNAPSHOT.eiin,
        address: data.school.address || DEFAULT_PUBLIC_SNAPSHOT.address,
        phone: data.school.phone || DEFAULT_PUBLIC_SNAPSHOT.phone,
        email: data.school.email || DEFAULT_PUBLIC_SNAPSHOT.email,
        academicYear: data.school.academicYear || DEFAULT_PUBLIC_SNAPSHOT.academicYear,
        stats: {
          totalStudents: activeStudents > 0 ? activeStudents : snapshotStudents,
          totalTeachers: activeTeachers > 0 ? activeTeachers : snapshotTeachers,
          passRatePercent: passRate,
          activeClasses: Math.max(
            6,
            new Set(data.students.map((s) => s.className).filter(Boolean)).size
          ),
        },
        publicNotices: liveNotices.length > 0 ? liveNotices : publicSnapshot?.publicNotices || [],
        publicEvents: liveEvents.length > 0 ? liveEvents : publicSnapshot?.publicEvents || [],
        sampleVerificationCodes:
          liveSampleCodes.length > 0
            ? liveSampleCodes
            : publicSnapshot?.sampleVerificationCodes || [],
      };
    }

    if (publicSnapshot) {
      const rawStats = publicSnapshot.stats;
      const parsedStudents = Number(rawStats?.totalStudents);
      const parsedTeachers = Number(rawStats?.totalTeachers);
      const parsedPassRate = Number(rawStats?.passRatePercent);
      const parsedClasses = Number(rawStats?.activeClasses);
      const normalizedStats = {
        totalStudents: Number.isFinite(parsedStudents)
          ? parsedStudents
          : DEFAULT_PUBLIC_SNAPSHOT.stats!.totalStudents,
        totalTeachers: Number.isFinite(parsedTeachers)
          ? parsedTeachers
          : DEFAULT_PUBLIC_SNAPSHOT.stats!.totalTeachers,
        passRatePercent:
          Number.isFinite(parsedPassRate) && parsedPassRate > 0 && parsedPassRate <= 100
            ? parsedPassRate
            : DEFAULT_PUBLIC_SNAPSHOT.stats!.passRatePercent,
        activeClasses:
          Number.isFinite(parsedClasses) && parsedClasses > 0
            ? parsedClasses
            : DEFAULT_PUBLIC_SNAPSHOT.stats!.activeClasses,
      };

      return {
        ...DEFAULT_PUBLIC_SNAPSHOT,
        ...publicSnapshot,
        nameBn: resolveGlobalSchoolName(publicSnapshot.nameBn, DEFAULT_SCHOOL_NAME_BN),
        nameEn: resolveGlobalSchoolName(publicSnapshot.nameEn, DEFAULT_SCHOOL_NAME_EN),
        stats: normalizedStats,
        publicNotices: publicSnapshot.publicNotices || [],
        publicEvents: publicSnapshot.publicEvents || [],
        sampleVerificationCodes: publicSnapshot.sampleVerificationCodes || [],
      };
    }

    return DEFAULT_PUBLIC_SNAPSHOT;
  }, [firebaseUser, data, publicSnapshot, activePortalSchoolId]);

  const publicNotices = effectivePortal.publicNotices || [];
  const publicEvents = useMemo(
    () => sortEventsForTv(effectivePortal.publicEvents || []),
    [effectivePortal.publicEvents]
  );

  // Auto-switch between visual Calendar Events and Notices in Public TV Mode
  useEffect(() => {
    if (!tvMode || tvPaused) return;
    if (publicEvents.length === 0) {
      setTvChannel('notices');
      if (publicNotices.length <= 1) return;
      const id = window.setInterval(() => {
        setTvSlideIdx((prev) => (prev + 1) % publicNotices.length);
      }, 6500);
      return () => window.clearInterval(id);
    }
    const id = window.setInterval(() => {
      if (publicNotices.length > 0) {
        setTvChannel((prev) => {
          if (prev === 'notices') {
            setTvSlideIdx((s) => (s + 1) % publicNotices.length);
            return 'events';
          }
          return 'notices';
        });
      }
    }, 12000);
    return () => window.clearInterval(id);
  }, [tvMode, tvPaused, publicNotices.length, publicEvents.length]);

  const filteredNotices = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    return publicNotices.filter((n) => {
      const catOk = noticeCategory === 'All' || n.category === noticeCategory;
      const searchOk =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.authorName.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [publicNotices, noticeCategory, noticeSearch]);

  const schoolDisplayName =
    language === 'bn'
      ? effectivePortal.nameBn || effectivePortal.nameEn
      : effectivePortal.nameEn || effectivePortal.nameBn;

  const eiinLabel = effectivePortal.eiin.toUpperCase().startsWith('EIIN')
    ? effectivePortal.eiin
    : `EIIN-${effectivePortal.eiin}`;

  const publicPortalUrl = useMemo(() => {
    try {
      const base = `${window.location.origin}${window.location.pathname}`;
      return activePortalSchoolId && activePortalSchoolId !== DEFAULT_SCHOOL_ID
        ? `${base}?campus=${encodeURIComponent(activePortalSchoolId)}`
        : base;
    } catch {
      return 'https://smartschool360.edu.bd';
    }
  }, [activePortalSchoolId]);

  const canSyncPortal =
    Boolean(firebaseUser) &&
    ['super_admin', 'principal', 'vice_principal', 'admin'].includes(actualRole);

  const handleManualSync = async () => {
    if (!canSyncPortal) return;
    setSyncingPortal(true);
    try {
      const res = await syncPublicPortal();
      const fresh = await fetchPublicPortalSnapshotFromServer(activePortalSchoolId);
      if (fresh) setPublicSnapshot(fresh);
      pushToast({
        title:
          language === 'bn'
            ? 'পাবলিক স্কুল পোর্টাল আপডেট হয়েছে'
            : 'Public School Portal synced',
        message:
          language === 'bn'
            ? `${res.syncedVerifications}টি ডকুমেন্ট QR যাচাইয়ের জন্য যুক্ত হয়েছে।`
            : `${res.syncedVerifications} documents indexed for public QR verification.`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সিঙ্ক ব্যর্থ হয়েছে' : 'Portal sync failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSyncingPortal(false);
    }
  };

  async function runVerificationLookup(raw: string) {
    const clean = normalizeVerificationCode(raw);
    if (!clean) {
      setVerifiedDoc(null);
      setVerifyChecked(false);
      return;
    }
    setVerifying(true);
    setVerifyChecked(false);
    try {
      const found = await lookupPublicVerification(clean);
      if (found) {
        setVerifiedDoc(found);
      } else if (firebaseUser) {
        // Fallback inside authenticated preview mode if document wasn't synced yet
        const cert = data.certificates.find(
          (c) => normalizeVerificationCode(c.certificateNo) === clean
        );
        const fee = data.fees.find((f) => normalizeVerificationCode(f.invoiceNo) === clean);
        const adm = data.admissions.find(
          (a) => normalizeVerificationCode(a.applicationNo) === clean
        );
        if (cert) {
          setVerifiedDoc({
            schoolId: cert.schoolId,
            ownerUid: cert.ownerUid,
            linkedUserUids: cert.linkedUserUids,
            code: clean,
            docType: 'Certificate',
            title: cert.certificateType,
            holderNameBn: cert.studentNameBn,
            holderNameEn: cert.studentNameEn,
            className: cert.className,
            rollOrCode: `Roll ${cert.roll} · ${cert.studentCode}`,
            issueDate: cert.issueDate,
            status: cert.status,
            metaSummary: `Session ${cert.session}${cert.gpa ? ` · GPA ${cert.gpa}` : ''}`,
            schoolNameBn: effectivePortal.nameBn,
            schoolNameEn: effectivePortal.nameEn,
            eiin: effectivePortal.eiin,
          });
        } else if (fee) {
          setVerifiedDoc({
            schoolId: fee.schoolId,
            ownerUid: fee.ownerUid,
            linkedUserUids: fee.linkedUserUids,
            code: clean,
            docType: 'Fee Receipt',
            title: `${fee.category} Fee Receipt`,
            holderNameBn: fee.studentName,
            holderNameEn: fee.studentName,
            className: fee.className,
            rollOrCode: fee.studentCode || fee.invoiceNo,
            issueDate: fee.paidDate || fee.dueDate,
            status: fee.status,
            metaSummary: `Paid ৳${fee.paidAmount.toLocaleString('en-US')} / ৳${fee.amount.toLocaleString('en-US')}`,
            schoolNameBn: effectivePortal.nameBn,
            schoolNameEn: effectivePortal.nameEn,
            eiin: effectivePortal.eiin,
          });
        } else if (adm) {
          setVerifiedDoc({
            schoolId: adm.schoolId,
            ownerUid: adm.ownerUid,
            linkedUserUids: adm.linkedUserUids,
            code: clean,
            docType: 'Admission',
            title: `Online Admission (${adm.academicYear})`,
            holderNameBn: adm.applicantNameBn,
            holderNameEn: adm.applicantNameEn,
            className: adm.targetClass,
            rollOrCode: adm.meritRank ? `Merit #${adm.meritRank}` : adm.applicationNo,
            issueDate: adm.appliedDate,
            status: adm.status,
            metaSummary: `${adm.group} · Payment: ${adm.paymentStatus}`,
            schoolNameBn: effectivePortal.nameBn,
            schoolNameEn: effectivePortal.nameEn,
            eiin: effectivePortal.eiin,
          });
        } else {
          setVerifiedDoc(null);
        }
      } else {
        setVerifiedDoc(null);
      }
    } finally {
      setVerifying(false);
      setVerifyChecked(true);
    }
  }

  const handleTrackAdmission = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeVerificationCode(trackInput);
    if (!clean) return;
    setTrackLoading(true);
    setTrackSearched(false);
    try {
      const res = await lookupPublicVerification(clean);
      setTrackResult(res);
    } finally {
      setTrackLoading(false);
      setTrackSearched(true);
    }
  };

  const handlePublicAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmError('');

    const nameBn = admForm.applicantNameBn.trim();
    const nameEn = admForm.applicantNameEn.trim();
    const guardian = admForm.guardianName.trim();
    const phone = admForm.guardianPhone.trim();

    if (!nameBn || !nameEn || !guardian || !phone) {
      setAdmError(
        language === 'bn'
          ? 'শিক্ষার্থীর বাংলা ও ইংরেজি নাম, অভিভাবকের নাম এবং মোবাইল নম্বর পূরণ করুন।'
          : 'Please complete student name (Bangla & English), guardian name, and phone number.'
      );
      return;
    }

    const digitsOnly = phone.replace(/\D/g, '');
    if (digitsOnly.length < 10 || digitsOnly.length > 14) {
      setAdmError(
        language === 'bn'
          ? 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।'
          : 'Please enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).'
      );
      return;
    }

    const feeDefault = effectivePortal.admissionFeeDefault || 500;

    if (firebaseUser) {
      setAdmSubmitting(true);
      try {
        const year = effectivePortal.academicYear || '2026';
        const appNo = `ADM-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
        const paymentStatus =
          admForm.paymentMethod !== 'Unpaid' && admForm.paymentTrxId.trim().length >= 4
            ? 'Pending Verification'
            : 'Unpaid';

        await createRecord('admissions', {
          applicationNo: appNo,
          academicYear: year,
          applicantNameBn: nameBn.slice(0, 120),
          applicantNameEn: nameEn.slice(0, 120),
          targetClass: admForm.targetClass,
          group: admForm.group,
          gender: admForm.gender,
          dob: admForm.dob.slice(0, 30),
          bloodGroup: admForm.bloodGroup.slice(0, 10),
          guardianName: guardian.slice(0, 120),
          guardianPhone: phone.slice(0, 30),
          guardianRelation: admForm.guardianRelation.slice(0, 40),
          address: admForm.address.trim().slice(0, 250),
          previousSchool: admForm.previousSchool.trim().slice(0, 150),
          previousGpa: admForm.previousGpa.trim().slice(0, 20),
          applicationFee: feeDefault,
          paymentMethod: admForm.paymentMethod,
          paymentTrxId: admForm.paymentTrxId.trim().slice(0, 60),
          paymentStatus,
          status: 'Submitted',
          appliedDate: getTodayISO(),
          remarks: 'Submitted via Public School Portal',
        });

        setAdmSubmittedCode(appNo);
        setAdmForm((prev) => ({
          ...prev,
          applicantNameBn: '',
          applicantNameEn: '',
          guardianName: '',
          guardianPhone: '',
          address: '',
          previousSchool: '',
          previousGpa: '',
          paymentTrxId: '',
        }));
      } catch (err) {
        setAdmError(err instanceof Error ? err.message : String(err));
      } finally {
        setAdmSubmitting(false);
      }
      return;
    }

    // Unauthenticated applicant: save draft safely in sessionStorage (with target branch campus) and trigger Google verification sign-in
    const draft: PendingPublicAdmissionDraft = {
      targetCampusId: activePortalSchoolId,
      applicantNameBn: nameBn,
      applicantNameEn: nameEn,
      targetClass: admForm.targetClass,
      group: admForm.group,
      gender: admForm.gender,
      dob: admForm.dob,
      bloodGroup: admForm.bloodGroup,
      guardianName: guardian,
      guardianPhone: phone,
      guardianRelation: admForm.guardianRelation,
      address: admForm.address.trim(),
      previousSchool: admForm.previousSchool.trim(),
      previousGpa: admForm.previousGpa.trim(),
      paymentMethod: admForm.paymentMethod,
      paymentTrxId: admForm.paymentTrxId.trim(),
      applicationFee: feeDefault,
      createdAtIso: new Date().toISOString(),
    };
    try {
      sessionStorage.setItem(PENDING_PUBLIC_ADMISSION_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage error
    }
    savePendingLoginCampus(activePortalSchoolId);
    await signIn();
  };

  // Fullscreen Reception TV / Digital Notice Board Mode (Accessible without login!)
  if (tvMode) {
    const activeNotice = publicNotices[tvSlideIdx] || null;
    const stats = effectivePortal.stats || DEFAULT_PUBLIC_SNAPSHOT.stats!;

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-6 lg:p-10 select-none">
        {/* Top Broadcast Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
          <div className="flex items-center gap-4">
            <InstitutionLogo
              src={data.school?.branding?.logoDataUrl}
              alt={schoolDisplayName}
              size="md"
            />
            <div>
              <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-white">
                {schoolDisplayName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {eiinLabel} · {effectivePortal.boardName || 'Dhaka Education Board'} ·{' '}
                {language === 'bn'
                  ? `শিক্ষাবর্ষ ${effectivePortal.academicYear}`
                  : `Session ${effectivePortal.academicYear}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <TvBroadcastClock now={tvClock} language={language} variant="dark" />

            <button
              type="button"
              onClick={() => setTvMode(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 px-4 py-2.5 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              {language === 'bn' ? 'টিভি মোড বন্ধ করুন' : 'Exit TV Mode'}
            </button>
          </div>
        </div>

        {/* Main Broadcast Grid */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 py-8 items-stretch">
          {/* Featured Live Calendar Visuals & Notice Carousel */}
          <div className="lg:col-span-8 rounded-3xl border border-white/10 bg-slate-900/70 p-6 lg:p-8 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-950/70 border border-white/10">
                  {publicEvents.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTvChannel('events')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        tvChannel === 'events'
                          ? 'bg-orange-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>
                        {language === 'bn' ? 'একাডেমিক ক্যালেন্ডার ইভেন্ট' : 'Calendar Events'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTvChannel('notices')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      tvChannel === 'notices' || publicEvents.length === 0
                        ? 'bg-orange-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>
                      {language === 'bn' ? 'অফিসিয়াল নোটিশ বোর্ড' : 'Official Notices'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTvPaused((p) => !p)}
                    aria-label={tvPaused ? 'Resume slideshow' : 'Pause slideshow'}
                    className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300 cursor-pointer"
                  >
                    {tvPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  {tvChannel === 'notices' && publicNotices.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setTvSlideIdx(
                            (prev) => (prev - 1 + publicNotices.length) % publicNotices.length
                          )
                        }
                        aria-label="Previous notice"
                        className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTvSlideIdx((prev) => (prev + 1) % publicNotices.length)
                        }
                        aria-label="Next notice"
                        className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {tvChannel === 'events' && publicEvents.length > 0 ? (
                <TvEventShowcaseSlide
                  events={publicEvents}
                  language={language}
                  variant="dark"
                  paused={tvPaused}
                  rotateSeconds={6}
                />
              ) : activeNotice ? (
                <div className="mt-4">
                  <div className="text-sm text-slate-400 flex items-center gap-2">
                    <span className="text-orange-300 font-medium">{activeNotice.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatBDDate(activeNotice.date, language)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeNotice.authorName}</span>
                  </div>
                  <h2 className="mt-4 font-display text-3xl lg:text-5xl font-bold leading-tight text-white text-balance">
                    {activeNotice.title}
                  </h2>
                  <p className="mt-6 text-lg lg:text-xl leading-relaxed text-slate-300 max-w-3xl">
                    {activeNotice.content}
                  </p>
                </div>
              ) : (
                <div className="mt-8">
                  <h2 className="font-display text-3xl lg:text-4xl font-bold text-white">
                    {language === 'bn'
                      ? `${effectivePortal.nameBn}-এ আপনাকে স্বাগতম`
                      : `Welcome to ${effectivePortal.nameEn}`}
                  </h2>
                  <p className="mt-4 text-lg text-slate-300 max-w-2xl leading-relaxed">
                    {language === 'bn'
                      ? effectivePortal.principalMessageBn
                      : effectivePortal.principalMessageEn}
                  </p>
                </div>
              )}
            </div>

            {effectivePortal.admissionOpen && (
              <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-orange-400">
                    {language === 'bn'
                      ? `অনলাইন ভর্তি কার্যক্রম ${effectivePortal.academicYear} চলমান`
                      : `Online Admissions ${effectivePortal.academicYear} Open`}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {language === 'bn'
                      ? `আবেদনের শেষ তারিখ: ${formatBDDate(effectivePortal.admissionDeadline || '2026-12-31', 'bn')}`
                      : `Application Deadline: ${formatBDDate(effectivePortal.admissionDeadline || '2026-12-31', 'en')}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTvMode(false);
                    setSection('admissions');
                  }}
                  className="btn-3d-orange rounded-xl px-5 py-2.5 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'অনলাইন আবেদন খুলুন' : 'Open Online Admission'}
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Next Visual Event Card + Live Institutional Metrics + Scannable Portal QR */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-5">
            {tvChannel !== 'events' && publicEvents.length > 0 && (
              <TvNextEventMiniCard
                event={publicEvents[0]}
                language={language}
                variant="dark"
                onOpenSlide={() => setTvChannel('events')}
              />
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">
                  {language === 'bn' ? 'সক্রিয় শিক্ষার্থী' : 'Active Students'}
                </p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
                  {stats.totalStudents.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">
                  {language === 'bn' ? 'শিক্ষকমণ্ডলী' : 'Faculty & Staff'}
                </p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
                  {stats.totalTeachers.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">
                  {language === 'bn' ? 'পাসের হার' : 'Pass Rate'}
                </p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-emerald-400">
                  {stats.passRatePercent}%
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <p className="text-xs text-slate-400">
                  {language === 'bn' ? 'সক্রিয় শ্রেণি' : 'Active Classes'}
                </p>
                <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-orange-400">
                  {stats.activeClasses}
                </p>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-6 flex items-center gap-5">
              <div className="rounded-2xl bg-white p-3 shrink-0">
                <QRCodeSVG value={publicPortalUrl} size={96} level="M" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                  {language === 'bn'
                    ? 'স্ক্যান করে পোর্টালে প্রবেশ করুন'
                    : 'Scan for Public Portal'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {language === 'bn'
                    ? 'অনলাইন ভর্তি, লাইভ নোটিশ ও QR সনদ যাচাই করতে মোবাইল দিয়ে স্ক্যান করুন।'
                    : 'Scan on your phone for online admissions, live notices, and instant QR verification.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Contact Bar */}
        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <span>
            {effectivePortal.address} · {effectivePortal.phone}
          </span>
          <span>{effectivePortal.email}</span>
        </div>
      </div>
    );
  }

  const stats = effectivePortal.stats || DEFAULT_PUBLIC_SNAPSHOT.stats!;
  const navItems: Array<{ id: PublicPortalSection | 'tv'; bn: string; en: string }> = [
    { id: 'home', bn: 'হোম', en: 'Home' },
    { id: 'notices', bn: 'নোটিশ বোর্ড', en: 'Notices' },
    { id: 'admissions', bn: 'অনলাইন ভর্তি', en: 'Admissions' },
    { id: 'verify', bn: 'সনদ যাচাই', en: 'Verify QR' },
    { id: 'tv', bn: 'টিভি মোড', en: 'TV Mode' },
  ];

  const handleNavClick = (id: PublicPortalSection | 'tv') => {
    setMobileNavOpen(false);
    if (id === 'tv') {
      setTvMode(true);
      return;
    }
    setSection(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const modelPillars =
    language === 'bn'
      ? [
          {
            num: '01.',
            title: 'স্মার্ট QR উপস্থিতি ও ক্যাম্পাস নিরাপত্তা',
            desc: 'শিক্ষার্থী ইন/আউট QR স্ক্যান, অনুপস্থিতিতে অভিভাবকের হোয়াটসঅ্যাপ ও SMS অ্যালার্ট, ডিজিটাল ভিজিটর রেজিস্টার এবং আর্লি-লিভ গেট পাস।',
            span: 'lg:col-span-7',
          },
          {
            num: '02.',
            title: 'বোর্ড মানের ফলাফল ও QR সনদ যাচাই',
            desc: '৪র্থ বিষয়ের বোনাস পয়েন্টসহ এনসিটিবি GPA হিসাব, ট্যাবুলেশন শিট, প্রশংসাপত্র, টিসি ও তাৎক্ষণিক পাবলিক QR ভেরিফিকেশন।',
            span: 'lg:col-span-5',
          },
          {
            num: '03.',
            title: 'bKash/Nagad ফিন্যান্স ও বকেয়া ব্যবস্থাপনা',
            desc: 'অটো মাসিক বিলিং, মেধাবৃত্তি ও ফি মওকুফ, TrxID যাচাইকরণ এবং QR মানি রিসিপ্ট।',
            span: 'lg:col-span-5',
          },
          {
            num: '04.',
            title: 'প্রেডিক্টিভ অ্যাট-রিস্ক অ্যানালিটিক্স ও ডায়েরি',
            desc: 'দুর্বল ও অনুপস্থিত শিক্ষার্থী আগাম শনাক্তকরণ, শ্রেণি × বিষয় পারফরম্যান্স হিটম্যাপ, বদলি শিক্ষক রুটিন এবং অভিভাবকের ডিজিটাল ডায়েরি।',
            span: 'lg:col-span-7',
          },
        ]
      : [
          {
            num: '01.',
            title: 'QR Attendance & Campus Security',
            desc: 'Instant student check-in/out scanning, parent WhatsApp & SMS absence alerts, digital visitor register, and early-leave gate passes.',
            span: 'lg:col-span-7',
          },
          {
            num: '02.',
            title: 'Board-Standard Results & QR Certificates',
            desc: 'NCTB GPA engine with 4th-subject bonus points, master tabulation sheets, official TC/Testimonials, and public QR verification.',
            span: 'lg:col-span-5',
          },
          {
            num: '03.',
            title: 'Smart BDT Finance & bKash/Nagad Verify',
            desc: 'Automated monthly billing, merit waivers, transaction verification workflow, and QR money receipts.',
            span: 'lg:col-span-5',
          },
          {
            num: '04.',
            title: 'Predictive At-Risk Analytics & Daily Diary',
            desc: 'Early warning risk scoring, Class × Subject heatmaps, substitute teacher proxy routing, and parent-acknowledged student diaries.',
            span: 'lg:col-span-7',
          },
        ];

  const rolePortals =
    language === 'bn'
      ? [
          {
            title: 'অধ্যক্ষ ও প্রশাসন',
            desc: 'সম্পূর্ণ ক্যাম্পাস কমান্ড সেন্টার, রোল ডেলিগেশন, অ্যানালিটিক্স হিটম্যাপ ও অডিট লগ।',
          },
          {
            title: 'শিক্ষকমণ্ডলী',
            desc: 'QR হাজিরা, দৈনিক ডায়েরি, বদলি ক্লাস রুটিন, নম্বর এন্ট্রি ও অনলাইন MCQ কুইজ।',
          },
          {
            title: 'অভিভাবক পোর্টাল',
            desc: 'সন্তানের উপস্থিতি, ডায়েরি (Seen), ফি পেমেন্ট রিসিপ্ট ও পরীক্ষার রেজাল্ট কার্ড।',
          },
          {
            title: 'শিক্ষার্থী পোর্টাল',
            desc: 'ডিজিটাল ক্লাস রুটিন, LMS লেকচার নোট, টাইমড অনলাইন কুইজ ও মেরিট স্কোরবোর্ড।',
          },
        ]
      : [
          {
            title: 'Principal & Administration',
            desc: 'Full institutional command center, delegated admin RBAC, heatmaps, and immutable audit logs.',
          },
          {
            title: 'Faculty & Teachers',
            desc: 'QR attendance, daily homework diary, substitute routing, mark entry, and timed MCQ quizzes.',
          },
          {
            title: 'Guardian Portal',
            desc: 'Live attendance status, diary acknowledgement, BDT fee receipts, and academic transcripts.',
          },
          {
            title: 'Student Portal',
            desc: 'Class schedules, digital LMS lessons, timed MCQ assessments, and merit leaderboards.',
          },
        ];

  return (
    <div className="relative min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Subtle ambient background */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="absolute -top-36 -left-24 w-[460px] h-[460px] rounded-full bg-orange-400/18 dark:bg-orange-600/16 blur-3xl" />
        <div className="absolute top-1/3 -right-28 w-[420px] h-[420px] rounded-full bg-amber-300/16 dark:bg-amber-600/12 blur-3xl" />
      </div>

      {/* Preview Mode Admin Sync Banner (Only visible when a logged-in user previews the Public Portal) */}
      {isPreviewMode && (
        <div className="no-print bg-slate-900 text-slate-100 border-b border-slate-800 px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-300">
              {language === 'bn'
                ? 'আপনি পাবলিক স্কুল পোর্টাল প্রিভিউ দেখছেন — লগইন ছাড়া অভিভাবক ও ভিজিটররা ঠিক এই পাতাটিই দেখবেন।'
                : 'Previewing your Public School Portal — this is what parents, applicants, and visitors see before signing in.'}
            </span>
            <div className="flex items-center gap-2">
              {canSyncPortal && (
                <button
                  type="button"
                  disabled={syncingPortal}
                  onClick={() => void handleManualSync()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 px-3 py-1.5 font-semibold text-white transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingPortal ? 'animate-spin' : ''}`} />
                  {language === 'bn' ? 'পাবলিক ডেটা সিঙ্ক করুন' : 'Sync Public Data'}
                </button>
              )}
              {onExitPreview && (
                <button
                  type="button"
                  onClick={onExitPreview}
                  className="rounded-lg bg-orange-600 hover:bg-orange-500 px-3 py-1.5 font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'ড্যাশবোর্ডে ফিরুন' : 'Return to Workspace'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract: [Single-line Brand] — [5 single-line text links] — [1 primary CTA] */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-16 px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single clean wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 cursor-pointer max-w-[260px] sm:max-w-[330px]"
          >
            <InstitutionLogo
              src={data.school?.branding?.logoDataUrl}
              alt={schoolDisplayName}
              size="sm"
            />
            <span className="truncate">{schoolDisplayName}</span>
          </button>

          {/* Zone 2: 5 concise single-line text links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {navItems.map((item) => {
              const isActive = item.id !== 'tv' && section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-slate-950 dark:text-white font-semibold'
                      : 'hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {item[language]}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-[19px] h-0.5 bg-orange-600 dark:bg-orange-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (plus mobile menu icon on small screens only) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isPreviewMode && onExitPreview) {
                  onExitPreview();
                } else {
                  setLoginModalOpen(true);
                }
              }}
              className="btn-3d-orange rounded-xl px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPreviewMode
                ? language === 'bn'
                  ? 'ড্যাশবোর্ডে ফিরুন'
                  : 'Open Workspace'
                : language === 'bn'
                ? 'পোর্টাল লগইন'
                : 'Portal Sign In'}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              aria-label="Toggle menu"
              className="md:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-6 py-4 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`block w-full text-left py-2 text-sm font-medium cursor-pointer ${
                  item.id !== 'tv' && section === item.id
                    ? 'text-orange-600 dark:text-orange-400 font-semibold'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {item[language]}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Public Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8 lg:py-12 space-y-14">
        {/* Compact Utility Bar (kept cleanly below the 3-zone header) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2.5">
            {!isPreviewMode && campusDirectoryOptions.length > 1 && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200/90 dark:border-orange-900/60 bg-orange-50/80 dark:bg-orange-950/30 px-2.5 py-1">
                <Building2 className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                <label htmlFor="public-campus-switcher" className="sr-only">
                  {language === 'bn' ? 'ক্যাম্পাস নির্বাচন করুন' : 'Select Campus'}
                </label>
                <select
                  id="public-campus-switcher"
                  value={activePortalSchoolId}
                  onChange={(e) => handleSelectPublicCampus(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer max-w-[200px] sm:max-w-[260px]"
                >
                  {campusDirectoryOptions.map((campus) => {
                    const label = language === 'bn' ? campus.nameBn : campus.nameEn;
                    const suffix =
                      campus.schoolId === DEFAULT_SCHOOL_ID || campus.isMainCampus
                        ? language === 'bn'
                          ? 'মূল ক্যাম্পাস'
                          : 'Main'
                        : campus.campusCity || campus.campusCode || (language === 'bn' ? 'শাখা' : 'Branch');
                    return (
                      <option
                        key={campus.schoolId}
                        value={campus.schoolId}
                        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      >
                        {label} ({suffix})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {eiinLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{effectivePortal.boardName || 'Dhaka Education Board'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {language === 'bn'
                ? `শিক্ষাবর্ষ ${effectivePortal.academicYear}`
                : `Academic Year ${effectivePortal.academicYear}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton lang={language} compact />
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  language === 'bn'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* ==================== SECTION 1: HOME ==================== */}
        {section === 'home' && (
          <div className="space-y-16">
            {/* Hero 2-Column Stretch Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                  {language === 'bn'
                    ? `স্থাপিত ${effectivePortal.establishedYear || '১৯৯৮'} · স্মার্ট ডিজিটাল ক্যাম্পাস`
                    : `Established ${effectivePortal.establishedYear || '1998'} · Smart Digital Campus`}
                </p>

                <h1 className="mt-3 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold tracking-tight leading-[1.12] text-slate-950 dark:text-white text-balance">
                  {language === 'bn'
                    ? 'স্বচ্ছ শিক্ষা ব্যবস্থাপনা, ডিজিটাল ভর্তি ও তাৎক্ষণিক সনদ যাচাই—একই পোর্টালে'
                    : 'Transparent School Governance, Online Admissions & Instant QR Verification'}
                </h1>

                <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                  {language === 'bn'
                    ? `${effectivePortal.nameBn}-এর অফিসিয়াল পাবলিক পোর্টাল। লগইন ছাড়াই দেখুন সর্বশেষ নোটিশ, অনলাইনে ভর্তি আবেদন করুন, এবং QR কোডের মাধ্যমে সনদ ও ফি রিসিপ্টের সত্যতা যাচাই করুন।`
                    : `Official institutional portal of ${effectivePortal.nameEn}. Browse live notices, apply for admission online, and verify official certificates or fee receipts instantly without logging in.`}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    onClick={() => handleNavClick('admissions')}
                    className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" />
                    {language === 'bn' ? 'অনলাইন ভর্তি আবেদন' : 'Apply for Admission'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavClick('verify')}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {language === 'bn' ? 'QR সনদ ও রিসিপ্ট যাচাই করুন' : 'Verify Certificate or Receipt'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                    {effectivePortal.address}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                    {effectivePortal.phone}
                  </span>
                </div>
              </div>

              {/* Right Focal Visual — Dynamic Campus Slider with Random Transitions */}
              <div className="lg:col-span-6 flex">
                <PublicHeroSlider
                  schoolDisplayName={schoolDisplayName}
                  schoolNameEn={effectivePortal.nameEn}
                  eiinLabel={eiinLabel}
                  academicYear={effectivePortal.academicYear}
                  admissionOpen={effectivePortal.admissionOpen}
                  language={language}
                  publicEvents={publicEvents}
                  onOpenTvMode={() => setTvMode(true)}
                />
              </div>
            </section>

            {/* Full-Width 4-Column Impact Proof Strip (Claim-to-Proof Adjacency) */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'সক্রিয় শিক্ষার্থী' : 'Active Students'}
                </p>
                <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {stats.totalStudents.toLocaleString('en-US')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? '৬ষ্ঠ থেকে ১০ম শ্রেণি' : 'Classes 6 through 10'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'অভিজ্ঞ শিক্ষকমণ্ডলী' : 'Faculty & Staff'}
                </p>
                <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  {stats.totalTeachers.toLocaleString('en-US')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'বিষয়ভিত্তিক দক্ষ শিক্ষক' : 'Subject-specialist educators'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'বার্ষিক পাসের হার' : 'Annual Pass Rate'}
                </p>
                <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {stats.passRatePercent}%
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'এনসিটিবি গ্রেডিং অনুযায়ী' : 'Verified NCTB grading'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'ডিজিটাল রোল পোর্টাল' : 'Role-Based Portals'}
                </p>
                <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-orange-600 dark:text-orange-400">
                  11
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'সুপার এডমিন থেকে অভিভাবক' : 'Super Admin to Parent'}
                </p>
              </div>
            </section>

            {/* Live Public Notices Preview + Instant QR Verification Callout */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                      {language === 'bn' ? 'সাম্প্রতিক নোটিশ বোর্ড' : 'Latest School Notices'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {language === 'bn'
                        ? 'সরাসরি প্রতিষ্ঠান থেকে প্রকাশিত সর্বশেষ ঘোষণা'
                        : 'Live official announcements published by administration'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavClick('notices')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {language === 'bn' ? 'সব নোটিশ' : 'View All'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {loadingSnapshot ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    {language === 'bn' ? 'নোটিশ লোড হচ্ছে...' : 'Loading public notices...'}
                  </div>
                ) : publicNotices.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'এখনও কোনো পাবলিক নোটিশ সিঙ্ক করা হয়নি। এডমিন লগইন করলেই স্বয়ংক্রিয়ভাবে নোটিশ এখানে প্রদর্শিত হবে।'
                      : 'No public notices published yet. Notices automatically appear here once synced by school administration.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {publicNotices.slice(0, 4).map((notice) => (
                      <button
                        key={notice.id}
                        type="button"
                        onClick={() => {
                          setSelectedNotice(notice);
                          setSection('notices');
                        }}
                        className="w-full text-left py-4 group cursor-pointer"
                      >
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-orange-700 dark:text-orange-400">
                            {notice.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBDDate(notice.date, language)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{notice.authorName}</span>
                        </div>
                        <h3 className="mt-1.5 text-sm sm:text-base font-semibold text-slate-900 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                          {notice.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                          {notice.content}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Principal's Official Message */}
              <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                    {language === 'bn' ? 'অধ্যক্ষের বাণী' : "Principal's Message"}
                  </p>
                  <div className="mt-4 flex items-center gap-4">
                    {!principalImgFailed ? (
                      <img
                        src={ASSETS.principalAvatar}
                        alt={effectivePortal.principalNameEn || 'Principal'}
                        referrerPolicy="no-referrer"
                        onError={() => setPrincipalImgFailed(true)}
                        className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        <GraduationCap className="w-7 h-7 text-orange-600 dark:text-orange-400" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                        {language === 'bn'
                          ? effectivePortal.principalNameBn
                          : effectivePortal.principalNameEn}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {schoolDisplayName}
                      </p>
                    </div>
                  </div>
                  <p className="mt-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {language === 'bn'
                      ? effectivePortal.principalMessageBn
                      : effectivePortal.principalMessageEn}
                  </p>
                </div>

                <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'সনদ বা রিসিপ্ট যাচাই করবেন?' : 'Need to verify a document?'}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavClick('verify')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'QR যাচাই খুলুন' : 'Open QR Verify'}
                  </button>
                </div>
              </div>
            </section>

            {/* Asymmetric Bento: 01–04 Model Smart Institution Capabilities */}
            <section className="space-y-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                  {language === 'bn' ? 'মডেল স্মার্ট ক্যাম্পাস আর্কিটেকচার' : 'Model Smart Campus Architecture'}
                </p>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
                  {language === 'bn'
                    ? 'একটি আদর্শ শিক্ষা প্রতিষ্ঠানের সকল ডিজিটাল সেবা এক প্ল্যাটফর্মে'
                    : 'Every Essential Capability of a Modern Model Institution in One Place'}
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {modelPillars.map((pillar) => (
                  <div
                    key={pillar.num}
                    className={`${pillar.span} rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7`}
                  >
                    <span className="font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
                      {pillar.num}
                    </span>
                    <h3 className="mt-2 font-display text-lg font-bold text-slate-950 dark:text-white">
                      {pillar.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {pillar.desc}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Role-Based Access Directory */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200/80 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                    {language === 'bn'
                      ? 'সবার জন্য নির্ধারিত সুরক্ষিত পোর্টাল'
                      : 'Dedicated Portals for Every Stakeholder'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {language === 'bn'
                      ? 'Google অ্যাকাউন্ট দিয়ে সাইন ইন করলে আপনার রোল অনুযায়ী ড্যাশবোর্ড স্বয়ংক্রিয়ভাবে চালু হবে'
                      : 'Sign in with Google to enter your role-specific workspace with Cloud Firestore RBAC protection'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isPreviewMode && onExitPreview) onExitPreview();
                    else setLoginModalOpen(true);
                  }}
                  className="btn-3d-orange rounded-xl px-5 py-2.5 text-xs font-semibold text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
                >
                  {language === 'bn' ? 'পোর্টালে সাইন ইন করুন' : 'Sign In to Portal'}
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {rolePortals.map((rp) => (
                  <div key={rp.title} className="space-y-1.5">
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">{rp.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {rp.desc}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ==================== SECTION 2: LIVE PUBLIC NOTICE BOARD ==================== */}
        {section === 'notices' && (
          <section className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                  {language === 'bn' ? 'অফিসিয়াল ঘোষণা ও বিজ্ঞপ্তি' : 'Official Public Notice Board'}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
                  {language === 'bn' ? 'লাইভ নোটিশ বোর্ড' : 'Live Notice Board'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={noticeSearch}
                    onChange={(e) => setNoticeSearch(e.target.value)}
                    placeholder={language === 'bn' ? 'নোটিশ খুঁজুন...' : 'Search notices...'}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white w-56 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setTvMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Monitor className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'টিভি স্ক্রিন মোড' : 'Launch TV Screen'}
                </button>
              </div>
            </div>

            {/* Category filter segmented control */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {['All', 'General', 'Exam', 'Event', 'Emergency', 'Fee'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setNoticeCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    noticeCategory === cat
                      ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {cat === 'All' ? (language === 'bn' ? 'সকল নোটিশ' : 'All Notices') : cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200/80 dark:divide-slate-800">
                {filteredNotices.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'নির্বাচিত ক্যাটাগরিতে কোনো নোটিশ পাওয়া যায়নি।'
                      : 'No notices found for the selected filter.'}
                  </div>
                ) : (
                  filteredNotices.map((n) => {
                    const isSelected = selectedNotice?.id === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setSelectedNotice(n)}
                        className={`w-full text-left p-5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-orange-50/70 dark:bg-orange-950/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-orange-700 dark:text-orange-400">
                            {n.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBDDate(n.date, language)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{n.authorName}</span>
                        </div>
                        <h3 className="mt-1.5 text-base font-bold text-slate-950 dark:text-white">
                          {n.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-2">
                          {n.content}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 lg:sticky lg:top-24">
                {selectedNotice || filteredNotices[0] ? (
                  (() => {
                    const active = selectedNotice || filteredNotices[0];
                    return (
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                          <span className="font-semibold text-orange-700 dark:text-orange-400">
                            {active.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatBDDate(active.date, language)}
                          </span>
                        </div>
                        <h3 className="mt-3 font-display text-xl font-bold text-slate-950 dark:text-white">
                          {active.title}
                        </h3>
                        <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                          {active.content}
                        </p>
                        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'প্রকাশক:' : 'Published by:'}{' '}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {active.authorName}
                          </span>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-slate-500">
                    {language === 'bn'
                      ? 'বিস্তারিত পড়তে বাম পাশ থেকে একটি নোটিশ নির্বাচন করুন।'
                      : 'Select any notice from the list to read its full details.'}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ==================== SECTION 3: PUBLIC ONLINE ADMISSION ==================== */}
        {section === 'admissions' && (
          <section className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                  {language === 'bn'
                    ? `শিক্ষাবর্ষ ${effectivePortal.academicYear} · আবেদন ফি ৳${effectivePortal.admissionFeeDefault || 500}`
                    : `Session ${effectivePortal.academicYear} · Application Fee ৳${effectivePortal.admissionFeeDefault || 500}`}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
                  {language === 'bn' ? 'অনলাইন ভর্তি আবেদন ও ট্র্যাকিং' : 'Online Admission Portal'}
                </h2>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>
                  {language === 'bn'
                    ? `শেষ তারিখ: ${formatBDDate(effectivePortal.admissionDeadline || '2026-12-31', 'bn')}`
                    : `Deadline: ${formatBDDate(effectivePortal.admissionDeadline || '2026-12-31', 'en')}`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Public Online Application Form */}
              <div className="lg:col-span-8 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
                <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  {language === 'bn' ? 'নতুন শিক্ষার্থী ভর্তি ফরম' : 'New Student Application Form'}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'ফরম পূরণ করে জমা দিন। নিরাপত্তার জন্য Google অ্যাকাউন্ট যাচাইকরণের মাধ্যমে আপনার আবেদন সরাসরি স্কুল ডাটাবেসে সংরক্ষিত হবে।'
                    : 'Complete the form below. Verified Google Sign-In securely submits your application directly to the school admission desk.'}
                </p>

                {admSubmittedCode && (
                  <div className="mt-5 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200">
                        {language === 'bn'
                          ? `আবেদন সফলভাবে গৃহীত হয়েছে — ট্র্যাকিং নম্বর: ${admSubmittedCode}`
                          : `Application submitted — Tracking Code: ${admSubmittedCode}`}
                      </p>
                      <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                        {language === 'bn'
                          ? 'ডান পাশের ট্র্যাকিং বক্সে এই নম্বর দিয়ে যেকোনো সময় আবেদনের অবস্থা দেখতে পারবেন।'
                          : 'Use this code in the Application Tracker anytime to check merit and enrollment status.'}
                      </p>
                    </div>
                  </div>
                )}

                {admError && (
                  <div className="mt-5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs font-medium text-rose-800 dark:text-rose-200">
                    {admError}
                  </div>
                )}

                <form onSubmit={(e) => void handlePublicAdmissionSubmit(e)} className="mt-6 space-y-5">
                  {!isPreviewMode && campusDirectoryOptions.length > 1 && (
                    <div className="rounded-xl border border-orange-200/80 dark:border-orange-900/50 bg-orange-50/60 dark:bg-orange-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <Building2 className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span>
                          {language === 'bn'
                            ? 'ভর্তির কাঙ্ক্ষিত ক্যাম্পাস:'
                            : 'Applying to Campus:'}
                        </span>
                      </div>
                      <select
                        value={activePortalSchoolId}
                        onChange={(e) => handleSelectPublicCampus(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                      >
                        {campusDirectoryOptions.map((campus) => (
                          <option key={campus.schoolId} value={campus.schoolId}>
                            {language === 'bn' ? campus.nameBn : campus.nameEn}
                            {campus.campusCity ? ` — ${campus.campusCity}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'শিক্ষার্থীর নাম (বাংলায়) *' : 'Student Name (Bangla) *'}
                      </span>
                      <input
                        type="text"
                        required
                        value={admForm.applicantNameBn}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, applicantNameBn: e.target.value }))
                        }
                        placeholder="যেমন: তানভীর আহমেদ"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'শিক্ষার্থীর নাম (ইংরেজিতে) *' : 'Student Name (English) *'}
                      </span>
                      <input
                        type="text"
                        required
                        value={admForm.applicantNameEn}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, applicantNameEn: e.target.value }))
                        }
                        placeholder="e.g. Tanvir Ahmed"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'ভর্তিচ্ছু শ্রেণি *' : 'Target Class *'}
                      </span>
                      <select
                        value={admForm.targetClass}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, targetClass: e.target.value }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                      >
                        {CLASSES_LIST.map((c) => (
                          <option key={c} value={c}>
                            {language === 'bn' ? CLASS_BN[c] : c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'বিভাগ' : 'Academic Group'}
                      </span>
                      <select
                        value={admForm.group}
                        onChange={(e) =>
                          setAdmForm((f) => ({
                            ...f,
                            group: e.target.value as typeof admForm.group,
                          }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="General">General</option>
                        <option value="Science">Science</option>
                        <option value="Humanities">Humanities</option>
                        <option value="Business Studies">Business Studies</option>
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'লিঙ্গ' : 'Gender'}
                      </span>
                      <select
                        value={admForm.gender}
                        onChange={(e) =>
                          setAdmForm((f) => ({
                            ...f,
                            gender: e.target.value as typeof admForm.gender,
                          }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="Male">{language === 'bn' ? 'ছাত্র' : 'Male'}</option>
                        <option value="Female">{language === 'bn' ? 'ছাত্রী' : 'Female'}</option>
                        <option value="Other">{language === 'bn' ? 'অন্যান্য' : 'Other'}</option>
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'অভিভাবকের নাম *' : 'Guardian Name *'}
                      </span>
                      <input
                        type="text"
                        required
                        value={admForm.guardianName}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, guardianName: e.target.value }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'অভিভাবকের মোবাইল *' : 'Guardian Mobile *'}
                      </span>
                      <input
                        type="tel"
                        required
                        value={admForm.guardianPhone}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, guardianPhone: e.target.value }))
                        }
                        placeholder="017XXXXXXXX"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'জন্ম তারিখ' : 'Date of Birth'}
                      </span>
                      <input
                        type="date"
                        value={admForm.dob}
                        onChange={(e) => setAdmForm((f) => ({ ...f, dob: e.target.value }))}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'পূর্ববর্তী বিদ্যালয়ের নাম' : 'Previous School'}
                      </span>
                      <input
                        type="text"
                        value={admForm.previousSchool}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, previousSchool: e.target.value }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'বর্তমান ঠিকানা' : 'Present Address'}
                      </span>
                      <input
                        type="text"
                        value={admForm.address}
                        onChange={(e) => setAdmForm((f) => ({ ...f, address: e.target.value }))}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn'
                          ? `ভর্তি ফরম ফি পেমেন্ট মাধ্যম (৳${effectivePortal.admissionFeeDefault || 500})`
                          : `Application Fee Method (৳${effectivePortal.admissionFeeDefault || 500})`}
                      </span>
                      <select
                        value={admForm.paymentMethod}
                        onChange={(e) =>
                          setAdmForm((f) => ({
                            ...f,
                            paymentMethod: e.target.value as typeof admForm.paymentMethod,
                          }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="bKash">bKash</option>
                        <option value="Nagad">Nagad</option>
                        <option value="Bank">Bank Transfer</option>
                        <option value="Cash">Cash at Office</option>
                        <option value="Unpaid">Pay Later</option>
                      </select>
                    </label>

                    <label className="block text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {language === 'bn' ? 'TrxID (ঐচ্ছিক)' : 'Transaction ID (Optional)'}
                      </span>
                      <input
                        type="text"
                        value={admForm.paymentTrxId}
                        onChange={(e) =>
                          setAdmForm((f) => ({ ...f, paymentTrxId: e.target.value }))
                        }
                        placeholder="e.g. BKH892341A"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {firebaseUser
                        ? language === 'bn'
                          ? 'আপনি লগইন অবস্থায় আছেন — সরাসরি ডাটাবেসে জমা হবে।'
                          : 'Signed in — submits directly to school admissions.'
                        : language === 'bn'
                        ? 'বাটনে ক্লিক করলে Google যাচাইকরণের পর আবেদন স্বয়ংক্রিয়ভাবে জমা হবে।'
                        : 'Clicking submit verifies with Google and automatically files your application.'}
                    </p>
                    <button
                      type="submit"
                      disabled={admSubmitting || authLoading}
                      className="btn-3d-orange rounded-xl px-6 py-3 text-sm font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {admSubmitting || authLoading
                        ? language === 'bn'
                          ? 'প্রক্রিয়াধীন...'
                          : 'Submitting...'
                        : firebaseUser
                        ? language === 'bn'
                          ? 'ভর্তি আবেদন জমা দিন'
                          : 'Submit Admission Application'
                        : language === 'bn'
                        ? 'Google যাচাই করে আবেদন জমা দিন'
                        : 'Verify with Google & Submit'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Right Column: Public Application Status Tracker (No login needed!) */}
              <div className="lg:col-span-4 space-y-6">
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                    {language === 'bn' ? 'আবেদনের অবস্থা যাচাই করুন' : 'Track Existing Application'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'লগইন ছাড়াই আপনার আবেদন নম্বর (যেমন ADM-2026-...) দিয়ে স্ট্যাটাস ও মেধাক্রম দেখুন।'
                      : 'Check your merit status and payment verification without signing in.'}
                  </p>

                  <form onSubmit={(e) => void handleTrackAdmission(e)} className="mt-4 flex gap-2">
                    <input
                      type="text"
                      value={trackInput}
                      onChange={(e) => setTrackInput(e.target.value)}
                      placeholder="ADM-2026-..."
                      className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono uppercase text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={trackLoading}
                      className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {trackLoading ? '...' : language === 'bn' ? 'খুঁজুন' : 'Track'}
                    </button>
                  </form>

                  {trackSearched && (
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                      {trackResult ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {trackResult.status} · {trackResult.code}
                            </span>
                          </div>
                          <p className="font-bold text-slate-900 dark:text-white text-sm">
                            {language === 'bn' ? trackResult.holderNameBn : trackResult.holderNameEn}
                          </p>
                          <p className="text-slate-600 dark:text-slate-400">
                            {trackResult.className} · {trackResult.metaSummary}
                          </p>
                        </div>
                      ) : (
                        <p className="text-rose-600 dark:text-rose-400 font-medium">
                          {language === 'bn'
                            ? 'এই নম্বরে কোনো আবেদন পাওয়া যায়নি।'
                            : 'No application record matched this code.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
                  <h4 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                    {language === 'bn' ? 'ভর্তি নির্দেশিকা' : 'Admission Guidelines'}
                  </h4>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {language === 'bn'
                      ? '১. আবেদন জমার পর একটি ইউনিক QR ট্র্যাকিং কোড ও অ্যাডমিট কার্ড তৈরি হবে।'
                      : '1. Every submitted application generates a unique QR tracking code & printable admit card.'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {language === 'bn'
                      ? '২. ভর্তি পরীক্ষার ফলাফল ও অটো-মেরিট তালিকা এই পোর্টালেই যাচাই করা যাবে।'
                      : '2. Entrance test scores and merit ranks can be tracked directly on this portal.'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {language === 'bn'
                      ? `৩. জরুরি প্রয়োজনে কল করুন: ${effectivePortal.phone}`
                      : `3. Admission Helpdesk: ${effectivePortal.phone}`}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ==================== SECTION 4: PUBLIC QR & DOCUMENT VERIFICATION ==================== */}
        {section === 'verify' && (
          <section className="space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                {language === 'bn'
                  ? 'লগইন ছাড়াই তাৎক্ষণিক ডকুমেন্ট সত্যতা যাচাই'
                  : 'Zero-Login Instant Authenticity Verification'}
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white">
                {language === 'bn'
                  ? 'QR কোড, সনদ ও মানি রিসিপ্ট যাচাই পোর্টাল'
                  : 'Public Certificate, Receipt & Admission Verification'}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {language === 'bn'
                  ? 'প্রশংসাপত্র, টিসি, ছাত্রত্ব সনদ, ফি মানি রিসিপ্ট অথবা ভর্তি আবেদনের কোড লিখে তাৎক্ষণিকভাবে বিদ্যালয়ের মূল রেকর্ড থেকে সত্যতা নিশ্চিত করুন।'
                  : 'Enter any Certificate Number, Fee Invoice Number, or Admission Code to verify its authenticity directly against official school records.'}
              </p>
            </div>

            <div className="no-print rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runVerificationLookup(verifyInput);
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <div className="relative flex-1">
                  <QrCode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                    placeholder={
                      language === 'bn'
                        ? 'কোড লিখুন (যেমন: CERT-2026-0001, INV-2026-001, ADM-2026-...)'
                        : 'Enter verification code (e.g. CERT-2026-0001, INV-2026-001, ADM-2026-...)'
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-3 text-sm font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifying || !verifyInput.trim()}
                  className="btn-3d-orange rounded-xl px-6 py-3 text-sm font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {verifying
                    ? language === 'bn'
                      ? 'যাচাই চলছে...'
                      : 'Verifying...'
                    : language === 'bn'
                    ? 'সত্যতা যাচাই করুন'
                    : 'Verify Authenticity'}
                </button>
              </form>

              {(effectivePortal.sampleVerificationCodes || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {language === 'bn' ? 'সাম্প্রতিক নিবন্ধিত কোড:' : 'Recent indexed codes:'}
                  </span>
                  {(effectivePortal.sampleVerificationCodes || []).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setVerifyInput(code);
                        void runVerificationLookup(code);
                      }}
                      className="font-mono font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {verifyChecked && (
              <div className="print-surface rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
                {verifiedDoc ? (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-start gap-3">
                        {verifiedDoc.status === 'Revoked' || verifiedDoc.status === 'Rejected' ? (
                          <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        ) : (
                          <ShieldCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p
                            className={`text-xs font-bold ${
                              verifiedDoc.status === 'Revoked' || verifiedDoc.status === 'Rejected'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {verifiedDoc.status === 'Revoked' || verifiedDoc.status === 'Rejected'
                              ? language === 'bn'
                                ? `সতর্কতা: বাতিলকৃত ডকুমেন্ট (${verifiedDoc.status})`
                                : `Warning: Document ${verifiedDoc.status}`
                              : language === 'bn'
                              ? `সত্যতা নিশ্চিতকৃত · স্ট্যাটাস: ${verifiedDoc.status}`
                              : `Authentic Official Record · Status: ${verifiedDoc.status}`}
                          </p>
                          <h3 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
                            {verifiedDoc.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {verifiedDoc.schoolNameBn} · {verifiedDoc.eiin}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="no-print inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        {language === 'bn' ? 'প্রিন্ট স্লিপ' : 'Print Slip'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'ভেরিফিকেশন কোড' : 'Verification Code'}
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-slate-950 dark:text-white">
                          {verifiedDoc.code}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'ডকুমেন্টের ধরন' : 'Document Category'}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
                          {verifiedDoc.docType}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Student / Applicant'}
                        </p>
                        <p className="mt-1 text-sm font-bold text-slate-950 dark:text-white">
                          {language === 'bn' ? verifiedDoc.holderNameBn : verifiedDoc.holderNameEn}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'শ্রেণি ও পরিচয়' : 'Class & Reference'}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
                          {verifiedDoc.className}
                          {verifiedDoc.rollOrCode ? ` · ${verifiedDoc.rollOrCode}` : ''}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {language === 'bn' ? 'ইস্যু / তারিখ' : 'Issue Date'}
                        </p>
                        <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-950 dark:text-white">
                          {formatBDDate(verifiedDoc.issueDate, language)}
                        </p>
                      </div>
                      {verifiedDoc.metaSummary && (
                        <div className="sm:col-span-2 lg:col-span-3">
                          <p className="text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'বিস্তারিত সারাংশ' : 'Verification Summary'}
                          </p>
                          <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                            {verifiedDoc.metaSummary}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 text-rose-700 dark:text-rose-400">
                    <XCircle className="w-6 h-6 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-base font-bold">
                        {language === 'bn'
                          ? 'কোনো বৈধ রেকর্ড পাওয়া যায়নি'
                          : 'No Matching Official Record Found'}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {language === 'bn'
                          ? `কোড "${normalizeVerificationCode(verifyInput)}" আমাদের পাবলিক ভেরিফিকেশন ডাটাবেসে নিবন্ধিত নয়। অনুগ্রহ করে কোডটি পুনরায় যাচাই করুন অথবা বিদ্যালয় অফিসে যোগাযোগ করুন।`
                          : `Code "${normalizeVerificationCode(verifyInput)}" was not found in our public verification registry. Please double-check the code or contact the school office.`}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="no-print border-t border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/70">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {schoolDisplayName}
            </p>
            <p>
              {eiinLabel} · {effectivePortal.address}
            </p>
            <p className="inline-flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Phone className="w-3 h-3" /> {effectivePortal.phone}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3" /> {effectivePortal.email}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavClick('notices')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'নোটিশ বোর্ড' : 'Notices'}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('admissions')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'অনলাইন ভর্তি' : 'Admissions'}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('verify')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'QR যাচাই' : 'Verify QR'}
            </button>
            <button
              type="button"
              onClick={() => setTvMode(true)}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'টিভি মোড' : 'TV Mode'}
            </button>
          </div>
        </div>
      </footer>

      {/* Clean On-Demand Portal Sign-In Modal (Never triggered on arrival!) */}
      {loginModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={() => setLoginModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="portal-signin-heading"
            className="relative z-10 w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <InstitutionLogo
                  src={data.school?.branding?.logoDataUrl}
                  alt={schoolDisplayName}
                  size="sm"
                />
                <div>
                  <h2
                    id="portal-signin-heading"
                    className="font-display text-lg font-bold text-slate-950 dark:text-white"
                  >
                    {language === 'bn' ? 'সুরক্ষিত পোর্টাল লগইন' : 'Secure Portal Sign In'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {schoolDisplayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setLoginModalOpen(false);
                }}
                aria-label="Close sign in dialog"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {language === 'bn'
                ? 'প্রতিষ্ঠানের দেওয়া ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিয়ে অথবা Google অ্যাকাউন্ট দিয়ে লগইন করুন। আপনার নির্ধারিত ক্যাম্পাস ও রোল ড্যাশবোর্ড স্বয়ংক্রিয়ভাবে চালু হবে।'
                : 'Sign in with your school-issued Username/Email & Password or continue with Google. Your assigned campus and role dashboard opens automatically.'}
            </p>

            {/* Campus Selector for Guardians, Students & Branch Staff */}
            {!isPreviewMode && (
              <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Building2 className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>
                    {language === 'bn' ? 'ক্যাম্পাস নির্বাচন করুন' : 'Select Your Campus'}
                  </span>
                </div>
                {campusDirectoryOptions.length > 1 ? (
                  <select
                    value={activePortalSchoolId}
                    onChange={(e) => handleSelectPublicCampus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  >
                    {campusDirectoryOptions.map((campus) => {
                      const label = language === 'bn' ? campus.nameBn : campus.nameEn;
                      const tag =
                        campus.schoolId === DEFAULT_SCHOOL_ID || campus.isMainCampus
                          ? language === 'bn'
                            ? 'মূল ক্যাম্পাস'
                            : 'Main Campus'
                          : campus.campusCity || campus.campusCode || (language === 'bn' ? 'শাখা' : 'Branch');
                      return (
                        <option key={campus.schoolId} value={campus.schoolId}>
                          {label} ({tag})
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {schoolDisplayName}
                  </p>
                )}
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs leading-relaxed text-rose-800 dark:text-rose-200"
              >
                {authError}
              </div>
            )}

            {/* Institution Username / Email + Password Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                savePendingLoginCampus(activePortalSchoolId);
                const ok = await signInWithCredentials(loginIdentifier, loginPassword);
                if (ok) {
                  setLoginPassword('');
                  setLoginModalOpen(false);
                }
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {language === 'bn' ? 'ইউজারনেম অথবা ইমেইল' : 'Username or Email'}
                </label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder={language === 'bn' ? 'যেমন: rahim.teacher বা st2026001' : 'e.g. rahim.teacher or st2026001'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    required
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((s) => !s)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl btn-3d-orange disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {authLoading
                    ? language === 'bn'
                      ? 'লগইন হচ্ছে...'
                      : 'Signing in...'
                    : language === 'bn'
                    ? 'ইউজারনেম ও পাসওয়ার্ড দিয়ে লগইন'
                    : 'Sign In with Username & Password'}
                </span>
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>{language === 'bn' ? 'অথবা' : 'Or'}</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                savePendingLoginCampus(activePortalSchoolId);
                void signIn();
              }}
              className="w-full inline-flex items-center justify-center gap-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 px-5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3v2.49h3.18c1.86-1.71 2.93-4.24 2.93-7.24 0-.4-.04-.79-.23-1.17z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 22c2.65 0 4.88-.88 6.51-2.38l-3.18-2.49c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.38v2.57A9.83 9.83 0 0 0 12.17 22z"
                />
                <path
                  fill="currentColor"
                  d="M6.66 14.02a5.88 5.88 0 0 1 0-3.82V7.63H3.38a9.84 9.84 0 0 0 0 8.96l3.28-2.57z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 6.15c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.22 14.81 2.22 12.17 2.22A9.83 9.83 0 0 0 3.38 7.63l3.28 2.57c.78-2.32 2.95-4.05 5.51-4.05z"
                />
              </svg>
              <span>
                {language === 'bn'
                  ? 'Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন'
                  : 'Continue with Google'}
              </span>
            </button>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                {language === 'bn' ? 'রোল-ভিত্তিক সুরক্ষা' : 'RBAC Protected'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                {language === 'bn' ? 'অফলাইন ক্যাশ প্রস্তুত' : 'Offline Ready'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
