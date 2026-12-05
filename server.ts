import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Ephemeral HMAC signing secret (env-configurable with secure in-memory fallback)
const QR_SIGNING_SECRET =
  process.env.QR_ATTENDANCE_SECRET && process.env.QR_ATTENDANCE_SECRET.length >= 16
    ? process.env.QR_ATTENDANCE_SECRET
    : crypto.randomBytes(32).toString('hex');

const ENV_ZKTECO_SECRET = process.env.ZKTECO_WEBHOOK_SECRET?.trim() || '';
const EPHEMERAL_ZKTECO_SECRET = crypto.randomBytes(18).toString('hex');
const ACTIVE_ZKTECO_SECRET =
  ENV_ZKTECO_SECRET.length >= 12 ? ENV_ZKTECO_SECRET : EPHEMERAL_ZKTECO_SECRET;

function isValidBiometricKey(candidate: unknown): boolean {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(ACTIVE_ZKTECO_SECRET, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getFirebaseProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = getFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public signing certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + Math.max(60_000, maxAgeMs) };
  return certs;
}

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(authHeader?: string): Promise<VerifiedAuthUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (!FIREBASE_PROJECT_ID) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    const certs = await getFirebasePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuf = Buffer.from(sigB64, 'base64url');
    const valid = verifier.verify(certPem, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

interface DailyQrSession {
  sessionId: string;
  schoolId: string;
  date: string;
  className: string;
  nonce: string;
  shortCode: string;
  token: string;
  createdAt: number;
  expiresAt: number;
  createdByUid: string;
}

interface QrCheckInReceipt {
  receiptId: string;
  schoolId: string;
  date: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  className: string;
  checkedInAt: string;
  verifiedByUid: string;
  sessionId: string;
}

const activeQrSessions = new Map<string, DailyQrSession>();
const qrCheckInLedger = new Map<string, QrCheckInReceipt>();
const QR_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function pruneExpiredQrState(): void {
  const cutoff = Date.now() - QR_RETENTION_MS;
  for (const [key, sess] of activeQrSessions.entries()) {
    if (sess.expiresAt < cutoff) {
      activeQrSessions.delete(key);
    }
  }
  for (const [key, receipt] of qrCheckInLedger.entries()) {
    const ts = Date.parse(receipt.checkedInAt);
    if (Number.isFinite(ts) && ts < cutoff) {
      qrCheckInLedger.delete(key);
    }
  }
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function signQrPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', QR_SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');
}

