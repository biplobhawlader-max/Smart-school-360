import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Monitor,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { InstitutionLogo } from '../components/InstitutionLogo';
import { SchoolTvDisplayMode } from '../components/SchoolTvDisplayMode';
import { UserPhotoUploader } from '../components/UserPhotoUploader';
import { useSchool } from '../context/SchoolContext';
import { ASSETS } from '../lib/seedData';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  formatBDT,
  formatNumber,
  getTodayISO,
  SECTIONS_LIST,
  toBnDigits,
} from '../lib/utils';
import { AdmissionApplication } from '../types';

type AdmissionsTab = 'portal' | 'merit' | 'tv';

interface AdmissionsModuleProps {
  initialTab?: AdmissionsTab;
  autoLaunchTv?: boolean;
}

const STATUS_LIST: AdmissionApplication['status'][] = [
  'Submitted',
  'Under Review',
  'Admit Issued',
  'Selected',
  'Waiting',
  'Enrolled',
  'Rejected',
];

const STATUS_LABELS: Record<AdmissionApplication['status'], { bn: string; en: string; color: string }> = {
  Submitted: { bn: 'আবেদন গৃহীত', en: 'Submitted', color: 'text-slate-700 dark:text-slate-300' },
  'Under Review': { bn: 'যাচাইাধীন', en: 'Under Review', color: 'text-blue-700 dark:text-blue-400' },
  'Admit Issued': { bn: 'প্রবেশপত্র ইস্যু', en: 'Admit Issued', color: 'text-indigo-700 dark:text-indigo-400' },
  Selected: { bn: 'মেধাতালিকায় নির্বাচিত', en: 'Merit Selected', color: 'text-orange-700 dark:text-orange-400' },
  Waiting: { bn: 'অপেক্ষমাণ তালিকা', en: 'Waiting List', color: 'text-amber-700 dark:text-amber-400' },
  Enrolled: { bn: 'ভর্তি সম্পন্ন', en: 'Enrolled', color: 'text-emerald-700 dark:text-emerald-400' },
  Rejected: { bn: 'বাতিল', en: 'Rejected', color: 'text-rose-700 dark:text-rose-400' },
};

