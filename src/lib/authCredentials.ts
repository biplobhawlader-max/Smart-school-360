import { Language } from '../types';

export const INSTITUTION_AUTH_DOMAIN = 'users.smartschool360.app';

export interface NormalizedLoginIdentifier {
  loginEmail: string;
  username: string;
  displayLoginId: string;
  isSyntheticUsername: boolean;
}

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,38}[a-z0-9]$/;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

/**
 * Accepts either a short institutional username (e.g. "rahim.teacher", "st2026001")
 * or a full email address (e.g. "rahim@school.edu.bd") and converts it into a
 * valid Firebase Auth email identifier.
 */
export function normalizeLoginIdentifier(
  rawInput: string,
  language: Language = 'bn'
): NormalizedLoginIdentifier {
  const cleaned = rawInput.trim().toLowerCase();
  if (!cleaned) {
    throw new Error(
      language === 'bn'
        ? 'ইউজারনেম অথবা ইমেইল লিখুন।'
        : 'Please enter a username or email address.'
    );
  }

  if (cleaned.includes('@')) {
    if (!EMAIL_RE.test(cleaned) || cleaned.length > 180) {
      throw new Error(
        language === 'bn'
          ? 'সঠিক ইমেইল ফরম্যাট লিখুন (যেমন: user@school.edu.bd)।'
          : 'Please enter a valid email address (e.g. user@school.edu.bd).'
      );
    }
    const suffix = `@${INSTITUTION_AUTH_DOMAIN}`;
    const isSynthetic = cleaned.endsWith(suffix);
    const derivedUsername = isSynthetic ? cleaned.slice(0, -suffix.length) : '';
    return {
      loginEmail: cleaned,
      username: derivedUsername,
      displayLoginId: isSynthetic ? derivedUsername : cleaned,
      isSyntheticUsername: isSynthetic,
    };
  }

  // Strip leading @ if user typed @username
  const handle = cleaned.replace(/^@+/, '');
  if (!USERNAME_RE.test(handle) || handle.includes('..')) {
    throw new Error(
      language === 'bn'
        ? 'ইউজারনেম কমপক্ষে ৪ অক্ষরের হতে হবে এবং শুধু ইংরেজি ছোট অক্ষর, সংখ্যা, ডট (.), ড্যাশ (-) বা আন্ডারস্কোর (_) ব্যবহার করুন।'
        : 'Username must be 4–40 characters using lowercase letters, numbers, dots (.), hyphens (-), or underscores (_).'
    );
  }

  return {
    loginEmail: `${handle}@${INSTITUTION_AUTH_DOMAIN}`,
    username: handle,
    displayLoginId: handle,
    isSyntheticUsername: true,
  };
}

/**
 * Formats a member's login ID for display, hiding the synthetic internal domain
 * so school admins and users see clean usernames like "st2026001".
 */
export function formatDisplayLoginId(email?: string, username?: string): string {
  if (username && username.trim()) return username.trim();
  const clean = (email || '').trim().toLowerCase();
  const suffix = `@${INSTITUTION_AUTH_DOMAIN}`;
  if (clean.endsWith(suffix)) {
    return clean.slice(0, -suffix.length);
  }
  return clean;
}

/**
 * Suggests a clean institutional username from a student code, employee code, or English name.
 */
export function suggestUsernameFromRecord(source: string, fallbackPrefix = 'user'): string {
  const sanitized = source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);

  if (sanitized.length >= 4) return sanitized;
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${fallbackPrefix}${sanitized ? `.${sanitized}` : ''}${suffix}`.slice(0, 36);
}

/**
 * Generates a strong, easy-to-read temporary password using Web Crypto CSPRNG.
 */
export function generateStrongPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const pick = (charset: string): string => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return charset[buf[0] % charset.length];
  };

  const chars: string[] = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
  ];

  while (chars.length < Math.max(8, length)) {
    chars.push(pick(all));
  }

  // Fisher-Yates shuffle with CSPRNG
  const randBuf = new Uint32Array(chars.length);
  crypto.getRandomValues(randBuf);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randBuf[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Maps Firebase Auth error codes into actionable Bengali / English messages.
 */
export function mapCredentialAuthError(err: unknown, language: Language = 'bn'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMsg = err instanceof Error ? err.message : String(err);

  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found' ||
    rawMsg.includes('OPERATION_NOT_ALLOWED')
  ) {
    return language === 'bn'
      ? 'Firebase Console-এ Email/Password লগইন এখনো চালু করা হয়নি। Firebase Console → Authentication → Sign-in method → Email/Password চালু (Enable) করে Save করুন।'
      : 'Email/Password sign-in is not enabled in Firebase Console yet. Go to Firebase Console → Authentication → Sign-in method → Enable Email/Password and Save.';
  }

  if (code === 'auth/email-already-in-use') {
    return language === 'bn'
      ? 'এই ইউজারনেম বা ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট তৈরি আছে। অন্য একটি ইউজারনেম দিন।'
      : 'An account with this username or email already exists. Please choose a different username.';
  }

  if (code === 'auth/weak-password') {
    return language === 'bn'
      ? 'পাসওয়ার্ড খুবই দুর্বল। কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন।'
      : 'Password is too weak. Please use at least 8 characters.';
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-login-credentials'
  ) {
    return language === 'bn'
      ? 'ইউজারনেম/ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। প্রতিষ্ঠানের দেওয়া সঠিক তথ্য দিয়ে আবার চেষ্টা করুন।'
      : 'Invalid username/email or password. Please verify the credentials issued by your school.';
  }

  if (code === 'auth/user-disabled') {
    return language === 'bn'
      ? 'এই অ্যাকাউন্টটি সাময়িকভাবে নিষ্ক্রিয় করা হয়েছে। প্রতিষ্ঠানের অ্যাডমিনের সাথে যোগাযোগ করুন।'
      : 'This account has been disabled. Please contact your school administrator.';
  }

  if (code === 'auth/too-many-requests') {
    return language === 'bn'
      ? 'অনেকবার ভুল চেষ্টার কারণে সাময়িকভাবে লগইন স্থগিত আছে। কয়েক মিনিট পর আবার চেষ্টা করুন।'
      : 'Too many failed attempts. Please wait a few minutes and try again.';
  }

  if (code === 'auth/network-request-failed') {
    return language === 'bn'
      ? 'নেটওয়ার্ক সংযোগ পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
      : 'Network error. Please check your internet connection and try again.';
  }

  if (code === 'auth/requires-recent-login') {
    return language === 'bn'
      ? 'নিরাপত্তার জন্য পাসওয়ার্ড পরিবর্তনের আগে আবার লগইন করতে হবে।'
      : 'For security, please sign in again before changing your password.';
  }

  return rawMsg;
}
