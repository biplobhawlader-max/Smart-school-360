import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  changeCurrentUserPassword,
  db,
  DEFAULT_SCHOOL_EIIN,
  DEFAULT_SCHOOL_EMAIL,
  DEFAULT_SCHOOL_ID,
  DEFAULT_SCHOOL_NAME_BN,
  DEFAULT_SCHOOL_NAME_EN,
  handleFirestoreError,
  isLegacyDefaultSchoolName,
  logoutUser,
  OperationType,
  provisionEmailPasswordAccount,
  signInWithEmailPassword,
  signInWithGoogle,
} from '../lib/firebase';
import {
  mapCredentialAuthError,
  normalizeLoginIdentifier,
} from '../lib/authCredentials';
import { seedInitialSchoolData } from '../lib/seedData';
import {
  buildPublicCampusDirectory,
  consumePendingLoginCampus,
  fetchPublicPortalSnapshotFromServer,
  PENDING_PUBLIC_ADMISSION_KEY,
  PendingPublicAdmissionDraft,
  syncMainCampusPublicDirectory,
  syncPublicPortalAndVerifications,
  upsertPublicVerificationDoc,
} from '../lib/publicPortalSync';
import {
  ACTIVE_CAMPUS_STORAGE_KEY,
  buildCampusId,
  executeGroupNoticeBroadcast,
  executeInterCampusStudentTransfer,
  fetchCampusMetrics,
  getDefaultCampusCapacity,
  isMainCampusDoc,
  sortCampuses,
} from '../lib/multiCampus';
import { DEFAULT_NCTB_GRADING, getTodayISO, sanitizeId } from '../lib/utils';
import {
  AcademicEvent,
  AcademicSubject,
  AdmissionApplication,
  AttendanceRecord,
  AuditLog,
  BiometricDevice,
  BookTransaction,
  BrandThemePreset,
  CampusMetricsSummary,
  CampusStatus,
  CampusType,
  Examination,
  ExpenseRecord,
  FeeInvoice,
  GatePass,
  InventoryItem,
  IssuedCertificate,
  Language,
  LeaveRequest,
  LibraryBook,
  LmsResource,
  MarkRecord,
  Message,
  ModuleKey,
  Notice,
  PayrollRecord,
  QuizAttempt,
  RoleInvite,
  RoutineSlot,
  School,
  SchoolDataState,
  SchoolMember,
  SectionTeacher,
  StaffMember,
  Student,
  StudentDiaryEntry,
  SubstituteAssignment,
  TransportRoute,
  UserProfile,
  UserRole,
  VisitorLog,
} from '../types';

export interface CreateCampusInput {
  nameBn: string;
  nameEn: string;
  campusCode: string;
  campusType: CampusType;
  campusCity: string;
  campusHeadName?: string;
  address?: string;
  phone?: string;
  email?: string;
  eiin?: string;
  academicYear?: string;
  studentCapacity?: number;
  parentGroupName?: string;
  themePreset?: BrandThemePreset;
  seedStarterData?: boolean;
  switchImmediately?: boolean;
}

export interface CreateInstitutionUserInput {
  name: string;
  identifier: string; // Username (e.g. "rahim.teacher") or email
  password: string;
  role: UserRole;
  phone?: string;
  linkedStudentIds?: string[];
  photoUrl?: string;
  allowedModules?: ModuleKey[];
  adminScope?: string;
}

export interface CreatedInstitutionUserResult {
  uid: string;
  name: string;
  displayLoginId: string;
  loginEmail: string;
  username: string;
  role: UserRole;
  campusId: string;
  syncedDocs: number;
}

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

interface SchoolContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  currentMember: SchoolMember | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  effectiveRole: UserRole;
  actualRole: UserRole;
  isSuperAdmin: boolean;
  setPreviewRole: (role: UserRole | null) => void;
  previewRole: UserRole | null;
  canSwitchRole: boolean;
  language: Language;
  setLanguage: (lang: Language) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  data: SchoolDataState;
  schoolId: string;
  campuses: School[];
  campusesLoading: boolean;
  isMainCampusActive: boolean;
  hasMainCampusControl: boolean;
  canManageCampuses: boolean;
  campusMetrics: Record<string, CampusMetricsSummary>;
  metricsLoading: boolean;
  switchCampus: (nextCampusId: string) => void;
  createCampus: (payload: CreateCampusInput) => Promise<string>;
  updateCampusDetails: (targetCampusId: string, updates: Partial<School>) => Promise<void>;
  deleteCampus: (targetCampusId: string) => Promise<void>;
  refreshAllCampusMetrics: () => Promise<Record<string, CampusMetricsSummary>>;
  transferStudentToCampus: (params: {
    student: Student;
    targetCampusId: string;
    targetClassName: string;
    targetSection: string;
    targetRoll: number;
  }) => Promise<{ newStudentId: string; newStudentCode: string }>;
  broadcastNoticeToCampuses: (params: {
    targetCampusIds: string[];
    title: string;
    content: string;
    category: Notice['category'];
    audience: Notice['audience'];
  }) => Promise<{ publishedCount: number }>;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  signIn: () => Promise<void>;
  signInWithCredentials: (identifier: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  seedDemoSchool: () => Promise<void>;
  seeding: boolean;
  createRecord: (colName: string, payload: Record<string, unknown>, customId?: string) => Promise<string>;
  updateRecord: (colName: string, docId: string, updates: Record<string, unknown>) => Promise<void>;
  deleteRecord: (colName: string, docId: string) => Promise<void>;
  updateSchoolSettings: (updates: Record<string, unknown>) => Promise<void>;
  createInstitutionUser: (payload: CreateInstitutionUserInput) => Promise<CreatedInstitutionUserResult>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateMemberAccess: (
    member: SchoolMember,
    updates: {
      role: UserRole;
      status: 'active' | 'inactive';
      linkedStudentIds: string[];
      allowedModules?: ModuleKey[];
      adminScope?: string;
    }
  ) => Promise<{ syncedDocs: number }>;
  updateMemberPhoto: (member: SchoolMember, photoUrl: string) => Promise<void>;
  createRoleInvite: (payload: {
    name: string;
    email: string;
    role: UserRole;
    linkedStudentIds: string[];
    photoUrl?: string;
    allowedModules?: ModuleKey[];
    adminScope?: string;
  }) => Promise<string>;
  deleteRoleInvite: (inviteId: string) => Promise<void>;
  logAudit: (action: string, module: string, details: string) => Promise<void>;
  syncPublicPortal: () => Promise<{ syncedVerifications: number }>;
  pushPermission: NotificationPermission | 'unsupported';
  requestPushPermission: () => Promise<void>;
}

const initialData: SchoolDataState = {
  school: null,
  members: [],
  roleInvites: [],
  students: [],
  staff: [],
  academics: [],
  routines: [],
  academicEvents: [],
  sectionTeachers: [],
  substitutions: [],
  studentDiary: [],
  attendance: [],
  biometricDevices: [],
  visitors: [],
  gatePasses: [],
  certificates: [],
  admissions: [],
  exams: [],
  marks: [],
  fees: [],
  expenses: [],
  notices: [],
  messages: [],
  lmsResources: [],
  quizAttempts: [],
  libraryBooks: [],
  bookTransactions: [],
  transport: [],
  inventory: [],
  payroll: [],
  leaves: [],
  auditLogs: [],
  loading: true,
  fromCache: false,
  hasPendingWrites: false,
};

const SchoolContext = createContext<SchoolContextValue | null>(null);

const ADMIN_ROLES: UserRole[] = ['super_admin', 'principal', 'vice_principal', 'admin'];

const SHARED_READ_COLLECTIONS = [
  'academics',
  'routines',
  'academic_events',
  'section_teachers',
  'substitutions',
  'student_diary',
  'exams',
  'notices',
  'lms_resources',
  'quiz_attempts',
  'messages',
] as const;

const ROLE_COLLECTION_GRANTS: Record<UserRole, string[]> = {
  super_admin: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary',
    'attendance', 'biometric_devices', 'visitors', 'gate_passes', 'certificates', 'admissions', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources', 'quiz_attempts',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  principal: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary',
    'attendance', 'biometric_devices', 'visitors', 'gate_passes', 'certificates', 'admissions', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources', 'quiz_attempts',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  vice_principal: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary',
    'attendance', 'biometric_devices', 'visitors', 'gate_passes', 'certificates', 'admissions', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources', 'quiz_attempts',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  admin: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary',
    'attendance', 'biometric_devices', 'visitors', 'gate_passes', 'certificates', 'admissions', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources', 'quiz_attempts',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  teacher: [
    'students', 'staff', 'academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary', 'attendance', 'biometric_devices', 'visitors', 'gate_passes', 'certificates', 'admissions',
    'exams', 'marks', 'notices', 'messages', 'lms_resources', 'quiz_attempts', 'inventory', 'leaves',
  ],
  accountant: ['students', 'staff', 'fees', 'expenses', 'notices', 'academic_events', 'payroll', 'inventory'],
  hr_manager: ['staff', 'attendance', 'biometric_devices', 'visitors', 'payroll', 'leaves', 'notices', 'academic_events'],
  librarian: ['students', 'library_books', 'book_transactions', 'inventory', 'notices', 'academic_events'],
  transport_manager: ['students', 'transport', 'notices', 'academic_events'],
  student: [...SHARED_READ_COLLECTIONS, 'certificates', 'admissions'],
  parent: [...SHARED_READ_COLLECTIONS, 'certificates', 'admissions'],
};

const MODULE_COLLECTION_MAP: Record<ModuleKey, string[]> = {
  dashboard: ['students', 'staff', 'attendance', 'exams', 'marks', 'fees', 'expenses', 'notices', 'academic_events'],
  campuses: ['students', 'staff', 'attendance', 'fees', 'admissions', 'notices', 'academic_events'],
  students: ['students', 'section_teachers', 'student_diary'],
  staff: ['staff', 'payroll', 'leaves', 'substitutions'],
  attendance: ['students', 'staff', 'attendance', 'biometric_devices', 'visitors', 'gate_passes'],
  academics: ['academics', 'routines', 'academic_events', 'section_teachers', 'substitutions', 'student_diary', 'staff', 'students'],
  exams: ['students', 'exams', 'marks', 'academics'],
  cards: ['students', 'staff', 'exams', 'academics'],
  certificates: ['students', 'staff', 'exams', 'marks', 'academics', 'certificates', 'admissions', 'visitors', 'gate_passes'],
  admissions: ['students', 'staff', 'attendance', 'exams', 'marks', 'notices', 'academic_events', 'visitors', 'admissions'],
  finance: ['students', 'fees', 'expenses', 'payroll'],
  lms: ['lms_resources', 'quiz_attempts', 'student_diary', 'academics', 'students'],
  notices: ['notices', 'messages', 'academic_events'],
  reports: ['students', 'staff', 'attendance', 'exams', 'marks', 'fees', 'expenses', 'academics', 'student_diary', 'quiz_attempts'],
  operations: ['library_books', 'book_transactions', 'transport', 'inventory'],
  ai: ['students', 'academics', 'exams', 'marks'],
  settings: ['members', 'role_invites'],
};

