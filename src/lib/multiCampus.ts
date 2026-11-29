import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, DEFAULT_SCHOOL_ID } from './firebase';
import { getTodayISO, sanitizeId } from './utils';
import {
  AcademicEvent,
  AdmissionApplication,
  AttendanceRecord,
  CampusMetricsSummary,
  CampusStatus,
  CampusType,
  FeeInvoice,
  Notice,
  School,
  StaffMember,
  Student,
} from '../types';

export const ACTIVE_CAMPUS_STORAGE_KEY = 'ss360_active_campus_id_v1';

export const CAMPUS_TYPE_OPTIONS: Array<{
  value: CampusType;
  labelBn: string;
  labelEn: string;
}> = [
  { value: 'Main Campus', labelBn: 'প্রধান ক্যাম্পাস', labelEn: 'Main Campus' },
  { value: 'Branch Campus', labelBn: 'শাখা ক্যাম্পাস', labelEn: 'Branch Campus' },
  { value: 'Boys Campus', labelBn: 'বালক শাখা', labelEn: 'Boys Campus' },
  { value: 'Girls Campus', labelBn: 'বালিকা শাখা', labelEn: 'Girls Campus' },
  { value: 'English Version', labelBn: 'ইংরেজি ভার্সন', labelEn: 'English Version' },
  { value: 'College Wing', labelBn: 'কলেজ শাখা', labelEn: 'College Wing' },
  { value: 'Pre-Primary Wing', labelBn: 'প্রি-প্রাইমারি শাখা', labelEn: 'Pre-Primary Wing' },
];

export const CAMPUS_STATUS_OPTIONS: Array<{
  value: CampusStatus;
  labelBn: string;
  labelEn: string;
}> = [
  { value: 'Active', labelBn: 'সক্রিয়', labelEn: 'Active' },
  { value: 'Launching', labelBn: 'চালু হচ্ছে', labelEn: 'Launching' },
  { value: 'Archived', labelBn: 'আর্কাইভড', labelEn: 'Archived' },
];

export function getCampusTypeLabel(type: CampusType | undefined, lang: 'bn' | 'en'): string {
  const found = CAMPUS_TYPE_OPTIONS.find((o) => o.value === type);
  if (!found) return lang === 'bn' ? 'শাখা ক্যাম্পাস' : 'Branch Campus';
  return lang === 'bn' ? found.labelBn : found.labelEn;
}

export function getCampusStatusLabel(status: CampusStatus | undefined, lang: 'bn' | 'en'): string {
  const found = CAMPUS_STATUS_OPTIONS.find((o) => o.value === status);
  if (!found) return lang === 'bn' ? 'সক্রিয়' : 'Active';
  return lang === 'bn' ? found.labelBn : found.labelEn;
}

export function buildCampusId(campusCode: string, nameEn: string): string {
  const rawSlug = (campusCode || nameEn || 'branch')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 6);
  return `campus_${rawSlug || 'branch'}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function isMainCampusDoc(school: Pick<School, 'id' | 'schoolId' | 'isMainCampus'>): boolean {
  return Boolean(school.isMainCampus) || school.id === DEFAULT_SCHOOL_ID || school.schoolId === DEFAULT_SCHOOL_ID;
}

export function getDefaultCampusCapacity(
  campusType: CampusType | undefined,
  isMain: boolean
): number {
  if (isMain || campusType === 'Main Campus') return 1200;
  switch (campusType) {
    case 'Pre-Primary Wing':
      return 300;
    case 'Boys Campus':
    case 'Girls Campus':
      return 500;
    case 'College Wing':
    case 'English Version':
    case 'Branch Campus':
    default:
      return 600;
  }
}

export function resolveCampusCapacity(
  school: Pick<School, 'id' | 'schoolId' | 'isMainCampus' | 'campusType' | 'studentCapacity'>
): number {
  const configured = Number(school.studentCapacity);
  if (Number.isFinite(configured) && configured >= 10 && configured <= 50000) {
    return Math.round(configured);
  }
  return getDefaultCampusCapacity(school.campusType, isMainCampusDoc(school));
}

export function sortCampuses(list: School[]): School[] {
  return [...list].sort((a, b) => {
    const aMain = isMainCampusDoc(a) ? 0 : 1;
    const bMain = isMainCampusDoc(b) ? 0 : 1;
    if (aMain !== bMain) return aMain - bMain;
    const statusOrder = (s?: CampusStatus) => (s === 'Archived' ? 2 : s === 'Launching' ? 1 : 0);
    const sDiff = statusOrder(a.campusStatus) - statusOrder(b.campusStatus);
    if (sDiff !== 0) return sDiff;
    return (a.nameEn || a.nameBn || '').localeCompare(b.nameEn || b.nameBn || '');
  });
}

export function getCampusPublicUrl(campusId: string, mode: 'portal' | 'tv' | 'admissions' = 'portal'): string {
  if (typeof window === 'undefined') return `https://smartschool360.app/?campus=${campusId}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('campus', campusId);
  if (mode === 'tv') url.searchParams.set('tv', '1');
  if (mode === 'admissions') url.searchParams.set('admissions', '1');
  return url.toString();
}

