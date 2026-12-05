import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL, db } from './firebase';
import { School, SchoolDataState } from '../types';

export type RestoreMode = 'merge' | 'missing_only';

export type BackupCategory = 'core' | 'academic' | 'finance' | 'operations' | 'governance';

export interface BackupCollectionSpec {
  key: string;
  stateKey: keyof SchoolDataState;
  legacyKeys?: string[];
  labelBn: string;
  labelEn: string;
  category: BackupCategory;
  immutable?: boolean;
  noUpdatedAt?: boolean;
  sensitive?: boolean;
  initialCreateStatus?: string;
  updateAllowlist: string[];
}

export const SCHOOL_PROFILE_UPDATE_ALLOWLIST = [
  'nameBn',
  'nameEn',
  'eiin',
  'address',
  'phone',
  'email',
  'academicYear',
  'gradingScale',
  'examResultConfig',
  'integrations',
  'branding',
  'linkedUserUids',
];

export const BACKUP_COLLECTIONS: BackupCollectionSpec[] = [
  {
    key: 'students',
    stateKey: 'students',
    labelBn: 'শিক্ষার্থী তালিকা',
    labelEn: 'Students',
    category: 'core',
    updateAllowlist: [
      'studentCode', 'nameBn', 'nameEn', 'className', 'section', 'group', 'roll',
      'gender', 'dob', 'bloodGroup', 'guardianName', 'guardianPhone', 'guardianRelation',
      'address', 'previousSchool', 'photoUrl', 'status', 'admissionDate', 'biometricPin', 'linkedUserUids',
    ],
  },
  {
    key: 'staff',
    stateKey: 'staff',
    labelBn: 'শিক্ষক ও কর্মী',
    labelEn: 'Staff & HR',
    category: 'core',
    updateAllowlist: [
      'employeeCode', 'nameBn', 'nameEn', 'role', 'department', 'designation',
      'qualification', 'experienceYears', 'phone', 'email', 'baseSalary', 'joiningDate',
      'assignedClasses', 'performanceScore', 'photoUrl', 'status', 'biometricPin', 'linkedUserUids',
    ],
  },
  {
    key: 'academics',
    stateKey: 'academics',
    labelBn: 'পাঠ্যবিষয় ও সিলেবাস',
    labelEn: 'Academic Subjects',
    category: 'academic',
    updateAllowlist: [
      'className', 'section', 'group', 'subjectCode', 'subjectName', 'teacherName',
      'fullMarks', 'passMarks', 'syllabusProgress', 'nctbAligned', 'linkedUserUids',
    ],
  },
  {
    key: 'routines',
    stateKey: 'routines',
    labelBn: 'ক্লাস রুটিন',
    labelEn: 'Class Routines',
    category: 'academic',
    updateAllowlist: [
      'day', 'period', 'className', 'section', 'subjectName', 'teacherName', 'roomNo', 'linkedUserUids',
    ],
  },
  {
    key: 'academic_events',
    stateKey: 'academicEvents',
    legacyKeys: ['academicEvents'],
    labelBn: 'একাডেমিক ক্যালেন্ডার ও ইভেন্ট',
    labelEn: 'Academic Calendar Events',
    category: 'academic',
    updateAllowlist: [
      'titleBn', 'titleEn', 'description', 'startDate', 'endDate', 'startTime', 'endTime',
      'allDay', 'category', 'customCategoryLabel', 'colorTheme', 'visualPreset',
      'bannerImageUrl', 'location', 'audience', 'isHoliday', 'showOnTv', 'tvSpotlight',
      'linkedUserUids',
    ],
  },
  {
    key: 'section_teachers',
    stateKey: 'sectionTeachers',
    legacyKeys: ['sectionTeachers'],
    labelBn: 'শ্রেণি শিক্ষক বরাদ্দ',
    labelEn: 'Section Teachers',
    category: 'academic',
    updateAllowlist: [
      'teacherId', 'teacherCode', 'teacherNameBn', 'teacherNameEn', 'roomNo', 'academicYear', 'linkedUserUids',
    ],
  },
  {
    key: 'substitutions',
    stateKey: 'substitutions',
    labelBn: 'বদলি শিক্ষক তালিকা',
    labelEn: 'Substitutions',
    category: 'academic',
    updateAllowlist: [
      'substituteTeacherId', 'substituteTeacherName', 'roomNo', 'reason', 'status', 'notes', 'linkedUserUids',
    ],
  },
  {
    key: 'student_diary',
    stateKey: 'studentDiary',
    legacyKeys: ['studentDiary'],
    labelBn: 'দৈনিক ডায়েরি ও আচরণ',
    labelEn: 'Student Diary',
    category: 'academic',
    updateAllowlist: [
      'title', 'description', 'behaviorCategory', 'meritPoints', 'guardianAcknowledged',
      'acknowledgedBy', 'linkedUserUids',
    ],
  },
  {
    key: 'attendance',
    stateKey: 'attendance',
    labelBn: 'উপস্থিতি রেকর্ড',
    labelEn: 'Attendance',
    category: 'academic',
    updateAllowlist: [
      'status', 'method', 'checkInTime', 'checkOutTime', 'deviceId', 'remarks', 'linkedUserUids',
    ],
  },
  {
    key: 'exams',
    stateKey: 'exams',
    labelBn: 'পরীক্ষা তালিকা',
    labelEn: 'Examinations',
    category: 'academic',
    updateAllowlist: [
      'title', 'term', 'className', 'startDate', 'endDate', 'status',
      'fullMarks', 'passPercent', 'weightagePercent', 'linkedUserUids',
    ],
  },
  {
    key: 'marks',
    stateKey: 'marks',
    labelBn: 'নম্বর ও ফলাফল',
    labelEn: 'Exam Marks',
    category: 'academic',
    updateAllowlist: [
      'theoryMarks', 'mcqMarks', 'practicalMarks', 'sbaMarks', 'graceMarks',
      'totalMarks', 'fullMarks', 'grade', 'gpa', 'passed', 'linkedUserUids',
    ],
  },
  {
    key: 'lms_resources',
    stateKey: 'lmsResources',
    legacyKeys: ['lmsResources'],
    labelBn: 'এলএমএস ও অ্যাসাইনমেন্ট',
    labelEn: 'LMS Resources',
    category: 'academic',
    updateAllowlist: [
      'title', 'resourceType', 'className', 'subjectName', 'description', 'dueDate',
      'submissionStatus', 'feedback', 'quizQuestions', 'durationMinutes', 'passPercent', 'linkedUserUids',
    ],
  },
  {
    key: 'quiz_attempts',
    stateKey: 'quizAttempts',
    legacyKeys: ['quizAttempts'],
    labelBn: 'অনলাইন কুইজ ফলাফল',
    labelEn: 'Quiz Attempts',
    category: 'academic',
    immutable: true,
    updateAllowlist: [],
  },
  {
    key: 'fees',
    stateKey: 'fees',
    labelBn: 'শিক্ষার্থী ফি ও রসিদ',
    labelEn: 'Fee Invoices',
    category: 'finance',
    updateAllowlist: [
      'grossAmount', 'waiverAmount', 'waiverType', 'waiverReason', 'lateFine', 'amount',
      'paidAmount', 'dueDate', 'paidDate', 'paymentMethod', 'trxId', 'senderPhone',
      'submittedAmount', 'verificationStatus', 'verifiedBy', 'status', 'linkedUserUids',
    ],
  },
  {
    key: 'expenses',
    stateKey: 'expenses',
    labelBn: 'আয় ও ব্যয় হিসাব',
    labelEn: 'Expenses & Income',
    category: 'finance',
    updateAllowlist: [
      'type', 'category', 'title', 'amount', 'date', 'referenceNo', 'linkedUserUids',
    ],
  },
  {
    key: 'payroll',
    stateKey: 'payroll',
    labelBn: 'বেতন ও পে-রোল',
    labelEn: 'Staff Payroll',
    category: 'finance',
    updateAllowlist: [
      'baseSalary', 'allowances', 'deductions', 'netSalary', 'status', 'paidDate', 'linkedUserUids',
    ],
  },
  {
    key: 'admissions',
    stateKey: 'admissions',
    labelBn: 'অনলাইন ভর্তি আবেদন',
    labelEn: 'Admissions',
    category: 'core',
    initialCreateStatus: 'Submitted',
    updateAllowlist: [
      'applicantNameBn', 'applicantNameEn', 'targetClass', 'group', 'gender', 'dob',
      'bloodGroup', 'birthRegNo', 'guardianName', 'guardianPhone', 'guardianRelation',
      'address', 'previousSchool', 'previousGpa', 'photoUrl', 'applicationFee',
      'paymentMethod', 'paymentTrxId', 'paymentStatus', 'examScore', 'examFullMarks',
      'meritRank', 'status', 'assignedSection', 'assignedRoll', 'enrolledStudentId',
      'remarks', 'linkedUserUids',
    ],
  },
  {
    key: 'certificates',
    stateKey: 'certificates',
    labelBn: 'ইস্যুকৃত সনদ ও প্রশংসাপত্র',
    labelEn: 'Issued Certificates',
    category: 'core',
    initialCreateStatus: 'Valid',
    updateAllowlist: [
      'serialNo', 'gpa', 'conduct', 'reason', 'duesCleared', 'status', 'linkedUserUids',
    ],
  },
  {
    key: 'notices',
    stateKey: 'notices',
    labelBn: 'নোটিশ বোর্ড',
    labelEn: 'Notices',
    category: 'operations',
    updateAllowlist: [
      'title', 'content', 'category', 'audience', 'date', 'isRead', 'linkedUserUids',
    ],
  },
  {
    key: 'messages',
    stateKey: 'messages',
    labelBn: 'বার্তা ও যোগাযোগ',
    labelEn: 'Messages',
    category: 'operations',
    updateAllowlist: ['body', 'linkedUserUids'],
  },
  {
    key: 'library_books',
    stateKey: 'libraryBooks',
    legacyKeys: ['libraryBooks'],
    labelBn: 'লাইব্রেরি বই',
    labelEn: 'Library Books',
    category: 'operations',
    updateAllowlist: [
      'isbn', 'title', 'author', 'category', 'totalCopies', 'availableCopies', 'shelfLocation', 'linkedUserUids',
    ],
  },
  {
    key: 'book_transactions',
    stateKey: 'bookTransactions',
    legacyKeys: ['bookTransactions'],
    labelBn: 'বই ইস্যু ও ফেরত',
    labelEn: 'Book Transactions',
    category: 'operations',
    updateAllowlist: ['returnDate', 'fineAmount', 'status', 'linkedUserUids'],
  },
  {
    key: 'transport',
    stateKey: 'transport',
    labelBn: 'পরিবহন রুট',
    labelEn: 'Transport Routes',
    category: 'operations',
    updateAllowlist: [
      'busNumber', 'routeName', 'driverName', 'driverPhone', 'assistantName',
      'pickupPoints', 'monthlyFee', 'allocatedStudents', 'capacity', 'gpsStatus', 'linkedUserUids',
    ],
  },
  {
    key: 'inventory',
    stateKey: 'inventory',
    labelBn: 'সম্পদ ও ইনভেন্টরি',
    labelEn: 'Inventory Assets',
    category: 'operations',
    updateAllowlist: [
      'assetCode', 'name', 'category', 'quantity', 'minStock', 'unitCost', 'supplier', 'condition', 'linkedUserUids',
    ],
  },
  {
    key: 'leaves',
    stateKey: 'leaves',
    labelBn: 'ছুটির আবেদন',
    labelEn: 'Leave Requests',
    category: 'operations',
    initialCreateStatus: 'Pending',
    updateAllowlist: ['status', 'linkedUserUids'],
  },
  {
    key: 'visitors',
    stateKey: 'visitors',
    labelBn: 'ক্যাম্পাস ভিজিটর লগ',
    labelEn: 'Campus Visitors',
    category: 'operations',
    initialCreateStatus: 'Inside',
    updateAllowlist: [
      'visitorName', 'phone', 'purpose', 'personToMeet', 'idNumber', 'organization',
      'studentRef', 'photoUrl', 'badgeNumber', 'checkOutTime', 'status', 'remarks', 'linkedUserUids',
    ],
  },
  {
    key: 'gate_passes',
    stateKey: 'gatePasses',
    legacyKeys: ['gatePasses'],
    labelBn: 'ডিজিটাল গেট পাস',
    labelEn: 'Gate Passes',
    category: 'operations',
    initialCreateStatus: 'Approved',
    updateAllowlist: [
      'guardianName', 'guardianPhone', 'relation', 'reason', 'exitTime',
      'expectedReturnTime', 'actualReturnTime', 'authorizedBy', 'status', 'remarks', 'linkedUserUids',
    ],
  },
  {
    key: 'biometric_devices',
    stateKey: 'biometricDevices',
    legacyKeys: ['biometricDevices'],
    labelBn: 'ZKTeco বায়োমেট্রিক ডিভাইস',
    labelEn: 'Biometric Devices',
    category: 'operations',
    updateAllowlist: [
      'serialNumber', 'deviceName', 'model', 'location', 'connectionMode',
      'localIp', 'port', 'lateCutoffTime', 'status', 'lastSyncAt', 'linkedUserUids',
    ],
  },
  {
    key: 'role_invites',
    stateKey: 'roleInvites',
    legacyKeys: ['roleInvites'],
    labelBn: 'রোল ইনভাইটেশন',
    labelEn: 'Role Invites',
    category: 'governance',
    initialCreateStatus: 'pending',
    updateAllowlist: [
      'name', 'role', 'linkedStudentIds', 'photoUrl', 'allowedModules', 'adminScope',
      'managedByUid', 'status', 'linkedUserUids',
    ],
  },
  {
    key: 'members',
    stateKey: 'members',
    labelBn: 'সদস্য ও রোল তালিকা',
    labelEn: 'School Members (RBAC)',
    category: 'governance',
    sensitive: true,
    updateAllowlist: [
      'name', 'email', 'role', 'status', 'linkedStudentIds', 'photoUrl',
      'allowedModules', 'adminScope', 'managedByUid', 'linkedUserUids',
    ],
  },
  {
    key: 'audit_logs',
    stateKey: 'auditLogs',
    legacyKeys: ['auditLogs'],
    labelBn: 'অপরিবর্তনীয় অডিট লগ',
    labelEn: 'Audit Logs',
    category: 'governance',
    immutable: true,
    noUpdatedAt: true,
    updateAllowlist: [],
  },
];