export const SchoolProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentMember, setCurrentMember] = useState<SchoolMember | null>(null);
  const [mainCampusMember, setMainCampusMember] = useState<SchoolMember | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [data, setData] = useState<SchoolDataState>(initialData);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [campuses, setCampuses] = useState<School[]>([]);
  const [campusesLoading, setCampusesLoading] = useState(true);
  const [campusMetrics, setCampusMetrics] = useState<Record<string, CampusMetricsSummary>>({});
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [corePublicHydratedSchool, setCorePublicHydratedSchool] = useState<string>('');
  const [activeCampusId, setActiveCampusId] = useState<string>(() => {
    try {
      const urlCampus = new URLSearchParams(window.location.search).get('campus')?.trim() || '';
      if (urlCampus && /^[a-zA-Z0-9_-]{2,128}$/.test(urlCampus)) {
        return urlCampus;
      }
      const stored = localStorage.getItem(ACTIVE_CAMPUS_STORAGE_KEY) || '';
      if (stored && /^[a-zA-Z0-9_-]{2,128}$/.test(stored)) {
        return stored;
      }
    } catch {
      // ignore storage/URL read issues
    }
    return '';
  });

  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('ss360_lang');
    return saved === 'en' ? 'en' : 'bn';
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('ss360_theme');
    return saved === 'dark';
  });

  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const knownNoticeIdsRef = useRef<Set<string>>(new Set());
  const noticesInitializedRef = useRef(false);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = sanitizeId('toast');
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('ss360_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('ss360_lang', lang);
    document.documentElement.lang = lang;
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      pushToast({
        title: language === 'bn' ? 'ব্রাউজার নোটিফিকেশন সমর্থিত নয়' : 'Browser notifications unsupported',
        type: 'warning',
      });
      return;
    }
    const perm = await Notification.requestPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      pushToast({
        title: language === 'bn' ? 'রিয়েল-টাইম নোটিফিকেশন সক্রিয় হয়েছে' : 'Real-time notifications enabled',
        type: 'success',
      });
    }
  }, [language, pushToast]);

  const schoolId = activeCampusId || profile?.schoolId || DEFAULT_SCHOOL_ID;
  const isBootstrap =
    !!firebaseUser?.emailVerified &&
    firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const isMainCampusActive =
    schoolId === DEFAULT_SCHOOL_ID || Boolean(data.school?.isMainCampus);
  const isMainCampusSuperAdmin =
    isBootstrap ||
    (mainCampusMember?.status === 'active' && mainCampusMember.role === 'super_admin');
  const hasMainCampusControl =
    isBootstrap ||
    (mainCampusMember?.status === 'active' && ADMIN_ROLES.includes(mainCampusMember.role));
  const actualRole: UserRole = isBootstrap
    ? 'super_admin'
    : currentMember?.role ||
      (hasMainCampusControl && mainCampusMember?.role ? mainCampusMember.role : null) ||
      profile?.role ||
      'parent';
  const canSwitchRole = actualRole === 'super_admin';
  const canManageCampuses = isMainCampusSuperAdmin && isMainCampusActive;
  const effectiveRole: UserRole = canSwitchRole && previewRole ? previewRole : actualRole;
  const isSuperAdmin = effectiveRole === 'super_admin';

  // 1. Auth & User Profile Bootstrap
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setCurrentMember(null);
        setMainCampusMember(null);
        setData({ ...initialData, loading: false });
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const isUserBootstrap =
          user.emailVerified &&
          user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
        const existingProfile = snap.exists() ? (snap.data() as UserProfile) : null;

        if (isUserBootstrap) {
          if (existingProfile) {
            setProfile(existingProfile);
          } else {
            const newProfile: UserProfile = {
              uid: user.uid,
              email: (user.email || 'user@smartschool360.edu.bd').slice(0, 200),
              displayName: (user.displayName || 'Smart School User').slice(0, 120),
              photoURL: (user.photoURL || '').slice(0, 500),
              role: 'super_admin',
              schoolId: DEFAULT_SCHOOL_ID,
              phone: '',
              preferredLanguage: language,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, newProfile);
            setProfile(newProfile);
          }

          // Auto-seed demo school on first bootstrap admin sign-in if school or starter records don't exist
          const schoolRef = doc(db, 'schools', DEFAULT_SCHOOL_ID);
          const schoolSnap = await getDoc(schoolRef);
          const starterSnap = schoolSnap.exists()
            ? await getDoc(doc(db, 'schools', DEFAULT_SCHOOL_ID, 'students', 'st_001'))
            : null;
          if (!schoolSnap.exists() || !starterSnap?.exists()) {
            setSeeding(true);
            await seedInitialSchoolData(
              user.uid,
              user.email || BOOTSTRAP_ADMIN_EMAIL,
              user.displayName || 'School Administrator',
              DEFAULT_SCHOOL_ID
            );
            setSeeding(false);
          }
        } else if (
          !user.emailVerified &&
          user.providerData?.some((p) => p.providerId === 'password')
        ) {
          // Institution-provisioned Username/Password account:
          // Must already have an Admin-provisioned users/{uid} profile and schools/{schoolId}/members/{uid} record.
          consumePendingLoginCampus();
          if (!existingProfile) {
            const unapprovedMsg =
              language === 'bn'
                ? 'এই অ্যাকাউন্টটি প্রতিষ্ঠানের অ্যাডমিন দ্বারা নিবন্ধিত নয়। অনুগ্রহ করে স্কুল অফিসে যোগাযোগ করুন।'
                : 'This account has not been provisioned by a school administrator. Please contact the school office.';
            setAuthError(unapprovedMsg);
            pushToast({
              title: language === 'bn' ? 'অনুমোদিত অ্যাকাউন্ট নয়' : 'Unprovisioned Account',
              message: unapprovedMsg,
              type: 'error',
            });
            await logoutUser();
            return;
          }

          const assignedSchoolId = existingProfile.schoolId || DEFAULT_SCHOOL_ID;
          const memberSnap = await getDoc(doc(db, 'schools', assignedSchoolId, 'members', user.uid));
          if (memberSnap.exists() && (memberSnap.data() as SchoolMember).status === 'inactive') {
            const inactiveMsg =
              language === 'bn'
                ? 'আপনার অ্যাকাউন্টটি বর্তমানে নিষ্ক্রিয় করা আছে। অনুগ্রহ করে প্রতিষ্ঠানের অ্যাডমিনের সাথে যোগাযোগ করুন।'
                : 'Your account is currently inactive. Please contact your school administrator.';
            setAuthError(inactiveMsg);
            pushToast({
              title: language === 'bn' ? 'অ্যাকাউন্ট নিষ্ক্রিয়' : 'Account Inactive',
              message: inactiveMsg,
              type: 'warning',
            });
            await logoutUser();
            return;
          }

          setProfile(existingProfile);
          setActiveCampusId(assignedSchoolId);
          try {
            localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, assignedSchoolId);
          } catch {
            // ignore storage errors
          }
        } else {
          // Non-bootstrap Google user (Guardian, Student, Teacher, Branch Admin):
          // 1. Discover requested campus (?campus= or Public Campus Selector) + all active campuses from public directory
          const pendingLoginCampus = consumePendingLoginCampus();
          let urlCampusParam = '';
          try {
            const rawParam = new URLSearchParams(window.location.search).get('campus')?.trim() || '';
            if (/^[a-zA-Z0-9_-]{3,128}$/.test(rawParam)) {
              urlCampusParam = rawParam;
            }
          } catch {
            // ignore URL read issues
          }
          const explicitCampusId = pendingLoginCampus || urlCampusParam;

          const mainPortalDoc = await fetchPublicPortalSnapshotFromServer(DEFAULT_SCHOOL_ID);
          const directoryEntries = mainPortalDoc?.campusDirectory || [];
          const directoryIds = directoryEntries
            .map((entry) => entry.schoolId)
            .filter((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(id));

          const candidateCampusIds = Array.from(
            new Set(
              [
                explicitCampusId,
                existingProfile?.schoolId || '',
                ...directoryIds,
                DEFAULT_SCHOOL_ID,
              ].filter((id) => id && /^[a-zA-Z0-9_-]{3,128}$/.test(id))
            )
          ).slice(0, 30);

          const userEmailLower = (user.email || '').trim().toLowerCase();

          // 2. Search for a pending email role invite across ALL candidate campuses (prioritizing explicit campus)
          let matchedInvite: RoleInvite | null = null;
          let matchedInviteCampusId = '';
          if (userEmailLower) {
            const inviteResults = await Promise.allSettled(
              candidateCampusIds.map(async (cid) => {
                const inviteSnap = await getDocs(
                  query(
                    collection(db, 'schools', cid, 'role_invites'),
                    where('email', '==', userEmailLower)
                  )
                );
                const pendingDoc = inviteSnap.docs.find(
                  (d) => (d.data() as RoleInvite).status === 'pending'
                );
                if (!pendingDoc) return null;
                return {
                  campusId: cid,
                  invite: {
                    id: pendingDoc.id,
                    ...(pendingDoc.data() as Omit<RoleInvite, 'id'>),
                  } as RoleInvite,
                };
              })
            );

            for (const res of inviteResults) {
              if (res.status === 'fulfilled' && res.value) {
                matchedInvite = res.value.invite;
                matchedInviteCampusId = res.value.campusId;
                break;
              }
            }
          }

          // 3. Resolve authoritative target campus:
          //    Priority: matched pending invite > explicit public campus selection > existing profile campus > Main Campus
          const isExplicitValid =
            Boolean(explicitCampusId) &&
            (explicitCampusId === DEFAULT_SCHOOL_ID ||
              directoryIds.length === 0 ||
              directoryIds.includes(explicitCampusId));

          const resolvedSchoolId =
            matchedInviteCampusId ||
            (isExplicitValid ? explicitCampusId : '') ||
            existingProfile?.schoolId ||
            DEFAULT_SCHOOL_ID;

          // 4. Create or sync user profile with resolved campus
          if (existingProfile) {
            let syncedProfile = existingProfile;
            if (resolvedSchoolId && existingProfile.schoolId !== resolvedSchoolId) {
              try {
                await updateDoc(userRef, {
                  schoolId: resolvedSchoolId,
                  updatedAt: serverTimestamp(),
                });
                syncedProfile = { ...existingProfile, schoolId: resolvedSchoolId };
              } catch (profileSwitchErr) {
                console.warn('User profile campus update skipped:', profileSwitchErr);
              }
            }
            setProfile(syncedProfile);
          } else {
            const newProfile: UserProfile = {
              uid: user.uid,
              email: (user.email || 'user@smartschool360.edu.bd').slice(0, 200),
              displayName: (user.displayName || 'Smart School User').slice(0, 120),
              photoURL: (user.photoURL || '').slice(0, 500),
              role: 'parent',
              schoolId: resolvedSchoolId,
              phone: '',
              preferredLanguage: language,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, newProfile);
            setProfile(newProfile);
          }

          // Bind active campus immediately so the workspace opens directly into this campus
          setActiveCampusId(resolvedSchoolId);
          try {
            localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, resolvedSchoolId);
          } catch {
            // ignore storage errors
          }

          // 5. Ensure member record exists on the resolved campus and claim matched role invite
          try {
            const activeSchoolId = resolvedSchoolId;
            const memberRef = doc(db, 'schools', activeSchoolId, 'members', user.uid);
            const memberSnap = await getDoc(memberRef);

            if (!memberSnap.exists()) {
              const linkedUids = Array.from(
                new Set([user.uid, ...(matchedInvite?.ownerUid ? [matchedInvite.ownerUid] : [])])
              ).slice(0, 50);
              const resolvedPhoto = (matchedInvite?.photoUrl || user.photoURL || '').trim().slice(0, 65000);
              const memberPayload: Record<string, unknown> = {
                uid: user.uid,
                schoolId: activeSchoolId,
                ownerUid: user.uid,
                linkedUserUids: linkedUids,
                name: (matchedInvite?.name || user.displayName || 'School Member').slice(0, 120),
                email: (userEmailLower || 'user@smartschool360.edu.bd').slice(0, 200),
                role: matchedInvite ? matchedInvite.role : 'parent',
                status: 'active',
                linkedStudentIds: Array.isArray(matchedInvite?.linkedStudentIds)
                  ? matchedInvite.linkedStudentIds.slice(0, 20)
                  : [],
                photoUrl: resolvedPhoto,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              if (matchedInvite) {
                memberPayload.inviteId = matchedInvite.id;
                if (Array.isArray(matchedInvite.allowedModules) && matchedInvite.allowedModules.length > 0) {
                  memberPayload.allowedModules = Array.from(new Set(['dashboard', ...matchedInvite.allowedModules])).slice(0, 25);
                }
                if (matchedInvite.adminScope) {
                  memberPayload.adminScope = matchedInvite.adminScope.trim().slice(0, 80);
                }
                if (matchedInvite.managedByUid) {
                  memberPayload.managedByUid = matchedInvite.managedByUid.slice(0, 128);
                }
              }
              await setDoc(memberRef, memberPayload);
            } else if (matchedInvite && (memberSnap.data() as SchoolMember).status === 'active') {
              const claimPatch: Record<string, unknown> = {
                role: matchedInvite.role,
                linkedStudentIds: Array.isArray(matchedInvite.linkedStudentIds)
                  ? matchedInvite.linkedStudentIds.slice(0, 20)
                  : [],
                inviteId: matchedInvite.id,
                updatedAt: serverTimestamp(),
              };
              if (matchedInvite.photoUrl) {
                claimPatch.photoUrl = matchedInvite.photoUrl.trim().slice(0, 65000);
              }
              if (Array.isArray(matchedInvite.allowedModules) && matchedInvite.allowedModules.length > 0) {
                claimPatch.allowedModules = Array.from(new Set(['dashboard', ...matchedInvite.allowedModules])).slice(0, 25);
              }
              if (matchedInvite.adminScope) {
                claimPatch.adminScope = matchedInvite.adminScope.trim().slice(0, 80);
              }
              if (matchedInvite.managedByUid) {
                claimPatch.managedByUid = matchedInvite.managedByUid.slice(0, 128);
              }
              await updateDoc(memberRef, claimPatch);
            }

            if (matchedInvite) {
              try {
                await updateDoc(doc(db, 'schools', activeSchoolId, 'role_invites', matchedInvite.id), {
                  status: 'claimed',
                  claimedByUid: user.uid,
                  updatedAt: serverTimestamp(),
                });
                const campusLabel =
                  directoryEntries.find((c) => c.schoolId === activeSchoolId)?.[
                    language === 'bn' ? 'nameBn' : 'nameEn'
                  ] || activeSchoolId;
                pushToast({
                  title:
                    language === 'bn'
                      ? 'আপনার নির্ধারিত ক্যাম্পাস ও রোল সক্রিয় হয়েছে'
                      : 'Your invited campus & role are now active',
                  message: `${campusLabel} · ${matchedInvite.role}`,
                  type: 'success',
                });
              } catch (claimErr) {
                console.warn('Role invite claim status update skipped:', claimErr);
              }
            }
          } catch (memberErr) {
            console.warn('Member self-registration skipped:', memberErr);
          }
        }
      } catch (err) {
        console.error('Profile initialization error:', err);
        setSeeding(false);
        pushToast({
          title: language === 'bn' ? 'প্রোফাইল লোড ত্রুটি' : 'Profile Sync Error',
          message: err instanceof Error ? err.message : String(err),
          type: 'error',
        });
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [language, pushToast]);

  // 1a. Authoritative Main Campus Membership Listener (tracks central HQ control even while inspecting a branch)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setMainCampusMember(null);
      return;
    }
    const mainMemberRef = doc(db, 'schools', DEFAULT_SCHOOL_ID, 'members', firebaseUser.uid);
    const unsub = onSnapshot(
      mainMemberRef,
      (snap) => {
        setMainCampusMember(snap.exists() ? ({ id: snap.id, ...snap.data() } as SchoolMember) : null);
      },
      () => {
        setMainCampusMember(null);
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser]);

  // 1b. Real-Time Multi-Campus Directory Subscription (all accessible campuses for this user)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setCampuses([]);
      setCampusesLoading(false);
      return;
    }

    setCampusesLoading(true);
    const schoolsCol = collection(db, 'schools');
    const q = isBootstrap
      ? query(schoolsCol)
      : query(schoolsCol, where('linkedUserUids', 'array-contains', firebaseUser.uid));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = sortCampuses(
          snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<School, 'id'>) }))
        );
        setCampuses(list);
        setCampusesLoading(false);

        // Guard against stale cached campus ID that no longer exists or is inaccessible
        if (list.length > 0 && activeCampusId && !list.some((c) => c.id === activeCampusId)) {
          const fallback =
            list.find((c) => c.id === (profile?.schoolId || DEFAULT_SCHOOL_ID)) || list[0];
          setActiveCampusId(fallback.id);
          try {
            localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, fallback.id);
          } catch {
            // ignore
          }
        }
      },
      (err) => {
        console.warn('Multi-campus directory listener skipped:', err);
        setCampusesLoading(false);
      }
    );

    return () => unsub();
  }, [authReady, firebaseUser, isBootstrap, activeCampusId, profile?.schoolId]);

  // 2. Real-time Firestore Subscriptions for the Active Campus (ONLY when authenticated and authReady)
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;

    setData({ ...initialData, loading: true });
    setCorePublicHydratedSchool('');
    noticesInitializedRef.current = false;
    knownNoticeIdsRef.current.clear();

    const unsubscribers: Array<() => void> = [];
    const activeSchool = schoolId;
    const requiredCoreCols = new Set(['students', 'staff', 'marks', 'notices', 'academic_events']);
    const hydratedCoreCols = new Set<string>();
    let hydrationSignaled = false;
    const markCoreHydrated = (colName: string, fromCache: boolean, count: number) => {
      if (!requiredCoreCols.has(colName)) return;
      // Wait for server confirmation or non-empty data before marking a core collection ready
      if (fromCache && count === 0) return;
      hydratedCoreCols.add(colName);
      if (!hydrationSignaled && hydratedCoreCols.size >= requiredCoreCols.size) {
        hydrationSignaled = true;
        setCorePublicHydratedSchool(activeSchool);
      }
    };
    // Offline fallback: if user is genuinely offline with empty cache, unblock hydration after 4s
    const offlineFallbackTimer = window.setTimeout(() => {
      if (!hydrationSignaled) {
        hydrationSignaled = true;
        setCorePublicHydratedSchool(activeSchool);
      }
    }, 4000);

    // School document listener
    const schoolDocRef = doc(db, 'schools', activeSchool);
    let syncedLegacyEiin = false;
    unsubscribers.push(
      onSnapshot(
        schoolDocRef,
        { includeMetadataChanges: true },
        (snap) => {
          let schoolObj = snap.exists() ? ({ id: snap.id, ...snap.data() } as School) : null;
          if (schoolObj && (!schoolObj.eiin || schoolObj.eiin.includes('108452'))) {
            schoolObj = { ...schoolObj, eiin: 'EIIN-197116' };
            if (!syncedLegacyEiin && (isBootstrap || schoolObj.ownerUid === firebaseUser.uid)) {
              syncedLegacyEiin = true;
              void updateDoc(schoolDocRef, {
                eiin: 'EIIN-197116',
                updatedAt: serverTimestamp(),
              }).catch(() => {
                // Ignore if user lacks write permission
              });
            }
          }
          setData((prev) => ({
            ...prev,
            school: schoolObj,
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
            loading: false,
          }));
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `schools/${activeSchool}`);
        }
      )
    );

    // Current user's authoritative SchoolMember document listener (live RBAC role & linked students)
    const ownMemberRef = doc(db, 'schools', activeSchool, 'members', firebaseUser.uid);
    unsubscribers.push(
      onSnapshot(
        ownMemberRef,
        (snap) => {
          setCurrentMember(snap.exists() ? ({ id: snap.id, ...snap.data() } as SchoolMember) : null);
        },
        (error) => {
          console.warn('Current member listener skipped:', error);
        }
      )
    );

    const buildTenantQuery = (colName: string) => {
      const colRef = collection(db, 'schools', activeSchool, colName);
      if (isBootstrap) {
        return query(colRef, where('schoolId', '==', activeSchool));
      }
      return query(colRef, where('linkedUserUids', 'array-contains', firebaseUser.uid));
    };

    const bindCollection = <T extends { id: string }>(
      colName: string,
      key: keyof SchoolDataState,
      onNewItems?: (items: T[]) => void
    ) => {
      const q = buildTenantQuery(colName);
      const unsub = onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
          setData((prev) => ({
            ...prev,
            [key]: items,
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
            loading: false,
          }));
          markCoreHydrated(colName, snapshot.metadata.fromCache, items.length);
          if (onNewItems) onNewItems(items);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `schools/${activeSchool}/${colName}`);
        }
      );
      unsubscribers.push(unsub);
    };

    bindCollection<SchoolMember>('members', 'members');
    bindCollection<RoleInvite>('role_invites', 'roleInvites');
    bindCollection<Student>('students', 'students');
    bindCollection<StaffMember>('staff', 'staff');
    bindCollection<AcademicSubject>('academics', 'academics');
    bindCollection<RoutineSlot>('routines', 'routines');
    bindCollection<AcademicEvent>('academic_events', 'academicEvents');
    bindCollection<SectionTeacher>('section_teachers', 'sectionTeachers');
    bindCollection<SubstituteAssignment>('substitutions', 'substitutions');
    bindCollection<StudentDiaryEntry>('student_diary', 'studentDiary');
    bindCollection<AttendanceRecord>('attendance', 'attendance');
    bindCollection<BiometricDevice>('biometric_devices', 'biometricDevices');
    bindCollection<VisitorLog>('visitors', 'visitors');
    bindCollection<GatePass>('gate_passes', 'gatePasses');
    bindCollection<IssuedCertificate>('certificates', 'certificates');
    bindCollection<AdmissionApplication>('admissions', 'admissions');
    bindCollection<Examination>('exams', 'exams');
    bindCollection<MarkRecord>('marks', 'marks');
    bindCollection<FeeInvoice>('fees', 'fees');
    bindCollection<ExpenseRecord>('expenses', 'expenses');
    bindCollection<Notice>('notices', 'notices', (items) => {
      if (!noticesInitializedRef.current) {
        items.forEach((n) => knownNoticeIdsRef.current.add(n.id));
        noticesInitializedRef.current = true;
        return;
      }
      for (const n of items) {
        if (!knownNoticeIdsRef.current.has(n.id)) {
          knownNoticeIdsRef.current.add(n.id);
          pushToast({
            title: n.title,
            message: n.content.slice(0, 120),
            type: n.category === 'Emergency' ? 'warning' : 'info',
          });
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification(`Smart School 360 — ${n.title}`, {
                body: n.content.slice(0, 140),
                icon: '/pwa-192x192.png',
              });
            } catch {
              // Ignore browser restriction in iframe
            }
          }
        }
      }
    });
    bindCollection<Message>('messages', 'messages');
    bindCollection<LmsResource>('lms_resources', 'lmsResources');
    bindCollection<QuizAttempt>('quiz_attempts', 'quizAttempts');
    bindCollection<LibraryBook>('library_books', 'libraryBooks');
    bindCollection<BookTransaction>('book_transactions', 'bookTransactions');
    bindCollection<TransportRoute>('transport', 'transport');
    bindCollection<InventoryItem>('inventory', 'inventory');
    bindCollection<PayrollRecord>('payroll', 'payroll');
    bindCollection<LeaveRequest>('leaves', 'leaves');
    bindCollection<AuditLog>('audit_logs', 'auditLogs');

    return () => {
      window.clearTimeout(offlineFallbackTimer);
      unsubscribers.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, profile, schoolId, isBootstrap, pushToast]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      const currentHost =
        typeof window !== 'undefined' ? window.location.hostname : '';

      let friendlyMsg = rawMsg;
      if (code === 'auth/unauthorized-domain' || rawMsg.includes('unauthorized-domain')) {
        friendlyMsg =
          language === 'bn'
            ? `এই ডোমেইনটি (${currentHost}) Firebase Authentication-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ "${currentHost}" যুক্ত করুন।`
            : `Domain "${currentHost}" is not authorized in Firebase Auth. Add "${currentHost}" in Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (code === 'auth/popup-blocked' || rawMsg.includes('popup-blocked')) {
        friendlyMsg =
          language === 'bn'
            ? 'ব্রাউজার সাইন-ইন পপআপ ব্লক করেছে। অনুগ্রহ করে এই সাইটের জন্য Pop-up allow করে আবার চেষ্টা করুন।'
            : 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        friendlyMsg =
          language === 'bn'
            ? 'সাইন-ইন পপআপটি সম্পন্ন হওয়ার আগেই বন্ধ করা হয়েছে। আবার চেষ্টা করুন।'
            : 'The sign-in popup was closed before completing. Please try again.';
      } else if (code === 'auth/network-request-failed') {
        friendlyMsg =
          language === 'bn'
            ? 'নেটওয়ার্ক সংযোগ পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
            : 'Network error during sign-in. Check your internet connection and try again.';
      }

      setAuthError(friendlyMsg);
      pushToast({
        title: language === 'bn' ? 'সাইন ইন ব্যর্থ হয়েছে' : 'Sign-in failed',
        message: friendlyMsg,
        type: 'error',
      });
    } finally {
      setAuthLoading(false);
    }
  }, [language, pushToast]);

  const signInWithCredentials = useCallback(
    async (identifier: string, password: string): Promise<boolean> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const normalized = normalizeLoginIdentifier(identifier, language);
        if (!password || password.length < 6) {
          throw new Error(
            language === 'bn'
              ? 'অনুগ্রহ করে আপনার সঠিক পাসওয়ার্ড দিন (কমপক্ষে ৬ অক্ষর)।'
              : 'Please enter your password (at least 6 characters).'
          );
        }
        await signInWithEmailPassword(normalized.loginEmail, password);
        return true;
      } catch (err) {
        const friendlyMsg = mapCredentialAuthError(err, language);
        setAuthError(friendlyMsg);
        pushToast({
          title: language === 'bn' ? 'লগইন ব্যর্থ হয়েছে' : 'Sign-in failed',
          message: friendlyMsg,
          type: 'error',
        });
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [language, pushToast]
  );

  const signOut = useCallback(async () => {
    setPreviewRole(null);
    await logoutUser();
  }, []);

  const seedDemoSchool = useCallback(async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    try {
      await seedInitialSchoolData(
        firebaseUser.uid,
        firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL,
        firebaseUser.displayName || 'Administrator',
        schoolId
      );
      pushToast({
        title: language === 'bn' ? 'ডেমো স্কুল ডাটা সফলভাবে লোড হয়েছে' : 'Demo school data loaded to Cloud Firestore',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ডাটা লোড করতে ব্যর্থ' : 'Failed to load demo data',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSeeding(false);
    }
  }, [firebaseUser, schoolId, language, pushToast]);

  const logAudit = useCallback(
    async (action: string, module: string, details: string) => {
      if (!firebaseUser) return;
      const logId = sanitizeId('log');
      const path = `schools/${schoolId}/audit_logs/${logId}`;
      try {
        await setDoc(doc(db, 'schools', schoolId, 'audit_logs', logId), {
          schoolId,
          ownerUid: firebaseUser.uid,
          linkedUserUids: [firebaseUser.uid],
          actorName: (firebaseUser.displayName || firebaseUser.email || 'User').slice(0, 120),
          actorRole: effectiveRole.slice(0, 40),
          action: action.slice(0, 100),
          module: module.slice(0, 60),
          details: details.slice(0, 400),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        console.warn('Audit log write skipped:', path, error);
      }
    },
    [firebaseUser, schoolId, effectiveRole]
  );

  const createRecord = useCallback(
    async (colName: string, payload: Record<string, unknown>, customId?: string) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const id = (customId || sanitizeId(colName.slice(0, 4))).replace(/[^a-zA-Z0-9_-]/g, '');
      const path = `schools/${schoolId}/${colName}/${id}`;

      const linkedSet = new Set<string>([firebaseUser.uid]);
      if (Array.isArray(payload.linkedUserUids)) {
        for (const u of payload.linkedUserUids) {
          if (typeof u === 'string' && u) linkedSet.add(u);
        }
      }

      // Automatically share newly created records with active admins and role-eligible members
      const targetStudentId =
        colName === 'students'
          ? id
          : typeof payload.studentId === 'string'
          ? payload.studentId
          : colName === 'attendance' && payload.targetType === 'student' && typeof payload.targetId === 'string'
          ? payload.targetId
          : '';

      for (const m of data.members) {
        if (m.status !== 'active') continue;
        const grants = ROLE_COLLECTION_GRANTS[m.role] || [];
        if (ADMIN_ROLES.includes(m.role) || grants.includes(colName)) {
          linkedSet.add(m.uid);
        } else if (
          targetStudentId &&
          (m.role === 'parent' || m.role === 'student') &&
          Array.isArray(m.linkedStudentIds) &&
          m.linkedStudentIds.includes(targetStudentId)
        ) {
          linkedSet.add(m.uid);
        }
      }

      try {
        const linkedArr = Array.from(linkedSet).slice(0, 50);
        await setDoc(doc(db, 'schools', schoolId, colName, id), {
          ...payload,
          schoolId,
          ownerUid: firebaseUser.uid,
          linkedUserUids: linkedArr,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Best-effort auto-indexing into non-PII public_verifications for instant QR checks
        if (colName === 'certificates' && typeof payload.certificateNo === 'string') {
          void upsertPublicVerificationDoc({
            schoolId,
            ownerUid: firebaseUser.uid,
            linkedUserUids: linkedArr,
            code: payload.certificateNo,
            docType: 'Certificate',
            title: String(payload.certificateType || 'Certificate'),
            holderNameBn: String(payload.studentNameBn || payload.studentNameEn || 'Student'),
            holderNameEn: String(payload.studentNameEn || payload.studentNameBn || 'Student'),
            className: String(payload.className || 'General'),
            rollOrCode: `Roll ${String(payload.roll || '')} · ${String(payload.studentCode || '')}`,
            issueDate: String(payload.issueDate || getTodayISO()),
            status: String(payload.status || 'Valid'),
            metaSummary: `Session ${String(payload.session || '')}${payload.gpa ? ` · GPA ${String(payload.gpa)}` : ''}`,
            school: data.school,
          });
        } else if (colName === 'fees' && typeof payload.invoiceNo === 'string') {
          void upsertPublicVerificationDoc({
            schoolId,
            ownerUid: firebaseUser.uid,
            linkedUserUids: linkedArr,
            code: payload.invoiceNo,
            docType: 'Fee Receipt',
            title: `${String(payload.category || 'Tuition')} Fee Receipt`,
            holderNameBn: String(payload.studentName || 'Student'),
            holderNameEn: String(payload.studentName || 'Student'),
            className: String(payload.className || 'General'),
            rollOrCode: String(payload.studentCode || payload.invoiceNo),
            issueDate: String(payload.paidDate || payload.dueDate || getTodayISO()),
            status: String(payload.status || 'Unpaid'),
            metaSummary: `Paid ৳${Number(payload.paidAmount || 0).toLocaleString('en-US')} / ৳${Number(payload.amount || 0).toLocaleString('en-US')}`,
            school: data.school,
          });
        } else if (colName === 'admissions' && typeof payload.applicationNo === 'string') {
          void upsertPublicVerificationDoc({
            schoolId,
            ownerUid: firebaseUser.uid,
            linkedUserUids: linkedArr,
            code: payload.applicationNo,
            docType: 'Admission',
            title: `Online Admission (${String(payload.academicYear || '2026')})`,
            holderNameBn: String(payload.applicantNameBn || payload.applicantNameEn || 'Applicant'),
            holderNameEn: String(payload.applicantNameEn || payload.applicantNameBn || 'Applicant'),
            className: String(payload.targetClass || 'Class 6'),
            rollOrCode: payload.applicationNo,
            issueDate: String(payload.appliedDate || getTodayISO()),
            status: String(payload.status || 'Submitted'),
            metaSummary: `${String(payload.group || 'General')} · Payment: ${String(payload.paymentStatus || 'Unpaid')}`,
            school: data.school,
          });
        }

        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [firebaseUser, schoolId, data.members, data.school]
  );

  const updateRecord = useCallback(
    async (colName: string, docId: string, updates: Record<string, unknown>) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const path = `schools/${schoolId}/${colName}/${docId}`;
      try {
        const cleanUpdates = { ...updates };
        delete cleanUpdates.id;
        delete cleanUpdates.schoolId;
        delete cleanUpdates.ownerUid;
        delete cleanUpdates.createdAt;
        await updateDoc(doc(db, 'schools', schoolId, colName, docId), {
          ...cleanUpdates,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, schoolId]
  );

  const deleteRecord = useCallback(
    async (colName: string, docId: string) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const path = `schools/${schoolId}/${colName}/${docId}`;
      try {
        await deleteDoc(doc(db, 'schools', schoolId, colName, docId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [firebaseUser, schoolId]
  );

  const updateSchoolSettings = useCallback(
    async (updates: Record<string, unknown>) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const path = `schools/${schoolId}`;
      try {
        const cleanUpdates = { ...updates };
        delete cleanUpdates.id;
        delete cleanUpdates.schoolId;
        delete cleanUpdates.ownerUid;
        delete cleanUpdates.createdAt;
        await updateDoc(doc(db, 'schools', schoolId), {
          ...cleanUpdates,
          updatedAt: serverTimestamp(),
        });

        // Immediately sync public_portal/{schoolId} so every device sees the updated institution profile live
        if (data.school) {
          const mergedSchool: School = {
            ...data.school,
            ...(cleanUpdates as Partial<School>),
          };
          void syncPublicPortalAndVerifications({
            schoolId,
            ownerUid: firebaseUser.uid,
            data,
            schoolOverride: mergedSchool,
            skipVerifications: true,
          }).catch((err) => console.warn('Immediate public portal sync skipped:', err));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, schoolId, data]
  );

  const updateMemberAccess = useCallback(
    async (
      member: SchoolMember,
      updates: {
        role: UserRole;
        status: 'active' | 'inactive';
        linkedStudentIds: string[];
        allowedModules?: ModuleKey[];
        adminScope?: string;
      }
    ): Promise<{ syncedDocs: number }> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const targetUid = member.uid;
      const cleanStudentIds = Array.from(new Set(updates.linkedStudentIds)).slice(0, 20);
      const memberPath = `schools/${schoolId}/members/${targetUid}`;
      const isDelegatedAdminRole = ['principal', 'vice_principal', 'admin'].includes(updates.role);
      const cleanAllowedModules =
        isDelegatedAdminRole && Array.isArray(updates.allowedModules) && updates.allowedModules.length > 0
          ? Array.from(new Set<ModuleKey>(['dashboard', ...updates.allowedModules])).slice(0, 25)
          : undefined;

      const memberPatch: Record<string, unknown> = {
        role: updates.role,
        status: updates.status,
        linkedStudentIds: cleanStudentIds,
        updatedAt: serverTimestamp(),
      };

      if (updates.allowedModules !== undefined) {
        memberPatch.allowedModules = cleanAllowedModules || [];
      }
      if (updates.adminScope !== undefined) {
        memberPatch.adminScope = updates.adminScope.trim().slice(0, 80);
      }
      if (isDelegatedAdminRole && actualRole === 'super_admin') {
        memberPatch.managedByUid = firebaseUser.uid;
      }

      try {
        await updateDoc(doc(db, 'schools', schoolId, 'members', targetUid), memberPatch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, memberPath);
      }

      if (isBootstrap) {
        try {
          await updateDoc(doc(db, 'users', targetUid), {
            role: updates.role,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Best-effort sync to root user profile
        }
      }

      // Synchronize linkedUserUids across tenant collections so the user's real-time Firestore queries match their role & delegated modules
      const grantedCollections = new Set<string>();
      if (updates.status === 'active') {
        if (cleanAllowedModules && cleanAllowedModules.length > 0) {
          for (const mod of cleanAllowedModules) {
            for (const col of MODULE_COLLECTION_MAP[mod] || []) {
              grantedCollections.add(col);
            }
          }
        } else {
          for (const col of ROLE_COLLECTION_GRANTS[updates.role] || []) {
            grantedCollections.add(col);
          }
        }
      }
      const linkedStudentSet = new Set(cleanStudentIds);
      const isParentOrStudent = updates.role === 'parent' || updates.role === 'student';

      type TenantDoc = { id: string; ownerUid?: string; linkedUserUids?: string[]; studentId?: string; targetType?: string; targetId?: string };
      const collectionEntries: Array<{ colName: string; docs: TenantDoc[] }> = [
        { colName: 'members', docs: data.members },
        { colName: 'role_invites', docs: data.roleInvites },
        { colName: 'students', docs: data.students },
        { colName: 'staff', docs: data.staff },
        { colName: 'academics', docs: data.academics },
        { colName: 'routines', docs: data.routines },
        { colName: 'section_teachers', docs: data.sectionTeachers },
        { colName: 'attendance', docs: data.attendance },
        { colName: 'exams', docs: data.exams },
        { colName: 'marks', docs: data.marks },
        { colName: 'fees', docs: data.fees },
        { colName: 'expenses', docs: data.expenses },
        { colName: 'notices', docs: data.notices },
        { colName: 'messages', docs: data.messages },
        { colName: 'lms_resources', docs: data.lmsResources },
        { colName: 'library_books', docs: data.libraryBooks },
        { colName: 'book_transactions', docs: data.bookTransactions },
        { colName: 'transport', docs: data.transport },
        { colName: 'inventory', docs: data.inventory },
        { colName: 'payroll', docs: data.payroll },
        { colName: 'leaves', docs: data.leaves },
      ];

      const pendingOps: Array<{ ref: ReturnType<typeof doc>; mode: 'add' | 'remove' }> = [];

      for (const { colName, docs } of collectionEntries) {
        for (const item of docs) {
          if (colName === 'members' && item.id === targetUid) continue;
          const existingUids = Array.isArray(item.linkedUserUids) ? item.linkedUserUids : [];
          const hasUid = existingUids.includes(targetUid);

          let shouldHaveAccess = false;
          if (updates.status === 'active') {
            if (grantedCollections.has(colName)) {
              shouldHaveAccess = true;
            } else if (isParentOrStudent) {
              if (colName === 'students' && linkedStudentSet.has(item.id)) {
                shouldHaveAccess = true;
              } else if (
                colName === 'attendance' &&
                item.targetType === 'student' &&
                item.targetId &&
                linkedStudentSet.has(item.targetId)
              ) {
                shouldHaveAccess = true;
              } else if (
                (colName === 'marks' || colName === 'fees') &&
                item.studentId &&
                linkedStudentSet.has(item.studentId)
              ) {
                shouldHaveAccess = true;
              }
            }
          }

          if (shouldHaveAccess && !hasUid && existingUids.length < 50) {
            pendingOps.push({ ref: doc(db, 'schools', schoolId, colName, item.id), mode: 'add' });
          } else if (!shouldHaveAccess && hasUid && item.ownerUid !== targetUid && existingUids.length > 1) {
            pendingOps.push({ ref: doc(db, 'schools', schoolId, colName, item.id), mode: 'remove' });
          }
        }
      }

      const CHUNK_SIZE = 350;
      for (let i = 0; i < pendingOps.length; i += CHUNK_SIZE) {
        const chunk = pendingOps.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const op of chunk) {
          batch.update(op.ref, {
            linkedUserUids: op.mode === 'add' ? arrayUnion(targetUid) : arrayRemove(targetUid),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      await logAudit(
        'UPDATE_USER_ROLE',
        'Settings',
        `Updated ${member.email} -> role=${updates.role}, status=${updates.status}, linkedStudents=${cleanStudentIds.length}, syncedDocs=${pendingOps.length}`
      );

      return { syncedDocs: pendingOps.length };
    },
    [firebaseUser, schoolId, isBootstrap, data, logAudit]
  );

  const createInstitutionUser = useCallback(
    async (payload: CreateInstitutionUserInput): Promise<CreatedInstitutionUserResult> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const isAuthorizedAdmin =
        isBootstrap || hasMainCampusControl || ADMIN_ROLES.includes(actualRole);
      if (!isAuthorizedAdmin) {
        throw new Error(
          language === 'bn'
            ? 'নতুন ইউজার তৈরি করার অনুমতি শুধুমাত্র প্রতিষ্ঠানের অ্যাডমিনের রয়েছে।'
            : 'Only school administrators can provision new user accounts.'
        );
      }

      const isAdminTierTarget = ADMIN_ROLES.includes(payload.role);
      const canCreateAdminTier = isBootstrap || actualRole === 'super_admin';
      if (isAdminTierTarget && !canCreateAdminTier) {
        throw new Error(
          language === 'bn'
            ? 'সুপার অ্যাডমিন, অধ্যক্ষ, উপাধ্যক্ষ বা অ্যাডমিন অ্যাকাউন্ট শুধুমাত্র সুপার অ্যাডমিন তৈরি করতে পারবেন।'
            : 'Only a Super Admin can create Super Admin, Principal, Vice Principal, or Admin accounts.'
        );
      }

      const cleanName = payload.name.trim().slice(0, 120);
      if (!cleanName) {
        throw new Error(
          language === 'bn' ? 'ইউজারের পূর্ণ নাম লিখুন।' : 'Please enter the user full name.'
        );
      }

      const normalized = normalizeLoginIdentifier(payload.identifier, language);
      const rawPassword = payload.password.trim();
      if (rawPassword.length < 8 || rawPassword.length > 72) {
        throw new Error(
          language === 'bn'
            ? 'পাসওয়ার্ড ৮ থেকে ৭২ অক্ষরের মধ্যে হতে হবে।'
            : 'Password must be between 8 and 72 characters.'
        );
      }

      const duplicateMember = data.members.find(
        (m) =>
          m.email.toLowerCase() === normalized.loginEmail ||
          (normalized.username && m.username?.toLowerCase() === normalized.username)
      );
      if (duplicateMember) {
        throw new Error(
          language === 'bn'
            ? 'এই ইউজারনেম বা ইমেইল দিয়ে ইতিমধ্যে এই ক্যাম্পাসে ইউজার নিবন্ধিত আছে।'
            : 'A user with this username or email already exists on this campus.'
        );
      }

      // 1. Create the Firebase Auth Email/Password account using an isolated secondary app instance
      let provisionedUid = '';
      try {
        const created = await provisionEmailPasswordAccount(
          normalized.loginEmail,
          rawPassword,
          cleanName
        );
        provisionedUid = created.uid;
      } catch (err) {
        throw new Error(mapCredentialAuthError(err, language));
      }

      const cleanStudentIds = Array.from(new Set(payload.linkedStudentIds || [])).slice(0, 20);
      const cleanPhotoUrl = (payload.photoUrl || '').trim().slice(0, 65000);
      const cleanAllowedModules =
        Array.isArray(payload.allowedModules) && payload.allowedModules.length > 0
          ? Array.from(new Set<ModuleKey>(['dashboard', ...payload.allowedModules])).slice(0, 25)
          : undefined;

      // 2. Write users/{uid} profile binding the user directly to this campus & role
      const userProfileDoc: Record<string, unknown> = {
        uid: provisionedUid,
        email: normalized.loginEmail.slice(0, 200),
        displayName: cleanName,
        photoURL: cleanPhotoUrl.startsWith('http') ? cleanPhotoUrl.slice(0, 500) : '',
        role: payload.role,
        schoolId,
        phone: (payload.phone || '').trim().slice(0, 30),
        username: normalized.username.slice(0, 60),
        authMethod: 'password',
        preferredLanguage: language,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'users', provisionedUid), userProfileDoc);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${provisionedUid}`);
      }

      // 3. Write schools/{schoolId}/members/{uid} membership record
      const linkedUids = Array.from(
        new Set([
          firebaseUser.uid,
          provisionedUid,
          ...(data.school?.ownerUid ? [data.school.ownerUid] : []),
        ])
      ).slice(0, 50);

      const memberDocPayload: Record<string, unknown> = {
        uid: provisionedUid,
        schoolId,
        ownerUid: firebaseUser.uid,
        linkedUserUids: linkedUids,
        name: cleanName,
        email: normalized.loginEmail.slice(0, 200),
        username: normalized.username.slice(0, 60),
        authMethod: 'password',
        role: payload.role,
        status: 'active',
        linkedStudentIds: cleanStudentIds,
        photoUrl: cleanPhotoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanAllowedModules) {
        memberDocPayload.allowedModules = cleanAllowedModules;
      }
      if (payload.adminScope && payload.adminScope.trim()) {
        memberDocPayload.adminScope = payload.adminScope.trim().slice(0, 80);
      }
      if (isAdminTierTarget && canCreateAdminTier) {
        memberDocPayload.managedByUid = firebaseUser.uid;
      }

      const memberPath = `schools/${schoolId}/members/${provisionedUid}`;
      try {
        await setDoc(doc(db, 'schools', schoolId, 'members', provisionedUid), memberDocPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, memberPath);
      }

      // 4. Add new user UID to campus root linkedUserUids (best-effort) so multi-campus lists see it
      if (data.school && (data.school.linkedUserUids?.length || 0) < 50) {
        try {
          await updateDoc(doc(db, 'schools', schoolId), {
            linkedUserUids: arrayUnion(provisionedUid),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking; direct school get() already works via isSchoolMember(schoolId)
        }
      }

      // 5. Immediately synchronize role-scoped campus collections so the user sees data on first login
      const tempMember: SchoolMember = {
        id: provisionedUid,
        uid: provisionedUid,
        schoolId,
        ownerUid: firebaseUser.uid,
        linkedUserUids: linkedUids,
        name: cleanName,
        email: normalized.loginEmail,
        username: normalized.username,
        authMethod: 'password',
        role: payload.role,
        status: 'active',
        linkedStudentIds: cleanStudentIds,
        photoUrl: cleanPhotoUrl,
        allowedModules: cleanAllowedModules,
        adminScope: payload.adminScope?.trim().slice(0, 80),
      };

      let syncedDocs = 0;
      try {
        const syncRes = await updateMemberAccess(tempMember, {
          role: payload.role,
          status: 'active',
          linkedStudentIds: cleanStudentIds,
          allowedModules: cleanAllowedModules,
          adminScope: payload.adminScope,
        });
        syncedDocs = syncRes.syncedDocs;
      } catch (syncErr) {
        console.warn('Initial collection sync for new user partially skipped:', syncErr);
      }

      await logAudit(
        'CREATE_INSTITUTION_USER',
        'Settings',
        `Provisioned password account for ${cleanName} (${normalized.displayLoginId}) as ${payload.role} [syncedDocs=${syncedDocs}]`
      );

      return {
        uid: provisionedUid,
        name: cleanName,
        displayLoginId: normalized.displayLoginId,
        loginEmail: normalized.loginEmail,
        username: normalized.username,
        role: payload.role,
        campusId: schoolId,
        syncedDocs,
      };
    },
    [
      firebaseUser,
      isBootstrap,
      hasMainCampusControl,
      actualRole,
      language,
      data.members,
      data.school,
      schoolId,
      updateMemberAccess,
      logAudit,
    ]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      if (newPassword.trim().length < 8 || newPassword.trim().length > 72) {
        throw new Error(
          language === 'bn'
            ? 'নতুন পাসওয়ার্ড ৮ থেকে ৭২ অক্ষরের মধ্যে হতে হবে।'
            : 'New password must be between 8 and 72 characters.'
        );
      }
      try {
        await changeCurrentUserPassword(currentPassword, newPassword.trim());
        await logAudit('CHANGE_OWN_PASSWORD', 'Settings', 'User updated their own login password.');
      } catch (err) {
        throw new Error(mapCredentialAuthError(err, language));
      }
    },
    [firebaseUser, language, logAudit]
  );

  const updateMemberPhoto = useCallback(
    async (member: SchoolMember, photoUrl: string) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const cleanPhoto = photoUrl.trim().slice(0, 65000);
      const memberPath = `schools/${schoolId}/members/${member.uid}`;
      try {
        await updateDoc(doc(db, 'schools', schoolId, 'members', member.uid), {
          photoUrl: cleanPhoto,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, memberPath);
      }
      await logAudit('UPDATE_USER_PHOTO', 'Settings', `Updated profile photo for ${member.email}`);
    },
    [firebaseUser, schoolId, logAudit]
  );

  const createRoleInvite = useCallback(
    async (payload: {
      name: string;
      email: string;
      role: UserRole;
      linkedStudentIds: string[];
      photoUrl?: string;
      allowedModules?: ModuleKey[];
      adminScope?: string;
    }): Promise<string> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const normalizedEmail = payload.email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw new Error(language === 'bn' ? 'সঠিক Google ইমেইল দিন' : 'Please enter a valid Google email');
      }
      const existingPending = data.roleInvites.find(
        (inv) => inv.email.toLowerCase() === normalizedEmail && inv.status === 'pending'
      );
      if (existingPending) {
        throw new Error(
          language === 'bn'
            ? 'এই ইমেইলের জন্য ইতিমধ্যে একটি অপেক্ষমাণ আমন্ত্রণ রয়েছে'
            : 'A pending role invitation already exists for this email'
        );
      }

      const inviteRecord: Record<string, unknown> = {
        name: payload.name.trim().slice(0, 120) || normalizedEmail.split('@')[0],
        email: normalizedEmail.slice(0, 200),
        role: payload.role,
        linkedStudentIds: Array.from(new Set(payload.linkedStudentIds)).slice(0, 20),
        photoUrl: (payload.photoUrl || '').trim().slice(0, 65000),
        status: 'pending',
      };

      if (Array.isArray(payload.allowedModules) && payload.allowedModules.length > 0) {
        inviteRecord.allowedModules = Array.from(new Set<ModuleKey>(['dashboard', ...payload.allowedModules])).slice(0, 25);
      }
      if (payload.adminScope && payload.adminScope.trim()) {
        inviteRecord.adminScope = payload.adminScope.trim().slice(0, 80);
      }
      if (['principal', 'vice_principal', 'admin'].includes(payload.role) && actualRole === 'super_admin') {
        inviteRecord.managedByUid = firebaseUser.uid;
      }

      const id = await createRecord('role_invites', inviteRecord);

      await logAudit(
        'CREATE_ROLE_INVITE',
        'Settings',
        `Invited ${normalizedEmail} as ${payload.role} (scope=${payload.adminScope || 'default'}, modules=${payload.allowedModules?.length || 'all'})`
      );
      return id;
    },
    [firebaseUser, actualRole, language, data.roleInvites, createRecord, logAudit]
  );

  const deleteRoleInvite = useCallback(
    async (inviteId: string) => {
      await deleteRecord('role_invites', inviteId);
      await logAudit('DELETE_ROLE_INVITE', 'Settings', `Revoked role invite ${inviteId}`);
    },
    [deleteRecord, logAudit]
  );

  const syncPublicPortal = useCallback(async (): Promise<{ syncedVerifications: number }> => {
    if (!firebaseUser || !data.school) return { syncedVerifications: 0 };
    const result = await syncPublicPortalAndVerifications({
      schoolId,
      ownerUid: firebaseUser.uid,
      data,
    });
    return result;
  }, [firebaseUser, schoolId, data]);

  // Silent background migration & reactive sync of Public School Portal snapshot for admins
  // CRITICAL: Only sync AFTER core collections (students, staff, marks, notices, academic_events) finish hydrating
  // so we never overwrite real Firestore stats with premature 0-counts, and keep public stats live as data changes.
  const brandMigratedRef = useRef<string>('');
  const fullVerificationSyncedRef = useRef<string>('');
  const lastPublicSyncSignatureRef = useRef<string>('');

  const publicSyncSignature = useMemo(() => {
    if (!data.school || data.school.id !== schoolId) return '';
    const activeStudentsCount = data.students.filter((s) => s.status === 'Active').length;
    const activeTeachersCount = data.staff.filter((s) => s.status === 'Active').length;
    const passedMarksCount = data.marks.filter((m) => m.passed).length;
    return [
      schoolId,
      data.school.nameBn || '',
      data.school.nameEn || '',
      data.school.eiin || '',
      data.school.academicYear || '',
      data.school.phone || '',
      data.school.address || '',
      activeStudentsCount,
      activeTeachersCount,
      data.marks.length,
      passedMarksCount,
      data.notices.length,
      data.academicEvents.length,
      data.certificates.length,
      data.admissions.length,
    ].join('|');
  }, [
    schoolId,
    data.school,
    data.students,
    data.staff,
    data.marks,
    data.notices.length,
    data.academicEvents.length,
    data.certificates.length,
    data.admissions.length,
  ]);

  useEffect(() => {
    if (
      !firebaseUser ||
      !authReady ||
      data.loading ||
      !data.school ||
      data.school.id !== schoolId ||
      corePublicHydratedSchool !== schoolId ||
      !publicSyncSignature ||
      lastPublicSyncSignatureRef.current === publicSyncSignature ||
      !ADMIN_ROLES.includes(actualRole)
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const signatureAtRun = publicSyncSignature;
      const runSync = async () => {
        let effectiveSchool = data.school!;
        if (brandMigratedRef.current !== schoolId) {
          brandMigratedRef.current = schoolId;
          const needsBrandUpgrade =
            isLegacyDefaultSchoolName(effectiveSchool.nameBn) ||
            isLegacyDefaultSchoolName(effectiveSchool.nameEn);

          if (needsBrandUpgrade) {
            const patch: Partial<School> = {
              nameBn: isLegacyDefaultSchoolName(effectiveSchool.nameBn)
                ? DEFAULT_SCHOOL_NAME_BN
                : effectiveSchool.nameBn,
              nameEn: isLegacyDefaultSchoolName(effectiveSchool.nameEn)
                ? DEFAULT_SCHOOL_NAME_EN
                : effectiveSchool.nameEn,
              eiin:
                !effectiveSchool.eiin || effectiveSchool.eiin === 'EIIN-197116'
                  ? DEFAULT_SCHOOL_EIIN
                  : effectiveSchool.eiin,
              email:
                !effectiveSchool.email || effectiveSchool.email === 'info@dhakaacademy.edu.bd'
                  ? DEFAULT_SCHOOL_EMAIL
                  : effectiveSchool.email,
            };
            try {
              await updateDoc(doc(db, 'schools', schoolId), {
                ...patch,
                updatedAt: serverTimestamp(),
              });
              effectiveSchool = { ...effectiveSchool, ...patch };
            } catch (err) {
              console.warn('Legacy school name migration skipped:', err);
            }
          }
        }

        const isFirstFullSync = fullVerificationSyncedRef.current !== schoolId;
        await syncPublicPortalAndVerifications({
          schoolId,
          ownerUid: firebaseUser.uid,
          data,
          schoolOverride: effectiveSchool,
          skipVerifications: !isFirstFullSync,
          preserveNonZeroStats: data.fromCache,
          campusDirectory:
            schoolId === DEFAULT_SCHOOL_ID && campuses.length > 0
              ? buildPublicCampusDirectory(campuses)
              : undefined,
        });
        fullVerificationSyncedRef.current = schoolId;
        lastPublicSyncSignatureRef.current = signatureAtRun;
      };

      void runSync().catch((err) => console.warn('Auto public portal sync skipped:', err));
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    firebaseUser,
    authReady,
    data,
    actualRole,
    schoolId,
    corePublicHydratedSchool,
    publicSyncSignature,
    campuses,
  ]);

  // Keep the Main Campus public directory list synchronized whenever branches are created/updated/archived
  const lastDirectorySignatureRef = useRef<string>('');
  const publicDirectorySignature = useMemo(() => {
    if (!hasMainCampusControl || campuses.length === 0) return '';
    return buildPublicCampusDirectory(campuses)
      .map((c) => `${c.schoolId}:${c.nameBn}:${c.nameEn}:${c.campusCode || ''}:${c.campusCity || ''}`)
      .join('|');
  }, [hasMainCampusControl, campuses]);

  useEffect(() => {
    if (
      !firebaseUser ||
      !authReady ||
      !hasMainCampusControl ||
      !publicDirectorySignature ||
      lastDirectorySignatureRef.current === publicDirectorySignature
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const sigAtRun = publicDirectorySignature;
      void syncMainCampusPublicDirectory(campuses).then((ok) => {
        if (ok) lastDirectorySignatureRef.current = sigAtRun;
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [firebaseUser, authReady, hasMainCampusControl, campuses, publicDirectorySignature]);

  // Auto-submit any pending online admission application saved from Public Portal before Google sign-in
  const pendingDraftHandledRef = useRef(false);
  useEffect(() => {
    if (pendingDraftHandledRef.current || !firebaseUser || !authReady || data.loading) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(PENDING_PUBLIC_ADMISSION_KEY);
    } catch {
      raw = null;
    }
    if (!raw) return;

    try {
      const draft = JSON.parse(raw) as PendingPublicAdmissionDraft;
      // Ensure admission is filed into the exact branch campus where the parent filled the form
      if (
        draft.targetCampusId &&
        /^[a-zA-Z0-9_-]{3,128}$/.test(draft.targetCampusId) &&
        schoolId !== draft.targetCampusId
      ) {
        setActiveCampusId(draft.targetCampusId);
        return;
      }

      pendingDraftHandledRef.current = true;
      sessionStorage.removeItem(PENDING_PUBLIC_ADMISSION_KEY);
      const year = data.school?.academicYear || '2026';
      const appNo = `ADM-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
      const paymentStatus =
        draft.paymentMethod !== 'Unpaid' && draft.paymentTrxId.trim().length >= 4
          ? 'Pending Verification'
          : 'Unpaid';

      void createRecord('admissions', {
        applicationNo: appNo,
        academicYear: year,
        applicantNameBn: draft.applicantNameBn.slice(0, 120),
        applicantNameEn: draft.applicantNameEn.slice(0, 120),
        targetClass: draft.targetClass.slice(0, 50),
        group: draft.group,
        gender: draft.gender,
        dob: draft.dob.slice(0, 30),
        bloodGroup: draft.bloodGroup.slice(0, 10),
        guardianName: draft.guardianName.slice(0, 120),
        guardianPhone: draft.guardianPhone.slice(0, 30),
        guardianRelation: draft.guardianRelation.slice(0, 40),
        address: draft.address.slice(0, 250),
        previousSchool: draft.previousSchool.slice(0, 150),
        previousGpa: draft.previousGpa.slice(0, 20),
        applicationFee: Number(draft.applicationFee) || 500,
        paymentMethod: draft.paymentMethod,
        paymentTrxId: draft.paymentTrxId.slice(0, 60),
        paymentStatus,
        status: 'Submitted',
        appliedDate: getTodayISO(),
        remarks: 'Submitted via Public School Portal',
      })
        .then(() => {
          pushToast({
            title:
              language === 'bn'
                ? `ভর্তি আবেদন সফলভাবে জমা হয়েছে (${appNo})`
                : `Admission application submitted (${appNo})`,
            message:
              language === 'bn'
                ? 'অনলাইন ভর্তি মডিউল থেকে আপনার QR ট্র্যাকিং স্লিপ ও অ্যাডমিট কার্ড প্রিন্ট করতে পারবেন।'
                : 'Open the Online Admissions module to print your QR tracking slip & admit card.',
            type: 'success',
          });
        })
        .catch((err) => {
          pushToast({
            title: language === 'bn' ? 'আবেদন জমা দেওয়া যায়নি' : 'Could not auto-submit draft',
            message: err instanceof Error ? err.message : String(err),
            type: 'error',
          });
        });
    } catch {
      try {
        sessionStorage.removeItem(PENDING_PUBLIC_ADMISSION_KEY);
      } catch {
        // ignore
      }
    }
  }, [firebaseUser, authReady, data.loading, data.school?.academicYear, schoolId, createRecord, pushToast, language]);

  // Multi-Campus Operational Actions
  const switchCampus = useCallback(
    (nextCampusId: string) => {
      const cleanId = nextCampusId.trim();
      if (!cleanId || cleanId === schoolId) return;
      setActiveCampusId(cleanId);
      try {
        localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, cleanId);
      } catch {
        // ignore storage errors
      }
      const target = campuses.find((c) => c.id === cleanId);
      const targetName =
        language === 'bn'
          ? target?.nameBn || target?.nameEn || cleanId
          : target?.nameEn || target?.nameBn || cleanId;
      pushToast({
        title: language === 'bn' ? 'সক্রিয় ক্যাম্পাস পরিবর্তিত হয়েছে' : 'Active Campus Switched',
        message: targetName,
        type: 'info',
      });
    },
    [schoolId, campuses, language, pushToast]
  );

  const createCampus = useCallback(
    async (payload: CreateCampusInput): Promise<string> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      if (!isMainCampusSuperAdmin || !isMainCampusActive) {
        throw new Error(
          language === 'bn'
            ? 'শুধুমাত্র মূল ক্যাম্পাস (Main Campus) থেকে সুপার অ্যাডমিন নতুন শাখা ক্যাম্পাস তৈরি করতে পারবেন।'
            : 'Only the Main Campus Super Admin operating from the Main Campus can provision new branch campuses.'
        );
      }

      const nameBn = (payload.nameBn.trim() || payload.nameEn.trim()).slice(0, 200);
      const nameEn = (payload.nameEn.trim() || payload.nameBn.trim()).slice(0, 200);
      if (!nameBn) {
        throw new Error(language === 'bn' ? 'ক্যাম্পাসের নাম আবশ্যক' : 'Campus name is required');
      }

      const newCampusId = buildCampusId(payload.campusCode, nameEn);
      const code = (payload.campusCode.trim() || `BR-${campuses.length + 1}`).toUpperCase().slice(0, 24);
      const academicYear = (payload.academicYear?.trim() || data.school?.academicYear || '2026').slice(0, 20);
      const eiin = (payload.eiin?.trim() || data.school?.eiin || DEFAULT_SCHOOL_EIIN).slice(0, 40);
      const parentGroupName = (
        payload.parentGroupName?.trim() ||
        data.school?.parentGroupName ||
        DEFAULT_SCHOOL_NAME_EN
      ).slice(0, 160);

      const mainAdminUids = Array.from(
        new Set<string>([
          firebaseUser.uid,
          ...data.members
            .filter((m) => m.status === 'active' && ADMIN_ROLES.includes(m.role) && m.uid)
            .map((m) => m.uid),
        ])
      ).slice(0, 50);

      const resolvedCampusType: CampusType = payload.campusType || 'Branch Campus';
      const rawCapacity =
        typeof payload.studentCapacity === 'number' && Number.isFinite(payload.studentCapacity)
          ? Math.round(payload.studentCapacity)
          : getDefaultCampusCapacity(resolvedCampusType, false);
      const studentCapacity = Math.min(50000, Math.max(10, rawCapacity));

      const schoolDocPayload: Record<string, unknown> = {
        schoolId: newCampusId,
        nameBn,
        nameEn,
        eiin,
        address: (payload.address || '').trim().slice(0, 300),
        phone: (payload.phone || '').trim().slice(0, 40),
        email: (payload.email || DEFAULT_SCHOOL_EMAIL).trim().slice(0, 150),
        academicYear,
        studentCapacity,
        campusCode: code,
        campusType: resolvedCampusType,
        campusCity: (payload.campusCity || '').trim().slice(0, 80),
        campusHeadName: (payload.campusHeadName || '').trim().slice(0, 120),
        campusStatus: 'Active' as CampusStatus,
        parentGroupName,
        isMainCampus: false,
        ownerUid: firebaseUser.uid,
        linkedUserUids: mainAdminUids,
        gradingScale: data.school?.gradingScale || DEFAULT_NCTB_GRADING,
        branding: {
          themePreset: payload.themePreset || data.school?.branding?.themePreset || 'sunset_orange',
          principalNameBn: (payload.campusHeadName || '').trim().slice(0, 120),
          principalNameEn: (payload.campusHeadName || '').trim().slice(0, 120),
          onboardingCompleted: true,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // 1. Create campus root document
      await setDoc(doc(db, 'schools', newCampusId), schoolDocPayload);

      // 2. Register creator as Super Admin member on the new campus
      await setDoc(doc(db, 'schools', newCampusId, 'members', firebaseUser.uid), {
        uid: firebaseUser.uid,
        schoolId: newCampusId,
        ownerUid: firebaseUser.uid,
        linkedUserUids: [firebaseUser.uid],
        name: (firebaseUser.displayName || 'Central Administrator').slice(0, 120),
        email: (firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL).slice(0, 200),
        role: 'super_admin',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 3. Optionally seed realistic starter records for instant testing/onboarding
      if (payload.seedStarterData) {
        await seedInitialSchoolData(
          firebaseUser.uid,
          firebaseUser.email || BOOTSTRAP_ADMIN_EMAIL,
          firebaseUser.displayName || 'Central Administrator',
          newCampusId
        );
      }

      // 4. Provision public_portal/{newCampusId} so this branch immediately has its own live website & TV URL
      try {
        await setDoc(doc(db, 'public_portal', newCampusId), {
          schoolId: newCampusId,
          ownerUid: firebaseUser.uid,
          linkedUserUids: [firebaseUser.uid],
          nameBn,
          nameEn,
          eiin,
          address: (payload.address || '').trim().slice(0, 300),
          phone: (payload.phone || '').trim().slice(0, 40),
          email: (payload.email || DEFAULT_SCHOOL_EMAIL).trim().slice(0, 150),
          academicYear,
          principalNameBn: (payload.campusHeadName || '').trim().slice(0, 120),
          principalNameEn: (payload.campusHeadName || '').trim().slice(0, 120),
          admissionOpen: true,
          admissionFeeDefault: 500,
          admissionClasses: ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
          stats: {
            totalStudents: payload.seedStarterData ? 6 : 0,
            totalTeachers: payload.seedStarterData ? 6 : 0,
            passRatePercent: 98,
            activeClasses: 6,
          },
          publicNotices: [],
          publicEvents: [],
          sampleVerificationCodes: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (portalErr) {
        console.warn('Public portal creation for new campus skipped:', portalErr);
      }

      await logAudit('CREATE_CAMPUS', 'Multi-Campus', `Provisioned new campus ${nameEn} (${code}) [${newCampusId}]`);

      if (payload.switchImmediately) {
        setActiveCampusId(newCampusId);
        try {
          localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, newCampusId);
        } catch {
          // ignore
        }
      }

      pushToast({
        title: language === 'bn' ? 'নতুন ক্যাম্পাস সফলভাবে চালু হয়েছে' : 'New Campus Provisioned',
        message: `${nameBn} (${code})`,
        type: 'success',
      });

      return newCampusId;
    },
    [firebaseUser, isMainCampusSuperAdmin, isMainCampusActive, language, campuses.length, data.school, data.members, logAudit, pushToast]
  );

  const updateCampusDetails = useCallback(
    async (targetCampusId: string, updates: Partial<School>) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      if (!hasMainCampusControl || !isMainCampusActive) {
        throw new Error(
          language === 'bn'
            ? 'ক্যাম্পাস পরিচালনা ও সম্পাদনার নিয়ন্ত্রণ শুধুমাত্র মূল ক্যাম্পাসের কাছে সংরক্ষিত।'
            : 'Campus governance updates are restricted strictly to the Main Campus.'
        );
      }
      const allowedKeys: Array<keyof School> = [
        'nameBn',
        'nameEn',
        'eiin',
        'address',
        'phone',
        'email',
        'academicYear',
        'studentCapacity',
        'campusCode',
        'campusType',
        'campusCity',
        'campusHeadName',
        'campusStatus',
        'parentGroupName',
        'isMainCampus',
      ];
      const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of allowedKeys) {
        if (k in updates && updates[k] !== undefined) {
          if (k === 'studentCapacity') {
            const parsedCap = Number(updates.studentCapacity);
            if (Number.isFinite(parsedCap)) {
              safePatch[k] = Math.min(50000, Math.max(10, Math.round(parsedCap)));
            }
          } else {
            safePatch[k] = updates[k];
          }
        }
      }
      await updateDoc(doc(db, 'schools', targetCampusId), safePatch);
      await logAudit('UPDATE_CAMPUS', 'Multi-Campus', `Updated campus profile for ${targetCampusId}`);
      pushToast({
        title: language === 'bn' ? 'ক্যাম্পাসের তথ্য হালনাগাদ হয়েছে' : 'Campus profile updated',
        type: 'success',
      });
    },
    [firebaseUser, hasMainCampusControl, isMainCampusActive, logAudit, pushToast, language]
  );

  const deleteCampus = useCallback(
    async (targetCampusId: string) => {
      if (!firebaseUser || !isMainCampusSuperAdmin || !isMainCampusActive) {
        throw new Error(
          language === 'bn'
            ? 'শুধুমাত্র মূল ক্যাম্পাসের সুপার অ্যাডমিন শাখা মুছতে পারবেন।'
            : 'Only the Main Campus Super Admin can delete branch campuses.'
        );
      }
      const target = campuses.find((c) => c.id === targetCampusId);
      if (!target || isMainCampusDoc(target)) {
        throw new Error(
          language === 'bn'
            ? 'প্রধান ক্যাম্পাস মুছে ফেলা যাবে না।'
            : 'The Main Campus cannot be deleted.'
        );
      }
      await deleteDoc(doc(db, 'schools', targetCampusId));
      if (schoolId === targetCampusId) {
        setActiveCampusId(DEFAULT_SCHOOL_ID);
        try {
          localStorage.setItem(ACTIVE_CAMPUS_STORAGE_KEY, DEFAULT_SCHOOL_ID);
        } catch {
          // ignore
        }
      }
      await logAudit('DELETE_CAMPUS', 'Multi-Campus', `Deleted branch campus ${target.nameEn} (${targetCampusId})`);
      pushToast({
        title: language === 'bn' ? 'শাখা ক্যাম্পাস মুছে ফেলা হয়েছে' : 'Branch campus deleted',
        message: language === 'bn' ? target.nameBn : target.nameEn,
        type: 'info',
      });
    },
    [firebaseUser, isMainCampusSuperAdmin, isMainCampusActive, campuses, schoolId, logAudit, pushToast, language]
  );

  const refreshAllCampusMetrics = useCallback(async (): Promise<Record<string, CampusMetricsSummary>> => {
    if (!firebaseUser || campuses.length === 0) return {};
    setMetricsLoading(true);
    try {
      const results = await Promise.all(
        campuses.map((c) => fetchCampusMetrics(c.id, firebaseUser.uid, isBootstrap))
      );
      const map: Record<string, CampusMetricsSummary> = {};
      for (const item of results) {
        map[item.schoolId] = item;
      }
      setCampusMetrics(map);
      return map;
    } finally {
      setMetricsLoading(false);
    }
  }, [firebaseUser, campuses, isBootstrap]);

  const transferStudentToCampus = useCallback(
    async (params: {
      student: Student;
      targetCampusId: string;
      targetClassName: string;
      targetSection: string;
      targetRoll: number;
    }) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      if (!hasMainCampusControl || !isMainCampusActive) {
        throw new Error(
          language === 'bn'
            ? 'আন্তঃক্যাম্পাস শিক্ষার্থী স্থানান্তর শুধুমাত্র মূল ক্যাম্পাস থেকে করা যাবে।'
            : 'Inter-campus student transfers can only be executed from the Main Campus.'
        );
      }
      const targetCampus = campuses.find((c) => c.id === params.targetCampusId);
      if (!targetCampus) throw new Error('Destination campus not found');
      const sourceName = data.school?.nameEn || data.school?.nameBn || schoolId;
      const targetName = targetCampus.nameEn || targetCampus.nameBn;

      const res = await executeInterCampusStudentTransfer({
        student: params.student,
        sourceCampusId: schoolId,
        sourceCampusName: sourceName,
        targetCampusId: params.targetCampusId,
        targetCampusName: targetName,
        targetClassName: params.targetClassName,
        targetSection: params.targetSection,
        targetRoll: params.targetRoll,
        actorUid: firebaseUser.uid,
        actorName: firebaseUser.displayName || firebaseUser.email || 'Admin',
        actorRole: effectiveRole,
      });

      pushToast({
        title:
          language === 'bn'
            ? 'শিক্ষার্থী সফলভাবে অন্য ক্যাম্পাসে স্থানান্তরিত হয়েছে'
            : 'Student Transferred Across Campus',
        message: `${language === 'bn' ? params.student.nameBn : params.student.nameEn} → ${
          language === 'bn' ? targetCampus.nameBn : targetCampus.nameEn
        } (${res.newStudentCode})`,
        type: 'success',
      });
      return res;
    },
    [firebaseUser, hasMainCampusControl, isMainCampusActive, campuses, data.school, schoolId, effectiveRole, pushToast, language]
  );

  const broadcastNoticeToCampuses = useCallback(
    async (params: {
      targetCampusIds: string[];
      title: string;
      content: string;
      category: Notice['category'];
      audience: Notice['audience'];
    }) => {
      if (!firebaseUser) throw new Error('Not authenticated');
      if (!hasMainCampusControl || !isMainCampusActive) {
        throw new Error(
          language === 'bn'
            ? 'গ্রুপ-ওয়াইড নোটিশ ব্রডকাস্ট শুধুমাত্র মূল ক্যাম্পাস থেকে করা যাবে।'
            : 'Group-wide notice broadcast can only be sent from the Main Campus.'
        );
      }
      const res = await executeGroupNoticeBroadcast({
        ...params,
        authorName: firebaseUser.displayName || firebaseUser.email || 'Central Administration',
        actorUid: firebaseUser.uid,
        actorRole: effectiveRole,
      });
      pushToast({
        title:
          language === 'bn'
            ? `${res.publishedCount}টি ক্যাম্পাসে কেন্দ্রীয় নোটিশ প্রকাশিত হয়েছে`
            : `Group Notice Broadcast to ${res.publishedCount} Campuses`,
        message: params.title,
        type: 'success',
      });
      return res;
    },
    [firebaseUser, hasMainCampusControl, isMainCampusActive, effectiveRole, pushToast, language]
  );

  return (
    <SchoolContext.Provider
      value={{
        firebaseUser,
        profile,
        currentMember,
        authReady,
        authLoading,
        authError,
        clearAuthError,
        effectiveRole,
        actualRole,
        isSuperAdmin,
        setPreviewRole,
        previewRole,
        canSwitchRole,
        language,
        setLanguage,
        darkMode,
        toggleDarkMode,
        data,
        schoolId,
        campuses,
        campusesLoading,
        isMainCampusActive,
        hasMainCampusControl,
        canManageCampuses,
        campusMetrics,
        metricsLoading,
        switchCampus,
        createCampus,
        updateCampusDetails,
        deleteCampus,
        refreshAllCampusMetrics,
        transferStudentToCampus,
        broadcastNoticeToCampuses,
        toasts,
        pushToast,
        dismissToast,
        signIn,
        signInWithCredentials,
        signOut,
        seedDemoSchool,
        seeding,
        createRecord,
        updateRecord,
        deleteRecord,
        updateSchoolSettings,
        createInstitutionUser,
        changeOwnPassword,
        updateMemberAccess,
        updateMemberPhoto,
        createRoleInvite,
        deleteRoleInvite,
        logAudit,
        syncPublicPortal,
        pushPermission,
        requestPushPermission,
      }}
    >
      {children}
    </SchoolContext.Provider>
  );
};

export function useSchool() {
  const ctx = useContext(SchoolContext);
  if (!ctx) throw new Error('useSchool must be used inside SchoolProvider');
  return ctx;
}