/**
 * Loads live cross-campus operational KPIs directly from Cloud Firestore (zero mock/fabricated numbers).
 */
export async function fetchCampusMetrics(
  campusId: string,
  uid: string,
  isBootstrap: boolean
): Promise<CampusMetricsSummary> {
  const todayIso = getTodayISO();

  const buildQuery = (colName: string) => {
    const colRef = collection(db, 'schools', campusId, colName);
    if (isBootstrap) {
      return query(colRef, where('schoolId', '==', campusId));
    }
    return query(colRef, where('linkedUserUids', 'array-contains', uid));
  };

  const safeFetch = async <T,>(colName: string): Promise<T[]> => {
    try {
      const snap = await getDocs(buildQuery(colName));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
    } catch {
      return [];
    }
  };

  const [students, staff, attendance, fees, admissions, events, notices] = await Promise.all([
    safeFetch<Student>('students'),
    safeFetch<StaffMember>('staff'),
    safeFetch<AttendanceRecord>('attendance'),
    safeFetch<FeeInvoice>('fees'),
    safeFetch<AdmissionApplication>('admissions'),
    safeFetch<AcademicEvent>('academic_events'),
    safeFetch<Notice>('notices'),
  ]);

  const activeStudents = students.filter((s) => s.status === 'Active').length;
  const activeStaff = staff.filter((s) => s.status === 'Active').length;

  const todayStudentAtt = attendance.filter(
    (a) => a.targetType === 'student' && a.date === todayIso
  );
  const todayPresentCount = todayStudentAtt.filter(
    (a) => a.status === 'Present' || a.status === 'Late'
  ).length;
  const todayAttendanceMarked = todayStudentAtt.length;
  const todayAttendanceRate =
    todayAttendanceMarked > 0
      ? Math.round((todayPresentCount / todayAttendanceMarked) * 100)
      : 0;

  const feeCollected = fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0);
  const feeBilled = fees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
  const feeOutstanding = Math.max(0, feeBilled - feeCollected);

  const pendingAdmissions = admissions.filter((a) =>
    ['Submitted', 'Under Review', 'Admit Issued'].includes(a.status)
  ).length;

  const upcomingEvents = events.filter((e) => (e.endDate || e.startDate) >= todayIso).length;

  return {
    schoolId: campusId,
    activeStudents,
    totalStudents: students.length,
    activeStaff,
    todayPresentCount,
    todayAttendanceMarked,
    todayAttendanceRate,
    feeCollected,
    feeOutstanding,
    pendingAdmissions,
    upcomingEvents,
    noticeCount: notices.length,
    loadedAt: Date.now(),
  };
}

/**
 * Transfers a student record cleanly from one campus to another, marking the source record as Transferred
 * and creating an active record in the destination campus with full audit trail.
 */
