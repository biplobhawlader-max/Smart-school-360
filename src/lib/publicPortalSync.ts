import {
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  db,
  DEFAULT_SCHOOL_EIIN,
  DEFAULT_SCHOOL_EMAIL,
  DEFAULT_SCHOOL_ID,
  DEFAULT_SCHOOL_NAME_BN,
  DEFAULT_SCHOOL_NAME_EN,
  resolveGlobalSchoolName,
} from './firebase';
import { sortEventsForTv } from './academicCalendar';
import {
  AdmissionApplication,
  FeeInvoice,
  IssuedCertificate,
  PublicCampusDirectoryItem,
  PublicPortalEvent,
  PublicPortalNotice,
  PublicPortalSnapshot,
  PublicVerificationDoc,
  School,
  SchoolDataState,
} from '../types';

export const PENDING_PUBLIC_ADMISSION_KEY = 'ss360_pending_public_admission_v1';
export const PENDING_LOGIN_CAMPUS_KEY = 'ss360_pending_login_campus_v1';

const VALID_CAMPUS_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;

export function savePendingLoginCampus(campusId: string): void {
  const clean = campusId.trim();
  if (!VALID_CAMPUS_ID_REGEX.test(clean)) return;
  try {
    sessionStorage.setItem(PENDING_LOGIN_CAMPUS_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export function peekPendingLoginCampus(): string {
  try {
    const raw = (sessionStorage.getItem(PENDING_LOGIN_CAMPUS_KEY) || '').trim();
    return VALID_CAMPUS_ID_REGEX.test(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function consumePendingLoginCampus(): string {
  const value = peekPendingLoginCampus();
  try {
    sessionStorage.removeItem(PENDING_LOGIN_CAMPUS_KEY);
  } catch {
    // ignore storage errors
  }
  return value;
}

export function buildPublicCampusDirectory(campuses: School[]): PublicCampusDirectoryItem[] {
  const active = campuses
    .filter((c) => c.id && c.campusStatus !== 'Archived')
    .sort((a, b) => {
      const aMain = a.id === DEFAULT_SCHOOL_ID || a.isMainCampus ? 0 : 1;
      const bMain = b.id === DEFAULT_SCHOOL_ID || b.isMainCampus ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return (a.nameEn || a.nameBn || a.id).localeCompare(b.nameEn || b.nameBn || b.id);
    });

  return active.slice(0, 30).map((c) => ({
    schoolId: c.id.slice(0, 128),
    nameBn: resolveGlobalSchoolName(c.nameBn, DEFAULT_SCHOOL_NAME_BN).slice(0, 160),
    nameEn: resolveGlobalSchoolName(c.nameEn, DEFAULT_SCHOOL_NAME_EN).slice(0, 160),
    campusCode: (c.campusCode || (c.id === DEFAULT_SCHOOL_ID ? 'MAIN' : 'BRANCH')).slice(0, 24),
    campusCity: (c.campusCity || '').slice(0, 80),
    isMainCampus: c.id === DEFAULT_SCHOOL_ID || Boolean(c.isMainCampus),
  }));
}

export async function syncMainCampusPublicDirectory(
  campuses: School[]
): Promise<boolean> {
  const directory = buildPublicCampusDirectory(campuses);
  if (directory.length === 0) return false;
  const mainPortalRef = doc(db, 'public_portal', DEFAULT_SCHOOL_ID);
  try {
    const snap = await getDoc(mainPortalRef);
    if (!snap.exists()) return false;
    await updateDoc(mainPortalRef, {
      campusDirectory: directory,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    console.warn('Public campus directory sync skipped:', error);
    return false;
  }
}

export interface PendingPublicAdmissionDraft {
  targetCampusId?: string;
  applicantNameBn: string;
  applicantNameEn: string;
  targetClass: string;
  group: 'General' | 'Science' | 'Humanities' | 'Business Studies';
  gender: 'Male' | 'Female' | 'Other';
  dob: string;
  bloodGroup: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  address: string;
  previousSchool: string;
  previousGpa: string;
  paymentMethod: 'Cash' | 'bKash' | 'Nagad' | 'Bank' | 'Unpaid';
  paymentTrxId: string;
  applicationFee: number;
  createdAtIso: string;
}

export function normalizeVerificationCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);
}

export async function fetchPublicPortalSnapshot(
  schoolId: string = DEFAULT_SCHOOL_ID
): Promise<PublicPortalSnapshot | null> {
  const safeId = schoolId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, 'public_portal', safeId));
    if (!snap.exists()) return null;
    return snap.data() as PublicPortalSnapshot;
  } catch (error) {
    console.warn('Public portal snapshot read skipped:', error);
    return null;
  }
}

export async function fetchPublicPortalSnapshotFromServer(
  schoolId: string = DEFAULT_SCHOOL_ID
): Promise<PublicPortalSnapshot | null> {
  const safeId = schoolId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return null;
  const ref = doc(db, 'public_portal', safeId);
  try {
    const serverSnap = await getDocFromServer(ref);
    return serverSnap.exists() ? (serverSnap.data() as PublicPortalSnapshot) : null;
  } catch {
    try {
      const cachedSnap = await getDoc(ref);
      return cachedSnap.exists() ? (cachedSnap.data() as PublicPortalSnapshot) : null;
    } catch (error) {
      console.warn('Public portal snapshot server read skipped:', error);
      return null;
    }
  }
}

export function subscribePublicPortalSnapshot(
  schoolId: string = DEFAULT_SCHOOL_ID,
  onUpdate: (snap: PublicPortalSnapshot | null) => void,
  onReady?: () => void
): () => void {
  const safeId = schoolId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) {
    onUpdate(null);
    onReady?.();
    return () => {};
  }

  let cancelled = false;
  let serverResolved = false;
  const ref = doc(db, 'public_portal', safeId);

  // Immediately pull fresh server data so secondary Chrome tabs never get stuck on stale/empty IndexedDB cache
  void getDocFromServer(ref)
    .then((serverSnap) => {
      if (cancelled) return;
      serverResolved = true;
      onUpdate(serverSnap.exists() ? (serverSnap.data() as PublicPortalSnapshot) : null);
      onReady?.();
    })
    .catch(() => {
      // Offline or transient network issue — onSnapshot cache/reconnect will still deliver
      if (!cancelled) {
        serverResolved = true;
        onReady?.();
      }
    });

  const unsub = onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      if (cancelled) return;
      // Avoid flashing empty/missing state from a cold local cache while server fetch is still in flight
      if (snap.metadata.fromCache && !snap.exists() && !serverResolved) {
        return;
      }
      onUpdate(snap.exists() ? (snap.data() as PublicPortalSnapshot) : null);
      if (!snap.metadata.fromCache || snap.exists() || serverResolved) {
        onReady?.();
      }
    },
    (error) => {
      console.warn('Public portal live listener skipped:', error);
      if (!cancelled) onReady?.();
    }
  );

  return () => {
    cancelled = true;
    unsub();
  };
}