function createDailyQrSession(
  schoolId: string,
  date: string,
  className: string,
  createdByUid: string
): DailyQrSession {
  pruneExpiredQrState();
  const nonce = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();
  // Valid until end of the target calendar day (24h cap)
  const endOfDay = new Date(`${date}T23:59:59.999Z`).getTime();
  const expiresAt = Number.isFinite(endOfDay) && endOfDay > now ? endOfDay : now + 12 * 60 * 60 * 1000;
  const sessionId = `qrs_${date.replace(/-/g, '')}_${crypto.randomBytes(4).toString('hex')}`;
  const shortCode = crypto
    .createHash('sha256')
    .update(`${schoolId}:${date}:${className}:${nonce}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();

  const payload = {
    v: 1,
    sid: sessionId,
    schoolId,
    date,
    className,
    nonce,
    exp: expiresAt,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signQrPayload(encodedPayload);
  const token = `SS360QR:${encodedPayload}.${signature}`;

  const session: DailyQrSession = {
    sessionId,
    schoolId,
    date,
    className,
    nonce,
    shortCode,
    token,
    createdAt: now,
    expiresAt,
    createdByUid,
  };
  activeQrSessions.set(`${schoolId}::${date}::${className}`, session);
  return session;
}

// --- ZKTeco ADMS / Biometric Attendance Buffer & Helpers ---
interface BiometricPunchEvent {
  punchId: string;
  schoolId: string;
  serialNumber: string;
  pin: string;
  timestamp: string;
  date: string;
  time24: string;
  timeDisplay: string;
  verifyMode: 'Fingerprint' | 'Face' | 'RFID' | 'Password' | 'Biometric';
  punchState: 'check_in' | 'check_out' | 'auto';
  source: 'adms' | 'webhook' | 'test';
  receivedAt: string;
}

const biometricPunchBuffer = new Map<string, BiometricPunchEvent>();
const biometricDeviceSchoolMap = new Map<string, string>();
const biometricHeartbeats = new Map<string, { serialNumber: string; schoolId: string; lastSeenAt: string }>();
const BIOMETRIC_MAX_BUFFER = 1000;
const SAFE_PIN_RE = /^[a-zA-Z0-9_-]{1,40}$/;
const SAFE_SN_RE = /^[a-zA-Z0-9_-]{2,64}$/;

function parsePunchTimestamp(rawTs?: string): {
  iso: string;
  date: string;
  time24: string;
  timeDisplay: string;
} {
  const clean = typeof rawTs === 'string' ? rawTs.trim() : '';
  const match = clean.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  let dateObj: Date;
  if (match) {
    const [, dPart, hh, mm, ss = '00'] = match;
    const hNum = Number(hh);
    const mNum = Number(mm);
    const period = hNum >= 12 ? 'PM' : 'AM';
    const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
    return {
      iso: `${dPart}T${hh}:${mm}:${ss}`,
      date: dPart,
      time24: `${hh}:${mm}`,
      timeDisplay: `${String(h12).padStart(2, '0')}:${mm} ${period}`,
    };
  }
  const parsedMs = clean ? Date.parse(clean) : NaN;
  dateObj = Number.isFinite(parsedMs) ? new Date(parsedMs) : new Date();
  const yyyy = dateObj.getFullYear();
  const mon = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  const ss = String(dateObj.getSeconds()).padStart(2, '0');
  const hNum = dateObj.getHours();
  const period = hNum >= 12 ? 'PM' : 'AM';
  const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
  return {
    iso: `${yyyy}-${mon}-${day}T${hh}:${mm}:${ss}`,
    date: `${yyyy}-${mon}-${day}`,
    time24: `${hh}:${mm}`,
    timeDisplay: `${String(h12).padStart(2, '0')}:${mm} ${period}`,
  };
}

function mapZkVerifyMode(raw?: string | number): BiometricPunchEvent['verifyMode'] {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === '1' || val === 'fp' || val === 'fingerprint') return 'Fingerprint';
  if (val === '15' || val === 'face') return 'Face';
  if (val === '4' || val === 'rfid' || val === 'card') return 'RFID';
  if (val === '3' || val === 'pwd' || val === 'password') return 'Password';
  return 'Biometric';
}

function mapZkPunchState(raw?: string | number): BiometricPunchEvent['punchState'] {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === '0' || val === '4' || val === 'in' || val === 'check_in' || val === 'checkin') return 'check_in';
  if (val === '1' || val === '5' || val === 'out' || val === 'check_out' || val === 'checkout') return 'check_out';
  return 'auto';
}

function enqueueBiometricPunch(input: {
  schoolId: string;
  serialNumber: string;
  pin: string;
  timestamp?: string;
  verifyMode?: string | number;
  punchState?: string | number;
  source: BiometricPunchEvent['source'];
}): BiometricPunchEvent | null {
  if (!SAFE_ID_RE.test(input.schoolId) || !SAFE_PIN_RE.test(input.pin)) {
    return null;
  }
  const sn = SAFE_SN_RE.test(input.serialNumber) ? input.serialNumber : 'ZK-TERMINAL';
  const parsed = parsePunchTimestamp(input.timestamp);
  const dedupKey = `${input.schoolId}::${sn}::${input.pin}::${parsed.iso}`;
  const existing = biometricPunchBuffer.get(dedupKey);
  if (existing) return existing;

  if (biometricPunchBuffer.size >= BIOMETRIC_MAX_BUFFER) {
    const oldestKey = biometricPunchBuffer.keys().next().value;
    if (oldestKey) biometricPunchBuffer.delete(oldestKey);
  }

  const evt: BiometricPunchEvent = {
    punchId: `bio_${crypto.randomBytes(6).toString('hex')}`,
    schoolId: input.schoolId,
    serialNumber: sn,
    pin: input.pin.trim(),
    timestamp: parsed.iso,
    date: parsed.date,
    time24: parsed.time24,
    timeDisplay: parsed.timeDisplay,
    verifyMode: mapZkVerifyMode(input.verifyMode),
    punchState: mapZkPunchState(input.punchState),
    source: input.source,
    receivedAt: new Date().toISOString(),
  };
  biometricPunchBuffer.set(dedupKey, evt);
  return evt;
}

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'smart-school-360' });
  });

  // Generate or fetch unique daily signed QR attendance session
  app.post('/api/attendance/qr-session', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to manage QR attendance sessions.' });
    }

    const { schoolId, date, className, rotate } = req.body as {
      schoolId?: string;
      date?: string;
      className?: string;
      rotate?: boolean;
    };

    if (!schoolId || !SAFE_ID_RE.test(schoolId)) {
      return res.status(400).json({ error: 'Invalid school identifier.' });
    }
    if (!date || !ISO_DATE_RE.test(date)) {
      return res.status(400).json({ error: 'Invalid attendance date (expected YYYY-MM-DD).' });
    }
    const normalizedClass =
      typeof className === 'string' && className.trim().length > 0 && className.trim().length <= 50
        ? className.trim()
        : 'All';

    const sessionKey = `${schoolId}::${date}::${normalizedClass}`;
    let session = activeQrSessions.get(sessionKey);

    if (!session || rotate === true || session.expiresAt <= Date.now()) {
      session = createDailyQrSession(schoolId, date, normalizedClass, authUser.uid);
    }

    const checkedInReceipts = Array.from(qrCheckInLedger.values()).filter(
      (r) => r.schoolId === schoolId && r.date === date
    );

    return res.json({
      session: {
        sessionId: session.sessionId,
        schoolId: session.schoolId,
        date: session.date,
        className: session.className,
        shortCode: session.shortCode,
        token: session.token,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
      },
      checkedInReceipts,
    });
  });

  // Server-side cryptographic QR validation & duplicate check-in prevention
  app.post('/api/attendance/qr-checkin', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to submit QR check-in.' });
    }

    const { token, schoolId, studentId, studentCode, studentName, className, alreadyRecordedInCloud } =
      req.body as {
        token?: string;
        schoolId?: string;
        studentId?: string;
        studentCode?: string;
        studentName?: string;
        className?: string;
        alreadyRecordedInCloud?: boolean;
      };

    if (!schoolId || !SAFE_ID_RE.test(schoolId)) {
      return res.status(400).json({ error: 'Invalid school identifier.' });
    }
    if (!studentId || !SAFE_ID_RE.test(studentId)) {
      return res.status(400).json({ error: 'Invalid student identifier.' });
    }
    if (!token || typeof token !== 'string' || !token.startsWith('SS360QR:')) {
      return res.status(400).json({ error: 'Invalid QR token format.' });
    }

    const rawBody = token.slice('SS360QR:'.length);
    const dotIdx = rawBody.indexOf('.');
    if (dotIdx <= 0 || dotIdx === rawBody.length - 1) {
      return res.status(400).json({ error: 'Malformed QR attendance token.' });
    }

    const encodedPayload = rawBody.slice(0, dotIdx);
    const providedSig = rawBody.slice(dotIdx + 1);
    const expectedSig = signQrPayload(encodedPayload);

    const sigA = Buffer.from(providedSig, 'utf8');
    const sigB = Buffer.from(expectedSig, 'utf8');
    if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      return res.status(403).json({ error: 'QR signature verification failed. Token may be tampered or invalid.' });
    }

    let decoded: {
      v?: number;
      sid?: string;
      schoolId?: string;
      date?: string;
      className?: string;
      nonce?: string;
      exp?: number;
    };
    try {
      decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Corrupted QR payload.' });
    }

    if (
      decoded.v !== 1 ||
      !decoded.schoolId ||
      !decoded.date ||
      !ISO_DATE_RE.test(decoded.date) ||
      !decoded.nonce ||
      typeof decoded.exp !== 'number'
    ) {
      return res.status(400).json({ error: 'Incomplete QR session payload.' });
    }

    if (decoded.schoolId !== schoolId) {
      return res.status(403).json({ error: 'QR code does not belong to this school.' });
    }

    if (decoded.exp <= Date.now()) {
      return res.status(410).json({ error: 'This daily QR code has expired. Please generate a new session.' });
    }

    const sessionClass = decoded.className || 'All';
    const activeSession = activeQrSessions.get(`${schoolId}::${decoded.date}::${sessionClass}`);
    if (!activeSession || activeSession.nonce !== decoded.nonce) {
      return res.status(403).json({
        error: 'This QR code has been rotated or invalidated. Please scan the latest QR code.',
      });
    }

    if (sessionClass !== 'All' && className && className !== sessionClass) {
      return res.status(400).json({
        error: `This QR session is restricted to ${sessionClass} students only.`,
      });
    }

    const dedupKey = `${schoolId}::${decoded.date}::${studentId}`;
    const existingReceipt = qrCheckInLedger.get(dedupKey);
    if (existingReceipt) {
      return res.status(409).json({
        duplicate: true,
        error: 'Duplicate check-in blocked: this student is already checked in for this date.',
        receipt: existingReceipt,
      });
    }

    if (alreadyRecordedInCloud === true) {
      const syncedReceipt: QrCheckInReceipt = {
        receiptId: `QR-${decoded.date.replace(/-/g, '')}-SYNC`,
        schoolId,
        date: decoded.date,
        studentId,
        studentCode: typeof studentCode === 'string' ? studentCode.slice(0, 40) : '',
        studentName: typeof studentName === 'string' ? studentName.slice(0, 120) : '',
        className: typeof className === 'string' ? className.slice(0, 50) : sessionClass,
        checkedInAt: new Date().toISOString(),
        verifiedByUid: authUser.uid,
        sessionId: activeSession.sessionId,
      };
      qrCheckInLedger.set(dedupKey, syncedReceipt);
      return res.status(409).json({
        duplicate: true,
        error: 'Duplicate check-in blocked: attendance for this student is already recorded today.',
        receipt: syncedReceipt,
      });
    }

    const receipt: QrCheckInReceipt = {
      receiptId: `QR-${decoded.date.replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      schoolId,
      date: decoded.date,
      studentId,
      studentCode: typeof studentCode === 'string' ? studentCode.slice(0, 40) : '',
      studentName: typeof studentName === 'string' ? studentName.slice(0, 120) : '',
      className: typeof className === 'string' ? className.slice(0, 50) : sessionClass,
      checkedInAt: new Date().toISOString(),
      verifiedByUid: authUser.uid,
      sessionId: activeSession.sessionId,
    };

    qrCheckInLedger.set(dedupKey, receipt);

    return res.json({
      verified: true,
      receipt,
    });
  });

  // --- ZKTeco ADMS / iClock Cloud Push & Biometric Sync APIs ---

  // 1. Authenticated Biometric Config & Pairing Info (Admin / Staff)
  app.get('/api/attendance/biometric-config', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to inspect biometric configuration.' });
    }
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    if (!schoolId || !SAFE_ID_RE.test(schoolId)) {
      return res.status(400).json({ error: 'Valid schoolId is required.' });
    }

    const bufferedCount = Array.from(biometricPunchBuffer.values()).filter(
      (p) => p.schoolId === schoolId
    ).length;
    const heartbeats = Array.from(biometricHeartbeats.values()).filter(
      (h) => h.schoolId === schoolId
    );

    return res.json({
      secretConfigured: ENV_ZKTECO_SECRET.length >= 12,
      secretHint:
        ENV_ZKTECO_SECRET.length >= 12
          ? `****${ENV_ZKTECO_SECRET.slice(-4)}`
          : null,
      previewPairingKey: ENV_ZKTECO_SECRET.length >= 12 ? null : EPHEMERAL_ZKTECO_SECRET,
      bufferedCount,
      heartbeats,
    });
  });

  // 2. Register active ZKTeco device serial numbers -> schoolId mapping
  app.post('/api/attendance/biometric-registry', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to register biometric devices.' });
    }
    const { schoolId, serialNumbers } = req.body as {
      schoolId?: string;
      serialNumbers?: string[];
    };
    if (!schoolId || !SAFE_ID_RE.test(schoolId)) {
      return res.status(400).json({ error: 'Invalid schoolId.' });
    }
    if (!Array.isArray(serialNumbers)) {
      return res.status(400).json({ error: 'serialNumbers array is required.' });
    }
    let registered = 0;
    for (const rawSn of serialNumbers.slice(0, 50)) {
      if (typeof rawSn === 'string' && SAFE_SN_RE.test(rawSn.trim())) {
        biometricDeviceSchoolMap.set(rawSn.trim(), schoolId);
        registered += 1;
      }
    }
    return res.json({ ok: true, registered });
  });

  // 3. Fetch buffered biometric punches waiting to be committed to Firestore
  app.get('/api/attendance/biometric-punches', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to read biometric punches.' });
    }
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId.trim() : '';
    if (!schoolId || !SAFE_ID_RE.test(schoolId)) {
      return res.status(400).json({ error: 'Valid schoolId is required.' });
    }
    const punches = Array.from(biometricPunchBuffer.values())
      .filter((p) => p.schoolId === schoolId)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    return res.json({ punches });
  });

  // 4. Acknowledge & clear synced biometric punches after Firestore commit
  app.post('/api/attendance/biometric-ack', async (req, res) => {
    const authUser = await verifyFirebaseIdToken(req.headers.authorization);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const { schoolId, punchIds } = req.body as {
      schoolId?: string;
      punchIds?: string[];
    };
    if (!schoolId || !SAFE_ID_RE.test(schoolId) || !Array.isArray(punchIds)) {
      return res.status(400).json({ error: 'Invalid schoolId or punchIds.' });
    }
    const idSet = new Set(punchIds.filter((id) => typeof id === 'string'));
    let removed = 0;
    for (const [key, evt] of biometricPunchBuffer.entries()) {
      if (evt.schoolId === schoolId && idSet.has(evt.punchId)) {
        biometricPunchBuffer.delete(key);
        removed += 1;
      }
    }
    return res.json({ ok: true, removed });
  });

  // 5. JSON Webhook for Local LAN Bridge Agent (node-zklib / pyzk) or Authenticated Admin Test Punch
  app.post('/api/attendance/biometric-push', async (req, res) => {
    const headerKey = typeof req.headers['x-biometric-key'] === 'string' ? req.headers['x-biometric-key'] : undefined;
    const queryKey = typeof req.query.token === 'string' ? req.query.token : undefined;
    const hasDeviceKey = isValidBiometricKey(headerKey || queryKey);
    const authUser = hasDeviceKey ? null : await verifyFirebaseIdToken(req.headers.authorization);

    if (!hasDeviceKey && !authUser) {
      return res.status(401).json({
        error: 'Unauthorized: valid X-Biometric-Key or Firebase Bearer token required.',
      });
    }

    const body = req.body as {
      schoolId?: string;
      serialNumber?: string;
      pin?: string;
      timestamp?: string;
      verifyMode?: string | number;
      punchState?: string | number;
      source?: 'webhook' | 'test';
      punches?: Array<{
        pin?: string;
        timestamp?: string;
        verifyMode?: string | number;
        punchState?: string | number;
      }>;
    };

    const serialNumber = typeof body.serialNumber === 'string' && SAFE_SN_RE.test(body.serialNumber.trim())
      ? body.serialNumber.trim()
      : 'ZK-BRIDGE-01';
    const resolvedSchoolId =
      (typeof body.schoolId === 'string' && SAFE_ID_RE.test(body.schoolId.trim()) ? body.schoolId.trim() : '') ||
      biometricDeviceSchoolMap.get(serialNumber) ||
      '';

    if (!resolvedSchoolId) {
      return res.status(400).json({ error: 'Valid schoolId (or registered serialNumber) is required.' });
    }

    const source: BiometricPunchEvent['source'] = authUser && body.source === 'test' ? 'test' : 'webhook';
    const rawList = Array.isArray(body.punches)
      ? body.punches.slice(0, 200)
      : body.pin
      ? [
          {
            pin: body.pin,
            timestamp: body.timestamp,
            verifyMode: body.verifyMode,
            punchState: body.punchState,
          },
        ]
      : [];

    if (rawList.length === 0) {
      return res.status(400).json({ error: 'At least one biometric punch (pin) is required.' });
    }

    const accepted: BiometricPunchEvent[] = [];
    for (const item of rawList) {
      if (!item || typeof item.pin !== 'string') continue;
      const evt = enqueueBiometricPunch({
        schoolId: resolvedSchoolId,
        serialNumber,
        pin: item.pin,
        timestamp: item.timestamp,
        verifyMode: item.verifyMode ?? '1',
        punchState: item.punchState ?? 'auto',
        source,
      });
      if (evt) accepted.push(evt);
    }

    biometricHeartbeats.set(`${resolvedSchoolId}::${serialNumber}`, {
      serialNumber,
      schoolId: resolvedSchoolId,
      lastSeenAt: new Date().toISOString(),
    });

    return res.json({
      ok: true,
      acceptedCount: accepted.length,
      punches: accepted,
    });
  });

  // 6. Native ZKTeco ADMS / iClock Cloud Push Protocol Handlers
  const admsTextParser = express.text({ type: '*/*', limit: '1mb' });

  const handleAdmsHandshake = (req: express.Request, res: express.Response) => {
    const keyCandidate =
      (typeof req.params.ingestKey === 'string' ? req.params.ingestKey : undefined) ||
      (typeof req.query.token === 'string' ? req.query.token : undefined) ||
      (typeof req.headers['x-biometric-key'] === 'string' ? req.headers['x-biometric-key'] : undefined);

    if (!isValidBiometricKey(keyCandidate)) {
      return res.status(401).type('text/plain').send('ERR: UNAUTHORIZED');
    }

    const sn = typeof req.query.SN === 'string' && SAFE_SN_RE.test(req.query.SN.trim()) ? req.query.SN.trim() : 'ZK-ADMS';
    const querySchoolId = typeof req.query.schoolId === 'string' && SAFE_ID_RE.test(req.query.schoolId.trim())
      ? req.query.schoolId.trim()
      : '';
    const mappedSchoolId = querySchoolId || biometricDeviceSchoolMap.get(sn) || '';
    if (mappedSchoolId) {
      biometricHeartbeats.set(`${mappedSchoolId}::${sn}`, {
        serialNumber: sn,
        schoolId: mappedSchoolId,
        lastSeenAt: new Date().toISOString(),
      });
    }

    return res
      .type('text/plain')
      .send(
        `GET OPTION FROM: ${sn}\nATTLOGStamp=0\nOPERLOGStamp=0\nATTPHOTOStamp=None\nErrorDelay=30\nDelay=10\nTransTimes=00:00;14:05\nTransInterval=1\nTransFlag=1111111111\nRealtime=1\nEncrypt=0\n`
      );
  };

  const handleAdmsPush = (req: express.Request, res: express.Response) => {
    const keyCandidate =
      (typeof req.params.ingestKey === 'string' ? req.params.ingestKey : undefined) ||
      (typeof req.query.token === 'string' ? req.query.token : undefined) ||
      (typeof req.headers['x-biometric-key'] === 'string' ? req.headers['x-biometric-key'] : undefined);

    if (!isValidBiometricKey(keyCandidate)) {
      return res.status(401).type('text/plain').send('ERR: UNAUTHORIZED');
    }

    const sn = typeof req.query.SN === 'string' && SAFE_SN_RE.test(req.query.SN.trim()) ? req.query.SN.trim() : 'ZK-ADMS';
    const table = typeof req.query.table === 'string' ? req.query.table.toUpperCase() : 'ATTLOG';
    const querySchoolId = typeof req.query.schoolId === 'string' && SAFE_ID_RE.test(req.query.schoolId.trim())
      ? req.query.schoolId.trim()
      : '';
    const schoolId = querySchoolId || biometricDeviceSchoolMap.get(sn) || '';

    if (!schoolId) {
      return res.status(400).type('text/plain').send('ERR: UNREGISTERED_DEVICE_SN');
    }

    biometricHeartbeats.set(`${schoolId}::${sn}`, {
      serialNumber: sn,
      schoolId,
      lastSeenAt: new Date().toISOString(),
    });

    if (table !== 'ATTLOG') {
      return res.type('text/plain').send('OK');
    }

    const rawBody = typeof req.body === 'string' ? req.body : '';
    const lines = rawBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 500);
    let count = 0;

    for (const line of lines) {
      // Standard ZKTeco ATTLOG line: PIN\tYYYY-MM-DD HH:MM:SS\tStatus\tVerify\tWorkCode...
      const cols = line.split('\t');
      if (cols.length < 2) continue;
      const pin = cols[0].trim();
      const timestamp = cols[1].trim();
      const punchState = cols[2]?.trim() || '0';
      const verifyMode = cols[3]?.trim() || '1';
      const evt = enqueueBiometricPunch({
        schoolId,
        serialNumber: sn,
        pin,
        timestamp,
        punchState,
        verifyMode,
        source: 'adms',
      });
      if (evt) count += 1;
    }

    return res.type('text/plain').send(`OK: ${count}`);
  };

  const handleAdmsGetRequest = (req: express.Request, res: express.Response) => {
    const keyCandidate =
      (typeof req.params.ingestKey === 'string' ? req.params.ingestKey : undefined) ||
      (typeof req.query.token === 'string' ? req.query.token : undefined) ||
      (typeof req.headers['x-biometric-key'] === 'string' ? req.headers['x-biometric-key'] : undefined);

    if (!isValidBiometricKey(keyCandidate)) {
      return res.status(401).type('text/plain').send('ERR: UNAUTHORIZED');
    }
    return res.type('text/plain').send('OK');
  };

  app.get('/iclock/cdata', handleAdmsHandshake);
  app.post('/iclock/cdata', admsTextParser, handleAdmsPush);
  app.get('/iclock/getrequest', handleAdmsGetRequest);
  app.post('/iclock/devicecmd', admsTextParser, handleAdmsGetRequest);

  app.get('/api/zkteco/:ingestKey/iclock/cdata', handleAdmsHandshake);
  app.post('/api/zkteco/:ingestKey/iclock/cdata', admsTextParser, handleAdmsPush);
  app.get('/api/zkteco/:ingestKey/iclock/getrequest', handleAdmsGetRequest);
  app.post('/api/zkteco/:ingestKey/iclock/devicecmd', admsTextParser, handleAdmsGetRequest);

  // Role-aware Gemini AI Assistant Endpoint
  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const { prompt, taskType, role, language, contextSummary } = req.body as {
        prompt?: string;
        taskType?: string;
        role?: string;
        language?: 'bn' | 'en';
        contextSummary?: Record<string, unknown>;
      };

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }

      const safeRole = typeof role === 'string' ? role : 'teacher';
      const lang = language === 'en' ? 'English' : 'Bengali (বাংলা)';

      const rolePolicy =
        safeRole === 'student' || safeRole === 'parent'
          ? 'STRICT PRIVACY POLICY: The user is a Student or Parent. Only discuss general educational concepts, study guidance, or the specific student summary explicitly provided in context. Never invent or expose other students, staff salaries, or confidential institutional finances.'
          : 'You are assisting authorized Bangladeshi school staff/administrators. Ground all insights in the provided school metrics and NCTB Bangladesh curriculum standards, using Bangladeshi Taka (৳ BDT) and dd/mm/yyyy dates where relevant.';

      const systemInstruction = [
        'You are the intelligent educational and administrative assistant for "Smart School 360", a school management platform in Bangladesh.',
        `Respond clearly and concisely in ${lang} unless the user explicitly asks for another language.`,
        `Active User Role: ${safeRole}. Task Type: ${taskType || 'general'}.`,
        rolePolicy,
        'Format responses cleanly with structured headings, bullet points, or concise markdown tables where helpful. Be practical and actionable.',
      ].join('\n');

      const contextBlock = contextSummary
        ? `\n\nAuthorized School Context Snapshot (JSON):\n${JSON.stringify(contextSummary).slice(0, 12000)}`
        : '';

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `${prompt.trim()}${contextBlock}`,
        config: {
          systemInstruction,
        },
      });

      return res.json({
        text: response.text || '',
        model: GEMINI_MODEL,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'AI request failed.';
      console.error('[AI Assistant Error]', message);
      return res.status(500).json({ error: message });
    }
  });

  // Structured MCQ Generator for Digital LMS
  app.post('/api/ai/generate-mcq', async (req, res) => {
    try {
      const { subject, className, topic, count, language } = req.body as {
        subject?: string;
        className?: string;
        topic?: string;
        count?: number;
        language?: 'bn' | 'en';
      };

      if (!subject || !topic) {
        return res.status(400).json({ error: 'Subject and topic are required.' });
      }

      const qty = Math.min(Math.max(Number(count) || 5, 2), 10);
      const lang = language === 'en' ? 'English' : 'Bengali (বাংলা)';
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Generate ${qty} NCTB-aligned multiple-choice questions for Class ${className || '9'}, Subject: ${subject}, Topic: ${topic}. Write questions and options in ${lang}. Each question must have exactly 4 options and the zero-based index (0-3) of the correct option.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING, description: 'The MCQ question prompt.' },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Exactly 4 answer choices.',
                },
                correctIndex: {
                  type: Type.INTEGER,
                  description: 'Zero-based index (0 to 3) of the correct option.',
                },
                explanation: {
                  type: Type.STRING,
                  description: 'Brief 1-sentence explanation of the correct answer.',
                },
              },
              required: ['question', 'options', 'correctIndex'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      return res.json({ questions: parsed });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate MCQ quiz.';
      console.error('[AI MCQ Error]', message);
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const disableWatch = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: disableWatch ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart School 360 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Smart School 360 server:', err);
  process.exit(1);
});
