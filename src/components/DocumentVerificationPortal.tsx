import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Award,
  Camera,
  CameraOff,
  CheckCircle2,
  DoorOpen,
  IdCard,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, formatBDDate } from '../lib/utils';
import { AdmissionApplication, GatePass, IssuedCertificate, StaffMember, Student, VisitorLog } from '../types';

type VerificationResult =
  | { kind: 'certificate'; cert: IssuedCertificate; photoUrl?: string }
  | { kind: 'admission'; app: AdmissionApplication }
  | { kind: 'student'; student: Student }
  | { kind: 'staff'; staff: StaffMember }
  | { kind: 'gatepass'; pass: GatePass; photoUrl?: string }
  | { kind: 'visitor'; visitor: VisitorLog }
  | { kind: 'not_found'; query: string };

interface DocumentVerificationPortalProps {
  initialCode?: string;
}

export const DocumentVerificationPortal: React.FC<DocumentVerificationPortalProps> = ({
  initialCode = '',
}) => {
  const { data, language } = useSchool();
  const [queryText, setQueryText] = useState(initialCode);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runVerification = useCallback(
    (rawInput: string) => {
      let cleaned = rawInput.trim();
      if (!cleaned) return;

      // Support URL-encoded QR verification links like https://.../?verify=CERT-...
      if (cleaned.includes('verify=')) {
        try {
          const url = new URL(cleaned);
          const param = url.searchParams.get('verify');
          if (param) cleaned = param.trim();
        } catch {
          const idx = cleaned.indexOf('verify=');
          if (idx >= 0) cleaned = decodeURIComponent(cleaned.slice(idx + 7).split('&')[0]).trim();
        }
      }

      setQueryText(cleaned);
      const lower = cleaned.toLowerCase();

      // 1. Check Issued Certificates (CERT:... or direct certificateNo / serialNo)
      const certCode = lower.startsWith('cert:') ? cleaned.slice(5).trim().toLowerCase() : lower;
      const cert = data.certificates.find(
        (c) =>
          c.certificateNo.toLowerCase() === certCode ||
          c.serialNo.toLowerCase() === certCode
      );
      if (cert) {
        const studentPhoto = data.students.find((s) => s.id === cert.studentId)?.photoUrl;
        setResult({ kind: 'certificate', cert, photoUrl: studentPhoto });
        return;
      }

      // 2. Check Admission Applications (ADM:... or applicationNo)
      const admCode = lower.startsWith('adm:') ? cleaned.slice(4).trim().toLowerCase() : lower;
      const admission = data.admissions.find(
        (a) => a.applicationNo.toLowerCase() === admCode
      );
      if (admission) {
        setResult({ kind: 'admission', app: admission });
        return;
      }

      // 3. Check Gate Passes (PASS:... or passCode)
      const passCode = lower.startsWith('pass:') ? cleaned.slice(5).trim().toLowerCase() : lower;
      const gp = data.gatePasses.find((p) => p.passCode.toLowerCase() === passCode);
      if (gp) {
        const studentPhoto = data.students.find((s) => s.id === gp.studentId)?.photoUrl;
        setResult({ kind: 'gatepass', pass: gp, photoUrl: studentPhoto });
        return;
      }

      // 4. Check Visitor Passes (VIS:... or passCode)
      const visCode = lower.startsWith('vis:') ? cleaned.slice(4).trim().toLowerCase() : lower;
      const vis = data.visitors.find((v) => v.passCode.toLowerCase() === visCode);
      if (vis) {
        setResult({ kind: 'visitor', visitor: vis });
        return;
      }

      // 5. Check Marksheet QR (MARK:examId:studentCode) or Student ID Card QR
      const markStudentCode = lower.startsWith('mark:')
        ? cleaned.split(':').pop()?.trim().toLowerCase() || ''
        : lower;
      const student = data.students.find(
        (s) => s.studentCode.toLowerCase() === markStudentCode
      );
      if (student) {
        setResult({ kind: 'student', student });
        return;
      }

      // 6. Check Staff / Teacher ID Card QR
      const staff = data.staff.find((emp) => emp.employeeCode.toLowerCase() === lower);
      if (staff) {
        setResult({ kind: 'staff', staff });
        return;
      }

      setResult({ kind: 'not_found', query: cleaned });
    },
    [data.certificates, data.admissions, data.gatePasses, data.visitors, data.students, data.staff]
  );

  useEffect(() => {
    if (initialCode) {
      runVerification(initialCode);
    }
  }, [initialCode, runVerification]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const runVerificationRef = useRef(runVerification);
  useEffect(() => {
    runVerificationRef.current = runVerification;
  }, [runVerification]);

  const scanLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      const w = Math.min(video.videoWidth, 640);
      const h = Math.round((video.videoHeight / video.videoWidth) * w);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
        if (code?.data) {
          runVerificationRef.current(code.data);
          stopCamera();
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanLoop);
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        language === 'bn'
          ? 'ক্যামেরা সমর্থিত নয়। QR ছবি আপলোড বা কোড লিখে যাচাই করুন।'
          : 'Camera unavailable. Upload a QR screenshot or type the verification code.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      rafRef.current = requestAnimationFrame(scanLoop);
    } catch {
      setCameraError(
        language === 'bn'
          ? 'ক্যামেরা চালু করা যায়নি। QR ছবি আপলোড করে যাচাই করুন।'
          : 'Could not access camera. Use QR image upload instead.'
      );
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) {
          runVerification(code.data);
        } else {
          setResult({ kind: 'not_found', query: language === 'bn' ? 'ছবিতে কোনো QR পাওয়া যায়নি' : 'No QR detected in image' });
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Verification Hero Input Card */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl icon-3d-orange flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {language === 'bn'
                  ? 'ডিজিটাল সার্টিফিকেট ও আইডি ভেরিফিকেশন পোর্টাল'
                  : 'Official Document & ID Verification Portal'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'প্রশংসাপত্র, ছাড়পত্র (TC), প্রত্যয়নপত্র, আইডি কার্ড, গেট পাস ও ভিজিটর পাসের QR কোড বা নম্বর দিয়ে আসল/নকল যাচাই করুন'
                  : 'Authenticate Certificates (Testimonial/TC/Studentship), Student & Staff ID Cards, Gate Passes, and Visitor Passes'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!cameraOn ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {language === 'bn' ? 'ক্যামেরা দিয়ে QR স্ক্যান' : 'Scan QR via Camera'}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                <CameraOff className="w-4 h-4" />
                {language === 'bn' ? 'ক্যামেরা বন্ধ' : 'Stop Camera'}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadQrImage}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {language === 'bn' ? 'QR ছবি আপলোড' : 'Upload QR Image'}
            </button>
          </div>
        </div>

        {/* Manual Code Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerification(queryText);
          }}
          className="mt-5 flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'সার্টিফিকেট নম্বর (CERT-2026-...), শিক্ষার্থী আইডি (SS360-...), কর্মী আইডি বা পাস কোড লিখুন...'
                  : 'Enter Certificate No (CERT-2026-...), Student ID, Staff Code, or Gate/Visitor Pass Code...'
              }
              className="w-full rounded-xl glass-control pl-10 pr-4 py-2.5 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl btn-3d-orange px-6 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {language === 'bn' ? 'যাচাই করুন' : 'Verify Document'}
          </button>
        </form>

        {/* Quick Sample Click Chips from Real Live Records */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-semibold">
            {language === 'bn' ? 'দ্রুত যাচাই:' : 'Quick Verify:'}
          </span>
          {data.certificates.slice(0, 3).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => runVerification(c.certificateNo)}
              className="rounded-lg border border-orange-300/70 dark:border-orange-700/60 bg-orange-500/10 text-orange-800 dark:text-orange-300 px-2.5 py-1 font-mono text-[11px] cursor-pointer hover:bg-orange-500/20"
            >
              {c.certificateNo}
            </button>
          ))}
          {data.students.slice(0, 2).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => runVerification(s.studentCode)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {s.studentCode}
            </button>
          ))}
          {data.staff.slice(0, 1).map((emp) => (
            <button
              key={emp.id}
              type="button"
              onClick={() => runVerification(emp.employeeCode)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {emp.employeeCode}
            </button>
          ))}
        </div>

        {/* Camera Viewfinder */}
        <canvas ref={canvasRef} className="hidden" />
        {cameraOn && (
          <div className="mt-5 max-w-md mx-auto rounded-2xl overflow-hidden border-2 border-orange-500/60 bg-slate-950 relative aspect-video">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-44 h-44 border-2 border-white/80 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          </div>
        )}
        {cameraError && (
          <p className="mt-3 text-xs text-amber-600 dark:text-amber-400 font-medium">{cameraError}</p>
        )}
      </div>

      {/* ================= VERIFICATION RESULT CARD ================= */}
      {result && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
          {result.kind === 'not_found' && (
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <XCircle className="w-12 h-12 text-rose-600 dark:text-rose-400 shrink-0" />
              <div>
                <h3 className="font-display text-base font-bold text-rose-800 dark:text-rose-300">
                  {language === 'bn' ? 'যাচাই ব্যর্থ — রেকর্ড পাওয়া যায়নি' : 'Verification Failed — Record Not Found'}
                </h3>
                <p className="text-xs text-rose-700 dark:text-rose-300/90 mt-1">
                  {language === 'bn'
                    ? `"${result.query}" কোডটি আমাদের প্রতিষ্ঠানের ক্লাউড ডাটাবেজে পাওয়া যায়নি। এটি ভুল কোড অথবা ভুয়া ডকুমেন্ট হতে পারে।`
                    : `No matching authentic record was found for "${result.query}" in this institution's registry.`}
                </p>
              </div>
            </div>
          )}

          {result.kind === 'certificate' && (
            <div className="space-y-4">
              <div
                className={`flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl border ${
                  result.cert.status === 'Valid'
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-rose-500/10 border-rose-500/35'
                }`}
              >
                <div className="flex items-center gap-3">
                  {result.cert.status === 'Valid' ? (
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-10 h-10 text-rose-600 dark:text-rose-400 shrink-0" />
                  )}
                  <div>
                    <p
                      className={`text-base font-display font-bold ${
                        result.cert.status === 'Valid'
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {result.cert.status === 'Valid'
                        ? language === 'bn'
                          ? 'যাচাইকৃত বৈধ সার্টিফিকেট (AUTHENTIC)'
                          : 'VERIFIED AUTHENTIC CERTIFICATE'
                        : language === 'bn'
                        ? 'সতর্কতা: এই সার্টিফিকেটটি বাতিল (REVOKED) করা হয়েছে'
                        : 'WARNING: CERTIFICATE REVOKED'}
                    </p>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {result.cert.certificateNo} · Serial: {result.cert.serialNo} · {result.cert.certificateType}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/80 dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <Award className="w-4 h-4 text-orange-600" />
                  {result.cert.certificateType}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-start gap-5 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
                {result.photoUrl && (
                  <img
                    src={result.photoUrl}
                    alt={result.cert.studentNameEn}
                    className="w-20 h-24 rounded-xl object-cover border border-slate-300 shrink-0"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs flex-1">
                  <div>
                    <span className="text-slate-400 block">Student Name</span>
                    <strong className="text-slate-900 dark:text-white">
                      {result.cert.studentNameBn} ({result.cert.studentNameEn})
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Student ID & Roll</span>
                    <strong className="font-mono">
                      {result.cert.studentCode} · Roll #{result.cert.roll}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Class & Session</span>
                    <strong>
                      {language === 'bn' ? CLASS_BN[result.cert.className] || result.cert.className : result.cert.className}
                      {result.cert.section ? ` (${result.cert.section})` : ''} · {result.cert.session}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Guardian</span>
                    <strong>{result.cert.guardianName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Issue Date</span>
                    <strong className="font-mono">{formatBDDate(result.cert.issueDate, language)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Issued By</span>
                    <strong>{result.cert.issuedBy}</strong>
                  </div>
                  {result.cert.gpa && (
                    <div>
                      <span className="text-slate-400 block">Academic Result</span>
                      <strong className="text-emerald-700 dark:text-emerald-400">{result.cert.gpa}</strong>
                    </div>
                  )}
                  {result.cert.conduct && (
                    <div>
                      <span className="text-slate-400 block">Conduct / Character</span>
                      <strong>{result.cert.conduct}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {result.kind === 'student' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h3 className="font-display text-base font-bold text-emerald-800 dark:text-emerald-300">
                    {language === 'bn' ? 'বৈধ শিক্ষার্থী আইডি কার্ড যাচাইকৃত' : 'VERIFIED STUDENT ID CARD'}
                  </h3>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                    {result.student.studentCode} · Status: {result.student.status}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs">
                {result.student.photoUrl ? (
                  <img
                    src={result.student.photoUrl}
                    alt={result.student.nameEn}
                    className="w-16 h-20 rounded-xl object-cover border border-slate-300"
                  />
                ) : (
                  <div className="w-16 h-20 rounded-xl icon-3d-orange flex items-center justify-center">
                    <IdCard className="w-7 h-7" />
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1">
                  <div>
                    <span className="text-slate-400 block">Name</span>
                    <strong className="text-sm">{result.student.nameBn} ({result.student.nameEn})</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Class & Roll</span>
                    <strong>{result.student.className} ({result.student.section}) · #{result.student.roll}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Guardian & Phone</span>
                    <strong>{result.student.guardianName} · {result.student.guardianPhone}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {result.kind === 'staff' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35">
                <UserCheck className="w-9 h-9 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h3 className="font-display text-base font-bold text-emerald-800 dark:text-emerald-300">
                    {language === 'bn' ? 'বৈধ শিক্ষক / কর্মী আইডি যাচাইকৃত' : 'VERIFIED STAFF / TEACHER ID'}
                  </h3>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                    {result.staff.employeeCode} · {result.staff.designation} ({result.staff.department})
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs">
                {result.staff.photoUrl && (
                  <img
                    src={result.staff.photoUrl}
                    alt={result.staff.nameEn}
                    className="w-16 h-20 rounded-xl object-cover border border-slate-300"
                  />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-bold">{result.staff.nameBn} ({result.staff.nameEn})</p>
                  <p>{result.staff.designation} · {result.staff.department}</p>
                  <p className="font-mono text-slate-500">Status: {result.staff.status} · {result.staff.phone || ''}</p>
                </div>
              </div>
            </div>
          )}

          {result.kind === 'gatepass' && (
            <div className="flex items-center gap-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs">
              <DoorOpen className="w-10 h-10 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {language === 'bn' ? 'বৈধ ডিজিটাল গেট পাস' : 'VERIFIED DIGITAL GATE PASS'} — {result.pass.passCode}
                </p>
                <p>
                  <strong>{result.pass.studentName}</strong> ({result.pass.className}-{result.pass.section}) · Pickup:{' '}
                  <strong>{result.pass.guardianName}</strong> ({result.pass.relation})
                </p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  Date: {formatBDDate(result.pass.issueDate, language)} · Exit: {result.pass.exitTime} · Status: {result.pass.status}
                </p>
              </div>
            </div>
          )}

          {result.kind === 'admission' && (
            <div className="flex items-center gap-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {language === 'bn' ? 'বৈধ ভর্তি আবেদন ও প্রবেশপত্র যাচাইকৃত' : 'VERIFIED ADMISSION APPLICATION'} — {result.app.applicationNo}
                </p>
                <p>
                  <strong>{result.app.applicantNameBn} ({result.app.applicantNameEn})</strong> ·{' '}
                  {CLASS_BN[result.app.targetClass] || result.app.targetClass} ({result.app.group}) · Guardian: {result.app.guardianName}
                </p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  Status: {result.app.status} · Payment: {result.app.paymentStatus}
                  {result.app.meritRank ? ` · Merit Rank: #${result.app.meritRank}` : ''}
                </p>
              </div>
            </div>
          )}

          {result.kind === 'visitor' && (
            <div className="flex items-center gap-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs">
              <ShieldCheck className="w-10 h-10 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {language === 'bn' ? 'বৈধ ভিজিটর এন্ট্রি পাস' : 'VERIFIED VISITOR PASS'} — {result.visitor.passCode}
                </p>
                <p>
                  <strong>{result.visitor.visitorName}</strong> ({result.visitor.phone}) · Purpose: {result.visitor.purpose} · Meet: {result.visitor.personToMeet}
                </p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  IN: {result.visitor.checkInTime} {result.visitor.checkOutTime ? `· OUT: ${result.visitor.checkOutTime}` : ''} · Status: {result.visitor.status}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