export async function lookupPublicVerification(
  rawCode: string
): Promise<PublicVerificationDoc | null> {
  const code = normalizeVerificationCode(rawCode);
  if (!code) return null;
  try {
    const snap = await getDoc(doc(db, 'public_verifications', code));
    if (!snap.exists()) return null;
    return snap.data() as PublicVerificationDoc;
  } catch (error) {
    console.warn('Public verification lookup skipped:', error);
    return null;
  }
}

export async function upsertPublicVerificationDoc(params: {
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  code: string;
  docType: 'Certificate' | 'Fee Receipt' | 'Admission';
  title: string;
  holderNameBn: string;
  holderNameEn: string;
  className: string;
  rollOrCode?: string;
  issueDate: string;
  status: string;
  metaSummary?: string;
  school?: School | null;
}): Promise<boolean> {
  const cleanCode = normalizeVerificationCode(params.code);
  if (!cleanCode) return false;

  const schoolNameBn = resolveGlobalSchoolName(params.school?.nameBn, DEFAULT_SCHOOL_NAME_BN).slice(0, 200);
  const schoolNameEn = resolveGlobalSchoolName(params.school?.nameEn, DEFAULT_SCHOOL_NAME_EN).slice(0, 200);
  const eiin = (params.school?.eiin || DEFAULT_SCHOOL_EIIN).slice(0, 40);
  const safeLinked = Array.from(new Set([params.ownerUid, ...params.linkedUserUids])).slice(0, 50);

  const ref = doc(db, 'public_verifications', cleanCode);
  const fields = {
    title: params.title.trim().slice(0, 160) || params.docType,
    holderNameBn: params.holderNameBn.trim().slice(0, 120) || params.holderNameEn.trim().slice(0, 120) || 'Student',
    holderNameEn: params.holderNameEn.trim().slice(0, 120) || params.holderNameBn.trim().slice(0, 120) || 'Student',
    className: params.className.trim().slice(0, 60) || 'General',
    rollOrCode: (params.rollOrCode || '').trim().slice(0, 50),
    issueDate: params.issueDate.trim().slice(0, 30) || new Date().toISOString().slice(0, 10),
    status: params.status.trim().slice(0, 40) || 'Valid',
    metaSummary: (params.metaSummary || '').trim().slice(0, 240),
    schoolNameBn,
    schoolNameEn,
    eiin,
    linkedUserUids: safeLinked,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        schoolId: params.schoolId,
        ownerUid: params.ownerUid,
        code: cleanCode,
        docType: params.docType,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    console.warn('Public verification upsert skipped:', cleanCode, error);
    return false;
  }
}

