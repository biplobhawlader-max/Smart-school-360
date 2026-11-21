import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Printer,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, CLASSES_LIST, formatBDDate } from '../lib/utils';
import { AttendanceRecord, Student } from '../types';

interface QrSessionData {
  sessionId: string;
  schoolId: string;
  date: string;
  className: string;
  shortCode: string;
  token: string;
  createdAt: number;
  expiresAt: number;
}

interface QrReceipt {
  receiptId: string;
  schoolId: string;
  date: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  className: string;
  checkedInAt: string;
  sessionId: string;
}

interface QrAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
  initialClass: string;
  attendanceMap: Map<string, AttendanceRecord>;
}

export const QrAttendanceModal: React.FC<QrAttendanceModalProps> = ({
  open,
  onClose,
  selectedDate,
  initialClass,
  attendanceMap,
}) => {
  const {
    firebaseUser,
    schoolId,
    data,
    language,
    effectiveRole,
    createRecord,
    updateRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const [sessionClass, setSessionClass] = useState<string>(initialClass || 'All');
  const [session, setSession] = useState<QrSessionData | null>(null);
  const [serverReceipts, setServerReceipts] = useState<QrReceipt[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string>('');

  // Interactive check-in / scan verification state
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [scannedTokenInput, setScannedTokenInput] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{
    status: 'success' | 'duplicate' | 'error';
    title: string;
    detail: string;
    receiptId?: string;
  } | null>(null);

  const canManageSession = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(
    effectiveRole
  );

  const eligibleStudents = useMemo<Student[]>(
    () =>
      data.students.filter(
        (s) => s.status === 'Active' && (sessionClass === 'All' || s.className === sessionClass)
      ),
    [data.students, sessionClass]
  );

  useEffect(() => {
    if (eligibleStudents.length > 0 && !eligibleStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(eligibleStudents[0].id);
    }
  }, [eligibleStudents, selectedStudentId]);

  const fetchQrSession = useCallback(
    async (rotate = false) => {
      if (!firebaseUser) return;
      setLoadingSession(true);
      setSessionError('');
      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetch('/api/attendance/qr-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            schoolId,
            date: selectedDate,
            className: sessionClass,
            rotate,
          }),
        });
        const body = (await resp.json()) as {
          session?: QrSessionData;
          checkedInReceipts?: QrReceipt[];
          error?: string;
        };
        if (!resp.ok || !body.session) {
          throw new Error(body.error || 'Failed to generate daily QR session.');
        }
        setSession(body.session);
        setScannedTokenInput(body.session.token);
        setServerReceipts(body.checkedInReceipts || []);
        if (rotate) {
          setVerificationResult(null);
          pushToast({
            title:
              language === 'bn'
                ? 'নতুন দৈনিক QR কোড তৈরি হয়েছে (পূর্বের কোড বাতিল)'
                : 'Daily QR rotated (previous code invalidated)',
            type: 'info',
          });
        }
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingSession(false);
      }
    },
    [firebaseUser, schoolId, selectedDate, sessionClass, language, pushToast]
  );

  useEffect(() => {
    if (open) {
      setSessionClass(initialClass || 'All');
      setVerificationResult(null);
    }
  }, [open, initialClass]);

  useEffect(() => {
    if (open) {
      void fetchQrSession(false);
    }
  }, [open, fetchQrSession]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyToken = async () => {
    if (!session?.token) return;
    try {
      await navigator.clipboard.writeText(session.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({
        title: language === 'bn' ? 'কপি করা সম্ভব হয়নি' : 'Clipboard copy unavailable',
        type: 'warning',
      });
    }
  };

  const handleServerValidatedCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !session) return;

    const student =
      eligibleStudents.find((s) => s.id === selectedStudentId) ||
      data.students.find((s) => s.id === selectedStudentId);
    if (!student) {
      setVerificationResult({
        status: 'error',
        title: language === 'bn' ? 'শিক্ষার্থী নির্বাচন করুন' : 'Select a student',
        detail:
          language === 'bn'
            ? 'চেক-ইন যাচাই করতে একজন সক্রিয় শিক্ষার্থী নির্বাচন করুন।'
            : 'Please select an active student to validate QR check-in.',
      });
      return;
    }

    const tokenToVerify = scannedTokenInput.trim() || session.token;
    const existingCloudRec = attendanceMap.get(`student_${student.id}`);
    const alreadyRecordedInCloud =
      existingCloudRec?.status === 'Present' || existingCloudRec?.status === 'Late';

    setVerifying(true);
    setVerificationResult(null);

    try {
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch('/api/attendance/qr-checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          token: tokenToVerify,
          schoolId,
          studentId: student.id,
          studentCode: student.studentCode,
          studentName: language === 'bn' ? student.nameBn : student.nameEn,
          className: student.className,
          alreadyRecordedInCloud,
        }),
      });

      const body = (await resp.json()) as {
        verified?: boolean;
        duplicate?: boolean;
        receipt?: QrReceipt;
        error?: string;
      };

      if (resp.status === 409 && body.duplicate) {
        const timeStr = body.receipt?.checkedInAt
          ? new Date(body.receipt.checkedInAt).toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-US', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : '';
        setVerificationResult({
          status: 'duplicate',
          title:
            language === 'bn'
              ? `ডুপ্লিকেট চেক-ইন প্রতিরোধ করা হয়েছে — ${student.nameBn}`
              : `Duplicate Check-In Blocked — ${student.nameEn}`,
          detail:
            language === 'bn'
              ? `এই শিক্ষার্থীর আজকের (${formatBDDate(selectedDate, 'bn')}) উপস্থিতি ইতিমধ্যে যাচাইকৃত হয়েছে${timeStr ? ` (${timeStr})` : ''}।`
              : `Server rejected duplicate check-in: ${student.nameEn} is already marked present for ${formatBDDate(selectedDate, 'en')}${timeStr ? ` at ${timeStr}` : ''}.`,
          receiptId: body.receipt?.receiptId,
        });
        pushToast({
          title:
            language === 'bn'
              ? `ডুপ্লিকেট চেক-ইন বাতিল (${student.studentCode})`
              : `Duplicate check-in prevented (${student.studentCode})`,
          type: 'warning',
        });
        return;
      }

      if (!resp.ok || !body.verified || !body.receipt) {
        setVerificationResult({
          status: 'error',
          title: language === 'bn' ? 'সার্ভার যাচাইকরণ ব্যর্থ' : 'Server Validation Failed',
          detail: body.error || 'Invalid or expired QR token.',
        });
        return;
      }

      // Server validated & atomically reserved unique check-in -> persist to Cloud Firestore
      const docId = `att_${selectedDate}_${student.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
      const remarks = `Server-verified QR (${body.receipt.receiptId})`;
      if (existingCloudRec) {
        await updateRecord('attendance', existingCloudRec.id, {
          status: 'Present',
          method: 'QR',
          remarks,
        });
      } else {
        await createRecord(
          'attendance',
          {
            date: selectedDate,
            targetType: 'student',
            targetId: student.id,
            targetCode: student.studentCode,
            targetName: student.nameBn,
            className: student.className,
            section: student.section,
            status: 'Present',
            method: 'QR',
            remarks,
          },
          docId
        );
      }

      await logAudit(
        'QR_CHECKIN_VERIFIED',
        'Attendance',
        `Verified daily QR check-in for ${student.nameEn} (${student.studentCode}) — ${body.receipt.receiptId}`
      );

      setServerReceipts((prev) => [body.receipt!, ...prev.filter((r) => r.studentId !== student.id)]);
      setVerificationResult({
        status: 'success',
        title:
          language === 'bn'
            ? `উপস্থিতি যাচাইকৃত — ${student.nameBn}`
            : `Check-In Verified — ${student.nameEn}`,
        detail:
          language === 'bn'
            ? `সার্ভার-যাচাইকৃত দৈনিক QR উপস্থিতি ক্লাউড ডাটাবেসে সংরক্ষিত হয়েছে।`
            : `Cryptographic daily QR validated on server and synced to Cloud Firestore.`,
        receiptId: body.receipt.receiptId,
      });
      pushToast({
        title:
          language === 'bn'
            ? `QR চেক-ইন সম্পন্ন: ${student.nameBn}`
            : `QR Check-In Verified: ${student.nameEn}`,
        message: body.receipt.receiptId,
        type: 'success',
      });
    } catch (err) {
      setVerificationResult({
        status: 'error',
        title: language === 'bn' ? 'চেক-ইন ত্রুটি' : 'Check-In Error',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setVerifying(false);
    }
  };

  // Combine today's QR attendance from Firestore and live server receipts
  const todayQrRecords = data.attendance.filter(
    (a) => a.date === selectedDate && a.targetType === 'student' && a.method === 'QR'
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-attendance-modal-title"
    >
      <div className="print-surface glass-elevated w-full max-w-4xl rounded-3xl overflow-hidden my-6">
        {/* Modal Header */}
        <div className="no-print px-6 py-4 border-b border-white/60 dark:border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="qr-attendance-modal-title"
                className="font-display text-lg font-bold text-slate-950 dark:text-white truncate"
              >
                {language === 'bn' ? 'দৈনিক QR উপস্থিতি সেশন' : 'Daily QR Attendance'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {formatBDDate(selectedDate, language)} ·{' '}
                {language === 'bn'
                  ? 'সার্ভার-স্বাক্ষরিত টোকেন ও ডুপ্লিকেট চেক-ইন প্রতিরোধ সক্রিয়'
                  : 'Server-signed daily token · Duplicate check-in prevention active'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR Attendance modal"
            className="p-2 rounded-xl glass-control text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Unique Daily QR Code */}
          <div className="lg:col-span-5 flex flex-col items-center text-center">
            <div className="no-print w-full flex items-center justify-between gap-2 mb-4">
              <select
                value={sessionClass}
                onChange={(e) => setSessionClass(e.target.value)}
                disabled={!canManageSession || loadingSession}
                className="flex-1 rounded-xl glass-control px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                <option value="All" className="bg-white dark:bg-slate-900">
                  {language === 'bn' ? 'সকল শ্রেণি (All Classes)' : 'All Classes'}
                </option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c} className="bg-white dark:bg-slate-900">
                    {language === 'bn' ? CLASS_BN[c] : c}
                  </option>
                ))}
              </select>
              {canManageSession && (
                <button
                  type="button"
                  disabled={loadingSession}
                  onClick={() => void fetchQrSession(true)}
                  title={language === 'bn' ? 'নতুন QR তৈরি করুন' : 'Rotate daily QR code'}
                  className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSession ? 'animate-spin' : ''}`} />
                  {language === 'bn' ? 'রোটেশন' : 'Rotate'}
                </button>
              )}
            </div>

            {/* Scannable QR Frame */}
            <div className="w-full rounded-2xl bg-white p-5 border border-slate-200 shadow-sm flex flex-col items-center">
              {loadingSession && !session ? (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500">
                  {language === 'bn' ? 'QR কোড তৈরি হচ্ছে...' : 'Generating signed QR...'}
                </div>
              ) : sessionError ? (
                <div className="w-48 h-48 flex flex-col items-center justify-center gap-2 text-rose-600 text-xs px-2">
                  <AlertTriangle className="w-6 h-6" />
                  <span>{sessionError}</span>
                </div>
              ) : session ? (
                <>
                  <QRCodeSVG
                    value={session.token}
                    size={200}
                    level="M"
                    includeMargin={false}
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                  />
                  <div className="mt-4 pt-3 border-t border-slate-100 w-full">
                    <p className="text-[11px] font-medium text-slate-500">
                      {language === 'bn' ? 'দৈনিক যাচাই কোড' : 'Daily Session Code'}
                    </p>
                    <p className="font-mono text-lg font-bold tracking-widest text-slate-900 tabular-nums mt-0.5">
                      {session.shortCode}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 flex items-center justify-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatBDDate(session.date, language)} ·{' '}
                      {session.className === 'All'
                        ? language === 'bn'
                          ? 'সকল শ্রেণি'
                          : 'All Classes'
                        : language === 'bn'
                        ? CLASS_BN[session.className] || session.className
                        : session.className}
                    </p>
                  </div>
                </>
              ) : null}
            </div>

            {/* Utility Actions */}
            <div className="no-print mt-4 w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!session}
                onClick={() => void handleCopyToken()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied
                  ? language === 'bn'
                    ? 'কপি হয়েছে'
                    : 'Copied'
                  : language === 'bn'
                  ? 'টোকেন কপি'
                  : 'Copy Token'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {language === 'bn' ? 'QR প্রিন্ট' : 'Print Poster'}
              </button>
            </div>
          </div>

          {/* Right Column: Server-Validated Student Check-In & Today's Verified Log */}
          <div className="no-print lg:col-span-7 flex flex-col gap-4">
            <form
              onSubmit={handleServerValidatedCheckIn}
              className="rounded-2xl glass-panel p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanLine className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {language === 'bn'
                      ? 'শিক্ষার্থী QR স্ক্যান ও সার্ভার যাচাইকরণ'
                      : 'Student Scan & Server Validation'}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  HMAC-SHA256
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {language === 'bn' ? 'শিক্ষার্থী নির্বাচন করুন' : 'Select Student Checking In'}
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-xl glass-control px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                >
                  {eligibleStudents.map((st) => {
                    const already = attendanceMap.get(`student_${st.id}`);
                    return (
                      <option key={st.id} value={st.id} className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? st.nameBn : st.nameEn} ({st.studentCode} · {st.className})
                        {already ? ` — ${already.status}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {language === 'bn'
                    ? 'স্ক্যানকৃত দৈনিক QR টোকেন (অটো-ফিলড / স্ক্যানার ইনপুট)'
                    : 'Scanned Daily QR Token (Auto-filled or Scanner Input)'}
                </label>
                <input
                  type="text"
                  value={scannedTokenInput}
                  onChange={(e) => setScannedTokenInput(e.target.value)}
                  placeholder="SS360QR:..."
                  className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={verifying || !session || eligibleStudents.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-55 text-white px-4 py-2.5 text-xs font-semibold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {verifying
                  ? language === 'bn'
                    ? 'সার্ভারে যাচাই হচ্ছে...'
                    : 'Validating on Server...'
                  : language === 'bn'
                  ? 'QR যাচাই করে উপস্থিতি নিশ্চিত করুন'
                  : 'Validate QR & Record Check-In'}
              </button>

              {verificationResult && (
                <div
                  role="status"
                  className={`rounded-xl p-3.5 text-xs border flex items-start gap-2.5 ${
                    verificationResult.status === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                      : verificationResult.status === 'duplicate'
                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-950 dark:text-amber-200'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {verificationResult.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : verificationResult.status === 'duplicate' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">{verificationResult.title}</p>
                    <p className="mt-0.5 opacity-90 leading-relaxed">{verificationResult.detail}</p>
                    {verificationResult.receiptId && (
                      <p className="mt-1 font-mono text-[11px] opacity-80">
                        Receipt: {verificationResult.receiptId}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Today's Verified QR Check-Ins */}
            <div className="rounded-2xl glass-panel p-4 flex-1">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {language === 'bn' ? 'আজকের যাচাইকৃত QR চেক-ইন তালিকা' : "Today's Verified QR Check-Ins"}
                </h4>
                <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-400 font-semibold">
                  {todayQrRecords.length} {language === 'bn' ? 'জন' : 'verified'}
                </span>
              </div>
              {todayQrRecords.length === 0 && serverReceipts.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  {language === 'bn'
                    ? 'আজ এখনো কোনো QR চেক-ইন রেকর্ড হয়নি।'
                    : 'No QR check-ins recorded yet for this date.'}
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/10">
                  {todayQrRecords.map((rec) => {
                    const matchedReceipt = serverReceipts.find((r) => r.studentId === rec.targetId);
                    return (
                      <div key={rec.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {rec.targetName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {rec.targetCode} · {rec.className}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {rec.status}
                          </span>
                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {matchedReceipt?.receiptId || 'Cloud Synced'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
