import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Initialize Firestore with multi-tab IndexedDB persistent local cache,
// falling back gracefully to memory cache in Incognito or restricted Chrome tabs.
function createResilientFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch (err) {
    console.warn('Persistent multi-tab cache unavailable; falling back to memory cache:', err);
    try {
      return initializeFirestore(
        app,
        { localCache: memoryLocalCache() },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db = createResilientFirestore();

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAP_ADMIN_EMAIL = 'biplobhawlader2025@gmail.com';
export const DEFAULT_SCHOOL_ID = 'school_dhaka_academy_01';
export const DEFAULT_SCHOOL_NAME_BN = "Dreamer's School & College";
export const DEFAULT_SCHOOL_NAME_EN = "Dreamer's School & College";
export const DEFAULT_SCHOOL_EIIN = 'EIIN-161971';
export const DEFAULT_SCHOOL_EMAIL = 'info@dreamersschool.edu.bd';

const LEGACY_DEMO_SCHOOL_NAMES = new Set([
  'ঢাকা একাডেমি উচ্চ বিদ্যালয়',
  'ঢাকা একাডেমি উচ্চ বিদ্যালয়',
  'The Dhaka Academy High School',
  'Dhaka Academy High School',
]);

export function isLegacyDefaultSchoolName(name?: string | null): boolean {
  if (!name) return false;
  return LEGACY_DEMO_SCHOOL_NAMES.has(name.trim());
}

export function resolveGlobalSchoolName(
  name?: string | null,
  fallback: string = DEFAULT_SCHOOL_NAME_EN
): string {
  const trimmed = (name || '').trim();
  if (!trimmed || isLegacyDefaultSchoolName(trimmed)) return fallback;
  return trimmed;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmailPassword(loginEmail: string, password: string) {
  return signInWithEmailAndPassword(auth, loginEmail, password);
}

/**
 * Provisions a new Email/Password user account using a short-lived secondary Firebase App
 * instance so the currently signed-in School Admin session is never interrupted.
 */
export async function provisionEmailPasswordAccount(
  loginEmail: string,
  password: string,
  displayName: string
): Promise<{ uid: string; email: string }> {
  const secondaryAppName = `ss360-provision-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, loginEmail, password);
    if (displayName.trim()) {
      try {
        await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
      } catch {
        // Non-blocking profile display name update
      }
    }
    const uid = cred.user.uid;
    const email = cred.user.email || loginEmail;
    await signOut(secondaryAuth);
    return { uid, email };
  } finally {
    await deleteApp(secondaryApp).catch(() => {
      // ignore teardown errors
    });
  }
}

export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated password user found.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function requestPasswordResetEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

export async function logoutUser() {
  return signOut(auth);
}

// Startup connectivity verification
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