export interface SchoolBackupPayload {
  schemaVersion: 2;
  app: 'smart-school-360';
  exportedAt: string;
  exportedBy: string;
  schoolId: string;
  totalRecords: number;
  counts: Record<string, number>;
  school: Record<string, unknown> | null;
  collections: Record<string, Record<string, unknown>[]>;
}

export interface ParsedBackupPreview {
  schemaVersion: number;
  exportedAt: string;
  exportedBy: string;
  sourceSchoolId: string;
  sourceSchoolName: string;
  school: Record<string, unknown> | null;
  collections: Record<string, Record<string, unknown>[]>;
  counts: Record<string, number>;
  totalRecords: number;
  warnings: string[];
}

export interface RestoreProgress {
  phase: 'school' | 'collection' | 'done';
  currentCollection: string;
  processed: number;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
}

export interface RestoreSummary {
  schoolProfileUpdated: boolean;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: Array<{ collection: string; docId: string; reason: string }>;
  durationMs: number;
}

/**
 * Recursively converts Firestore Timestamps and removes undefined values for clean portable JSON.
 */
export function serializeFirestoreValue(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => serializeFirestoreValue(item))
      .filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        return (obj.toDate as () => Date)().toISOString();
      } catch {
        return undefined;
      }
    }
    if (
      typeof obj.seconds === 'number' &&
      typeof obj.nanoseconds === 'number' &&
      Object.keys(obj).length <= 3
    ) {
      return new Date(obj.seconds * 1000).toISOString();
    }
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const serialized = serializeFirestoreValue(v);
      if (serialized !== undefined) {
        clean[k] = serialized;
      }
    }
    return clean;
  }
  return undefined;
}

