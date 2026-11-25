import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  Ban,
  CheckCircle2,
  FileBadge,
  FileCheck2,
  Printer,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { BoardMarksheetStudio } from '../components/BoardMarksheetStudio';
import { DocumentVerificationPortal } from '../components/DocumentVerificationPortal';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, CLASSES_LIST, formatBDDate, getTodayISO } from '../lib/utils';
import { IssuedCertificate } from '../types';

type CertType = IssuedCertificate['certificateType'];

interface CertificatesModuleProps {
  initialVerifyCode?: string;
}

function generateCertificateNo(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `CERT-${year}-${rand}`;
}

const CERT_TYPE_META: Record<
  CertType,
  { bn: string; en: string; shortCode: string; defaultReasonBn: string; defaultReasonEn: string }
> = {
  Testimonial: {
    bn: 'প্রশংসাপত্র (Testimonial)',
    en: 'Testimonial',
    shortCode: 'TEST',
    defaultReasonBn: 'উচ্চশিক্ষা ও ভর্তি কার্যক্রমে ব্যবহারের জন্য',
    defaultReasonEn: 'For higher studies and institutional admission purposes',
  },
  'Transfer Certificate': {
    bn: 'ছাড়পত্র (Transfer Certificate / TC)',
    en: 'Transfer Certificate (TC)',
    shortCode: 'TC',
    defaultReasonBn: 'অভিভাবকের বদলি / পারিবারিক কারণে অন্য প্রতিষ্ঠানে ভর্তি',
    defaultReasonEn: 'Guardian transfer / admission to another institution',
  },
  Studentship: {
    bn: 'অধ্যয়নরত সনদ / প্রত্যয়নপত্র',
    en: 'Studentship / Bonafide Certificate',
    shortCode: 'STU',
    defaultReasonBn: 'উপবৃত্তি, ব্যাংক হিসাব, পাসপোর্ট বা দাপ্তরিক প্রয়োজনে',
    defaultReasonEn: 'For scholarship, passport, bank account, or official verification',
  },
  'Character Certificate': {
    bn: 'চারিত্রিক সনদপত্র',
    en: 'Character Certificate',
    shortCode: 'CHAR',
    defaultReasonBn: 'ভর্তি ও দাপ্তরিক চারিত্রিক সনদ হিসেবে ব্যবহারের জন্য',
    defaultReasonEn: 'For admission and official conduct attestation',
  },
};

