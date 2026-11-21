import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
  db,
  DEFAULT_SCHOOL_ID,
  handleFirestoreError,
  logoutUser,
  OperationType,
  signInWithGoogle,
} from '../lib/firebase';
import { seedInitialSchoolData } from '../lib/seedData';
import { sanitizeId } from '../lib/utils';
import {
  AcademicSubject,
  AttendanceRecord,
  AuditLog,
  BookTransaction,
  Examination,
  ExpenseRecord,
  FeeInvoice,
  InventoryItem,
  Language,
  LeaveRequest,
  LibraryBook,
  LmsResource,
  MarkRecord,
  Message,
  Notice,
  PayrollRecord,
  RoleInvite,
  RoutineSlot,
  School,
  SchoolDataState,
  SchoolMember,
  SectionTeacher,
  StaffMember,
  Student,
  TransportRoute,
  UserProfile,
  UserRole,
} from '../types';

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
  effectiveRole: UserRole;
  actualRole: UserRole;
  setPreviewRole: (role: UserRole | null) => void;
  previewRole: UserRole | null;
  canSwitchRole: boolean;
  language: Language;
  setLanguage: (lang: Language) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  data: SchoolDataState;
  schoolId: string;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  seedDemoSchool: () => Promise<void>;
  seeding: boolean;
  createRecord: (colName: string, payload: Record<string, unknown>, customId?: string) => Promise<string>;
  updateRecord: (colName: string, docId: string, updates: Record<string, unknown>) => Promise<void>;
  deleteRecord: (colName: string, docId: string) => Promise<void>;
  updateSchoolSettings: (updates: Record<string, unknown>) => Promise<void>;
  updateMemberAccess: (
    member: SchoolMember,
    updates: { role: UserRole; status: 'active' | 'inactive'; linkedStudentIds: string[] }
  ) => Promise<{ syncedDocs: number }>;
  createRoleInvite: (payload: {
    name: string;
    email: string;
    role: UserRole;
    linkedStudentIds: string[];
  }) => Promise<string>;
  deleteRoleInvite: (inviteId: string) => Promise<void>;
  logAudit: (action: string, module: string, details: string) => Promise<void>;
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
  sectionTeachers: [],
  attendance: [],
  exams: [],
  marks: [],
  fees: [],
  expenses: [],
  notices: [],
  messages: [],
  lmsResources: [],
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
  'section_teachers',
  'exams',
  'notices',
  'lms_resources',
  'messages',
] as const;

const ROLE_COLLECTION_GRANTS: Record<UserRole, string[]> = {
  super_admin: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'section_teachers',
    'attendance', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  principal: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'section_teachers',
    'attendance', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  vice_principal: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'section_teachers',
    'attendance', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  admin: [
    'members', 'role_invites', 'students', 'staff', 'academics', 'routines', 'section_teachers',
    'attendance', 'exams', 'marks', 'fees', 'expenses', 'notices', 'messages', 'lms_resources',
    'library_books', 'book_transactions', 'transport', 'inventory', 'payroll', 'leaves',
  ],
  teacher: [
    'students', 'staff', 'academics', 'routines', 'section_teachers', 'attendance',
    'exams', 'marks', 'notices', 'messages', 'lms_resources', 'inventory', 'leaves',
  ],
  accountant: ['students', 'staff', 'fees', 'expenses', 'notices', 'payroll', 'inventory'],
  hr_manager: ['staff', 'attendance', 'payroll', 'leaves', 'notices'],
  librarian: ['students', 'library_books', 'book_transactions', 'inventory', 'notices'],
  transport_manager: ['students', 'transport', 'notices'],
  student: [...SHARED_READ_COLLECTIONS],
  parent: [...SHARED_READ_COLLECTIONS],
};