export function buildFullSchoolBackup(params: {
  schoolId: string;
  exportedBy: string;
  data: SchoolDataState;
  selectedCollections?: string[];
  includeSchoolProfile?: boolean;
}): SchoolBackupPayload {
  const {
    schoolId,
    exportedBy,
    data,
    selectedCollections,
    includeSchoolProfile = true,
  } = params;

  const selectedSet = selectedCollections ? new Set(selectedCollections) : null;
  const collections: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const spec of BACKUP_COLLECTIONS) {
    if (selectedSet && !selectedSet.has(spec.key)) continue;
    const rawList = data[spec.stateKey];
    const items = Array.isArray(rawList) ? rawList : [];
    const serialized = items
      .map((item) => serializeFirestoreValue(item))
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    collections[spec.key] = serialized;
    counts[spec.key] = serialized.length;
    totalRecords += serialized.length;
  }

  const schoolSerialized =
    includeSchoolProfile && data.school
      ? (serializeFirestoreValue(data.school) as Record<string, unknown>)
      : null;

  return {
    schemaVersion: 2,
    app: 'smart-school-360',
    exportedAt: new Date().toISOString(),
    exportedBy,
    schoolId,
    totalRecords,
    counts,
    school: schoolSerialized,
    collections,
  };
}

export function triggerBackupJsonDownload(payload: SchoolBackupPayload): string {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `smart-school-360-backup-${payload.schoolId}-${stamp}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

/**
 * Parses and validates both v2 (`collections: {...}`) and legacy v1 backup JSON files.
 */
export function parseBackupJson(rawText: string): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Please upload an unmodified Smart School 360 backup JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup root must be a JSON object.');
  }

  const root = parsed as Record<string, unknown>;
  const warnings: string[] = [];
  const schemaVersion = typeof root.schemaVersion === 'number' ? root.schemaVersion : 1;

  const school =
    root.school && typeof root.school === 'object' && !Array.isArray(root.school)
      ? (root.school as Record<string, unknown>)
      : null;

  const collectionsMap: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  const v2Collections =
    root.collections && typeof root.collections === 'object' && !Array.isArray(root.collections)
      ? (root.collections as Record<string, unknown>)
      : null;

  for (const spec of BACKUP_COLLECTIONS) {
    let rawItems: unknown = undefined;
    if (v2Collections && Array.isArray(v2Collections[spec.key])) {
      rawItems = v2Collections[spec.key];
    } else if (Array.isArray(root[spec.key])) {
      rawItems = root[spec.key];
    } else if (spec.legacyKeys) {
      for (const legacy of spec.legacyKeys) {
        if (Array.isArray(root[legacy])) {
          rawItems = root[legacy];
          break;
        }
      }
    }

    if (Array.isArray(rawItems)) {
      const validDocs = rawItems.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === 'object' && !Array.isArray(item))
      );
      if (validDocs.length > 0) {
        collectionsMap[spec.key] = validDocs;
        counts[spec.key] = validDocs.length;
        totalRecords += validDocs.length;
      }
    }
  }

  if (!school && totalRecords === 0) {
    throw new Error(
      'No recognized Smart School 360 collections or institution profile found in this JSON file.'
    );
  }

  if (schemaVersion === 1) {
    warnings.push(
      'Legacy v1 backup detected — automatically mapped to current Firestore collection schema.'
    );
  }

  const sourceSchoolName =
    (typeof school?.nameEn === 'string' && school.nameEn) ||
    (typeof school?.nameBn === 'string' && school.nameBn) ||
    (typeof root.schoolId === 'string' && root.schoolId) ||
    'Unknown Institution';

  return {
    schemaVersion,
    exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : '',
    exportedBy: typeof root.exportedBy === 'string' ? root.exportedBy : '',
    sourceSchoolId: typeof root.schoolId === 'string' ? root.schoolId : '',
    sourceSchoolName,
    school,
    collections: collectionsMap,
    counts,
    totalRecords,
    warnings,
  };
}

function sanitizeDocId(rawId: unknown, fallbackPrefix: string, index: number): string {
  const str = typeof rawId === 'string' ? rawId.trim() : '';
  const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (cleaned.length >= 2) return cleaned;
  return `${fallbackPrefix}_restored_${Date.now().toString(36)}_${index}`;
}

function stripUndefinedDeep(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map(stripUndefinedDeep).filter((v) => v !== undefined);
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const clean = stripUndefinedDeep(v);
    if (clean !== undefined) out[k] = clean;
  }
  return out;
}

function buildLinkedUserUids(raw: unknown, actorUid: string): string[] {
  const set = new Set<string>([actorUid]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        set.add(item.trim());
      }
      if (set.size >= 50) break;
    }
  }
  return Array.from(set);
}

function pickAllowedFields(
  source: Record<string, unknown>,
  allowlist: string[]
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of allowlist) {
    if (key in source && source[key] !== undefined) {
      const clean = stripUndefinedDeep(source[key]);
      if (clean !== undefined) {
        result[key] = clean;
      }
    }
  }
  return result;
}

/**
 * Restores selected Firestore collections & optional school profile in strict compliance with firestore.rules.
 */
export async function restoreSchoolBackup(params: {
  schoolId: string;
  actorUid: string;
  actorEmail: string;
  isSuperAdmin: boolean;
  parsed: ParsedBackupPreview;
  selectedCollections: string[];
  includeSchoolProfile: boolean;
  mode: RestoreMode;
  onProgress?: (progress: RestoreProgress) => void;
}): Promise<RestoreSummary> {
  const {
    schoolId,
    actorUid,
    actorEmail,
    isSuperAdmin,
    parsed,
    selectedCollections,
    includeSchoolProfile,
    mode,
    onProgress,
  } = params;

  const startedAt = Date.now();
  const specMap = new Map(BACKUP_COLLECTIONS.map((s) => [s.key, s]));
  const selectedSpecs = selectedCollections
    .map((k) => specMap.get(k))
    .filter((s): s is BackupCollectionSpec => Boolean(s && (parsed.collections[s.key]?.length || 0) > 0));

  const totalDocs =
    selectedSpecs.reduce((sum, spec) => sum + (parsed.collections[spec.key]?.length || 0), 0) +
    (includeSchoolProfile && parsed.school ? 1 : 0);

  let processed = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  let schoolProfileUpdated = false;
  const errors: Array<{ collection: string; docId: string; reason: string }> = [];

  const emitProgress = (phase: RestoreProgress['phase'], currentCollection: string) => {
    onProgress?.({
      phase,
      currentCollection,
      processed,
      total: Math.max(1, totalDocs),
      created,
      updated,
      skipped,
      failed,
    });
  };

  // Step 1: Restore root school profile & branding if requested
  if (includeSchoolProfile && parsed.school) {
    emitProgress('school', 'school_profile');
    try {
      const schoolRef = doc(db, 'schools', schoolId);
      const allowedUpdates = pickAllowedFields(parsed.school, SCHOOL_PROFILE_UPDATE_ALLOWLIST);
      if ('linkedUserUids' in allowedUpdates) {
        allowedUpdates.linkedUserUids = buildLinkedUserUids(allowedUpdates.linkedUserUids, actorUid);
      }
      if (Object.keys(allowedUpdates).length > 0) {
        await updateDoc(schoolRef, {
          ...allowedUpdates,
          updatedAt: serverTimestamp(),
        });
        schoolProfileUpdated = true;
        updated += 1;
      } else {
        skipped += 1;
      }
    } catch (err) {
      failed += 1;
      errors.push({
        collection: 'schools',
        docId: schoolId,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
    processed += 1;
    emitProgress('school', 'school_profile');
  }

  // Step 2: Restore each selected subcollection
  for (const spec of selectedSpecs) {
    const docs = parsed.collections[spec.key] || [];
    emitProgress('collection', spec.key);

    for (let i = 0; i < docs.length; i++) {
      const rawDoc = docs[i];
      const docId = sanitizeDocId(
        spec.key === 'members' ? rawDoc.uid || rawDoc.id : rawDoc.id,
        spec.key.slice(0, 4),
        i
      );

      try {
        // Protect active super admin & bootstrap admin from accidental self-lockout
        if (spec.key === 'members') {
          const docEmail = typeof rawDoc.email === 'string' ? rawDoc.email.toLowerCase() : '';
          if (
            docId === actorUid ||
            docEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() ||
            docEmail === actorEmail.toLowerCase()
          ) {
            skipped += 1;
            processed += 1;
            continue;
          }
          const role = typeof rawDoc.role === 'string' ? rawDoc.role : '';
          if (!isSuperAdmin && ['super_admin', 'principal', 'vice_principal', 'admin'].includes(role)) {
            skipped += 1;
            processed += 1;
            continue;
          }
        }

        const docRef = doc(db, 'schools', schoolId, spec.key, docId);
        const existingSnap = await getDoc(docRef);

        if (existingSnap.exists()) {
          if (mode === 'missing_only' || spec.immutable || spec.updateAllowlist.length === 0) {
            skipped += 1;
            processed += 1;
            continue;
          }

          const allowed = pickAllowedFields(rawDoc, spec.updateAllowlist);
          if ('linkedUserUids' in allowed) {
            allowed.linkedUserUids = buildLinkedUserUids(allowed.linkedUserUids, actorUid);
          }

          // For non-super-admins updating members or role_invites, drop super_admin-only fields
          if (!isSuperAdmin && (spec.key === 'members' || spec.key === 'role_invites')) {
            delete allowed.allowedModules;
            delete allowed.adminScope;
            delete allowed.managedByUid;
          }

          if (Object.keys(allowed).length === 0) {
            skipped += 1;
            processed += 1;
            continue;
          }

          await updateDoc(docRef, {
            ...allowed,
            updatedAt: serverTimestamp(),
          });
          updated += 1;
        } else {
          // Skip claimed role_invites on create since create rule enforces status === 'pending'
          if (spec.key === 'role_invites' && rawDoc.status === 'claimed') {
            skipped += 1;
            processed += 1;
            continue;
          }

          const cleanBody = stripUndefinedDeep({ ...rawDoc }) as Record<string, unknown>;
          delete cleanBody.id;
          delete cleanBody.schoolId;
          delete cleanBody.ownerUid;
          delete cleanBody.createdAt;
          delete cleanBody.updatedAt;

          const desiredStatus = typeof cleanBody.status === 'string' ? cleanBody.status : undefined;
          const needsTwoStepTransition =
            Boolean(spec.initialCreateStatus) &&
            desiredStatus !== undefined &&
            desiredStatus !== spec.initialCreateStatus;

          if (needsTwoStepTransition && spec.initialCreateStatus) {
            cleanBody.status = spec.initialCreateStatus;
          }

          const createPayload: Record<string, unknown> = {
            ...cleanBody,
            schoolId,
            ownerUid: actorUid,
            linkedUserUids: buildLinkedUserUids(cleanBody.linkedUserUids, actorUid),
            createdAt: serverTimestamp(),
          };

          if (!spec.noUpdatedAt) {
            createPayload.updatedAt = serverTimestamp();
          }

          if (spec.key === 'members') {
            createPayload.uid = docId;
          }

          await setDoc(docRef, createPayload);

          if (needsTwoStepTransition && desiredStatus) {
            const transitionPatch = pickAllowedFields(
              { ...rawDoc, status: desiredStatus },
              spec.updateAllowlist
            );
            delete transitionPatch.linkedUserUids;
            if (Object.keys(transitionPatch).length > 0) {
              await updateDoc(docRef, {
                ...transitionPatch,
                updatedAt: serverTimestamp(),
              });
            }
          }

          created += 1;
        }
      } catch (err) {
        failed += 1;
        errors.push({
          collection: spec.key,
          docId,
          reason: err instanceof Error ? err.message : String(err),
        });
      }

      processed += 1;
      if (processed % 5 === 0 || processed === totalDocs) {
        emitProgress('collection', spec.key);
      }
    }
  }

  emitProgress('done', '');

  return {
    schoolProfileUpdated,
    created,
    updated,
    skipped,
    failed,
    errors,
    durationMs: Date.now() - startedAt,
  };
}

export type SchoolProfileSnapshot = Partial<School>;