export const CertificatesModule: React.FC<CertificatesModuleProps> = ({ initialVerifyCode = '' }) => {
  const {
    data,
    language,
    profile,
    effectiveRole,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const canIssue = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );
  const canAdmin = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const [tab, setTab] = useState<'studio' | 'marksheet' | 'verify'>(
    initialVerifyCode ? 'verify' : 'studio'
  );
  const [verifySeed, setVerifySeed] = useState(initialVerifyCode);

  // Studio Form State
  const [certType, setCertType] = useState<CertType>('Testimonial');
  const [docLang, setDocLang] = useState<'bn' | 'en'>(language);
  const [classFilter, setClassFilter] = useState('All');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => data.students[0]?.id || '');
  const [serialNo, setSerialNo] = useState<string>(
    () => `SM/${new Date().getFullYear()}/${String(data.certificates.length + 1).padStart(3, '0')}`
  );
  const [issueDate, setIssueDate] = useState(getTodayISO());
  const [session, setSession] = useState(data.school?.academicYear || '2026');
  const [gpaText, setGpaText] = useState('');
  const [conduct, setConduct] = useState('উত্তম / Good & Satisfactory');
  const [reason, setReason] = useState(CERT_TYPE_META.Testimonial.defaultReasonBn);
  const [duesCleared, setDuesCleared] = useState(true);
  const [markTransferredOnTc, setMarkTransferredOnTc] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [activeIssuedCert, setActiveIssuedCert] = useState<IssuedCertificate | null>(null);
  const [registrySearch, setRegistrySearch] = useState('');

  const filteredStudents = useMemo(
    () =>
      data.students
        .filter((s) => classFilter === 'All' || s.className === classFilter)
        .sort((a, b) => a.className.localeCompare(b.className) || a.roll - b.roll),
    [data.students, classFilter]
  );

  const selectedStudent = useMemo(
    () =>
      filteredStudents.find((s) => s.id === selectedStudentId) ||
      data.students.find((s) => s.id === selectedStudentId) ||
      filteredStudents[0] ||
      null,
    [filteredStudents, data.students, selectedStudentId]
  );

  // Auto-calculate student's latest GPA from Firestore marks
  const autoComputedGpa = useMemo(() => {
    if (!selectedStudent) return '';
    const marks = data.marks.filter((m) => m.studentId === selectedStudent.id);
    if (marks.length === 0) return '';
    const hasFail = marks.some((m) => !m.passed || m.gpa <= 0);
    if (hasFail) return 'Needs Improvement';
    const avg = marks.reduce((sum, m) => sum + (Number(m.gpa) || 0), 0) / marks.length;
    const rounded = Math.min(5, Math.round(avg * 100) / 100);
    const grade =
      rounded >= 5 ? 'A+' : rounded >= 4 ? 'A' : rounded >= 3.5 ? 'A-' : rounded >= 3 ? 'B' : rounded >= 2 ? 'C' : 'D';
    return `GPA ${rounded.toFixed(2)} (${grade})`;
  }, [selectedStudent, data.marks]);

  const effectiveGpa = gpaText.trim() || autoComputedGpa;

  const previewCert = useMemo(() => {
    if (activeIssuedCert) return activeIssuedCert;
    if (!selectedStudent) return null;
    return {
      id: 'preview',
      schoolId: data.school?.schoolId || '',
      ownerUid: '',
      linkedUserUids: [],
      certificateNo: 'DRAFT-PREVIEW',
      serialNo,
      certificateType: certType,
      studentId: selectedStudent.id,
      studentCode: selectedStudent.studentCode,
      studentNameBn: selectedStudent.nameBn,
      studentNameEn: selectedStudent.nameEn,
      guardianName: selectedStudent.guardianName,
      className: selectedStudent.className,
      section: selectedStudent.section,
      roll: selectedStudent.roll,
      group: selectedStudent.group,
      session,
      gpa: effectiveGpa || undefined,
      conduct,
      reason,
      duesCleared,
      issueDate,
      languageMode: docLang,
      issuedBy: profile?.displayName || 'Principal / Headmaster',
      status: 'Valid' as const,
    };
  }, [
    activeIssuedCert,
    selectedStudent,
    data.school?.schoolId,
    serialNo,
    certType,
    session,
    effectiveGpa,
    conduct,
    reason,
    duesCleared,
    issueDate,
    docLang,
    profile?.displayName,
  ]);

  const previewPhotoUrl = useMemo(() => {
    if (!previewCert) return undefined;
    return data.students.find((s) => s.id === previewCert.studentId)?.photoUrl;
  }, [previewCert, data.students]);

  const handleCertTypeChange = (nextType: CertType) => {
    setCertType(nextType);
    setActiveIssuedCert(null);
    setReason(docLang === 'bn' ? CERT_TYPE_META[nextType].defaultReasonBn : CERT_TYPE_META[nextType].defaultReasonEn);
    setSerialNo(
      `SM/${new Date().getFullYear()}/${CERT_TYPE_META[nextType].shortCode}-${String(
        data.certificates.length + 1
      ).padStart(3, '0')}`
    );
  };

  const handleIssueAndSave = async () => {
    if (!canIssue || !selectedStudent) return;
    setIssuing(true);
    try {
      const certificateNo = generateCertificateNo();
      const issuedBy = (profile?.displayName || 'Principal / Headmaster').slice(0, 120);
      const payload: Record<string, unknown> = {
        certificateNo,
        serialNo: (serialNo.trim() || certificateNo).slice(0, 40),
        certificateType: certType,
        studentId: selectedStudent.id,
        studentCode: selectedStudent.studentCode.slice(0, 40),
        studentNameBn: selectedStudent.nameBn.slice(0, 120),
        studentNameEn: selectedStudent.nameEn.slice(0, 120),
        guardianName: selectedStudent.guardianName.slice(0, 120),
        className: selectedStudent.className.slice(0, 50),
        section: (selectedStudent.section || '').slice(0, 30),
        roll: Number(selectedStudent.roll) || 1,
        group: (selectedStudent.group || 'General').slice(0, 40),
        session: (session.trim() || '2026').slice(0, 30),
        issueDate,
        languageMode: docLang,
        issuedBy,
        status: 'Valid',
      };
      if (effectiveGpa) payload.gpa = effectiveGpa.slice(0, 20);
      if (conduct.trim()) payload.conduct = conduct.trim().slice(0, 80);
      if (reason.trim()) payload.reason = reason.trim().slice(0, 250);
      if (certType === 'Transfer Certificate') payload.duesCleared = duesCleared;

      const id = await createRecord('certificates', payload);

      // Optional: Mark student as Transferred when issuing a Transfer Certificate (TC)
      if (certType === 'Transfer Certificate' && markTransferredOnTc && selectedStudent.status !== 'Transferred') {
        await updateRecord('students', selectedStudent.id, { status: 'Transferred' });
      }

      await logAudit(
        'ISSUE_CERTIFICATE',
        'Certificates & Transcripts',
        `Issued ${certType} (${certificateNo}) for ${selectedStudent.nameEn} (${selectedStudent.studentCode})`
      );

      setActiveIssuedCert({
        id,
        schoolId: data.school?.schoolId || '',
        ownerUid: '',
        linkedUserUids: [],
        certificateNo,
        serialNo: (serialNo.trim() || certificateNo).slice(0, 40),
        certificateType: certType,
        studentId: selectedStudent.id,
        studentCode: selectedStudent.studentCode,
        studentNameBn: selectedStudent.nameBn,
        studentNameEn: selectedStudent.nameEn,
        guardianName: selectedStudent.guardianName,
        className: selectedStudent.className,
        section: selectedStudent.section,
        roll: Number(selectedStudent.roll) || 1,
        group: selectedStudent.group,
        session: session.trim() || '2026',
        gpa: effectiveGpa || undefined,
        conduct: conduct.trim() || undefined,
        reason: reason.trim() || undefined,
        duesCleared: certType === 'Transfer Certificate' ? duesCleared : undefined,
        issueDate,
        languageMode: docLang,
        issuedBy,
        status: 'Valid',
      });

      pushToast({
        title:
          language === 'bn'
            ? `সার্টিফিকেট ইস্যু ও ক্লাউডে সংরক্ষিত (${certificateNo})`
            : `Certificate Issued & Saved (${certificateNo})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Certificate Issue Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setIssuing(false);
    }
  };

  const handleRevoke = async (cert: IssuedCertificate) => {
    if (!canIssue || cert.status === 'Revoked') return;
    try {
      await updateRecord('certificates', cert.id, { status: 'Revoked' });
      await logAudit(
        'REVOKE_CERTIFICATE',
        'Certificates & Transcripts',
        `Revoked ${cert.certificateType} (${cert.certificateNo}) for ${cert.studentNameEn}`
      );
      if (activeIssuedCert?.id === cert.id) {
        setActiveIssuedCert({ ...cert, status: 'Revoked' });
      }
      pushToast({
        title: language === 'bn' ? 'সার্টিফিকেট বাতিল (Revoked) করা হয়েছে' : 'Certificate Revoked',
        type: 'warning',
      });
    } catch (err) {
      pushToast({ title: 'Revoke Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const filteredRegistry = useMemo(() => {
    const q = registrySearch.trim().toLowerCase();
    return [...data.certificates]
      .filter(
        (c) =>
          !q ||
          c.certificateNo.toLowerCase().includes(q) ||
          c.serialNo.toLowerCase().includes(q) ||
          c.studentNameBn.toLowerCase().includes(q) ||
          c.studentNameEn.toLowerCase().includes(q) ||
          c.studentCode.toLowerCase().includes(q) ||
          c.certificateType.toLowerCase().includes(q)
      )
      .sort((a, b) => (b.issueDate + b.certificateNo).localeCompare(a.issueDate + a.certificateNo));
  }, [data.certificates, registrySearch]);

  const schoolNameBn = data.school?.nameBn || 'স্মার্ট স্কুল ৩৬০ মডেল একাডেমি';
  const schoolNameEn = data.school?.nameEn || 'Smart School 360 Model Academy';
  const eiinLabel = data.school?.eiin || 'EIIN-197116';

  const verificationQrUrl = (certNo: string) => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/?verify=${encodeURIComponent(certNo)}`;
    }
    return `CERT:${certNo}`;
  };

  return (
    <div className="space-y-6">
      {/* Module Header & 3-Tab Switcher */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'সার্টিফিকেট, বোর্ড মার্কশিট ও QR ভেরিফিকেশন'
              : 'Certificates, Board Transcripts & QR Verification'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'প্রশংসাপত্র, ছাড়পত্র (TC), প্রত্যয়নপত্র, বাংলাদেশ বোর্ড মার্কশিট ও ট্যাবুলেশন শিট এবং ডিজিটাল QR ভেরিফিকেশন পোর্টাল'
              : 'Official Testimonial, TC & Studentship Studio · Bangladesh Education Board Marksheet & Tabulation · Live QR Verification Portal'}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-0.5 w-fit">
          {[
            {
              id: 'studio',
              label: language === 'bn' ? 'সার্টিফিকেট স্টুডিও (TC/প্রশংসাপত্র)' : 'Certificate Studio',
              icon: ScrollText,
            },
            {
              id: 'marksheet',
              label: language === 'bn' ? 'বোর্ড মার্কশিট ও ট্যাবুলেশন' : 'Board Marksheet & Tabulation',
              icon: Award,
            },
            {
              id: 'verify',
              label: language === 'bn' ? 'QR ভেরিফিকেশন পোর্টাল' : 'QR Verification Portal',
              icon: ShieldCheck,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ================= TAB 1: CERTIFICATE STUDIO ================= */}
      {tab === 'studio' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left Config Panel */}
            <div className="no-print xl:col-span-4 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 pb-3">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileBadge className="w-4 h-4 text-orange-600" />
                  {language === 'bn' ? 'সার্টিফিকেট কনফিগারেশন' : 'Certificate Configuration'}
                </h2>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDocLang('bn');
                      setActiveIssuedCert(null);
                      setReason(CERT_TYPE_META[certType].defaultReasonBn);
                    }}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      docLang === 'bn' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocLang('en');
                      setActiveIssuedCert(null);
                      setReason(CERT_TYPE_META[certType].defaultReasonEn);
                    }}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      docLang === 'en' ? 'btn-3d-orange' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    EN
                  </button>
                </div>
              </div>

              {/* 4 Certificate Type Buttons */}
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(CERT_TYPE_META) as CertType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleCertTypeChange(type)}
                    className={`text-left px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      certType === type
                        ? 'btn-3d-orange border-transparent'
                        : 'glass-control text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700'
                    }`}
                  >
                    {language === 'bn' ? CERT_TYPE_META[type].bn : CERT_TYPE_META[type].en}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'শ্রেণি ফিল্টার' : 'Filter Class'}
                    </label>
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs"
                    >
                      <option value="All" className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}
                      </option>
                      {CLASSES_LIST.map((c) => (
                        <option key={c} value={c} className="bg-white dark:bg-slate-900">
                          {language === 'bn' ? CLASS_BN[c] : c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'ইস্যুর তারিখ' : 'Issue Date'}
                    </label>
                    <input
                      type="date"
                      value={issueDate}
                      onChange={(e) => {
                        setIssueDate(e.target.value);
                        setActiveIssuedCert(null);
                      }}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {language === 'bn' ? 'শিক্ষার্থী নির্বাচন *' : 'Select Student *'}
                  </label>
                  <select
                    value={selectedStudent?.id || ''}
                    onChange={(e) => {
                      setSelectedStudentId(e.target.value);
                      setActiveIssuedCert(null);
                      setGpaText('');
                    }}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  >
                    {filteredStudents.map((st) => (
                      <option key={st.id} value={st.id} className="bg-white dark:bg-slate-900">
                        #{st.roll} · {language === 'bn' ? st.nameBn : st.nameEn} ({st.className}-{st.section})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'স্মারক / সিরিয়াল নং' : 'Memo / Serial No'}
                    </label>
                    <input
                      type="text"
                      value={serialNo}
                      onChange={(e) => {
                        setSerialNo(e.target.value);
                        setActiveIssuedCert(null);
                      }}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'শিক্ষাবর্ষ / সেশন' : 'Academic Session'}
                    </label>
                    <input
                      type="text"
                      value={session}
                      onChange={(e) => {
                        setSession(e.target.value);
                        setActiveIssuedCert(null);
                      }}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'ফলাফল / জিপিএ' : 'Academic Result / GPA'}
                    </label>
                    <input
                      type="text"
                      value={gpaText}
                      onChange={(e) => {
                        setGpaText(e.target.value);
                        setActiveIssuedCert(null);
                      }}
                      placeholder={autoComputedGpa || 'GPA 5.00 (A+)'}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {language === 'bn' ? 'আচরণ ও চরিত্র' : 'Conduct & Character'}
                    </label>
                    <input
                      type="text"
                      value={conduct}
                      onChange={(e) => {
                        setConduct(e.target.value);
                        setActiveIssuedCert(null);
                      }}
                      className="w-full rounded-xl glass-control px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {certType === 'Transfer Certificate'
                      ? language === 'bn'
                        ? 'বিদ্যালয় ত্যাগের কারণ'
                        : 'Reason for Leaving'
                      : language === 'bn'
                      ? 'উদ্দেশ্য / মন্তব্য'
                      : 'Purpose / Remarks'}
                  </label>
                  <textarea
                    rows={2}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setActiveIssuedCert(null);
                    }}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  />
                </div>

                {certType === 'Transfer Certificate' && (
                  <div className="space-y-2 pt-1 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={duesCleared}
                        onChange={(e) => setDuesCleared(e.target.checked)}
                        className="rounded border-slate-300 text-orange-600"
                      />
                      <span>
                        {language === 'bn'
                          ? 'বিদ্যালয়ের সকল বকেয়া ও ফি পরিশোধিত'
                          : 'All school dues and library books cleared'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-amber-700 dark:text-amber-300">
                      <input
                        type="checkbox"
                        checked={markTransferredOnTc}
                        onChange={(e) => setMarkTransferredOnTc(e.target.checked)}
                        className="rounded border-slate-300 text-orange-600"
                      />
                      <span>
                        {language === 'bn'
                          ? 'ইস্যু করলে শিক্ষার্থীকে "Transferred" হিসেবে আপডেট করুন'
                          : 'Automatically mark student status as "Transferred"'}
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-2">
                  {canIssue && (
                    <button
                      type="button"
                      disabled={issuing || !selectedStudent}
                      onClick={() => void handleIssueAndSave()}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl btn-3d-orange py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      {issuing
                        ? language === 'bn'
                          ? 'সংরক্ষণ হচ্ছে...'
                          : 'Issuing...'
                        : language === 'bn'
                        ? 'ইস্যু ও QR রেজিস্টারে সংরক্ষণ করুন'
                        : 'Issue & Register Verifiable Certificate'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl glass-control py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    {language === 'bn' ? 'A4 সার্টিফিকেট প্রিন্ট / PDF' : 'Print A4 Certificate / PDF'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Live Ornamental A4 Certificate Preview */}
            <div className="xl:col-span-8">
              {previewCert ? (
                <div className="print-surface bg-white text-slate-900 rounded-2xl shadow-xl border-4 border-double border-amber-700/80 p-6 sm:p-10 relative overflow-hidden">
                  {/* Subtle Corner Accents */}
                  <div className="border-2 border-slate-800/80 p-6 sm:p-8 relative">
                    {previewCert.status === 'Revoked' && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="text-5xl font-extrabold uppercase tracking-widest text-rose-600/20 -rotate-12 border-4 border-rose-600/25 px-6 py-2">
                          REVOKED / বাতিলকৃত
                        </span>
                      </div>
                    )}

                    {/* Header */}
                    <div className="text-center border-b-2 border-amber-700/60 pb-5">
                      {data.school?.branding?.logoDataUrl && (
                        <img
                          src={data.school.branding.logoDataUrl}
                          alt="School emblem"
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 mx-auto mb-2 object-contain"
                        />
                      )}
                      <p className="text-[11px] font-semibold tracking-widest uppercase text-amber-800">
                        {previewCert.languageMode === 'bn'
                          ? 'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার অনুমোদিত শিক্ষাপ্রতিষ্ঠান'
                          : 'Approved Educational Institution · Bangladesh'}
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 mt-1">
                        {previewCert.languageMode === 'bn' ? schoolNameBn : schoolNameEn}
                      </h2>
                      <p className="text-xs font-semibold text-slate-700 mt-0.5">
                        {previewCert.languageMode === 'bn' ? schoolNameEn : schoolNameBn}
                      </p>
                      <p className="text-xs text-slate-600 mt-1">
                        {eiinLabel}
                        {data.school?.branding?.establishedYear ? ` · Est. ${data.school.branding.establishedYear}` : ''} · {data.school?.address || 'Dhaka, Bangladesh'}
                        {data.school?.phone ? ` · ${data.school.phone}` : ''}
                      </p>
                    </div>

                    {/* Serial & Date Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-700 mt-4">
                      <span>
                        {previewCert.languageMode === 'bn' ? 'স্মারক নং:' : 'Ref / Serial:'}{' '}
                        <strong className="text-slate-950">{previewCert.serialNo}</strong>
                      </span>
                      <span>
                        {previewCert.languageMode === 'bn' ? 'ভেরিফিকেশন কোড:' : 'Verify ID:'}{' '}
                        <strong className="text-orange-800">{previewCert.certificateNo}</strong>
                      </span>
                      <span>
                        {previewCert.languageMode === 'bn' ? 'তারিখ:' : 'Date:'}{' '}
                        <strong className="text-slate-950">
                          {formatBDDate(previewCert.issueDate, previewCert.languageMode)}
                        </strong>
                      </span>
                    </div>

                    {/* Certificate Title Ribbon + Student Photo */}
                    <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                      <div className="w-20 hidden sm:block" />
                      <div className="text-center">
                        <div className="inline-block bg-gradient-to-r from-amber-700 via-orange-700 to-amber-700 text-white px-7 py-2 rounded-full shadow-sm">
                          <h3 className="font-display text-base sm:text-lg font-extrabold tracking-wide">
                            {previewCert.languageMode === 'bn'
                              ? CERT_TYPE_META[previewCert.certificateType].bn
                              : CERT_TYPE_META[previewCert.certificateType].en.toUpperCase()}
                          </h3>
                        </div>
                        <p className="text-[11px] uppercase tracking-widest text-slate-500 mt-2">
                          {previewCert.languageMode === 'bn' ? 'সংশ্লিষ্ট সকলের অবগতির জন্য' : 'TO WHOM IT MAY CONCERN'}
                        </p>
                      </div>
                      {previewPhotoUrl ? (
                        <img
                          src={previewPhotoUrl}
                          alt={previewCert.studentNameEn}
                          className="w-20 h-24 rounded-lg object-cover border-2 border-amber-700/50 shadow-xs shrink-0"
                        />
                      ) : (
                        <div className="w-20 hidden sm:block" />
                      )}
                    </div>

                    {/* Formal Body Paragraph */}
                    <div className="mt-7 text-sm sm:text-[15px] leading-8 text-slate-800 text-justify space-y-4 font-serif">
                      {previewCert.languageMode === 'bn' ? (
                        <>
                          {previewCert.certificateType === 'Testimonial' && (
                            <p>
                              এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <strong>{previewCert.studentNameBn}</strong> ({previewCert.studentNameEn}), পিতা/অভিভাবক:{' '}
                              <strong>{previewCert.guardianName}</strong>, শিক্ষার্থী আইডি:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>, এই প্রতিষ্ঠানের{' '}
                              <strong>{CLASS_BN[previewCert.className] || previewCert.className}</strong> শ্রেণির (শাখা:{' '}
                              <strong>{previewCert.section || 'A'}</strong>, বিভাগ: <strong>{previewCert.group || 'General'}</strong>, রোল:{' '}
                              <strong>{previewCert.roll}</strong>) শিক্ষাবর্ষ <strong>{previewCert.session}</strong>-এর একজন নিয়মিত শিক্ষার্থী।
                              {previewCert.gpa ? (
                                <>
                                  {' '}সে অত্র প্রতিষ্ঠানের পরীক্ষায় কৃতিত্বের সাথে <strong>{previewCert.gpa}</strong> অর্জন করেছে।
                                </>
                              ) : null}{' '}
                              আমার জানামতে তার স্বভাব ও চরিত্র <strong>{previewCert.conduct || 'উত্তম'}</strong>। বিদ্যালয়ে অধ্যয়নকালে সে রাষ্ট্র বা শৃঙ্খলাবিরোধী কোনো কর্মকাণ্ডে জড়িত ছিল না।
                            </p>
                          )}

                          {previewCert.certificateType === 'Transfer Certificate' && (
                            <p>
                              এই মর্মে ছাড়পত্র প্রদান করা যাচ্ছে যে, <strong>{previewCert.studentNameBn}</strong> ({previewCert.studentNameEn}), পিতা/অভিভাবক:{' '}
                              <strong>{previewCert.guardianName}</strong>, শিক্ষার্থী আইডি:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>, অত্র বিদ্যালয়ের{' '}
                              <strong>{CLASS_BN[previewCert.className] || previewCert.className}</strong> শ্রেণির (শাখা:{' '}
                              <strong>{previewCert.section || 'A'}</strong>, রোল: <strong>{previewCert.roll}</strong>, শিক্ষাবর্ষ:{' '}
                              <strong>{previewCert.session}</strong>) একজন নিয়মিত শিক্ষার্থী ছিল।{' '}
                              {previewCert.reason ? `বিদ্যালয় ত্যাগের কারণ: ${previewCert.reason}। ` : ''}
                              {previewCert.duesCleared
                                ? 'বিদ্যালয়ের সকল বেতন, ফি ও লাইব্রেরির পাওনা সম্পূর্ণ পরিশোধিত রয়েছে। '
                                : ''}
                              তার চরিত্র ও আচরণ <strong>{previewCert.conduct || 'উত্তম'}</strong>। তার ভবিষ্যৎ শিক্ষাজীবনের সর্বাঙ্গীণ মঙ্গল কামনা করছি।
                            </p>
                          )}

                          {previewCert.certificateType === 'Studentship' && (
                            <p>
                              এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <strong>{previewCert.studentNameBn}</strong> ({previewCert.studentNameEn}), পিতা/অভিভাবক:{' '}
                              <strong>{previewCert.guardianName}</strong>, শিক্ষার্থী আইডি:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>, বর্তমানে অত্র প্রতিষ্ঠানের{' '}
                              <strong>{CLASS_BN[previewCert.className] || previewCert.className}</strong> শ্রেণিতে (শাখা:{' '}
                              <strong>{previewCert.section || 'A'}</strong>, বিভাগ: <strong>{previewCert.group || 'General'}</strong>, রোল:{' '}
                              <strong>{previewCert.roll}</strong>, শিক্ষাবর্ষ: <strong>{previewCert.session}</strong>) নিয়মিত অধ্যয়নরত আছে।{' '}
                              {previewCert.reason ? `এই প্রত্যয়নপত্রটি ${previewCert.reason} প্রদান করা হলো।` : ''}
                            </p>
                          )}

                          {previewCert.certificateType === 'Character Certificate' && (
                            <p>
                              এই মর্মে সনদপত্র প্রদান করা যাচ্ছে যে, <strong>{previewCert.studentNameBn}</strong> ({previewCert.studentNameEn}), পিতা/অভিভাবক:{' '}
                              <strong>{previewCert.guardianName}</strong>, শ্রেণি:{' '}
                              <strong>{CLASS_BN[previewCert.className] || previewCert.className}</strong>, রোল:{' '}
                              <strong>{previewCert.roll}</strong>, শিক্ষার্থী আইডি:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>, অত্র প্রতিষ্ঠানের একজন শৃঙ্খলাপরায়ণ ও আদর্শ শিক্ষার্থী। আমার জানামতে তার নৈতিক চরিত্র ও আচরণ{' '}
                              <strong>{previewCert.conduct || 'অত্যন্ত উত্তম'}</strong> এবং সে কোনো অসামাজিক বা শৃঙ্খলাবিরোধী কাজে লিপ্ত নয়।
                            </p>
                          )}

                          <p>আমি তার জীবনের উত্তরোত্তর সাফল্য ও উজ্জ্বল ভবিষ্যৎ কামনা করি।</p>
                        </>
                      ) : (
                        <>
                          {previewCert.certificateType === 'Testimonial' && (
                            <p>
                              This is to certify that <strong>{previewCert.studentNameEn}</strong>, son/daughter of{' '}
                              <strong>{previewCert.guardianName}</strong>, bearing Student ID{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong> and Class Roll{' '}
                              <strong>#{previewCert.roll}</strong>, has been a bona fide regular student of{' '}
                              <strong>{previewCert.className}</strong> (Section: <strong>{previewCert.section || 'A'}</strong>, Group:{' '}
                              <strong>{previewCert.group || 'General'}</strong>) for Academic Session <strong>{previewCert.session}</strong>.
                              {previewCert.gpa ? (
                                <>
                                  {' '}He/She secured <strong>{previewCert.gpa}</strong> in the institutional examination.
                                </>
                              ) : null}{' '}
                              To the best of my knowledge, his/her moral character and conduct are{' '}
                              <strong>{previewCert.conduct || 'Good & Satisfactory'}</strong>.
                            </p>
                          )}

                          {previewCert.certificateType === 'Transfer Certificate' && (
                            <p>
                              This Transfer Certificate (TC) is hereby granted to <strong>{previewCert.studentNameEn}</strong>, ward of{' '}
                              <strong>{previewCert.guardianName}</strong> (Student ID:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>), who studied in{' '}
                              <strong>{previewCert.className}</strong> (Section: <strong>{previewCert.section || 'A'}</strong>, Roll:{' '}
                              <strong>#{previewCert.roll}</strong>, Session: <strong>{previewCert.session}</strong>) at this institution.{' '}
                              {previewCert.reason ? `Reason for leaving: ${previewCert.reason}. ` : ''}
                              {previewCert.duesCleared
                                ? 'All tuition fees, library books, and institutional dues have been cleared in full. '
                                : ''}
                              His/Her conduct during the stay was <strong>{previewCert.conduct || 'Good'}</strong>.
                            </p>
                          )}

                          {previewCert.certificateType === 'Studentship' && (
                            <p>
                              This is to certify that <strong>{previewCert.studentNameEn}</strong>, ward of{' '}
                              <strong>{previewCert.guardianName}</strong>, bearing Student ID{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>, is currently a regular bonafide student of{' '}
                              <strong>{previewCert.className}</strong> (Section: <strong>{previewCert.section || 'A'}</strong>, Roll:{' '}
                              <strong>#{previewCert.roll}</strong>) during the Academic Year <strong>{previewCert.session}</strong>.{' '}
                              {previewCert.reason ? `Issued for: ${previewCert.reason}.` : ''}
                            </p>
                          )}

                          {previewCert.certificateType === 'Character Certificate' && (
                            <p>
                              This is to certify that <strong>{previewCert.studentNameEn}</strong>, ward of{' '}
                              <strong>{previewCert.guardianName}</strong> (Student ID:{' '}
                              <strong className="font-mono">{previewCert.studentCode}</strong>,{' '}
                              <strong>{previewCert.className}</strong>, Roll <strong>#{previewCert.roll}</strong>), is personally known to be a disciplined student of this institution. He/She bears a{' '}
                              <strong>{previewCert.conduct || 'good moral character'}</strong> and did not take part in any activity subversive of discipline.
                            </p>
                          )}

                          <p>I wish him/her every success in all future endeavors.</p>
                        </>
                      )}
                    </div>

                    {/* Footer: QR Verification + Signatures */}
                    <div className="mt-10 pt-5 border-t border-dashed border-slate-300 flex flex-col sm:flex-row items-center justify-between gap-6">
                      <div className="flex items-center gap-3">
                        <div className="p-1.5 border border-slate-300 rounded-lg bg-white">
                          <QRCodeSVG value={verificationQrUrl(previewCert.certificateNo)} size={72} />
                        </div>
                        <div className="text-[11px] font-mono text-slate-600 space-y-0.5">
                          <p className="font-bold text-slate-900">QR DIGITAL VERIFICATION</p>
                          <p>{previewCert.certificateNo}</p>
                          <p className="text-[10px] text-slate-500">Scan to verify authenticity</p>
                        </div>
                      </div>

                      <div className="flex items-end gap-10 text-center text-xs text-slate-700 pt-6 sm:pt-0">
                        <div>
                          <div className="h-12" />
                          <div className="w-32 border-t border-slate-500 pt-1.5 font-semibold">
                            {previewCert.languageMode === 'bn' ? 'প্রস্তুতকারী / অফিস' : 'Office Assistant'}
                          </div>
                        </div>
                        <div>
                          <div className="h-12 flex items-end justify-center pb-1">
                            {data.school?.branding?.principalSignatureUrl && (
                              <img
                                src={data.school.branding.principalSignatureUrl}
                                alt="Principal signature"
                                referrerPolicy="no-referrer"
                                className="max-h-11 max-w-[140px] object-contain"
                              />
                            )}
                          </div>
                          <div className="w-44 border-t border-slate-700 pt-1.5 font-bold text-slate-950">
                            {previewCert.languageMode === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Headmaster / Principal'}
                          </div>
                          {(data.school?.branding?.principalNameBn || data.school?.branding?.principalNameEn) && (
                            <p className="text-[10px] font-medium text-slate-700">
                              {previewCert.languageMode === 'bn'
                                ? data.school.branding.principalNameBn
                                : data.school.branding.principalNameEn}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-500">
                            {previewCert.languageMode === 'bn' ? schoolNameBn : schoolNameEn}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="glass-panel rounded-2xl p-10 text-center text-xs text-slate-500">
                  {language === 'bn' ? 'সার্টিফিকেট প্রিভিউ দেখতে একজন শিক্ষার্থী নির্বাচন করুন।' : 'Select a student to preview the certificate.'}
                </div>
              )}
            </div>
          </div>

          {/* Issued Certificates Permanent Registry Table */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'ইস্যুকৃত সার্টিফিকেট রেজিস্টার (Cloud Verified)' : 'Issued Certificates Registry'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {language === 'bn'
                    ? `মোট ${data.certificates.length} টি সার্টিফিকেট ক্লাউডে সংরক্ষিত আছে`
                    : `${data.certificates.length} verifiable certificates stored in Cloud Firestore`}
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={registrySearch}
                  onChange={(e) => setRegistrySearch(e.target.value)}
                  placeholder={language === 'bn' ? 'কোড, নাম বা ধরন খুঁজুন...' : 'Search certificate no, student...'}
                  className="w-full rounded-xl glass-control pl-9 pr-3 py-1.5 text-xs"
                />
              </div>
            </div>

            {filteredRegistry.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {language === 'bn'
                  ? 'এখনও কোনো সার্টিফিকেট ইস্যু করা হয়নি। উপরের স্টুডিও থেকে "ইস্যু ও QR রেজিস্টারে সংরক্ষণ করুন" ক্লিক করুন।'
                  : 'No certificates issued yet. Issue one from the studio above to build the verifiable registry.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <tr>
                      <th className="px-4 py-3">{language === 'bn' ? 'ভেরিফিকেশন ও সিরিয়াল' : 'Verify No & Serial'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'সার্টিফিকেটের ধরন' : 'Type'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থী' : 'Student'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'তারিখ ও অবস্থা' : 'Date & Status'}</th>
                      <th className="px-4 py-3 text-right">{language === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRegistry.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono">
                          <p className="font-bold text-orange-700 dark:text-orange-400">{c.certificateNo}</p>
                          <p className="text-[11px] text-slate-500">{c.serialNo}</p>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                          {language === 'bn' ? CERT_TYPE_META[c.certificateType].bn : c.certificateType}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {language === 'bn' ? c.studentNameBn : c.studentNameEn}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {c.studentCode} · {c.className} (#{c.roll})
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono text-slate-600 dark:text-slate-300">
                            {formatBDDate(c.issueDate, language)}
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                              c.status === 'Valid'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {c.status === 'Valid' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Ban className="w-3 h-3" />
                            )}
                            {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveIssuedCert(c);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              {language === 'bn' ? 'প্রিভিউ' : 'View'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setVerifySeed(c.certificateNo);
                                setTab('verify');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              {language === 'bn' ? 'যাচাই' : 'Verify'}
                            </button>
                            {canIssue && c.status === 'Valid' && (
                              <button
                                type="button"
                                onClick={() => void handleRevoke(c)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-500/10 cursor-pointer"
                                title={language === 'bn' ? 'বাতিল (Revoke)' : 'Revoke'}
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteRecord('certificates', c.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: BOARD MARKSHEET & TABULATION ================= */}
      {tab === 'marksheet' && <BoardMarksheetStudio />}

      {/* ================= TAB 3: QR VERIFICATION PORTAL ================= */}
      {tab === 'verify' && <DocumentVerificationPortal initialCode={verifySeed} />}
    </div>
  );
};