export async function syncPublicPortalAndVerifications(params: {
  schoolId: string;
  ownerUid: string;
  data: SchoolDataState;
  schoolOverride?: School | null;
  skipVerifications?: boolean;
  preserveNonZeroStats?: boolean;
  campusDirectory?: PublicCampusDirectoryItem[];
}): Promise<{ syncedVerifications: number }> {
  const {
    schoolId,
    ownerUid,
    data,
    schoolOverride,
    skipVerifications,
    preserveNonZeroStats = false,
    campusDirectory,
  } = params;
  const school = schoolOverride || data.school;
  if (!school) return { syncedVerifications: 0 };

  const activeStudents = data.students.filter((s) => s.status === 'Active');
  const activeTeachers = data.staff.filter((s) => s.status === 'Active');
  const passedMarks = data.marks.filter((m) => m.passed).length;
  const passRatePercent =
    data.marks.length > 0 ? Math.round((passedMarks / data.marks.length) * 100) : 98;
  const activeClasses = Math.max(
    6,
    new Set(activeStudents.map((s) => s.className).filter(Boolean)).size
  );

  const publicNotices: PublicPortalNotice[] = [...data.notices]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 12)
    .map((n) => ({
      id: n.id,
      title: n.title.slice(0, 180),
      content: n.content.slice(0, 700),
      category: n.category,
      date: n.date,
      authorName: n.authorName.slice(0, 100),
    }));

  const publicEvents: PublicPortalEvent[] = sortEventsForTv(
    (data.academicEvents || []).filter((ev) => ev.showOnTv !== false)
  )
    .slice(0, 15)
    .map((ev) => ({
      id: ev.id,
      titleBn: ev.titleBn.slice(0, 160),
      titleEn: ev.titleEn.slice(0, 160),
      description: (ev.description || '').slice(0, 500),
      startDate: ev.startDate,
      endDate: ev.endDate || ev.startDate,
      startTime: ev.startTime || '',
      endTime: ev.endTime || '',
      allDay: Boolean(ev.allDay),
      category: ev.category,
      customCategoryLabel: ev.customCategoryLabel || '',
      colorTheme: ev.colorTheme,
      visualPreset: ev.visualPreset || 'auto',
      bannerImageUrl:
        ev.bannerImageUrl && ev.bannerImageUrl.length <= 45000 ? ev.bannerImageUrl : '',
      location: (ev.location || '').slice(0, 120),
      audience: (ev.audience || 'All').slice(0, 80),
      isHoliday: Boolean(ev.isHoliday),
      tvSpotlight: Boolean(ev.tvSpotlight),
    }));

  const linkedUserUids = Array.from(
    new Set([ownerUid, ...(school.linkedUserUids || [])])
  ).slice(0, 50);

  const sampleCodes = Array.from(
    new Set([
      ...data.certificates.slice(0, 2).map((c) => normalizeVerificationCode(c.certificateNo)),
      ...data.fees
        .filter((f) => f.paidAmount > 0 || f.status === 'Paid' || f.status === 'Partial')
        .slice(0, 2)
        .map((f) => normalizeVerificationCode(f.invoiceNo)),
      ...data.admissions.slice(0, 2).map((a) => normalizeVerificationCode(a.applicationNo)),
    ].filter(Boolean))
  ).slice(0, 6);

  const principalStaff = data.staff.find(
    (s) =>
      s.designation.toLowerCase().includes('principal') ||
      s.designation.includes('অধ্যক্ষ') ||
      s.designation.includes('প্রধান শিক্ষক')
  );

  // Step 1: Write public_portal/{schoolId} FIRST so all devices reflect the school's name & details immediately
  const portalRef = doc(db, 'public_portal', schoolId);
  const existingPortal = await getDoc(portalRef);
  const existingData = existingPortal.exists()
    ? (existingPortal.data() as PublicPortalSnapshot)
    : null;

  const existingStudents = Number(existingData?.stats?.totalStudents ?? 0);
  const existingTeachers = Number(existingData?.stats?.totalTeachers ?? 0);
  const existingPassRate = Number(existingData?.stats?.passRatePercent ?? 0);
  const existingActiveClasses = Number(existingData?.stats?.activeClasses ?? 0);

  const safeTotalStudents =
    preserveNonZeroStats && activeStudents.length === 0 && existingStudents > 0
      ? existingStudents
      : activeStudents.length;
  const safeTotalTeachers =
    preserveNonZeroStats && activeTeachers.length === 0 && existingTeachers > 0
      ? existingTeachers
      : activeTeachers.length;
  const safePassRate =
    data.marks.length > 0
      ? passRatePercent
      : existingPassRate > 0 && existingPassRate <= 100
      ? existingPassRate
      : passRatePercent;
  const safeActiveClasses =
    preserveNonZeroStats && activeStudents.length === 0 && existingActiveClasses > 0
      ? existingActiveClasses
      : activeClasses;

  const safePublicNotices =
    preserveNonZeroStats && publicNotices.length === 0 && (existingData?.publicNotices?.length ?? 0) > 0
      ? existingData!.publicNotices!
      : publicNotices;
  const safePublicEvents =
    preserveNonZeroStats && publicEvents.length === 0 && (existingData?.publicEvents?.length ?? 0) > 0
      ? existingData!.publicEvents!
      : publicEvents;
  const safeSampleCodes =
    preserveNonZeroStats && sampleCodes.length === 0 && (existingData?.sampleVerificationCodes?.length ?? 0) > 0
      ? existingData!.sampleVerificationCodes!
      : sampleCodes;

  const resolvedNameBn = resolveGlobalSchoolName(school.nameBn, DEFAULT_SCHOOL_NAME_BN).slice(0, 200);
  const resolvedNameEn = resolveGlobalSchoolName(school.nameEn, DEFAULT_SCHOOL_NAME_EN).slice(0, 200);
  const resolvedEmail =
    !school.email || school.email === 'info@dhakaacademy.edu.bd'
      ? DEFAULT_SCHOOL_EMAIL
      : school.email;

  const portalFields = {
    nameBn: resolvedNameBn,
    nameEn: resolvedNameEn,
    eiin: (school.eiin || DEFAULT_SCHOOL_EIIN).slice(0, 40),
    boardName: (school.branding?.boardName || 'মাধ্যমিক ও উচ্চমাধ্যমিক শিক্ষা বোর্ড, ঢাকা').slice(0, 120),
    establishedYear: (school.branding?.establishedYear || '1998').slice(0, 16),
    address: (school.address || 'বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা-১২০৯').slice(0, 300),
    phone: (school.phone || '+880 1711-004582').slice(0, 40),
    email: resolvedEmail.slice(0, 150),
    academicYear: (school.academicYear || '2026').slice(0, 20),
    principalNameBn: (school.branding?.principalNameBn || principalStaff?.nameBn || 'অধ্যক্ষ মোঃ আবদুর রহমান').slice(0, 120),
    principalNameEn: (school.branding?.principalNameEn || principalStaff?.nameEn || 'Principal Md. Abdur Rahman').slice(0, 120),
    principalMessageBn:
      'মানসম্মত শিক্ষা, নৈতিক মূল্যবোধ এবং আধুনিক ডিজিটাল ব্যবস্থাপনার সমন্বয়ে প্রতিটি শিক্ষার্থীকে আগামীর যোগ্য নাগরিক হিসেবে গড়ে তোলাই আমাদের লক্ষ্য। অভিভাবক, শিক্ষক ও প্রশাসনের স্বচ্ছ সংযোগ আমাদের বিদ্যালয়কে একটি আধুনিক মডেল শিক্ষা প্রতিষ্ঠানে পরিণত করেছে।',
    principalMessageEn:
      'Our mission is to combine academic rigor, moral character, and transparent digital governance so every student thrives. Through real-time attendance, board-standard assessment, and open guardian collaboration, we uphold a model school standard.',
    admissionOpen: true,
    admissionDeadline: `${school.academicYear || '2026'}-12-31`,
    admissionFeeDefault: 500,
    admissionClasses: ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
    stats: {
      totalStudents: safeTotalStudents,
      totalTeachers: safeTotalTeachers,
      passRatePercent: safePassRate,
      activeClasses: safeActiveClasses,
    },
    publicNotices: safePublicNotices,
    publicEvents: safePublicEvents,
    sampleVerificationCodes: safeSampleCodes,
    ...(campusDirectory && campusDirectory.length > 0
      ? { campusDirectory: campusDirectory.slice(0, 30) }
      : existingData?.campusDirectory && existingData.campusDirectory.length > 0
      ? { campusDirectory: existingData.campusDirectory.slice(0, 30) }
      : {}),
    linkedUserUids,
    updatedAt: serverTimestamp(),
  };

  if (existingPortal.exists()) {
    await updateDoc(portalRef, portalFields);
  } else {
    await setDoc(portalRef, {
      schoolId,
      ownerUid,
      ...portalFields,
      createdAt: serverTimestamp(),
    });
  }

  if (skipVerifications) {
    return { syncedVerifications: 0 };
  }

  // Step 2: Sync recent certificates, paid/partial fee receipts, and admission applications for QR verification
  let syncedVerifications = 0;

  const recentCerts: IssuedCertificate[] = [...data.certificates].slice(0, 15);
  for (const cert of recentCerts) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: cert.certificateNo,
      docType: 'Certificate',
      title: cert.certificateType,
      holderNameBn: cert.studentNameBn,
      holderNameEn: cert.studentNameEn,
      className: cert.className,
      rollOrCode: `Roll ${cert.roll} · ${cert.studentCode}`,
      issueDate: cert.issueDate,
      status: cert.status,
      metaSummary: `Session ${cert.session}${cert.gpa ? ` · GPA ${cert.gpa}` : ''}${cert.conduct ? ` · ${cert.conduct}` : ''}`,
      school,
    });
    if (ok) syncedVerifications += 1;
  }

  const recentReceipts: FeeInvoice[] = data.fees
    .filter((f) => f.paidAmount > 0 || f.status === 'Paid' || f.status === 'Partial')
    .slice(0, 15);
  for (const fee of recentReceipts) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: fee.invoiceNo,
      docType: 'Fee Receipt',
      title: `${fee.category} Fee Receipt`,
      holderNameBn: fee.studentName,
      holderNameEn: fee.studentName,
      className: fee.className,
      rollOrCode: fee.studentCode || fee.invoiceNo,
      issueDate: fee.paidDate || fee.dueDate,
      status: fee.status,
      metaSummary: `Paid ৳${fee.paidAmount.toLocaleString('en-US')} / ৳${fee.amount.toLocaleString('en-US')}${fee.paymentMethod ? ` · ${fee.paymentMethod}` : ''}`,
      school,
    });
    if (ok) syncedVerifications += 1;
  }

  const recentAdmissions: AdmissionApplication[] = [...data.admissions].slice(0, 15);
  for (const adm of recentAdmissions) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: adm.applicationNo,
      docType: 'Admission',
      title: `Online Admission (${adm.academicYear})`,
      holderNameBn: adm.applicantNameBn,
      holderNameEn: adm.applicantNameEn,
      className: adm.targetClass,
      rollOrCode: adm.meritRank ? `Merit #${adm.meritRank}` : adm.applicationNo,
      issueDate: adm.appliedDate,
      status: adm.status,
      metaSummary: `${adm.group} · Payment: ${adm.paymentStatus}${adm.examScore !== undefined ? ` · Score: ${adm.examScore}/${adm.examFullMarks || 100}` : ''}`,
      school,
    });
    if (ok) syncedVerifications += 1;
  }

  return { syncedVerifications };
}