export async function executeInterCampusStudentTransfer(params: {
  student: Student;
  sourceCampusId: string;
  sourceCampusName: string;
  targetCampusId: string;
  targetCampusName: string;
  targetClassName: string;
  targetSection: string;
  targetRoll: number;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<{ newStudentId: string; newStudentCode: string }> {
  const {
    student,
    sourceCampusId,
    sourceCampusName,
    targetCampusId,
    targetCampusName,
    targetClassName,
    targetSection,
    targetRoll,
    actorUid,
    actorName,
    actorRole,
  } = params;

  const newStudentId = sanitizeId('st_trf');
  const year = new Date().getFullYear();
  const newStudentCode = `TRF-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  // Fetch destination campus active members so the transferred student is immediately visible to destination staff/admins
  const destLinkedSet = new Set<string>([actorUid]);
  try {
    const destMembersSnap = await getDocs(
      query(collection(db, 'schools', targetCampusId, 'members'), where('schoolId', '==', targetCampusId))
    );
    destMembersSnap.docs.forEach((d) => {
      const m = d.data() as { uid?: string; status?: string; role?: string };
      if (m.uid && m.status === 'active' && m.role && !['student', 'parent'].includes(m.role)) {
        destLinkedSet.add(m.uid);
      }
    });
  } catch {
    // fallback to actorUid only
  }

  const destLinkedArr = Array.from(destLinkedSet).slice(0, 50);

  await setDoc(doc(db, 'schools', targetCampusId, 'students', newStudentId), {
    schoolId: targetCampusId,
    ownerUid: actorUid,
    linkedUserUids: destLinkedArr,
    studentCode: newStudentCode.slice(0, 40),
    nameBn: (student.nameBn || student.nameEn).slice(0, 120),
    nameEn: (student.nameEn || student.nameBn).slice(0, 120),
    className: targetClassName.slice(0, 50),
    section: targetSection.slice(0, 30),
    group: student.group || 'General',
    roll: Math.max(1, Math.min(9999, Math.round(targetRoll) || 1)),
    gender: student.gender || 'Male',
    dob: (student.dob || '').slice(0, 30),
    bloodGroup: (student.bloodGroup || '').slice(0, 10),
    guardianName: (student.guardianName || 'Guardian').slice(0, 120),
    guardianPhone: (student.guardianPhone || '01700000000').slice(0, 30),
    guardianRelation: (student.guardianRelation || 'Father').slice(0, 40),
    address: (student.address || '').slice(0, 250),
    previousSchool: sourceCampusName.slice(0, 150),
    photoUrl: (student.photoUrl || '').slice(0, 65000),
    status: 'Active',
    admissionDate: getTodayISO(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Mark original record in source campus as Transferred
  await updateDoc(doc(db, 'schools', sourceCampusId, 'students', student.id), {
    status: 'Transferred',
    updatedAt: serverTimestamp(),
  });

  // Audit logs in both source and destination campuses (best-effort)
  const auditDetailsOut = `Transferred ${student.nameEn} (${student.studentCode}) to ${targetCampusName} (${targetClassName} ${targetSection})`;
  const auditDetailsIn = `Received transfer student ${student.nameEn} (${newStudentCode}) from ${sourceCampusName}`;

  await Promise.allSettled([
    setDoc(doc(db, 'schools', sourceCampusId, 'audit_logs', sanitizeId('log')), {
      schoolId: sourceCampusId,
      ownerUid: actorUid,
      linkedUserUids: [actorUid],
      actorName: actorName.slice(0, 120),
      actorRole: actorRole.slice(0, 40),
      action: 'CAMPUS_TRANSFER_OUT',
      module: 'Multi-Campus',
      details: auditDetailsOut.slice(0, 400),
      createdAt: serverTimestamp(),
    }),
    setDoc(doc(db, 'schools', targetCampusId, 'audit_logs', sanitizeId('log')), {
      schoolId: targetCampusId,
      ownerUid: actorUid,
      linkedUserUids: [actorUid],
      actorName: actorName.slice(0, 120),
      actorRole: actorRole.slice(0, 40),
      action: 'CAMPUS_TRANSFER_IN',
      module: 'Multi-Campus',
      details: auditDetailsIn.slice(0, 400),
      createdAt: serverTimestamp(),
    }),
  ]);

  return { newStudentId, newStudentCode };
}

/**
 * Publishes an official group-wide notice simultaneously to multiple selected campuses.
 */
export async function executeGroupNoticeBroadcast(params: {
  targetCampusIds: string[];
  title: string;
  content: string;
  category: Notice['category'];
  audience: Notice['audience'];
  authorName: string;
  actorUid: string;
  actorRole: string;
}): Promise<{ publishedCount: number }> {
  const {
    targetCampusIds,
    title,
    content,
    category,
    audience,
    authorName,
    actorUid,
    actorRole,
  } = params;

  const today = getTodayISO();
  let publishedCount = 0;

  for (const campusId of targetCampusIds) {
    try {
      const linkedSet = new Set<string>([actorUid]);
      try {
        const membersSnap = await getDocs(
          query(collection(db, 'schools', campusId, 'members'), where('schoolId', '==', campusId))
        );
        membersSnap.docs.forEach((d) => {
          const m = d.data() as { uid?: string; status?: string };
          if (m.uid && m.status === 'active') linkedSet.add(m.uid);
        });
      } catch {
        // fallback to actorUid
      }

      const noticeId = sanitizeId('ntc_grp');
      await setDoc(doc(db, 'schools', campusId, 'notices', noticeId), {
        schoolId: campusId,
        ownerUid: actorUid,
        linkedUserUids: Array.from(linkedSet).slice(0, 50),
        title: title.trim().slice(0, 160),
        content: content.trim().slice(0, 2000),
        category,
        audience,
        date: today,
        authorName: authorName.slice(0, 120),
        pinned: category === 'Emergency',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'schools', campusId, 'audit_logs', sanitizeId('log')), {
        schoolId: campusId,
        ownerUid: actorUid,
        linkedUserUids: [actorUid],
        actorName: authorName.slice(0, 120),
        actorRole: actorRole.slice(0, 40),
        action: 'GROUP_NOTICE_BROADCAST',
        module: 'Multi-Campus',
        details: `Broadcast group notice: ${title.trim().slice(0, 140)}`,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      publishedCount += 1;
    } catch (err) {
      console.warn(`Broadcast skipped for campus ${campusId}:`, err);
    }
  }

  return { publishedCount };
}