export const AdmissionsModule: React.FC<AdmissionsModuleProps> = ({
  initialTab = 'portal',
  autoLaunchTv = false,
}) => {
  const {
    data,
    language,
    effectiveRole,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
  } = useSchool();

  const isAdmin = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);
  const isStaff = isAdmin || effectiveRole === 'teacher';

  const [activeTab, setActiveTab] = useState<AdmissionsTab>(autoLaunchTv ? 'tv' : initialTab);
  const [showForm, setShowForm] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AdmissionApplication['status']>('All');

  // Merit tab state
  const [meritClass, setMeritClass] = useState<string>('Class 6');
  const [seatQuota, setSeatQuota] = useState<number>(40);
  const [examFullMarks, setExamFullMarks] = useState<number>(100);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [rankingBusy, setRankingBusy] = useState(false);
  const [printMeritView, setPrintMeritView] = useState(false);

  // Modals: Slip/Admit preview & Enroll confirmation
  const [slipApp, setSlipApp] = useState<AdmissionApplication | null>(null);
  const [enrollTarget, setEnrollTarget] = useState<AdmissionApplication | null>(null);
  const [enrollSection, setEnrollSection] = useState<string>('A');
  const [enrollRoll, setEnrollRoll] = useState<number>(1);
  const [enrolling, setEnrolling] = useState<boolean>(false);

  // Application Form State
  const academicYear = data.school?.academicYear || String(new Date().getFullYear());
  const [form, setForm] = useState({
    applicantNameBn: '',
    applicantNameEn: '',
    targetClass: 'Class 6',
    group: 'General' as AdmissionApplication['group'],
    gender: 'Male' as AdmissionApplication['gender'],
    dob: '',
    bloodGroup: 'O+',
    birthRegNo: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelation: 'Father',
    address: '',
    previousSchool: '',
    previousGpa: '',
    photoUrl: '',
    applicationFee: 300,
    paymentMethod: 'bKash' as AdmissionApplication['paymentMethod'],
    paymentTrxId: '',
  });

  const sortedApplications = useMemo(() => {
    return [...data.admissions].sort((a, b) =>
      (b.appliedDate || '').localeCompare(a.appliedDate || '') ||
      b.applicationNo.localeCompare(a.applicationNo)
    );
  }, [data.admissions]);

  const filteredApplications = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return sortedApplications.filter((app) => {
      if (classFilter !== 'All' && app.targetClass !== classFilter) return false;
      if (statusFilter !== 'All' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.applicationNo.toLowerCase().includes(q) ||
        app.applicantNameBn.toLowerCase().includes(q) ||
        app.applicantNameEn.toLowerCase().includes(q) ||
        app.guardianName.toLowerCase().includes(q) ||
        app.guardianPhone.toLowerCase().includes(q) ||
        (app.paymentTrxId || '').toLowerCase().includes(q)
      );
    });
  }, [sortedApplications, classFilter, statusFilter, searchText]);

  const kpis = useMemo(() => {
    const total = data.admissions.length;
    const pendingReview = data.admissions.filter((a) =>
      ['Submitted', 'Under Review', 'Admit Issued'].includes(a.status)
    ).length;
    const selected = data.admissions.filter((a) => a.status === 'Selected').length;
    const enrolled = data.admissions.filter((a) => a.status === 'Enrolled').length;
    return { total, pendingReview, selected, enrolled };
  }, [data.admissions]);

  const meritClassApps = useMemo(() => {
    return data.admissions
      .filter((a) => a.targetClass === meritClass && a.status !== 'Rejected')
      .sort((a, b) => {
        const rankA = a.meritRank && a.meritRank > 0 ? a.meritRank : 99999;
        const rankB = b.meritRank && b.meritRank > 0 ? b.meritRank : 99999;
        if (rankA !== rankB) return rankA - rankB;
        const scoreA = a.examScore ?? -1;
        const scoreB = b.examScore ?? -1;
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.applicationNo.localeCompare(b.applicationNo);
      });
  }, [data.admissions, meritClass]);

  const generateNextApplicationNo = () => {
    const prefix = `ADM-${academicYear}-`;
    const maxNum = data.admissions.reduce((max, item) => {
      if (item.applicationNo.startsWith(prefix)) {
        const n = parseInt(item.applicationNo.slice(prefix.length), 10);
        if (!Number.isNaN(n) && n > max) return n;
      }
      return max;
    }, 1000);
    return `${prefix}${maxNum + 1}`;
  };

  const suggestNextRoll = (cls: string, sec: string) => {
    const rolls = data.students
      .filter((s) => s.className === cls && s.section === sec && s.status === 'Active')
      .map((s) => s.roll);
    return rolls.length > 0 ? Math.max(...rolls) + 1 : 1;
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const appNo = generateNextApplicationNo();
      const paymentStatus: AdmissionApplication['paymentStatus'] =
        form.paymentMethod === 'Unpaid'
          ? 'Unpaid'
          : isAdmin && form.paymentMethod === 'Cash'
          ? 'Verified'
          : 'Pending Verification';

      const payload: Record<string, unknown> = {
        applicationNo: appNo,
        academicYear,
        applicantNameBn: form.applicantNameBn.trim().slice(0, 120),
        applicantNameEn: (form.applicantNameEn.trim() || form.applicantNameBn.trim()).slice(0, 120),
        targetClass: form.targetClass,
        group: form.group,
        gender: form.gender,
        dob: form.dob.trim().slice(0, 30),
        bloodGroup: form.bloodGroup.trim().slice(0, 10),
        birthRegNo: form.birthRegNo.trim().slice(0, 40),
        guardianName: form.guardianName.trim().slice(0, 120),
        guardianPhone: form.guardianPhone.trim().slice(0, 30),
        guardianRelation: form.guardianRelation.trim().slice(0, 40),
        address: form.address.trim().slice(0, 250),
        previousSchool: form.previousSchool.trim().slice(0, 150),
        previousGpa: form.previousGpa.trim().slice(0, 20),
        photoUrl: form.photoUrl,
        applicationFee: Math.max(0, Math.min(100000, Number(form.applicationFee) || 0)),
        paymentMethod: form.paymentMethod,
        paymentTrxId: form.paymentTrxId.trim().slice(0, 60),
        paymentStatus,
        status: 'Submitted',
        appliedDate: getTodayISO(),
      };

      const id = await createRecord('admissions', payload);
      await logAudit('Create Admission Application', 'admissions', `${appNo} - ${form.applicantNameEn || form.applicantNameBn} (${form.targetClass})`);

      pushToast({
        title: language === 'bn' ? 'অনলাইন ভর্তি আবেদন জমা হয়েছে' : 'Admission Application Submitted',
        message: `${appNo} · ${form.applicantNameBn}`,
        type: 'success',
      });

      setSlipApp({
        ...(payload as unknown as AdmissionApplication),
        id,
        schoolId: data.school?.schoolId || '',
        ownerUid: '',
        linkedUserUids: [],
      });

      setForm({
        applicantNameBn: '',
        applicantNameEn: '',
        targetClass: form.targetClass,
        group: 'General',
        gender: 'Male',
        dob: '',
        bloodGroup: 'O+',
        birthRegNo: '',
        guardianName: '',
        guardianPhone: '',
        guardianRelation: 'Father',
        address: '',
        previousSchool: '',
        previousGpa: '',
        photoUrl: '',
        applicationFee: 300,
        paymentMethod: 'bKash',
        paymentTrxId: '',
      });
      setShowForm(false);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আবেদন সংরক্ষণ ব্যর্থ' : 'Failed to Submit Application',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyPayment = async (app: AdmissionApplication) => {
    if (!isAdmin) return;
    try {
      await updateRecord('admissions', app.id, {
        paymentStatus: 'Verified',
        status: app.status === 'Submitted' ? 'Admit Issued' : app.status,
      });
      await logAudit('Verify Admission Fee', 'admissions', `${app.applicationNo} payment verified`);
      pushToast({
        title: language === 'bn' ? 'আবেদন ফি ভেরিফাই সম্পন্ন' : 'Application Fee Verified',
        message: `${app.applicationNo} — ${language === 'bn' ? 'প্রবেশপত্র প্রস্তুত' : 'Admit card ready'}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আপডেট ব্যর্থ' : 'Update failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleStatusChange = async (
    app: AdmissionApplication,
    nextStatus: AdmissionApplication['status']
  ) => {
    if (!isStaff || nextStatus === 'Enrolled') return;
    try {
      await updateRecord('admissions', app.id, { status: nextStatus });
      pushToast({
        title: language === 'bn' ? 'আবেদনের অবস্থা পরিবর্তিত' : 'Application Status Updated',
        message: `${app.applicationNo} → ${STATUS_LABELS[nextStatus][language]}`,
        type: 'info',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'স্ট্যাটাস পরিবর্তন ব্যর্থ' : 'Status change failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const openEnrollModal = (app: AdmissionApplication) => {
    setEnrollTarget(app);
    const sec = app.assignedSection || 'A';
    setEnrollSection(sec);
    setEnrollRoll(suggestNextRoll(app.targetClass, sec));
  };

  const enrollSingleApplicant = async (
    app: AdmissionApplication,
    section: string,
    roll: number
  ): Promise<string> => {
    const yearShort = academicYear.slice(-2) || '26';
    const classNum = app.targetClass.replace(/\D/g, '') || '06';
    const randSuffix = String(Math.floor(100 + Math.random() * 899));
    const studentCode = `SS${yearShort}${classNum.padStart(2, '0')}${String(roll).padStart(2, '0')}${randSuffix}`.slice(0, 20);

    const newStudentId = await createRecord('students', {
      studentCode,
      nameBn: app.applicantNameBn,
      nameEn: app.applicantNameEn,
      className: app.targetClass,
      section,
      group: app.group,
      roll,
      gender: app.gender,
      dob: app.dob || '',
      bloodGroup: app.bloodGroup || '',
      guardianName: app.guardianName,
      guardianPhone: app.guardianPhone,
      guardianRelation: app.guardianRelation || 'Guardian',
      address: app.address || '',
      previousSchool: app.previousSchool || '',
      photoUrl: app.photoUrl || '',
      status: 'Active',
      admissionDate: getTodayISO(),
    });

    await updateRecord('admissions', app.id, {
      status: 'Enrolled',
      assignedSection: section,
      assignedRoll: roll,
      enrolledStudentId: newStudentId,
    });

    return studentCode;
  };

  const handleConfirmEnroll = async () => {
    if (!enrollTarget || !isAdmin) return;
    setEnrolling(true);
    try {
      const code = await enrollSingleApplicant(enrollTarget, enrollSection, enrollRoll);
      await logAudit(
        'Enroll Applicant to Student',
        'admissions',
        `${enrollTarget.applicationNo} -> Student ${code} (${enrollTarget.targetClass} ${enrollSection}, Roll ${enrollRoll})`
      );
      pushToast({
        title: language === 'bn' ? 'শিক্ষার্থী হিসেবে ভর্তি সম্পন্ন!' : 'Applicant Enrolled as Student!',
        message: `${enrollTarget.applicantNameBn} · ID: ${code} · Roll: ${enrollRoll}`,
        type: 'success',
      });
      setEnrollTarget(null);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ভর্তি প্রক্রিয়া ব্যর্থ' : 'Enrollment Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setEnrolling(false);
    }
  };

  const handleSaveScoreAndAutoRank = async () => {
    if (!isStaff || meritClassApps.length === 0) return;
    setRankingBusy(true);
    try {
      // Combine existing scores with current draft inputs
      const evaluated = meritClassApps.map((app) => {
        const draftVal = scoreDrafts[app.id];
        const parsedScore =
          draftVal !== undefined && draftVal !== ''
            ? Math.max(0, Math.min(examFullMarks, Number(draftVal)))
            : app.examScore;
        const prevGpaNum = parseFloat(app.previousGpa || '0') || 0;
        return { app, score: parsedScore, prevGpaNum };
      });

      const scored = evaluated
        .filter((e) => typeof e.score === 'number' && !Number.isNaN(e.score))
        .sort((a, b) => {
          const diff = (b.score ?? 0) - (a.score ?? 0);
          if (diff !== 0) return diff;
          if (b.prevGpaNum !== a.prevGpaNum) return b.prevGpaNum - a.prevGpaNum;
          return a.app.applicationNo.localeCompare(b.app.applicationNo);
        });

      let updatedCount = 0;
      for (let i = 0; i < scored.length; i += 1) {
        const { app, score } = scored[i];
        const rank = i + 1;
        if (app.status === 'Enrolled') continue;
        const nextStatus: AdmissionApplication['status'] =
          rank <= seatQuota ? 'Selected' : 'Waiting';
        await updateRecord('admissions', app.id, {
          examScore: score,
          examFullMarks,
          meritRank: rank,
          status: nextStatus,
        });
        updatedCount += 1;
      }

      await logAudit(
        'Generate Admission Merit List',
        'admissions',
        `${meritClass}: ranked ${updatedCount} applicants (Seat Quota: ${seatQuota})`
      );

      pushToast({
        title: language === 'bn' ? 'মেধাতালিকা স্বয়ংক্রিয়ভাবে হালনাগাদ হয়েছে' : 'Merit List Auto-Ranked',
        message:
          language === 'bn'
            ? `${toBnDigits(updatedCount)} জন আবেদনকারীর মেধাক্রম নির্ধারিত হয়েছে (আসন: ${toBnDigits(seatQuota)})।`
            : `Ranked ${updatedCount} applicants for ${meritClass} (Seat quota: ${seatQuota}).`,
        type: 'success',
      });
      setScoreDrafts({});
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'মেধাতালিকা তৈরি ব্যর্থ' : 'Merit Ranking Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setRankingBusy(false);
    }
  };

  const handleBulkEnrollSelected = async () => {
    if (!isAdmin) return;
    const toEnroll = meritClassApps.filter((a) => a.status === 'Selected');
    if (toEnroll.length === 0) return;
    setRankingBusy(true);
    try {
      let nextRoll = suggestNextRoll(meritClass, 'A');
      for (const app of toEnroll) {
        await enrollSingleApplicant(app, 'A', nextRoll);
        nextRoll += 1;
      }
      await logAudit(
        'Bulk Enroll Selected Applicants',
        'admissions',
        `Enrolled ${toEnroll.length} selected applicants into ${meritClass} Section A`
      );
      pushToast({
        title: language === 'bn' ? 'সকল নির্বাচিত শিক্ষার্থী ভর্তি সম্পন্ন' : 'Bulk Enrollment Completed',
        message:
          language === 'bn'
            ? `${toBnDigits(toEnroll.length)} জন শিক্ষার্থী মূল ডাটাবেসে যুক্ত হয়েছে।`
            : `${toEnroll.length} selected applicants enrolled into Students registry.`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'বাল্ক ভর্তি ব্যর্থ' : 'Bulk Enrollment Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setRankingBusy(false);
    }
  };

  const handleExportList = (format: 'csv' | 'excel') => {
    const headers = [
      'Application No',
      'Name (BN)',
      'Name (EN)',
      'Class',
      'Group',
      'Guardian',
      'Phone',
      'Fee (BDT)',
      'Payment Status',
      'Exam Score',
      'Merit Rank',
      'Status',
    ];
    const rows = filteredApplications.map((a) => [
      a.applicationNo,
      a.applicantNameBn,
      a.applicantNameEn,
      a.targetClass,
      a.group,
      a.guardianName,
      a.guardianPhone,
      a.applicationFee,
      a.paymentStatus,
      a.examScore ?? '—',
      a.meritRank ?? '—',
      a.status,
    ]);
    if (format === 'csv') {
      exportToCSV(`admissions_${academicYear}.csv`, headers, rows);
    } else {
      exportToExcel(`admissions_${academicYear}.xls`, `Admissions ${academicYear}`, headers, rows);
    }
  };

  const schoolName =
    language === 'bn'
      ? data.school?.nameBn || data.school?.nameEn || 'Smart School 360'
      : data.school?.nameEn || data.school?.nameBn || 'Smart School 360';
  const eiinDisplay = data.school?.eiin
    ? data.school.eiin.toUpperCase().startsWith('EIIN')
      ? data.school.eiin
      : `EIIN-${data.school.eiin}`
    : 'EIIN-197116';

  return (
    <div className="space-y-6">
      {/* Header & Module Mode Switcher */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl lg:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {language === 'bn'
              ? 'অনলাইন ভর্তি পোর্টাল ও স্কুল রিসেপশন টিভি ডিসপ্লে'
              : 'Online Admission Portal & Reception TV Display'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {language === 'bn'
              ? 'ডিজিটাল ভর্তি আবেদন, প্রবেশপত্র ও QR স্লিপ, স্বয়ংক্রিয় মেধাতালিকা, ১-ক্লিক ভর্তি এবং স্মার্ট টিভি নোটিশ বোর্ড।'
              : 'Digital admission applications, QR admit slips, auto-ranked merit lists, 1-click student enrollment, and lobby TV signage.'}
          </p>
        </div>

        {/* Interactive Segmented Control */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl glass-control self-start">
          <button
            type="button"
            onClick={() => setActiveTab('portal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'portal'
                ? 'btn-3d-orange'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'ভর্তি আবেদন ও তালিকা' : 'Admissions Portal'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('merit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'merit'
                ? 'btn-3d-orange'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'মেধাতালিকা ও ভর্তি পরীক্ষা' : 'Merit & Selection'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('tv')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'tv'
                ? 'btn-3d-orange'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'টিভি ডিসপ্লে মোড' : 'Reception TV Mode'}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ONLINE ADMISSION PORTAL & REGISTRY */}
      {activeTab === 'portal' && (
        <div className="space-y-5">
          {/* 4-Column Tabular KPI Strip */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 grid grid-cols-2 lg:grid-cols-4 gap-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মোট ভর্তি আবেদন' : 'Total Applications'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {formatNumber(kpis.total, language)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'যাচাই / প্রবেশপত্র স্তর' : 'In Review / Admit'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-blue-600 dark:text-blue-400">
                {formatNumber(kpis.pendingReview, language)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মেধাতালিকায় নির্বাচিত' : 'Merit Selected'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-orange-600 dark:text-orange-400">
                {formatNumber(kpis.selected, language)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'চূড়ান্ত ভর্তি সম্পন্ন' : 'Enrolled to Students'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatNumber(kpis.enrolled, language)}
              </p>
            </div>
          </div>

          {/* Toolbar */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={
                    language === 'bn'
                      ? 'আবেদন নম্বর, নাম, ফোন বা TrxID খুঁজুন...'
                      : 'Search app no, name, phone, or TrxID...'
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | AdmissionApplication['status'])}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল অবস্থা' : 'All Statuses'}</option>
                {STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st][language]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportList('csv')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportList('excel')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setShowForm((prev) => !prev)}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>
                  {showForm
                    ? language === 'bn'
                      ? 'ফর্ম বন্ধ করুন'
                      : 'Close Form'
                    : language === 'bn'
                    ? 'নতুন ভর্তি আবেদন'
                    : 'New Admission Form'}
                </span>
              </button>
            </div>
          </div>

          {/* Online Admission Form */}
          {showForm && (
            <form
              onSubmit={handleSubmitApplication}
              className="no-print glass-panel rounded-2xl border border-orange-200/80 dark:border-orange-900/45 p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn'
                    ? `অনলাইন ভর্তি আবেদন ফরম — শিক্ষাবর্ষ ${toBnDigits(academicYear)}`
                    : `Online Admission Application Form — Session ${academicYear}`}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'জমা দেওয়ার সাথে সাথে QR ট্র্যাকিং স্লিপ তৈরি হবে'
                    : 'Generates verifiable QR tracking slip upon submission'}
                </span>
              </div>

              <UserPhotoUploader
                value={form.photoUrl}
                onChange={(next) => setForm((p) => ({ ...p, photoUrl: next }))}
                language={language}
                fallbackSrc={ASSETS.studentAvatar}
                labelBn="আবেদনকারীর পাসপোর্ট সাইজ ছবি"
                labelEn="Applicant Passport Photo"
                disabled={saving}
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শিক্ষার্থীর নাম (বাংলায়) *' : 'Applicant Name (Bangla) *'}
                  </label>
                  <input
                    required
                    value={form.applicantNameBn}
                    onChange={(e) => setForm({ ...form, applicantNameBn: e.target.value })}
                    placeholder="যেমন: তানভীর আহমেদ"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শিক্ষার্থীর নাম (ইংরেজিতে) *' : 'Applicant Name (English) *'}
                  </label>
                  <input
                    required
                    value={form.applicantNameEn}
                    onChange={(e) => setForm({ ...form, applicantNameEn: e.target.value })}
                    placeholder="e.g. Tanvir Ahmed"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'ভর্তিচ্ছু শ্রেণি *' : 'Applying for Class *'}
                  </label>
                  <select
                    value={form.targetClass}
                    onChange={(e) => setForm({ ...form, targetClass: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    {CLASSES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {language === 'bn' ? CLASS_BN[c] || c : c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'বিভাগ (Group)' : 'Group'}
                  </label>
                  <select
                    value={form.group}
                    onChange={(e) =>
                      setForm({ ...form, group: e.target.value as AdmissionApplication['group'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    <option value="General">General</option>
                    <option value="Science">Science</option>
                    <option value="Humanities">Humanities</option>
                    <option value="Business Studies">Business Studies</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'লিঙ্গ' : 'Gender'}
                  </label>
                  <select
                    value={form.gender}
                    onChange={(e) =>
                      setForm({ ...form, gender: e.target.value as AdmissionApplication['gender'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Male">{language === 'bn' ? 'ছাত্র (Male)' : 'Male'}</option>
                    <option value="Female">{language === 'bn' ? 'ছাত্রী (Female)' : 'Female'}</option>
                    <option value="Other">{language === 'bn' ? 'অন্যান্য (Other)' : 'Other'}</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'জন্ম তারিখ' : 'Date of Birth'}
                  </label>
                  <input
                    type="date"
                    value={form.dob}
                    onChange={(e) => setForm({ ...form, dob: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'জন্ম নিবন্ধন নম্বর' : 'Birth Reg. No.'}
                  </label>
                  <input
                    value={form.birthRegNo}
                    onChange={(e) => setForm({ ...form, birthRegNo: e.target.value })}
                    placeholder="17-digit BRN"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'রক্তের গ্রুপ' : 'Blood Group'}
                  </label>
                  <select
                    value={form.bloodGroup}
                    onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'অভিভাবকের নাম *' : 'Guardian Name *'}
                  </label>
                  <input
                    required
                    value={form.guardianName}
                    onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                    placeholder={language === 'bn' ? 'পিতা/মাতার নাম' : 'Father / Mother Name'}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'অভিভাবকের মোবাইল *' : 'Guardian Mobile *'}
                  </label>
                  <input
                    required
                    value={form.guardianPhone}
                    onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                    placeholder="017XXXXXXXX"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'পূর্ববর্তী প্রতিষ্ঠান' : 'Previous School'}
                  </label>
                  <input
                    value={form.previousSchool}
                    onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                    placeholder={language === 'bn' ? 'পূর্বের বিদ্যালয়ের নাম' : 'Previous school name'}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'পূর্ববর্তী ফলাফল / GPA' : 'Previous GPA / Result'}
                  </label>
                  <input
                    value={form.previousGpa}
                    onChange={(e) => setForm({ ...form, previousGpa: e.target.value })}
                    placeholder="e.g. 5.00"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'ঠিকানা' : 'Present Address'}
                  </label>
                  <input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder={language === 'bn' ? 'গ্রাম/মহল্লা, উপজেলা, জেলা' : 'House, Road, Thana, District'}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'আবেদন ফি ও পেমেন্ট মাধ্যম' : 'Fee & Payment Method'}
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={form.applicationFee}
                      onChange={(e) =>
                        setForm({ ...form, applicationFee: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={form.paymentMethod}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          paymentMethod: e.target.value as AdmissionApplication['paymentMethod'],
                        })
                      }
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-slate-900 dark:text-slate-100"
                    >
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Bank">Bank</option>
                      <option value="Cash">Cash</option>
                      <option value="Unpaid">Pay Later</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'ট্রানজেকশন আইডি (TrxID)' : 'Transaction ID (TrxID)'}
                  </label>
                  <input
                    value={form.paymentTrxId}
                    onChange={(e) => setForm({ ...form, paymentTrxId: e.target.value })}
                    placeholder="e.g. BK98X42K1P"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-3d-orange rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? language === 'bn'
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Submitting...'
                    : language === 'bn'
                    ? 'আবেদন জমা দিন'
                    : 'Submit Application'}
                </button>
              </div>
            </form>
          )}

          {/* Application Registry Table */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {filteredApplications.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {language === 'bn'
                    ? 'এখনো কোনো ভর্তি আবেদন পাওয়া যায়নি'
                    : 'No admission applications found'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'উপরের "নতুন ভর্তি আবেদন" বাটনে ক্লিক করে নতুন শিক্ষার্থীর ডিজিটাল আবেদন যুক্ত করুন।'
                    : 'Click "New Admission Form" above to submit an online student admission application.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{language === 'bn' ? 'প্রথম আবেদন যুক্ত করুন' : 'Create First Application'}</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'আবেদন নং ও আবেদনকারী' : 'Application & Applicant'}
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'শ্রেণি ও অভিভাবক' : 'Class & Guardian'}
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'ফি ও পেমেন্ট' : 'Fee & Payment'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'নম্বর / মেধাক্রম' : 'Score / Rank'}
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'অবস্থা' : 'Status'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'কার্যক্রম' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {filteredApplications.map((app) => (
                      <tr
                        key={app.id}
                        className="hover:bg-orange-50/40 dark:hover:bg-slate-900/40 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <img
                              src={app.photoUrl || ASSETS.studentAvatar}
                              alt={app.applicantNameEn}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {language === 'bn' ? app.applicantNameBn : app.applicantNameEn}
                              </p>
                              <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                {app.applicationNo} · {formatBDDate(app.appliedDate, language)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {language === 'bn' ? CLASS_BN[app.targetClass] || app.targetClass : app.targetClass}{' '}
                            · {app.group}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {app.guardianName} · <span className="font-mono">{app.guardianPhone}</span>
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {formatBDT(app.applicationFee, language)} · {app.paymentMethod}
                          </p>
                          <p
                            className={`text-[11px] font-medium ${
                              app.paymentStatus === 'Verified'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : app.paymentStatus === 'Pending Verification'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {app.paymentStatus}
                            {app.paymentTrxId ? ` · ${app.paymentTrxId}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {typeof app.examScore === 'number' ? (
                            <>
                              <p className="font-bold text-slate-900 dark:text-white">
                                {app.examScore}/{app.examFullMarks || 100}
                              </p>
                              {app.meritRank ? (
                                <p className="text-[11px] text-orange-600 dark:text-orange-400 font-semibold">
                                  #{app.meritRank}
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isStaff && app.status !== 'Enrolled' ? (
                            <select
                              value={app.status}
                              onChange={(e) =>
                                void handleStatusChange(
                                  app,
                                  e.target.value as AdmissionApplication['status']
                                )
                              }
                              className={`rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold ${STATUS_LABELS[app.status].color}`}
                            >
                              {STATUS_LIST.filter((s) => s !== 'Enrolled').map((st) => (
                                <option key={st} value={st}>
                                  {STATUS_LABELS[st][language]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={`font-semibold ${STATUS_LABELS[app.status].color}`}>
                              {STATUS_LABELS[app.status][language]}
                              {app.status === 'Enrolled' && app.assignedRoll
                                ? ` · ${app.assignedSection || 'A'}-${app.assignedRoll}`
                                : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSlipApp(app)}
                              title={language === 'bn' ? 'প্রবেশপত্র ও ট্র্যাকিং স্লিপ' : 'Admit / Tracking Slip'}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{language === 'bn' ? 'স্লিপ' : 'Slip'}</span>
                            </button>

                            {isAdmin && app.paymentStatus !== 'Verified' && (
                              <button
                                type="button"
                                onClick={() => void handleVerifyPayment(app)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1.5 font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{language === 'bn' ? 'ফি যাচাই' : 'Verify Fee'}</span>
                              </button>
                            )}

                            {isAdmin && app.status !== 'Enrolled' && app.status !== 'Rejected' && (
                              <button
                                type="button"
                                onClick={() => openEnrollModal(app)}
                                className="inline-flex items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white px-2.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>{language === 'bn' ? 'ভর্তি করুন' : 'Enroll'}</span>
                              </button>
                            )}

                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteRecord('admissions', app.id)}
                                title={language === 'bn' ? 'মুছুন' : 'Delete'}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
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

      {/* TAB 2: ENTRANCE EXAM SCORES, AUTO MERIT LIST & BULK ENROLL */}
      {activeTab === 'merit' && (
        <div className="space-y-5">
          {/* Controls */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-wrap items-end justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {language === 'bn' ? 'শ্রেণি নির্বাচন' : 'Select Class'}
                </label>
                <select
                  value={meritClass}
                  onChange={(e) => setMeritClass(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {CLASSES_LIST.map((c) => (
                    <option key={c} value={c}>
                      {language === 'bn' ? CLASS_BN[c] || c : c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {language === 'bn' ? 'আসন সংখ্যা (মেধাতালিকা কোটা)' : 'Seat Quota (Merit Cutoff)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={seatQuota}
                  onChange={(e) => setSeatQuota(Math.max(1, Number(e.target.value) || 1))}
                  className="w-28 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {language === 'bn' ? 'ভর্তি পরীক্ষার পূর্ণমান' : 'Entrance Full Marks'}
                </label>
                <input
                  type="number"
                  min={10}
                  max={200}
                  value={examFullMarks}
                  onChange={(e) => setExamFullMarks(Math.max(10, Number(e.target.value) || 100))}
                  className="w-28 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isStaff && (
                <button
                  type="button"
                  disabled={rankingBusy || meritClassApps.length === 0}
                  onClick={() => void handleSaveScoreAndAutoRank()}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                >
                  <Award className="w-4 h-4" />
                  <span>
                    {rankingBusy
                      ? language === 'bn'
                        ? 'হালনাগাদ হচ্ছে...'
                        : 'Processing...'
                      : language === 'bn'
                      ? 'নম্বর সেভ ও মেধাক্রম তৈরি করুন'
                      : 'Save Scores & Auto-Rank'}
                  </span>
                </button>
              )}

              {isAdmin && meritClassApps.some((a) => a.status === 'Selected') && (
                <button
                  type="button"
                  disabled={rankingBusy}
                  onClick={() => void handleBulkEnrollSelected()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {language === 'bn' ? 'নির্বাচিতদের একসাথে ভর্তি করুন' : 'Bulk Enroll Selected'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPrintMeritView(true);
                  window.setTimeout(() => window.print(), 150);
                }}
                disabled={meritClassApps.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{language === 'bn' ? 'মেধাতালিকা প্রিন্ট' : 'Print Merit Notice'}</span>
              </button>
            </div>
          </div>

          {/* Merit Score Table */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {meritClassApps.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? `${CLASS_BN[meritClass] || meritClass}-এর জন্য এখনো কোনো সক্রিয় ভর্তি আবেদন নেই।`
                  : `No active admission applications found for ${meritClass}.`}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'মেধাক্রম' : 'Rank'}</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'আবেদন নং' : 'App No'}</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'শিক্ষার্থীর নাম' : 'Applicant'}</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'পূর্বের GPA' : 'Prev GPA'}</th>
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? `ভর্তি পরীক্ষার নম্বর (/${toBnDigits(examFullMarks)})` : `Exam Score (/${examFullMarks})`}
                      </th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'ফলাফল' : 'Selection'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {meritClassApps.map((app) => {
                      const draftVal =
                        scoreDrafts[app.id] !== undefined
                          ? scoreDrafts[app.id]
                          : app.examScore !== undefined
                          ? String(app.examScore)
                          : '';
                      return (
                        <tr key={app.id}>
                          <td className="py-3 px-4 font-mono tabular-nums font-bold text-orange-600 dark:text-orange-400">
                            {app.meritRank ? `#${app.meritRank}` : '—'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {app.applicationNo}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {language === 'bn' ? app.applicantNameBn : app.applicantNameEn}
                            </p>
                            <p className="text-[11px] text-slate-500">{app.guardianName}</p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {app.previousGpa || '—'}
                          </td>
                          <td className="py-3 px-4">
                            {isStaff && app.status !== 'Enrolled' ? (
                              <input
                                type="number"
                                min={0}
                                max={examFullMarks}
                                step="0.5"
                                value={draftVal}
                                onChange={(e) =>
                                  setScoreDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                                }
                                placeholder="0-100"
                                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <span className="font-mono tabular-nums font-bold">
                                {app.examScore ?? '—'}
                              </span>
                            )}
                          </td>
                          <td className={`py-3 px-4 font-semibold ${STATUS_LABELS[app.status].color}`}>
                            {STATUS_LABELS[app.status][language]}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Printable A4 Official Merit List Sheet */}
          {printMeritView && (
            <div className="bg-white text-slate-900 p-8 rounded-2xl border border-slate-300 space-y-6">
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                <div className="flex items-center gap-3">
                  <InstitutionLogo
                    src={data.school?.branding?.logoDataUrl}
                    alt={schoolName}
                    size="lg"
                  />
                  <div>
                    <h2 className="text-xl font-bold">{schoolName}</h2>
                    <p className="text-xs text-slate-600">
                      {eiinDisplay} · {data.school?.address || ''}
                    </p>
                  </div>
                </div>
                <div className="text-right text-xs">
                  <p className="font-bold">
                    {language === 'bn' ? 'ভর্তি পরীক্ষার চূড়ান্ত মেধাতালিকা' : 'Official Admission Merit List'}
                  </p>
                  <p>
                    {language === 'bn' ? CLASS_BN[meritClass] || meritClass : meritClass} ·{' '}
                    {language === 'bn' ? 'শিক্ষাবর্ষ' : 'Session'} {academicYear}
                  </p>
                  <p>{formatBDDate(getTodayISO(), language)}</p>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-400 p-2 text-center">মেধাক্রম / Rank</th>
                    <th className="border border-slate-400 p-2 text-left">আবেদন নং / App No</th>
                    <th className="border border-slate-400 p-2 text-left">আবেদনকারীর নাম / Name</th>
                    <th className="border border-slate-400 p-2 text-left">অভিভাবক / Guardian</th>
                    <th className="border border-slate-400 p-2 text-right">নম্বর / Score</th>
                    <th className="border border-slate-400 p-2 text-center">অবস্থা / Status</th>
                  </tr>
                </thead>
                <tbody>
                  {meritClassApps.map((app) => (
                    <tr key={app.id}>
                      <td className="border border-slate-400 p-2 text-center font-mono font-bold">
                        {app.meritRank || '—'}
                      </td>
                      <td className="border border-slate-400 p-2 font-mono">{app.applicationNo}</td>
                      <td className="border border-slate-400 p-2 font-semibold">
                        {app.applicantNameBn} ({app.applicantNameEn})
                      </td>
                      <td className="border border-slate-400 p-2">{app.guardianName}</td>
                      <td className="border border-slate-400 p-2 text-right font-mono">
                        {app.examScore ?? '—'}
                      </td>
                      <td className="border border-slate-400 p-2 text-center font-semibold">
                        {STATUS_LABELS[app.status][language]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-12 flex items-end justify-between text-xs">
                <div className="text-center">
                  <div className="w-40 border-t border-slate-800 pt-1">
                    {language === 'bn' ? 'আহ্বায়ক, ভর্তি কমিটি' : 'Convener, Admission Committee'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPrintMeritView(false)}
                  className="no-print text-xs text-orange-600 font-semibold hover:underline cursor-pointer"
                >
                  {language === 'bn' ? 'প্রিন্ট প্রিভিউ লুকান' : 'Hide Print Sheet'}
                </button>
                <div className="text-center">
                  <div className="w-40 border-t border-slate-800 pt-1">
                    {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Principal / Headmaster'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RECEPTION TV / DIGITAL NOTICE BOARD */}
      {activeTab === 'tv' && <SchoolTvDisplayMode autoLaunchFullscreen={autoLaunchTv} />}

      {/* MODAL: PRINTABLE ADMISSION TRACKING SLIP & ENTRANCE ADMIT CARD */}
      {slipApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white text-slate-900 shadow-2xl p-6 sm:p-8 space-y-5 my-8 border border-slate-200">
            <div className="no-print flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold">
                {language === 'bn'
                  ? 'ভর্তি আবেদন ট্র্যাকিং স্লিপ ও প্রবেশপত্র'
                  : 'Admission Tracking Slip & Entrance Admit Card'}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'প্রিন্ট / PDF' : 'Print / PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSlipApp(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Official Printable Card */}
            <div className="border-2 border-slate-900 rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-4">
                <div className="flex items-start gap-3">
                  <InstitutionLogo
                    src={data.school?.branding?.logoDataUrl}
                    alt={schoolName}
                    size="lg"
                  />
                  <div>
                    <h2 className="text-lg font-bold text-slate-950">{schoolName}</h2>
                    <p className="text-xs text-slate-600">
                      {eiinDisplay} · {data.school?.address || ''}
                    </p>
                    <p className="mt-1.5 text-xs font-bold uppercase tracking-wider text-orange-700">
                      {language === 'bn'
                        ? `ভর্তি পরীক্ষার প্রবেশপত্র ও ট্র্যাকিং স্লিপ (${toBnDigits(slipApp.academicYear)})`
                        : `Admission Admit Card & Tracking Slip (${slipApp.academicYear})`}
                    </p>
                  </div>
                </div>
                <img
                  src={slipApp.photoUrl || ASSETS.studentAvatar}
                  alt={slipApp.applicantNameEn}
                  referrerPolicy="no-referrer"
                  className="w-20 h-24 rounded-lg object-cover border border-slate-300 shrink-0"
                />
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                <div>
                  <span className="text-slate-500">আবেদন নম্বর / App No:</span>
                  <p className="font-mono font-bold text-sm">{slipApp.applicationNo}</p>
                </div>
                <div>
                  <span className="text-slate-500">ভর্তিচ্ছু শ্রেণি / Class:</span>
                  <p className="font-bold">
                    {CLASS_BN[slipApp.targetClass] || slipApp.targetClass} ({slipApp.group})
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">শিক্ষার্থীর নাম (বাংলা):</span>
                  <p className="font-bold">{slipApp.applicantNameBn}</p>
                </div>
                <div>
                  <span className="text-slate-500">Applicant Name (English):</span>
                  <p className="font-bold">{slipApp.applicantNameEn}</p>
                </div>
                <div>
                  <span className="text-slate-500">অভিভাবক / Guardian:</span>
                  <p className="font-semibold">
                    {slipApp.guardianName} ({slipApp.guardianPhone})
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">ফি ও পেমেন্ট / Payment:</span>
                  <p className="font-mono font-semibold">
                    {formatBDT(slipApp.applicationFee, language)} · {slipApp.paymentMethod} ({slipApp.paymentStatus})
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">আবেদনের তারিখ / Applied:</span>
                  <p className="font-mono">{formatBDDate(slipApp.appliedDate, language)}</p>
                </div>
                <div>
                  <span className="text-slate-500">বর্তমান অবস্থা / Status:</span>
                  <p className="font-bold text-orange-700">{STATUS_LABELS[slipApp.status][language]}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-300 flex items-end justify-between gap-4">
                <div className="flex items-center gap-3">
                  <QRCodeSVG
                    value={`${window.location.origin}${window.location.pathname}?verify=ADM:${slipApp.applicationNo}`}
                    size={76}
                    level="M"
                  />
                  <div className="text-[11px] text-slate-600 max-w-[220px]">
                    <p className="font-bold text-slate-900">QR Verification</p>
                    <p>
                      {language === 'bn'
                        ? 'ভর্তি পরীক্ষার হলে এই স্লিপটি সঙ্গে আনতে হবে।'
                        : 'Bring this printed slip to the admission examination hall.'}
                    </p>
                  </div>
                </div>
                <div className="text-center text-xs">
                  <div className="w-36 border-t border-slate-800 pt-1">
                    {language === 'bn' ? 'প্রধান শিক্ষক / ভর্তি কর্মকর্তা' : 'Principal / Admission Officer'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 1-CLICK ENROLL APPLICANT INTO STUDENTS REGISTRY */}
      {enrollTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'শিক্ষার্থী হিসেবে চূড়ান্ত ভর্তি' : 'Confirm Student Enrollment'}
              </h3>
              <button
                type="button"
                onClick={() => setEnrollTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
              <p className="font-bold text-sm text-slate-900 dark:text-white">
                {enrollTarget.applicantNameBn} ({enrollTarget.applicantNameEn})
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {enrollTarget.applicationNo} · {CLASS_BN[enrollTarget.targetClass] || enrollTarget.targetClass} ·{' '}
                {enrollTarget.group}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'শাখা (Section)' : 'Assign Section'}
                </label>
                <select
                  value={enrollSection}
                  onChange={(e) => {
                    setEnrollSection(e.target.value);
                    setEnrollRoll(suggestNextRoll(enrollTarget.targetClass, e.target.value));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {SECTIONS_LIST.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'নতুন রোল নম্বর' : 'Assign Roll No.'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={enrollRoll}
                  onChange={(e) => setEnrollRoll(Math.max(1, Number(e.target.value) || 1))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'নিশ্চিত করলে মূল শিক্ষার্থী রেজিস্ট্রিতে নতুন আইডি তৈরি হবে এবং এই আবেদনটি "ভর্তি সম্পন্ন" হিসেবে চিহ্নিত হবে।'
                : 'Confirming will create an active Student record with an auto-generated Student ID and mark this application as Enrolled.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEnrollTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={enrolling}
                onClick={() => void handleConfirmEnroll()}
                className="btn-3d-orange rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {enrolling
                  ? language === 'bn'
                    ? 'ভর্তি হচ্ছে...'
                    : 'Enrolling...'
                  : language === 'bn'
                  ? 'ভর্তি নিশ্চিত করুন'
                  : 'Confirm Enrollment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