export const SchoolProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentMember, setCurrentMember] = useState<SchoolMember | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [data, setData] = useState<SchoolDataState>(initialData);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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

  const schoolId = profile?.schoolId || DEFAULT_SCHOOL_ID;
  const isBootstrap =
    !!firebaseUser?.emailVerified &&
    firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
  const actualRole: UserRole = isBootstrap
    ? 'super_admin'
    : currentMember?.role || profile?.role || 'parent';
  const canSwitchRole =
    actualRole === 'super_admin' ||
    actualRole === 'principal' ||
    actualRole === 'vice_principal' ||
    actualRole === 'admin';
  const effectiveRole: UserRole = canSwitchRole && previewRole ? previewRole : actualRole;

  // 1. Auth & User Profile Bootstrap
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setCurrentMember(null);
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

        if (snap.exists()) {
          const existingProfile = snap.data() as UserProfile;
          setProfile(existingProfile);
        } else {
          const defaultRole: UserRole = isUserBootstrap ? 'super_admin' : 'parent';
          const newProfile: UserProfile = {
            uid: user.uid,
            email: (user.email || 'user@smartschool360.edu.bd').slice(0, 200),
            displayName: (user.displayName || 'Smart School User').slice(0, 120),
            photoURL: (user.photoURL || '').slice(0, 500),
            role: defaultRole,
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
        if (isUserBootstrap) {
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
        } else {
          // Ensure non-bootstrap user has a valid member record and claim any pending email role invite
          try {
            const activeSchoolId = snap.exists()
              ? ((snap.data() as UserProfile).schoolId || DEFAULT_SCHOOL_ID)
              : DEFAULT_SCHOOL_ID;
            const userEmailLower = (user.email || '').trim().toLowerCase();

            let matchedInvite: RoleInvite | null = null;
            if (userEmailLower) {
              try {
                const inviteSnap = await getDocs(
                  query(
                    collection(db, 'schools', activeSchoolId, 'role_invites'),
                    where('email', '==', userEmailLower)
                  )
                );
                const pendingDoc = inviteSnap.docs.find(
                  (d) => (d.data() as RoleInvite).status === 'pending'
                );
                if (pendingDoc) {
                  matchedInvite = {
                    id: pendingDoc.id,
                    ...(pendingDoc.data() as Omit<RoleInvite, 'id'>),
                  };
                }
              } catch (inviteErr) {
                console.warn('Role invite lookup skipped:', inviteErr);
              }
            }

            const memberRef = doc(db, 'schools', activeSchoolId, 'members', user.uid);
            const memberSnap = await getDoc(memberRef);

            if (!memberSnap.exists()) {
              const linkedUids = Array.from(
                new Set([user.uid, ...(matchedInvite?.ownerUid ? [matchedInvite.ownerUid] : [])])
              ).slice(0, 50);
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
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              if (matchedInvite) {
                memberPayload.inviteId = matchedInvite.id;
              }
              await setDoc(memberRef, memberPayload);
            } else if (matchedInvite && (memberSnap.data() as SchoolMember).status === 'active') {
              await updateDoc(memberRef, {
                role: matchedInvite.role,
                linkedStudentIds: Array.isArray(matchedInvite.linkedStudentIds)
                  ? matchedInvite.linkedStudentIds.slice(0, 20)
                  : [],
                inviteId: matchedInvite.id,
                updatedAt: serverTimestamp(),
              });
            }

            if (matchedInvite) {
              try {
                await updateDoc(doc(db, 'schools', activeSchoolId, 'role_invites', matchedInvite.id), {
                  status: 'claimed',
                  claimedByUid: user.uid,
                  updatedAt: serverTimestamp(),
                });
                pushToast({
                  title:
                    language === 'bn'
                      ? 'আপনার নির্ধারিত রোল সক্রিয় হয়েছে'
                      : 'Your invited role is now active',
                  message: matchedInvite.role,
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

  // 2. Real-time Firestore Subscriptions (ONLY when authenticated and authReady)
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;

    setData((prev) => ({ ...prev, loading: true }));
    noticesInitializedRef.current = false;
    knownNoticeIdsRef.current.clear();

    const unsubscribers: Array<() => void> = [];
    const activeSchool = profile.schoolId || DEFAULT_SCHOOL_ID;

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
    bindCollection<SectionTeacher>('section_teachers', 'sectionTeachers');
    bindCollection<AttendanceRecord>('attendance', 'attendance');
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
    bindCollection<LibraryBook>('library_books', 'libraryBooks');
    bindCollection<BookTransaction>('book_transactions', 'bookTransactions');
    bindCollection<TransportRoute>('transport', 'transport');
    bindCollection<InventoryItem>('inventory', 'inventory');
    bindCollection<PayrollRecord>('payroll', 'payroll');
    bindCollection<LeaveRequest>('leaves', 'leaves');
    bindCollection<AuditLog>('audit_logs', 'auditLogs');

    return () => {
      unsubscribers.forEach((fn) => fn());
    };
  }, [authReady, firebaseUser, profile, isBootstrap, pushToast]);

  const signIn = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সাইন ইন ব্যর্থ হয়েছে' : 'Sign-in failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setAuthLoading(false);
    }
  }, [language, pushToast]);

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
        await setDoc(doc(db, 'schools', schoolId, colName, id), {
          ...payload,
          schoolId,
          ownerUid: firebaseUser.uid,
          linkedUserUids: Array.from(linkedSet).slice(0, 50),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [firebaseUser, schoolId, data.members]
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
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, schoolId]
  );

  const updateMemberAccess = useCallback(
    async (
      member: SchoolMember,
      updates: { role: UserRole; status: 'active' | 'inactive'; linkedStudentIds: string[] }
    ): Promise<{ syncedDocs: number }> => {
      if (!firebaseUser) throw new Error('Not authenticated');
      const targetUid = member.uid;
      const cleanStudentIds = Array.from(new Set(updates.linkedStudentIds)).slice(0, 20);
      const memberPath = `schools/${schoolId}/members/${targetUid}`;

      try {
        await updateDoc(doc(db, 'schools', schoolId, 'members', targetUid), {
          role: updates.role,
          status: updates.status,
          linkedStudentIds: cleanStudentIds,
          updatedAt: serverTimestamp(),
        });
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

      // Synchronize linkedUserUids across tenant collections so the user's real-time Firestore queries match their role & linked students
      const grantedCollections =
        updates.status === 'active' ? new Set(ROLE_COLLECTION_GRANTS[updates.role] || []) : new Set<string>();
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

  const createRoleInvite = useCallback(
    async (payload: {
      name: string;
      email: string;
      role: UserRole;
      linkedStudentIds: string[];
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

      const id = await createRecord('role_invites', {
        name: payload.name.trim().slice(0, 120) || normalizedEmail.split('@')[0],
        email: normalizedEmail.slice(0, 200),
        role: payload.role,
        linkedStudentIds: Array.from(new Set(payload.linkedStudentIds)).slice(0, 20),
        status: 'pending',
      });

      await logAudit(
        'CREATE_ROLE_INVITE',
        'Settings',
        `Invited ${normalizedEmail} as ${payload.role} (linkedStudents=${payload.linkedStudentIds.length})`
      );
      return id;
    },
    [firebaseUser, language, data.roleInvites, createRecord, logAudit]
  );

  const deleteRoleInvite = useCallback(
    async (inviteId: string) => {
      await deleteRecord('role_invites', inviteId);
      await logAudit('DELETE_ROLE_INVITE', 'Settings', `Revoked role invite ${inviteId}`);
    },
    [deleteRecord, logAudit]
  );

  return (
    <SchoolContext.Provider
      value={{
        firebaseUser,
        profile,
        currentMember,
        authReady,
        authLoading,
        effectiveRole,
        actualRole,
        setPreviewRole,
        previewRole,
        canSwitchRole,
        language,
        setLanguage,
        darkMode,
        toggleDarkMode,
        data,
        schoolId,
        toasts,
        pushToast,
        dismissToast,
        signIn,
        signOut,
        seedDemoSchool,
        seeding,
        createRecord,
        updateRecord,
        deleteRecord,
        updateSchoolSettings,
        updateMemberAccess,
        createRoleInvite,
        deleteRoleInvite,
        logAudit,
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
