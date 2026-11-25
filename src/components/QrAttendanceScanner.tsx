import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  FlipHorizontal2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, formatBDDate } from '../lib/utils';
import { AttendanceRecord, Student } from '../types';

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

interface DecodedTokenPreview {
  date: string;
  className: string;
  sessionId: string;
}

interface ScanFeedback {
  status: 'success' | 'duplicate' | 'error';
  title: string;
  detail: string;
  receiptId?: string;
  studentName?: string;
  scannedAt: string;
}

interface QrAttendanceScannerProps {
  selectedDate: string;
  selectedClass: string;
  attendanceMap: Map<string, AttendanceRecord>;
  onOpenDailyQrModal: () => void;
}

function parseDailyQrPreview(rawToken: string): DecodedTokenPreview | null {
  if (!rawToken.startsWith('SS360QR:')) return null;
  const body = rawToken.slice('SS360QR:'.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  try {
    const b64 = body.slice(0, dotIdx).replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(padded);
    const parsed = JSON.parse(json) as { date?: string; className?: string; sid?: string };
    if (!parsed.date) return null;
    return {
      date: parsed.date,
      className: parsed.className || 'All',
      sessionId: parsed.sid || '',
    };
  } catch {
    return null;
  }
}

function playFeedbackTone(kind: 'success' | 'duplicate' | 'error'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleTone = (freq: number, startOffset: number, duration: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'error' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'success') {
      scheduleTone(660, 0, 0.11, 0.14);
      scheduleTone(988, 0.1, 0.18, 0.16);
    } else if (kind === 'duplicate') {
      scheduleTone(520, 0, 0.1, 0.12);
      scheduleTone(520, 0.13, 0.1, 0.12);
    } else {
      scheduleTone(280, 0, 0.22, 0.14);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio context restrictions if blocked by browser autoplay policy
  }
}

export const QrAttendanceScanner: React.FC<QrAttendanceScannerProps> = ({
  selectedDate,
  selectedClass,
  attendanceMap,
  onOpenDailyQrModal,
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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const lastScanKeyRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const processingRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoAdvanceStudent, setAutoAdvanceStudent] = useState(true);
  const [gateMode, setGateMode] = useState<'checkin' | 'checkout'>('checkin');
  const [lateCutoff, setLateCutoff] = useState<string>(() => {
    try {
      return localStorage.getItem('ss360_late_cutoff') || '08:15';
    } catch {
      return '08:15';
    }
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [verifying, setVerifying] = useState(false);
  const [decodedPreview, setDecodedPreview] = useState<DecodedTokenPreview | null>(null);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [flashVisible, setFlashVisible] = useState(false);
  const [recentScans, setRecentScans] = useState<ScanFeedback[]>([]);

  const handleCutoffChange = (val: string) => {
    setLateCutoff(val);
    try {
      localStorage.setItem('ss360_late_cutoff', val);
    } catch {
      // ignore
    }
  };

  const isAfterCutoff = useCallback((): boolean => {
    const [hStr, mStr] = lateCutoff.split(':');
    const cutoffMinutes = (Number(hStr) || 8) * 60 + (Number(mStr) || 15);
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    return currentMinutes > cutoffMinutes;
  }, [lateCutoff]);

  const formatShortTime = () =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const canMark = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(
    effectiveRole
  );

  const eligibleStudents = useMemo<Student[]>(
    () =>
      data.students.filter(
        (s) => s.status === 'Active' && (selectedClass === 'All' || s.className === selectedClass)
      ),
    [data.students, selectedClass]
  );

  useEffect(() => {
    if (eligibleStudents.length > 0 && !eligibleStudents.some((s) => s.id === selectedStudentId)) {
      const firstUnmarked = eligibleStudents.find((s) => !attendanceMap.get(`student_${s.id}`));
      setSelectedStudentId((firstUnmarked || eligibleStudents[0]).id);
    }
  }, [eligibleStudents, selectedStudentId, attendanceMap]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setStartingCamera(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const triggerFeedback = useCallback(
    (item: ScanFeedback) => {
      setFeedback(item);
      setRecentScans((prev) => [item, ...prev].slice(0, 6));
      setFlashVisible(true);
      if (soundEnabled) {
        playFeedbackTone(item.status);
      }
      window.setTimeout(() => {
        setFlashVisible(false);
      }, 1500);
    },
    [soundEnabled]
  );

  const advanceToNextUnmarked = useCallback(
    (checkedInStudentId: string) => {
      if (!autoAdvanceStudent) return;
      const next = eligibleStudents.find((s) => {
        if (s.id === checkedInStudentId) return false;
        const rec = attendanceMap.get(`student_${s.id}`);
        return !rec || (rec.status !== 'Present' && rec.status !== 'Late');
      });
      if (next) {
        setSelectedStudentId(next.id);
      }
    },
    [autoAdvanceStudent, eligibleStudents, attendanceMap]
  );

  const handleDecodedPayload = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || processingRef.current) return;

      const dedupScanKey = `${trimmed}::${selectedStudentId}::${gateMode}`;
      const now = Date.now();
      if (
        lastScanKeyRef.current.key === dedupScanKey &&
        now - lastScanKeyRef.current.ts < 2800
      ) {
        return;
      }

      lastScanKeyRef.current = { key: dedupScanKey, ts: now };
      processingRef.current = true;
      setVerifying(true);

      const scannedTimeLabel = new Date().toLocaleTimeString(
        language === 'bn' ? 'bn-BD' : 'en-US',
        { hour: '2-digit', minute: '2-digit', second: '2-digit' }
      );

      try {
        // Case 1: Signed Daily Attendance QR Token (SS360QR:...)
        if (trimmed.startsWith('SS360QR:')) {
          const preview = parseDailyQrPreview(trimmed);
          setDecodedPreview(preview);

          if (!firebaseUser) {
            triggerFeedback({
              status: 'error',
              title: language === 'bn' ? 'সাইন-ইন প্রয়োজন' : 'Sign-In Required',
              detail:
                language === 'bn'
                  ? 'QR যাচাই করতে অনুগ্রহ করে লগইন করুন।'
                  : 'Please sign in to validate attendance QR codes.',
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          const student =
            eligibleStudents.find((s) => s.id === selectedStudentId) ||
            data.students.find((s) => s.id === selectedStudentId);

          if (!student) {
            triggerFeedback({
              status: 'error',
              title: language === 'bn' ? 'শিক্ষার্থী নির্বাচন করুন' : 'No Student Selected',
              detail:
                language === 'bn'
                  ? 'স্ক্যান করার আগে একজন সক্রিয় শিক্ষার্থী নির্বাচন করুন।'
                  : 'Select an active student before scanning the daily QR code.',
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          const targetDate = preview?.date || selectedDate;
          const existingCloudRec = data.attendance.find(
            (a) => a.date === targetDate && a.targetType === 'student' && a.targetId === student.id
          );
          const alreadyRecordedInCloud =
            existingCloudRec?.status === 'Present' || existingCloudRec?.status === 'Late';

          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch('/api/attendance/qr-checkin', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              token: trimmed,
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
              ? new Date(body.receipt.checkedInAt).toLocaleTimeString(
                  language === 'bn' ? 'bn-BD' : 'en-US',
                  { hour: '2-digit', minute: '2-digit' }
                )
              : '';
            triggerFeedback({
              status: 'duplicate',
              title:
                language === 'bn'
                  ? `ইতিমধ্যে চেক-ইন সম্পন্ন — ${student.nameBn}`
                  : `Already Checked In — ${student.nameEn}`,
              detail:
                language === 'bn'
                  ? `${formatBDDate(targetDate, 'bn')} তারিখের উপস্থিতি আগেই যাচাই হয়েছে${timeStr ? ` (${timeStr})` : ''}।`
                  : `Duplicate check-in blocked for ${formatBDDate(targetDate, 'en')}${timeStr ? ` (recorded at ${timeStr})` : ''}.`,
              receiptId: body.receipt?.receiptId,
              studentName: language === 'bn' ? student.nameBn : student.nameEn,
              scannedAt: scannedTimeLabel,
            });
            pushToast({
              title:
                language === 'bn'
                  ? `ডুপ্লিকেট স্ক্যান প্রতিরোধ (${student.studentCode})`
                  : `Duplicate scan blocked (${student.studentCode})`,
              type: 'warning',
            });
            return;
          }

          if (!resp.ok || !body.verified || !body.receipt) {
            triggerFeedback({
              status: 'error',
              title:
                language === 'bn' ? 'QR যাচাই ব্যর্থ হয়েছে' : 'QR Validation Failed',
              detail: body.error || 'Invalid, rotated, or expired daily attendance QR code.',
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          // Persist server-verified check-in to Cloud Firestore
          const verifiedDate = body.receipt.date || targetDate;
          const docId = `att_${verifiedDate}_${student.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
          const remarks = `Camera-scanned QR (${body.receipt.receiptId})`;
          const nowTime = formatShortTime();
          const computedStatus: AttendanceRecord['status'] = isAfterCutoff() ? 'Late' : 'Present';

          if (existingCloudRec) {
            await updateRecord('attendance', existingCloudRec.id, {
              status: computedStatus,
              method: 'QR',
              checkInTime: existingCloudRec.checkInTime || nowTime,
              remarks,
            });
          } else {
            await createRecord(
              'attendance',
              {
                date: verifiedDate,
                targetType: 'student',
                targetId: student.id,
                targetCode: student.studentCode,
                targetName: student.nameBn,
                className: student.className,
                section: student.section,
                status: computedStatus,
                method: 'QR',
                checkInTime: nowTime,
                remarks,
              },
              docId
            );
          }

          await logAudit(
            'QR_CAMERA_SCAN_VERIFIED',
            'Attendance',
            `Camera QR check-in verified for ${student.nameEn} (${student.studentCode}) — ${body.receipt.receiptId}`
          );

          triggerFeedback({
            status: 'success',
            title:
              language === 'bn'
                ? `উপস্থিতি নিশ্চিত — ${student.nameBn}`
                : `Check-In Verified — ${student.nameEn}`,
            detail:
              language === 'bn'
                ? `${formatBDDate(verifiedDate, 'bn')} · ${CLASS_BN[student.className] || student.className} · ক্লাউডে সংরক্ষিত`
                : `${formatBDDate(verifiedDate, 'en')} · ${student.className} · Synced to Cloud Firestore`,
            receiptId: body.receipt.receiptId,
            studentName: language === 'bn' ? student.nameBn : student.nameEn,
            scannedAt: scannedTimeLabel,
          });
          pushToast({
            title:
              language === 'bn'
                ? `QR স্ক্যান সফল: ${student.nameBn}`
                : `QR Scan Verified: ${student.nameEn}`,
            message: body.receipt.receiptId,
            type: 'success',
          });
          advanceToNextUnmarked(student.id);
          return;
        }

        // Case 2: Direct Student ID Card QR Code (matches studentCode)
        const matchedStudent = data.students.find(
          (s) => s.studentCode.toLowerCase() === trimmed.toLowerCase()
        );
        if (matchedStudent) {
          setDecodedPreview(null);
          if (!canMark) {
            triggerFeedback({
              status: 'error',
              title: language === 'bn' ? 'অনুমতি নেই' : 'Permission Required',
              detail:
                language === 'bn'
                  ? 'আইডি কার্ড স্ক্যান করে হাজিরা নিতে শিক্ষক বা অ্যাডমিন অনুমতি প্রয়োজন।'
                  : 'Staff permission is required to record direct Student ID scans.',
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          const nowTime = formatShortTime();
          const existingRec = data.attendance.find(
            (a) =>
              a.date === selectedDate &&
              a.targetType === 'student' &&
              a.targetId === matchedStudent.id
          );

          if (gateMode === 'checkout') {
            if (!existingRec) {
              triggerFeedback({
                status: 'error',
                title: language === 'bn' ? 'চেক-ইন পাওয়া যায়নি' : 'No Check-In Record Found',
                detail:
                  language === 'bn'
                    ? `${matchedStudent.nameBn} আজ চেক-ইন করেনি। প্রথমে প্রবেশ (Check-In) স্ক্যান করুন।`
                    : `${matchedStudent.nameEn} has not checked in today yet.`,
                studentName: language === 'bn' ? matchedStudent.nameBn : matchedStudent.nameEn,
                scannedAt: scannedTimeLabel,
              });
              return;
            }
            if (existingRec.checkOutTime) {
              triggerFeedback({
                status: 'duplicate',
                title:
                  language === 'bn'
                    ? `ইতিমধ্যে প্রস্থান রেকর্ড হয়েছে — ${matchedStudent.nameBn}`
                    : `Already Checked Out — ${matchedStudent.nameEn}`,
                detail: `OUT: ${existingRec.checkOutTime}`,
                studentName: language === 'bn' ? matchedStudent.nameBn : matchedStudent.nameEn,
                scannedAt: scannedTimeLabel,
              });
              return;
            }
            await updateRecord('attendance', existingRec.id, {
              checkOutTime: nowTime,
              remarks: `QR Gate Check-Out (${nowTime})`,
            });
            triggerFeedback({
              status: 'success',
              title:
                language === 'bn'
                  ? `প্রস্থান (Check-Out) সম্পন্ন — ${matchedStudent.nameBn}`
                  : `Gate Check-Out — ${matchedStudent.nameEn}`,
              detail: `${matchedStudent.studentCode} · IN: ${existingRec.checkInTime || '—'} · OUT: ${nowTime}`,
              studentName: language === 'bn' ? matchedStudent.nameBn : matchedStudent.nameEn,
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          if (existingRec && (existingRec.status === 'Present' || existingRec.status === 'Late')) {
            triggerFeedback({
              status: 'duplicate',
              title:
                language === 'bn'
                  ? `ইতিমধ্যে উপস্থিত — ${matchedStudent.nameBn}`
                  : `Already Present — ${matchedStudent.nameEn}`,
              detail:
                language === 'bn'
                  ? `${matchedStudent.studentCode} আজকের হাজিরায় ইতিমধ্যে যুক্ত আছে (${existingRec.checkInTime || existingRec.status})।`
                  : `${matchedStudent.studentCode} is already marked ${existingRec.status} today (${existingRec.checkInTime || 'recorded'}).`,
              studentName: language === 'bn' ? matchedStudent.nameBn : matchedStudent.nameEn,
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          const computedStatus: AttendanceRecord['status'] = isAfterCutoff() ? 'Late' : 'Present';
          const docId = `att_${selectedDate}_${matchedStudent.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
          if (existingRec) {
            await updateRecord('attendance', existingRec.id, {
              status: computedStatus,
              method: 'QR',
              checkInTime: nowTime,
              remarks:
                computedStatus === 'Late'
                  ? `QR Gate Late Check-In (${nowTime})`
                  : `QR Student ID Check-In (${nowTime})`,
            });
          } else {
            await createRecord(
              'attendance',
              {
                date: selectedDate,
                targetType: 'student',
                targetId: matchedStudent.id,
                targetCode: matchedStudent.studentCode,
                targetName: matchedStudent.nameBn,
                className: matchedStudent.className,
                section: matchedStudent.section,
                status: computedStatus,
                method: 'QR',
                checkInTime: nowTime,
                remarks:
                  computedStatus === 'Late'
                    ? `QR Gate Late Check-In (${nowTime})`
                    : `QR Student ID Check-In (${nowTime})`,
              },
              docId
            );
          }

          triggerFeedback({
            status: 'success',
            title:
              language === 'bn'
                ? `${computedStatus === 'Late' ? 'বিলম্বে প্রবেশ' : 'আইডি কার্ড স্ক্যান সফল'} — ${matchedStudent.nameBn}`
                : `${computedStatus === 'Late' ? 'Late Check-In' : 'ID Card Scanned'} — ${matchedStudent.nameEn}`,
            detail: `${matchedStudent.studentCode} · ${matchedStudent.className} · IN: ${nowTime}`,
            studentName: language === 'bn' ? matchedStudent.nameBn : matchedStudent.nameEn,
            scannedAt: scannedTimeLabel,
          });
          pushToast({
            title:
              language === 'bn'
                ? `উপস্থিতি রেকর্ড হয়েছে (${computedStatus === 'Late' ? 'বিলম্ব' : 'উপস্থিত'}): ${matchedStudent.nameBn}`
                : `${computedStatus} Recorded: ${matchedStudent.nameEn}`,
            message: `IN: ${nowTime}`,
            type: computedStatus === 'Late' ? 'warning' : 'success',
          });
          return;
        }

        // Case 3: Direct Staff/Teacher ID Card QR Code (matches employeeCode)
        const matchedStaff = data.staff.find(
          (emp) => emp.employeeCode.toLowerCase() === trimmed.toLowerCase()
        );
        if (matchedStaff) {
          setDecodedPreview(null);
          if (!canMark) {
            triggerFeedback({
              status: 'error',
              title: language === 'bn' ? 'অনুমতি নেই' : 'Permission Required',
              detail: language === 'bn' ? 'স্টাফ হাজিরার জন্য অনুমতি প্রয়োজন।' : 'Staff permission required.',
              scannedAt: scannedTimeLabel,
            });
            return;
          }
          const nowTime = formatShortTime();
          const existingStaffRec = data.attendance.find(
            (a) =>
              a.date === selectedDate &&
              a.targetType === 'staff' &&
              a.targetId === matchedStaff.id
          );

          if (gateMode === 'checkout') {
            if (!existingStaffRec) {
              triggerFeedback({
                status: 'error',
                title: language === 'bn' ? 'চেক-ইন পাওয়া যায়নি' : 'No Staff Check-In Found',
                detail: `${matchedStaff.employeeCode} · ${matchedStaff.nameEn}`,
                scannedAt: scannedTimeLabel,
              });
              return;
            }
            await updateRecord('attendance', existingStaffRec.id, {
              checkOutTime: nowTime,
              remarks: `Staff QR Check-Out (${nowTime})`,
            });
            triggerFeedback({
              status: 'success',
              title:
                language === 'bn'
                  ? `শিক্ষক/কর্মী প্রস্থান — ${matchedStaff.nameBn}`
                  : `Staff Check-Out — ${matchedStaff.nameEn}`,
              detail: `${matchedStaff.employeeCode} · OUT: ${nowTime}`,
              studentName: language === 'bn' ? matchedStaff.nameBn : matchedStaff.nameEn,
              scannedAt: scannedTimeLabel,
            });
            return;
          }

          const computedStatus: AttendanceRecord['status'] = isAfterCutoff() ? 'Late' : 'Present';
          const docId = `att_${selectedDate}_${matchedStaff.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
          if (existingStaffRec) {
            await updateRecord('attendance', existingStaffRec.id, {
              status: computedStatus,
              method: 'QR',
              checkInTime: existingStaffRec.checkInTime || nowTime,
              remarks: `Staff QR Check-In (${nowTime})`,
            });
          } else {
            await createRecord(
              'attendance',
              {
                date: selectedDate,
                targetType: 'staff',
                targetId: matchedStaff.id,
                targetCode: matchedStaff.employeeCode,
                targetName: matchedStaff.nameBn,
                className: matchedStaff.department,
                section: 'Staff',
                status: computedStatus,
                method: 'QR',
                checkInTime: nowTime,
                remarks: `Staff QR Check-In (${nowTime})`,
              },
              docId
            );
          }

          triggerFeedback({
            status: 'success',
            title:
              language === 'bn'
                ? `শিক্ষক/কর্মী চেক-ইন — ${matchedStaff.nameBn}`
                : `Staff ID Scanned — ${matchedStaff.nameEn}`,
            detail: `${matchedStaff.employeeCode} · ${matchedStaff.designation} · IN: ${nowTime}`,
            studentName: language === 'bn' ? matchedStaff.nameBn : matchedStaff.nameEn,
            scannedAt: scannedTimeLabel,
          });
          return;
        }

        // Case 4: Digital Early-Leave Gate Pass QR Verification (PASS:...)
        if (trimmed.startsWith('PASS:')) {
          const code = trimmed.slice('PASS:'.length).trim();
          const pass = data.gatePasses.find((p) => p.passCode === code);
          if (pass) {
            if (canMark && pass.status === 'Approved') {
              await updateRecord('gate_passes', pass.id, { status: 'Exited' });
            }
            triggerFeedback({
              status: 'success',
              title:
                language === 'bn'
                  ? `গেট পাস যাচাই সফল — ${pass.studentName}`
                  : `Gate Pass Verified — ${pass.studentName}`,
              detail: `${pass.passCode} · ${language === 'bn' ? 'অভিভাবক:' : 'Guardian:'} ${pass.guardianName} (${pass.relation})`,
              receiptId: pass.passCode,
              scannedAt: scannedTimeLabel,
            });
            return;
          }
        }

        // Case 5: Visitor Entry Pass QR Verification (VIS:...)
        if (trimmed.startsWith('VIS:')) {
          const code = trimmed.slice('VIS:'.length).trim();
          const vis = data.visitors.find((v) => v.passCode === code);
          if (vis) {
            if (canMark && vis.status === 'Inside' && gateMode === 'checkout') {
              await updateRecord('visitors', vis.id, {
                status: 'Checked Out',
                checkOutTime: formatShortTime(),
              });
            }
            triggerFeedback({
              status: 'success',
              title:
                language === 'bn'
                  ? `ভিজিটর পাস যাচাই — ${vis.visitorName}`
                  : `Visitor Pass Verified — ${vis.visitorName}`,
              detail: `${vis.passCode} · ${vis.purpose} · ${vis.personToMeet}`,
              receiptId: vis.passCode,
              scannedAt: scannedTimeLabel,
            });
            return;
          }
        }

        // Unrecognized QR content
        setDecodedPreview(null);
        triggerFeedback({
          status: 'error',
          title:
            language === 'bn' ? 'অচেনা QR কোড' : 'Unrecognized QR Code',
          detail:
            language === 'bn'
              ? 'শিক্ষার্থী/শিক্ষক আইডি কার্ড, দৈনিক QR অথবা ভিজিটর/গেট পাস QR স্ক্যান করুন।'
              : 'Please scan a Student/Staff ID QR, Daily QR, Visitor Pass, or Gate Pass QR.',
          scannedAt: scannedTimeLabel,
        });
      } catch (err) {
        triggerFeedback({
          status: 'error',
          title: language === 'bn' ? 'যাচাইকরণ ত্রুটি' : 'Verification Error',
          detail: err instanceof Error ? err.message : String(err),
          scannedAt: scannedTimeLabel,
        });
      } finally {
        processingRef.current = false;
        setVerifying(false);
      }
    },
    [
      selectedStudentId,
      gateMode,
      language,
      firebaseUser,
      eligibleStudents,
      data.students,
      data.staff,
      data.attendance,
      data.gatePasses,
      data.visitors,
      selectedDate,
      schoolId,
      canMark,
      isAfterCutoff,
      createRecord,
      updateRecord,
      logAudit,
      pushToast,
      triggerFeedback,
      advanceToNextUnmarked,
    ]
  );

  // Keep latest decode callback in a ref so the RAF loop never goes stale
  const handleDecodedRef = useRef(handleDecodedPayload);
  useEffect(() => {
    handleDecodedRef.current = handleDecodedPayload;
  }, [handleDecodedPayload]);

  const scanFrame = useCallback((timestamp: number) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !streamRef.current) {
      return;
    }

    if (
      timestamp - lastFrameTimeRef.current >= 120 &&
      video.readyState === video.HAVE_ENOUGH_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      !processingRef.current
    ) {
      lastFrameTimeRef.current = timestamp;
      const targetWidth = Math.min(video.videoWidth, 640);
      const scale = targetWidth / video.videoWidth;
      const targetHeight = Math.round(video.videoHeight * scale);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (code && code.data) {
          void handleDecodedRef.current(code.data);
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError('');
      setStartingCamera(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStartingCamera(false);
        setCameraError(
          language === 'bn'
            ? 'এই ব্রাউজারে ক্যামেরা অ্যাক্সেস সমর্থিত নয়। নিচের "QR ছবি আপলোড" ব্যবহার করুন।'
            : 'Camera access is not supported in this browser. Use "Upload QR Image" instead.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any default available video device
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setStartingCamera(false);
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        stopCamera();
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            language === 'bn'
              ? 'ক্যামেরা অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে ক্যামেরা অনুমোদন দিন অথবা QR ছবি আপলোড করুন।'
              : 'Camera permission was denied. Allow camera access in your browser or use "Upload QR Image".'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            language === 'bn'
              ? 'কোনো ক্যামেরা ডিভাইস পাওয়া যায়নি। QR স্ক্রিনশট বা ছবি আপলোড করেও যাচাই করতে পারবেন।'
              : 'No camera detected on this device. You can still scan using "Upload QR Image".'
          );
        } else {
          setCameraError(
            language === 'bn'
              ? 'ক্যামেরা চালু করা যায়নি। অন্য অ্যাপ ক্যামেরা ব্যবহার করছে কিনা পরীক্ষা করুন।'
              : `Unable to start camera (${err instanceof Error ? err.message : 'device busy'}).`
          );
        }
      }
    },
    [facingMode, language, scanFrame, stopCamera]
  );

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      void startCamera(nextFacing);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (code && code.data) {
          void handleDecodedPayload(code.data);
        } else {
          triggerFeedback({
            status: 'error',
            title: language === 'bn' ? 'ছবিতে QR পাওয়া যায়নি' : 'No QR Code Found in Image',
            detail:
              language === 'bn'
                ? 'স্পষ্ট ও সম্পূর্ণ QR কোডের ছবি নির্বাচন করে আবার চেষ্টা করুন।'
                : 'Could not detect a QR code in the selected image. Try a clearer crop.',
            scannedAt: new Date().toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-US', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          });
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200/70 dark:border-slate-800">
        <div>
          <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'লাইভ ক্যামেরা QR ও গেট পাস স্ক্যানার' : 'Live Camera QR & Gate Pass Scanner'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {language === 'bn'
              ? 'শিক্ষার্থী/শিক্ষক আইডি কার্ড, দৈনিক QR, ভিজিটর ও গেট পাস স্ক্যান করুন · ইন/আউট টাইম ও বিলম্ব শনাক্তকরণ'
              : 'Scan Student/Staff ID cards, Daily QR, Visitor & Gate Passes · Auto In/Out time & late cutoff detection'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setGateMode('checkin')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                gateMode === 'checkin'
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {language === 'bn' ? 'প্রবেশ (In)' : 'Check-In'}
            </button>
            <button
              type="button"
              onClick={() => setGateMode('checkout')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                gateMode === 'checkout'
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {language === 'bn' ? 'প্রস্থান (Out)' : 'Check-Out'}
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 rounded-lg glass-control px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200">
            <span className="font-semibold text-[11px]">{language === 'bn' ? 'বিলম্ব:' : 'Late:'}</span>
            <input
              type="time"
              value={lateCutoff}
              onChange={(e) => handleCutoffChange(e.target.value)}
              className="bg-transparent font-mono text-xs focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? 'Mute scan sound' : 'Unmute scan sound'}
            className="inline-flex items-center gap-1.5 rounded-lg glass-control px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundEnabled
              ? language === 'bn'
                ? 'সাউন্ড চালু'
                : 'Sound On'
              : language === 'bn'
              ? 'মিউট'
              : 'Muted'}
          </button>
          <button
            type="button"
            onClick={onOpenDailyQrModal}
            className="inline-flex items-center gap-1.5 rounded-lg glass-control px-3 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            <QrCode className="w-3.5 h-3.5" />
            {language === 'bn' ? 'দৈনিক QR দেখুন' : 'Show Daily QR'}
          </button>
        </div>
      </div>

      {/* Main Split: Camera Viewfinder + Student Controls & Live Feedback */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Video Viewfinder */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Camera Idle / Error Placeholder */}
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950/90 text-slate-200">
                <div className="w-12 h-12 rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-center mb-3 text-blue-400">
                  {cameraError ? <CameraOff className="w-6 h-6 text-amber-400" /> : <Camera className="w-6 h-6" />}
                </div>
                <p className="text-sm font-semibold text-white">
                  {startingCamera
                    ? language === 'bn'
                      ? 'ক্যামেরা চালু হচ্ছে...'
                      : 'Starting camera...'
                    : cameraError
                    ? language === 'bn'
                      ? 'ক্যামেরা পাওয়া যায়নি'
                      : 'Camera Unavailable'
                    : language === 'bn'
                    ? 'QR স্ক্যান শুরু করতে ক্যামেরা চালু করুন'
                    : 'Start camera to scan daily attendance QR'}
                </p>
                <p className="mt-1.5 text-xs text-slate-400 max-w-xs leading-relaxed">
                  {cameraError ||
                    (language === 'bn'
                      ? 'দৈনিক QR পোস্টার বা স্ক্রিনের সামনে ক্যামেরা ধরুন, কোড স্বয়ংক্রিয়ভাবে ডিকোড হবে।'
                      : 'Point the camera at the printed or on-screen Daily QR code to verify automatically.')}
                </p>
              </div>
            )}

            {/* Clean Targeting Reticle Overlay when Camera Active */}
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative w-52 h-52 sm:w-56 sm:h-56">
                  <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-white rounded-tl-xl" />
                  <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-white rounded-tr-xl" />
                  <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-white rounded-bl-xl" />
                  <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-white rounded-br-xl" />
                </div>
                <div className="absolute bottom-3 inset-x-4 flex justify-center">
                  <span className="rounded-lg bg-slate-950/75 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                    {verifying
                      ? language === 'bn'
                        ? 'সার্ভারে যাচাই হচ্ছে...'
                        : 'Verifying with server...'
                      : language === 'bn'
                      ? 'ফ্রেমের ভেতরে দৈনিক QR কোড ধরুন'
                      : 'Align Daily QR code inside frame'}
                  </span>
                </div>
              </div>
            )}

            {/* Instant Visual Confirmation Flash Overlay */}
            {flashVisible && feedback && (
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center p-5 text-center backdrop-blur-xs transition-opacity duration-200 ${
                  feedback.status === 'success'
                    ? 'bg-emerald-950/80 text-white'
                    : feedback.status === 'duplicate'
                    ? 'bg-amber-950/82 text-white'
                    : 'bg-rose-950/82 text-white'
                }`}
              >
                {feedback.status === 'success' ? (
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-2" />
                ) : feedback.status === 'duplicate' ? (
                  <AlertTriangle className="w-12 h-12 text-amber-400 mb-2" />
                ) : (
                  <XCircle className="w-12 h-12 text-rose-400 mb-2" />
                )}
                <p className="text-sm font-bold">{feedback.title}</p>
                <p className="mt-1 text-xs text-white/85 max-w-xs">{feedback.detail}</p>
                {feedback.receiptId && (
                  <p className="mt-2 font-mono text-[11px] text-white/80 tabular-nums">
                    {feedback.receiptId}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Camera Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {!cameraActive ? (
              <button
                type="button"
                disabled={startingCamera}
                onClick={() => void startCamera(facingMode)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 text-white px-4 py-2.5 text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                {startingCamera
                  ? language === 'bn'
                    ? 'চালু হচ্ছে...'
                    : 'Starting...'
                  : language === 'bn'
                  ? 'ক্যামেরা চালু করুন'
                  : 'Start Camera'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <CameraOff className="w-4 h-4" />
                {language === 'bn' ? 'ক্যামেরা বন্ধ করুন' : 'Stop Camera'}
              </button>
            )}

            <button
              type="button"
              onClick={handleFlipCamera}
              title={language === 'bn' ? 'ক্যামেরা পরিবর্তন' : 'Switch camera'}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FlipHorizontal2 className="w-4 h-4" />
              {facingMode === 'environment'
                ? language === 'bn'
                  ? 'পেছনের ক্যামেরা'
                  : 'Rear'
                : language === 'bn'
                ? 'সামনের ক্যামেরা'
                : 'Front'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={verifying}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {language === 'bn' ? 'QR ছবি আপলোড' : 'Upload QR Image'}
            </button>
          </div>
        </div>

        {/* Right: Active Student Target, Live Verification Feedback & Scan History */}
        <div className="lg:col-span-6 space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {language === 'bn'
                  ? 'যেই শিক্ষার্থীর উপস্থিতি যাচাই হবে'
                  : 'Student Checking In'}
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full rounded-xl glass-control px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                {eligibleStudents.map((st) => {
                  const rec = attendanceMap.get(`student_${st.id}`);
                  return (
                    <option key={st.id} value={st.id} className="bg-white dark:bg-slate-900">
                      #{st.roll} · {language === 'bn' ? st.nameBn : st.nameEn} ({st.studentCode} ·{' '}
                      {st.className})
                      {rec ? ` — ${rec.status}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoAdvanceStudent}
                  onChange={(e) => setAutoAdvanceStudent(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  {language === 'bn'
                    ? 'সফল স্ক্যানের পর পরবর্তী শিক্ষার্থীতে স্বয়ংক্রিয় পরিবর্তন'
                    : 'Auto-advance to next unmarked student after verified scan'}
                </span>
              </label>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                Server Verified
              </span>
            </div>
          </div>

          {/* Decoded Token Metadata Strip (Clean unboxed typography) */}
          {decodedPreview && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-white">
                {language === 'bn' ? 'ডিকোডকৃত QR:' : 'Decoded QR:'}
              </span>
              <span>{formatBDDate(decodedPreview.date, language)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {decodedPreview.className === 'All'
                  ? language === 'bn'
                    ? 'সকল শ্রেণি'
                    : 'All Classes'
                  : decodedPreview.className}
              </span>
              {decodedPreview.sessionId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {decodedPreview.sessionId}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Persistent Latest Scan Feedback Banner */}
          {feedback ? (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-xl p-4 text-xs border flex items-start gap-3 ${
                feedback.status === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                  : feedback.status === 'duplicate'
                  ? 'bg-amber-500/12 border-amber-500/35 text-amber-950 dark:text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-950 dark:text-rose-200'
              }`}
            >
              {feedback.status === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : feedback.status === 'duplicate' ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm">{feedback.title}</p>
                  <span className="font-mono text-[11px] opacity-75 tabular-nums shrink-0">
                    {feedback.scannedAt}
                  </span>
                </div>
                <p className="mt-1 opacity-90 leading-relaxed">{feedback.detail}</p>
                {feedback.receiptId && (
                  <p className="mt-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                    Receipt: {feedback.receiptId}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {language === 'bn'
                ? 'ক্যামেরা চালু করে "দৈনিক QR উপস্থিতি" মোডাল থেকে তৈরি করা QR কোড স্ক্যান করুন অথবা QR-এর একটি স্ক্রিনশট/ছবি আপলোড করুন। যাচাই সম্পন্ন হলে তাৎক্ষণিক শব্দ ও বার্তা প্রদর্শিত হবে।'
                : 'Start the camera and point it at a QR code from the Daily QR Attendance modal, or upload a QR image. Instant audio and visual confirmation will appear upon validation.'}
            </div>
          )}

          {/* Recent Camera Scans in This Session */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {language === 'bn' ? 'সাম্প্রতিক স্ক্যান লগ' : 'Recent Camera Scans'}
              </h4>
              {recentScans.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRecentScans([]);
                    setFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {language === 'bn' ? 'মুছুন' : 'Clear'}
                </button>
              )}
            </div>
            {recentScans.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {language === 'bn'
                  ? 'এই সেশনে এখনো কোনো QR স্ক্যান করা হয়নি।'
                  : 'No scans recorded in this camera session yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800 max-h-40 overflow-y-auto">
                {recentScans.map((entry, idx) => (
                  <div
                    key={`${entry.scannedAt}-${idx}`}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {entry.status === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : entry.status === 'duplicate' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                      <span className="font-medium text-slate-900 dark:text-white truncate">
                        {entry.title}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {entry.scannedAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
