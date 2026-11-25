import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  DoorOpen,
  LogOut,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, formatBDDate, getTodayISO } from '../lib/utils';
import { GatePass, VisitorLog } from '../types';
import { UserPhotoUploader } from './UserPhotoUploader';

function getCurrentTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function generatePassCode(prefix: 'VIS' | 'PASS'): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}

const VISITOR_PURPOSES = [
  { bn: 'অভিভাবক সাক্ষাৎ', en: 'Guardian Meeting' },
  { bn: 'ভর্তি সংক্রান্ত তথ্য', en: 'Admission Inquiry' },
  { bn: 'দাপ্তরিক কাজ', en: 'Official Meeting' },
  { bn: 'ফি ও হিসাব শাখা', en: 'Accounts / Fee Inquiry' },
  { bn: 'ডেলিভারি / সাপ্লাই', en: 'Delivery / Supply' },
  { bn: 'রক্ষণাবেক্ষণ / টেকনিক্যাল', en: 'Maintenance / Technical' },
  { bn: 'অন্যান্য', en: 'Other' },
];

const LEAVE_REASONS = [
  { bn: 'অসুস্থতা / চিকিৎসাজনিত', en: 'Medical / Feeling Unwell' },
  { bn: 'পারিবারিক জরুরি প্রয়োজন', en: 'Family Emergency' },
  { bn: 'অভিভাবকের বিশেষ আবেদন', en: 'Guardian Special Request' },
  { bn: 'আন্তঃস্কুল প্রতিযোগিতা / ইভেন্ট', en: 'Inter-school Competition / Event' },
  { bn: 'অন্যান্য', en: 'Other' },
];

export const CampusSecurityPanel: React.FC = () => {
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

  const canManage = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(
    effectiveRole
  );
  const canDelete = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const [subTab, setSubTab] = useState<'visitors' | 'gatepasses'>('visitors');
  const [search, setSearch] = useState('');
  const [visitorFilter, setVisitorFilter] = useState<'Inside' | 'Today' | 'All'>('Today');
  const [passFilter, setPassFilter] = useState<'Active' | 'Today' | 'All'>('Today');
  const [saving, setSaving] = useState(false);

  // Printable pass modals
  const [printVisitor, setPrintVisitor] = useState<VisitorLog | null>(null);
  const [printGatePass, setPrintGatePass] = useState<GatePass | null>(null);

  const todayISO = getTodayISO();

  // Visitor Form State
  const [showVisitorForm, setShowVisitorForm] = useState(false);
  const [visitorForm, setVisitorForm] = useState({
    visitorName: '',
    phone: '',
    purpose: 'অভিভাবক সাক্ষাৎ',
    personToMeet: '',
    idNumber: '',
    organization: '',
    studentRef: '',
    badgeNumber: '',
    photoUrl: '',
    remarks: '',
  });

  // Gate Pass Form State
  const [showPassForm, setShowPassForm] = useState(false);
  const [passForm, setPassForm] = useState({
    studentId: '',
    guardianName: '',
    guardianPhone: '',
    relation: 'পিতা / Father',
    reason: 'অসুস্থতা / চিকিৎসাজনিত',
    exitTime: getCurrentTimeLabel(),
    expectedReturnTime: '',
    authorizedBy: profile?.displayName || 'Principal / Admin',
    remarks: '',
  });

  const activeStudents = useMemo(
    () =>
      data.students
        .filter((s) => s.status === 'Active')
        .sort((a, b) => a.className.localeCompare(b.className) || a.roll - b.roll),
    [data.students]
  );

  // Visitor Stats & Filtered List
  const visitorStats = useMemo(() => {
    const inside = data.visitors.filter((v) => v.status === 'Inside').length;
    const todayTotal = data.visitors.filter((v) => v.entryDate === todayISO).length;
    const checkedOutToday = data.visitors.filter(
      (v) => v.entryDate === todayISO && v.status === 'Checked Out'
    ).length;
    return { inside, todayTotal, checkedOutToday };
  }, [data.visitors, todayISO]);

  const filteredVisitors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.visitors]
      .filter((v) => {
        if (visitorFilter === 'Inside' && v.status !== 'Inside') return false;
        if (visitorFilter === 'Today' && v.entryDate !== todayISO) return false;
        if (
          q &&
          !v.visitorName.toLowerCase().includes(q) &&
          !v.phone.toLowerCase().includes(q) &&
          !v.passCode.toLowerCase().includes(q) &&
          !v.personToMeet.toLowerCase().includes(q) &&
          !(v.badgeNumber || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.entryDate + b.checkInTime).localeCompare(a.entryDate + a.checkInTime));
  }, [data.visitors, visitorFilter, search, todayISO]);

  // Gate Pass Stats & Filtered List
  const passStats = useMemo(() => {
    const todayPasses = data.gatePasses.filter((p) => p.issueDate === todayISO);
    const approved = todayPasses.filter((p) => p.status === 'Approved').length;
    const exited = todayPasses.filter((p) => p.status === 'Exited').length;
    const returned = todayPasses.filter((p) => p.status === 'Returned').length;
    return { todayCount: todayPasses.length, approved, exited, returned };
  }, [data.gatePasses, todayISO]);

  const filteredPasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.gatePasses]
      .filter((p) => {
        if (passFilter === 'Active' && p.status !== 'Approved' && p.status !== 'Exited') return false;
        if (passFilter === 'Today' && p.issueDate !== todayISO) return false;
        if (
          q &&
          !p.studentName.toLowerCase().includes(q) &&
          !p.studentCode.toLowerCase().includes(q) &&
          !p.passCode.toLowerCase().includes(q) &&
          !p.guardianName.toLowerCase().includes(q) &&
          !p.guardianPhone.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.issueDate + b.exitTime).localeCompare(a.issueDate + a.exitTime));
  }, [data.gatePasses, passFilter, search, todayISO]);

  const handleSelectStudentForPass = (studentId: string) => {
    const st = activeStudents.find((s) => s.id === studentId);
    setPassForm((prev) => ({
      ...prev,
      studentId,
      guardianName: st?.guardianName || prev.guardianName,
      guardianPhone: st?.guardianPhone || prev.guardianPhone,
      relation: st?.guardianRelation || prev.relation,
      exitTime: getCurrentTimeLabel(),
      authorizedBy: profile?.displayName || prev.authorizedBy,
    }));
  };

  const handleVisitorCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!visitorForm.visitorName.trim() || !visitorForm.phone.trim() || !visitorForm.personToMeet.trim()) {
      pushToast({
        title: language === 'bn' ? 'প্রয়োজনীয় তথ্য পূরণ করুন' : 'Fill required fields',
        type: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const passCode = generatePassCode('VIS');
      const checkInTime = getCurrentTimeLabel();
      const autoBadge =
        visitorForm.badgeNumber.trim() || `V-${String(visitorStats.todayTotal + 1).padStart(2, '0')}`;

      const payload: Record<string, unknown> = {
        passCode,
        visitorName: visitorForm.visitorName.trim().slice(0, 120),
        phone: visitorForm.phone.trim().slice(0, 30),
        purpose: visitorForm.purpose.trim().slice(0, 120),
        personToMeet: visitorForm.personToMeet.trim().slice(0, 120),
        entryDate: todayISO,
        checkInTime,
        badgeNumber: autoBadge.slice(0, 20),
        status: 'Inside',
      };
      if (visitorForm.idNumber.trim()) payload.idNumber = visitorForm.idNumber.trim().slice(0, 40);
      if (visitorForm.organization.trim()) payload.organization = visitorForm.organization.trim().slice(0, 100);
      if (visitorForm.studentRef.trim()) payload.studentRef = visitorForm.studentRef.trim().slice(0, 120);
      if (visitorForm.photoUrl.trim()) payload.photoUrl = visitorForm.photoUrl.trim().slice(0, 65000);
      if (visitorForm.remarks.trim()) payload.remarks = visitorForm.remarks.trim().slice(0, 200);

      const id = await createRecord('visitors', payload);
      await logAudit(
        'VISITOR_CHECK_IN',
        'Campus Security',
        `Visitor ${visitorForm.visitorName.trim()} checked in (${passCode}) to meet ${visitorForm.personToMeet.trim()}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `ভিজিটর এন্ট্রি সম্পন্ন (${autoBadge})`
            : `Visitor Checked In (${autoBadge})`,
        message: passCode,
        type: 'success',
      });

      setPrintVisitor({
        id,
        schoolId: data.school?.schoolId || '',
        ownerUid: '',
        linkedUserUids: [],
        passCode,
        visitorName: visitorForm.visitorName.trim(),
        phone: visitorForm.phone.trim(),
        purpose: visitorForm.purpose.trim(),
        personToMeet: visitorForm.personToMeet.trim(),
        idNumber: visitorForm.idNumber.trim() || undefined,
        organization: visitorForm.organization.trim() || undefined,
        studentRef: visitorForm.studentRef.trim() || undefined,
        photoUrl: visitorForm.photoUrl.trim() || undefined,
        badgeNumber: autoBadge,
        entryDate: todayISO,
        checkInTime,
        status: 'Inside',
        remarks: visitorForm.remarks.trim() || undefined,
      });

      setVisitorForm({
        visitorName: '',
        phone: '',
        purpose: 'অভিভাবক সাক্ষাৎ',
        personToMeet: '',
        idNumber: '',
        organization: '',
        studentRef: '',
        badgeNumber: '',
        photoUrl: '',
        remarks: '',
      });
      setShowVisitorForm(false);
    } catch (err) {
      pushToast({
        title: 'Visitor Check-In Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleVisitorCheckOut = async (visitor: VisitorLog) => {
    if (!canManage || visitor.status === 'Checked Out') return;
    try {
      const checkOutTime = getCurrentTimeLabel();
      await updateRecord('visitors', visitor.id, {
        status: 'Checked Out',
        checkOutTime,
      });
      await logAudit(
        'VISITOR_CHECK_OUT',
        'Campus Security',
        `Visitor ${visitor.visitorName} (${visitor.passCode}) checked out at ${checkOutTime}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${visitor.visitorName} প্রস্থান রেকর্ড হয়েছে`
            : `${visitor.visitorName} Checked Out`,
        message: checkOutTime,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Check-out Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleIssueGatePass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const student = activeStudents.find((s) => s.id === passForm.studentId);
    if (!student || !passForm.guardianName.trim() || !passForm.guardianPhone.trim() || !passForm.reason.trim()) {
      pushToast({
        title: language === 'bn' ? 'শিক্ষার্থী ও অভিভাবকের তথ্য দিন' : 'Select student and fill guardian details',
        type: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const passCode = generatePassCode('PASS');
      const exitTime = passForm.exitTime.trim() || getCurrentTimeLabel();
      const authorizedBy = (passForm.authorizedBy.trim() || profile?.displayName || 'School Admin').slice(0, 120);

      const payload: Record<string, unknown> = {
        passCode,
        studentId: student.id,
        studentCode: student.studentCode.slice(0, 40),
        studentName: student.nameBn.slice(0, 120),
        className: student.className.slice(0, 50),
        section: student.section.slice(0, 30),
        guardianName: passForm.guardianName.trim().slice(0, 120),
        guardianPhone: passForm.guardianPhone.trim().slice(0, 30),
        relation: passForm.relation.trim().slice(0, 40),
        reason: passForm.reason.trim().slice(0, 250),
        issueDate: todayISO,
        exitTime: exitTime.slice(0, 20),
        authorizedBy,
        status: 'Approved',
      };
      if (passForm.expectedReturnTime.trim()) {
        payload.expectedReturnTime = passForm.expectedReturnTime.trim().slice(0, 20);
      }
      if (passForm.remarks.trim()) {
        payload.remarks = passForm.remarks.trim().slice(0, 200);
      }

      const id = await createRecord('gate_passes', payload);

      // Publish security alert notice for parents/administration
      await createRecord('notices', {
        title:
          language === 'bn'
            ? `ডিজিটাল গেট পাস ইস্যু — ${student.nameBn}`
            : `Early-Leave Gate Pass — ${student.nameEn}`,
        content:
          language === 'bn'
            ? `${student.nameBn} (${student.studentCode}, ${student.className}) এর জন্য ${exitTime} সময়ে আর্লি-লিভ গেট পাস (${passCode}) ইস্যু করা হয়েছে। গ্রহণকারী: ${passForm.guardianName.trim()} (${passForm.relation.trim()})। কারণ: ${passForm.reason.trim()}।`
            : `Early-leave gate pass (${passCode}) issued for ${student.nameEn} (${student.studentCode}, ${student.className}) at ${exitTime}. Accompanied by: ${passForm.guardianName.trim()} (${passForm.relation.trim()}). Reason: ${passForm.reason.trim()}.`,
        category: 'Attendance',
        audience: `${student.className} Parents`,
        authorName: authorizedBy,
        date: todayISO,
        isRead: false,
      });

      await logAudit(
        'GATE_PASS_ISSUED',
        'Campus Security',
        `Gate Pass ${passCode} issued for ${student.nameEn} (${student.studentCode}) — Pickup: ${passForm.guardianName.trim()}`
      );

      pushToast({
        title: language === 'bn' ? 'ডিজিটাল গেট পাস তৈরি হয়েছে' : 'Digital Gate Pass Issued',
        message: passCode,
        type: 'success',
      });

      setPrintGatePass({
        id,
        schoolId: data.school?.schoolId || '',
        ownerUid: '',
        linkedUserUids: [],
        passCode,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.nameBn,
        className: student.className,
        section: student.section,
        guardianName: passForm.guardianName.trim(),
        guardianPhone: passForm.guardianPhone.trim(),
        relation: passForm.relation.trim(),
        reason: passForm.reason.trim(),
        issueDate: todayISO,
        exitTime,
        expectedReturnTime: passForm.expectedReturnTime.trim() || undefined,
        authorizedBy,
        status: 'Approved',
        remarks: passForm.remarks.trim() || undefined,
      });

      setPassForm({
        studentId: '',
        guardianName: '',
        guardianPhone: '',
        relation: 'পিতা / Father',
        reason: 'অসুস্থতা / চিকিৎসাজনিত',
        exitTime: getCurrentTimeLabel(),
        expectedReturnTime: '',
        authorizedBy: profile?.displayName || 'Principal / Admin',
        remarks: '',
      });
      setShowPassForm(false);
    } catch (err) {
      pushToast({
        title: 'Gate Pass Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateGatePassStatus = async (pass: GatePass, nextStatus: GatePass['status']) => {
    if (!canManage) return;
    try {
      const updates: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === 'Returned') {
        updates.actualReturnTime = getCurrentTimeLabel();
      }
      await updateRecord('gate_passes', pass.id, updates);
      await logAudit(
        'GATE_PASS_STATUS_UPDATE',
        'Campus Security',
        `Gate Pass ${pass.passCode} (${pass.studentName}) updated to ${nextStatus}`
      );
      pushToast({
        title: language === 'bn' ? `গেট পাস স্ট্যাটাস: ${nextStatus}` : `Gate Pass marked ${nextStatus}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Update Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const schoolDisplayName =
    language === 'bn'
      ? data.school?.nameBn || data.school?.nameEn || 'Smart School 360'
      : data.school?.nameEn || data.school?.nameBn || 'Smart School 360';

  const getStudentPhoto = (studentId: string) =>
    data.students.find((s) => s.id === studentId)?.photoUrl;

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Bar */}
      <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('visitors')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              subTab === 'visitors'
                ? 'btn-3d-orange'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Users className="w-4 h-4" />
            {language === 'bn' ? 'ভিজিটর এন্ট্রি ও পাস' : 'Visitor Register & Pass'}
            <span className="px-1.5 py-0.5 rounded-md bg-black/15 text-[10px] font-mono tabular-nums">
              {visitorStats.inside}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gatepasses')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              subTab === 'gatepasses'
                ? 'btn-3d-orange'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <DoorOpen className="w-4 h-4" />
            {language === 'bn' ? 'আর্লি-লিভ গেট পাস' : 'Early-Leave Gate Pass'}
            <span className="px-1.5 py-0.5 rounded-md bg-black/15 text-[10px] font-mono tabular-nums">
              {passStats.todayCount}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                subTab === 'visitors'
                  ? language === 'bn'
                    ? 'ভিজিটরের নাম, ফোন বা পাস কোড...'
                    : 'Search visitor, phone, badge...'
                  : language === 'bn'
                  ? 'শিক্ষার্থী, অভিভাবক বা পাস কোড...'
                  : 'Search student, guardian, pass...'
              }
              className="w-full rounded-xl glass-control pl-9 pr-3 py-2 text-xs"
            />
          </div>

          {canManage && subTab === 'visitors' && (
            <button
              type="button"
              onClick={() => setShowVisitorForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {language === 'bn' ? 'নতুন ভিজিটর এন্ট্রি' : 'New Visitor Check-In'}
            </button>
          )}

          {canManage && subTab === 'gatepasses' && (
            <button
              type="button"
              onClick={() => setShowPassForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {language === 'bn' ? 'নতুন গেট পাস ইস্যু' : 'Issue Gate Pass'}
            </button>
          )}
        </div>
      </div>

      {/* ================= TAB 1: VISITOR MANAGEMENT ================= */}
      {subTab === 'visitors' && (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="glass-panel rounded-2xl p-4 border border-orange-200/70 dark:border-orange-900/40 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'বর্তমানে ক্যাম্পাসে আছেন' : 'Currently Inside Campus'}
                </p>
                <p className="text-2xl font-display font-bold text-orange-600 dark:text-orange-400 tabular-nums mt-0.5">
                  {visitorStats.inside}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'আজকের মোট ভিজিটর' : "Today's Total Visitors"}
                </p>
                <p className="text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {visitorStats.todayTotal}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'আজ প্রস্থান করেছেন' : 'Checked Out Today'}
                </p>
                <p className="text-2xl font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {visitorStats.checkedOutToday}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Visitor Check-In Form */}
          {showVisitorForm && canManage && (
            <form
              onSubmit={handleVisitorCheckIn}
              className="no-print glass-panel rounded-2xl border border-orange-300/60 dark:border-orange-700/40 p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 pb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'ভিজিটর চেক-ইন ও ভিজিটর পাস তৈরি' : 'Visitor Check-In & Pass Registration'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowVisitorForm(false)}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-3">
                  <UserPhotoUploader
                    value={visitorForm.photoUrl}
                    onChange={(photoUrl) => setVisitorForm((p) => ({ ...p, photoUrl }))}
                    language={language}
                    labelBn="ভিজিটরের ছবি"
                    labelEn="Visitor Photo"
                    compact
                  />
                </div>

                <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'ভিজিটরের নাম *' : 'Visitor Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={visitorForm.visitorName}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, visitorName: e.target.value }))}
                      placeholder={language === 'bn' ? 'পূর্ণ নাম লিখুন' : 'Full name'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                    </label>
                    <input
                      type="tel"
                      required
                      value={visitorForm.phone}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="017XXXXXXXX"
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'সাক্ষাতের উদ্দেশ্য *' : 'Purpose of Visit *'}
                    </label>
                    <select
                      value={visitorForm.purpose}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, purpose: e.target.value }))}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    >
                      {VISITOR_PURPOSES.map((pr) => (
                        <option key={pr.en} value={language === 'bn' ? pr.bn : pr.en} className="bg-white dark:bg-slate-900">
                          {language === 'bn' ? pr.bn : pr.en}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'যার সাথে সাক্ষাৎ করবেন *' : 'Person to Meet *'}
                    </label>
                    <input
                      type="text"
                      required
                      list="staff-meet-list"
                      value={visitorForm.personToMeet}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, personToMeet: e.target.value }))}
                      placeholder={language === 'bn' ? 'প্রধান শিক্ষক / শিক্ষকের নাম' : 'Principal / Staff name'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    />
                    <datalist id="staff-meet-list">
                      <option value={language === 'bn' ? 'প্রধান শিক্ষক (Principal)' : 'Principal Office'} />
                      <option value={language === 'bn' ? 'ভর্তি ও অফিস শাখা' : 'Admission & Admin Office'} />
                      <option value={language === 'bn' ? 'হিসাব শাখা' : 'Accounts Office'} />
                      {data.staff.map((s) => (
                        <option key={s.id} value={`${language === 'bn' ? s.nameBn : s.nameEn} (${s.designation})`} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'NID / পরিচয়পত্র নম্বর' : 'NID / ID Number'}
                    </label>
                    <input
                      type="text"
                      value={visitorForm.idNumber}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, idNumber: e.target.value }))}
                      placeholder={language === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'ভিজিটর ব্যাজ নম্বর' : 'Visitor Badge #'}
                    </label>
                    <input
                      type="text"
                      value={visitorForm.badgeNumber}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, badgeNumber: e.target.value }))}
                      placeholder={`V-${String(visitorStats.todayTotal + 1).padStart(2, '0')}`}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'প্রতিষ্ঠান / ঠিকানা' : 'Organization / Address'}
                    </label>
                    <input
                      type="text"
                      value={visitorForm.organization}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, organization: e.target.value }))}
                      placeholder={language === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'সংশ্লিষ্ট শিক্ষার্থী (অভিভাবক হলে)' : 'Related Student (If Parent)'}
                    </label>
                    <input
                      type="text"
                      list="student-ref-list"
                      value={visitorForm.studentRef}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, studentRef: e.target.value }))}
                      placeholder={language === 'bn' ? 'শিক্ষার্থীর নাম বা রোল' : 'Student name / code'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    />
                    <datalist id="student-ref-list">
                      {activeStudents.map((st) => (
                        <option key={st.id} value={`${st.nameBn} (${st.studentCode}, ${st.className})`} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {language === 'bn' ? 'মন্তব্য' : 'Remarks'}
                    </label>
                    <input
                      type="text"
                      value={visitorForm.remarks}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, remarks: e.target.value }))}
                      placeholder={language === 'bn' ? 'অতিরিক্ত নোট' : 'Notes'}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowVisitorForm(false)}
                  className="rounded-xl glass-control px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  {saving
                    ? language === 'bn'
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Saving...'
                    : language === 'bn'
                    ? 'চেক-ইন ও পাস তৈরি করুন'
                    : 'Check In & Generate Pass'}
                </button>
              </div>
            </form>
          )}

          {/* Visitor Filter Pills & Table */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                {(
                  [
                    { id: 'Inside', bn: 'ভেতরে আছে', en: 'Inside Now' },
                    { id: 'Today', bn: 'আজকের লগ', en: 'Today' },
                    { id: 'All', bn: 'সব ইতিহাস', en: 'All History' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVisitorFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      visitorFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {language === 'bn' ? f.bn : f.en}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {filteredVisitors.length} {language === 'bn' ? 'টি রেকর্ড' : 'records'}
              </span>
            </div>

            {filteredVisitors.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'কোনো ভিজিটর এন্ট্রি পাওয়া যায়নি। "নতুন ভিজিটর এন্ট্রি" বাটনে ক্লিক করে যুক্ত করুন।'
                  : 'No visitor records found. Click "New Visitor Check-In" to log an entry.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-3">{language === 'bn' ? 'ভিজিটর ও ব্যাজ' : 'Visitor & Badge'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'উদ্দেশ্য ও সাক্ষাৎ' : 'Purpose & Host'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'প্রবেশ / প্রস্থান' : 'In / Out Time'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                      <th className="px-4 py-3 text-right">{language === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredVisitors.map((v) => (
                      <tr key={v.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {v.photoUrl ? (
                              <img
                                src={v.photoUrl}
                                alt={v.visitorName}
                                className="w-9 h-9 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-orange-700 dark:text-orange-300 flex items-center justify-center text-xs font-bold shrink-0">
                                {v.badgeNumber || v.visitorName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white text-xs">
                                {v.visitorName}{' '}
                                {v.badgeNumber && (
                                  <span className="ml-1 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                    {v.badgeNumber}
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500">
                                {v.phone} · {v.passCode}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{v.purpose}</p>
                          <p className="text-[11px] text-slate-500">
                            {language === 'bn' ? 'সাক্ষাৎ:' : 'Meet:'} {v.personToMeet}
                            {v.studentRef ? ` · ${v.studentRef}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono tabular-nums">
                          <p className="text-slate-800 dark:text-slate-200">
                            {formatBDDate(v.entryDate, language)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            IN: <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{v.checkInTime}</span>
                            {v.checkOutTime && (
                              <>
                                {' · '}OUT: <span className="text-slate-700 dark:text-slate-300 font-semibold">{v.checkOutTime}</span>
                              </>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              v.status === 'Inside'
                                ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {v.status === 'Inside'
                              ? language === 'bn'
                                ? 'ভেতরে আছেন'
                                : 'Inside'
                              : language === 'bn'
                              ? 'প্রস্থান করেছেন'
                              : 'Checked Out'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {v.status === 'Inside' && canManage && (
                              <button
                                type="button"
                                onClick={() => void handleVisitorCheckOut(v)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <LogOut className="w-3 h-3" />
                                {language === 'bn' ? 'প্রস্থান' : 'Check Out'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPrintVisitor(v)}
                              className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                            >
                              <Printer className="w-3 h-3" />
                              {language === 'bn' ? 'পাস' : 'Pass'}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void deleteRecord('visitors', v.id)}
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

      {/* ================= TAB 2: STUDENT EARLY-LEAVE GATE PASS ================= */}
      {subTab === 'gatepasses' && (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="glass-panel rounded-2xl p-4 border border-amber-200/70 dark:border-amber-900/40 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'অনুমোদিত (গেট অপেক্ষমাণ)' : 'Approved (Pending Exit)'}
                </p>
                <p className="text-2xl font-display font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                  {passStats.approved}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 border border-orange-200/70 dark:border-orange-900/40 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'ক্যাম্পাস ত্যাগ করেছে' : 'Exited Campus Today'}
                </p>
                <p className="text-2xl font-display font-bold text-orange-600 dark:text-orange-400 tabular-nums mt-0.5">
                  {passStats.exited}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center">
                <DoorOpen className="w-5 h-5" />
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-900/40 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'পুনরায় ফিরে এসেছে' : 'Returned to Campus'}
                </p>
                <p className="text-2xl font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {passStats.returned}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <RotateCcw className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Issue Gate Pass Form */}
          {showPassForm && canManage && (
            <form
              onSubmit={handleIssueGatePass}
              className="no-print glass-panel rounded-2xl border border-orange-300/60 dark:border-orange-700/40 p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 pb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'শিক্ষার্থীর ডিজিটাল আর্লি-লিভ গেট পাস ইস্যু' : 'Issue Student Early-Leave Digital Gate Pass'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPassForm(false)}
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শিক্ষার্থী নির্বাচন করুন *' : 'Select Student *'}
                  </label>
                  <select
                    required
                    value={passForm.studentId}
                    onChange={(e) => handleSelectStudentForPass(e.target.value)}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  >
                    <option value="" className="bg-white dark:bg-slate-900">
                      {language === 'bn' ? '-- শিক্ষার্থী বাছাই করুন --' : '-- Choose student --'}
                    </option>
                    {activeStudents.map((st) => (
                      <option key={st.id} value={st.id} className="bg-white dark:bg-slate-900">
                        #{st.roll} · {language === 'bn' ? st.nameBn : st.nameEn} ({st.className}-{st.section})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'গ্রহণকারী অভিভাবকের নাম *' : 'Pickup Guardian Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={passForm.guardianName}
                    onChange={(e) => setPassForm((p) => ({ ...p, guardianName: e.target.value }))}
                    placeholder={language === 'bn' ? 'অভিভাবকের নাম' : 'Guardian full name'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'সম্পর্ক *' : 'Relation *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={passForm.relation}
                    onChange={(e) => setPassForm((p) => ({ ...p, relation: e.target.value }))}
                    placeholder={language === 'bn' ? 'পিতা / মাতা / বড় ভাই' : 'Father / Mother / Uncle'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'অভিভাবকের মোবাইল *' : 'Guardian Phone *'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={passForm.guardianPhone}
                    onChange={(e) => setPassForm((p) => ({ ...p, guardianPhone: e.target.value }))}
                    placeholder="017XXXXXXXX"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ছুটির কারণ *' : 'Reason for Early Leave *'}
                  </label>
                  <select
                    value={passForm.reason}
                    onChange={(e) => setPassForm((p) => ({ ...p, reason: e.target.value }))}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  >
                    {LEAVE_REASONS.map((r) => (
                      <option key={r.en} value={language === 'bn' ? r.bn : r.en} className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? r.bn : r.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'অনুমোদনকারী *' : 'Authorized By *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={passForm.authorizedBy}
                    onChange={(e) => setPassForm((p) => ({ ...p, authorizedBy: e.target.value }))}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'প্রস্থানের সময় *' : 'Exit Time *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={passForm.exitTime}
                    onChange={(e) => setPassForm((p) => ({ ...p, exitTime: e.target.value }))}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'ফিরে আসার সম্ভাব্য সময় (ঐচ্ছিক)' : 'Expected Return (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={passForm.expectedReturnTime}
                    onChange={(e) => setPassForm((p) => ({ ...p, expectedReturnTime: e.target.value }))}
                    placeholder={language === 'bn' ? 'যেমন: 01:30 PM (না ফিরলে খালি)' : 'e.g. 01:30 PM'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'বিশেষ নোট' : 'Remarks'}
                  </label>
                  <input
                    type="text"
                    value={passForm.remarks}
                    onChange={(e) => setPassForm((p) => ({ ...p, remarks: e.target.value }))}
                    placeholder={language === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPassForm(false)}
                  className="rounded-xl glass-control px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <DoorOpen className="w-4 h-4" />
                  {saving
                    ? language === 'bn'
                      ? 'তৈরি হচ্ছে...'
                      : 'Issuing...'
                    : language === 'bn'
                    ? 'গেট পাস ইস্যু ও প্রিন্ট করুন'
                    : 'Issue & Preview Gate Pass'}
                </button>
              </div>
            </form>
          )}

          {/* Gate Pass Table */}
          <div className="no-print glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                {(
                  [
                    { id: 'Active', bn: 'চলমান পাস', en: 'Active' },
                    { id: 'Today', bn: 'আজকের পাস', en: 'Today' },
                    { id: 'All', bn: 'সব ইতিহাস', en: 'All History' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPassFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      passFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {language === 'bn' ? f.bn : f.en}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {filteredPasses.length} {language === 'bn' ? 'টি গেট পাস' : 'gate passes'}
              </span>
            </div>

            {filteredPasses.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'কোনো আর্লি-লিভ গেট পাস পাওয়া যায়নি। "নতুন গেট পাস ইস্যু" বাটনে ক্লিক করে তৈরি করুন।'
                  : 'No gate passes found. Click "Issue Gate Pass" to authorize an early leave.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থী ও পাস কোড' : 'Student & Pass'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'গ্রহণকারী অভিভাবক' : 'Pickup Guardian'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'কারণ ও সময়' : 'Reason & Time'}</th>
                      <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                      <th className="px-4 py-3 text-right">{language === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredPasses.map((gp) => {
                      const stPhoto = getStudentPhoto(gp.studentId);
                      return (
                        <tr key={gp.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {stPhoto ? (
                                <img
                                  src={stPhoto}
                                  alt={gp.studentName}
                                  className="w-9 h-9 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-700 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center text-xs font-bold shrink-0">
                                  {gp.studentName.slice(0, 1)}
                                </div>
                              )}
                              <div>
                                <p className="text-xs font-bold text-slate-900 dark:text-white">{gp.studentName}</p>
                                <p className="text-[11px] font-mono text-slate-500">
                                  {language === 'bn' ? CLASS_BN[gp.className] || gp.className : gp.className} ({gp.section}) · {gp.passCode}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {gp.guardianName}{' '}
                              <span className="font-normal text-slate-500">({gp.relation})</span>
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">{gp.guardianPhone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="text-slate-800 dark:text-slate-200">{gp.reason}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              {formatBDDate(gp.issueDate, language)} · Exit: {gp.exitTime}
                              {gp.actualReturnTime ? ` · Ret: ${gp.actualReturnTime}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                gp.status === 'Approved'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : gp.status === 'Exited'
                                  ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                                  : gp.status === 'Returned'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {gp.status === 'Approved'
                                ? language === 'bn'
                                  ? 'অনুমোদিত'
                                  : 'Approved'
                                : gp.status === 'Exited'
                                ? language === 'bn'
                                  ? 'গেট অতিক্রম'
                                  : 'Exited'
                                : gp.status === 'Returned'
                                ? language === 'bn'
                                  ? 'পুনরায় প্রবেশ'
                                  : 'Returned'
                                : language === 'bn'
                                ? 'বাতিল'
                                : 'Cancelled'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {canManage && gp.status === 'Approved' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateGatePassStatus(gp, 'Exited')}
                                    className="inline-flex items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    <DoorOpen className="w-3 h-3" />
                                    {language === 'bn' ? 'গেট অতিক্রম' : 'Mark Exited'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateGatePassStatus(gp, 'Cancelled')}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                    title={language === 'bn' ? 'বাতিল' : 'Cancel'}
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {canManage && gp.status === 'Exited' && (
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateGatePassStatus(gp, 'Returned')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {language === 'bn' ? 'পুনরায় প্রবেশ' : 'Returned'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPrintGatePass(gp)}
                                className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                              >
                                <Printer className="w-3 h-3" />
                                {language === 'bn' ? 'প্রিন্ট' : 'Print'}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void deleteRecord('gate_passes', gp.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= PRINTABLE VISITOR PASS MODAL ================= */}
      {printVisitor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="no-print flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-700">
                {language === 'bn' ? 'ভিজিটর এন্ট্রি পাস প্রিভিউ' : 'Visitor Entry Pass Preview'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'পাস প্রিন্ট' : 'Print Pass'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintVisitor(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="print-surface p-5 space-y-4">
              <div className="bg-gradient-to-r from-orange-600 to-amber-500 text-white rounded-xl p-3.5 text-center">
                <p className="text-[10px] uppercase tracking-widest font-semibold opacity-90">
                  {language === 'bn' ? 'ভিজিটর এন্ট্রি পাস · VISITOR PASS' : 'CAMPUS VISITOR ENTRY PASS'}
                </p>
                <h4 className="font-display text-base font-bold mt-0.5">{schoolDisplayName}</h4>
                <p className="text-[11px] font-mono mt-0.5 opacity-95">
                  Badge: {printVisitor.badgeNumber || 'VIS'} · {printVisitor.passCode}
                </p>
              </div>

              <div className="flex items-start gap-4">
                {printVisitor.photoUrl ? (
                  <img
                    src={printVisitor.photoUrl}
                    alt={printVisitor.visitorName}
                    className="w-20 h-24 rounded-xl object-cover border-2 border-orange-500/40 shrink-0"
                  />
                ) : (
                  <div className="w-20 h-24 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-display text-2xl font-bold shrink-0">
                    {printVisitor.visitorName.slice(0, 1)}
                  </div>
                )}

                <div className="flex-1 text-xs space-y-1">
                  <p className="text-sm font-bold text-slate-900">{printVisitor.visitorName}</p>
                  <p className="font-mono text-slate-600">{printVisitor.phone}</p>
                  {printVisitor.idNumber && (
                    <p className="text-slate-600">NID/ID: <span className="font-mono">{printVisitor.idNumber}</span></p>
                  )}
                  <p className="text-slate-700">
                    <span className="font-semibold">{language === 'bn' ? 'উদ্দেশ্য:' : 'Purpose:'}</span> {printVisitor.purpose}
                  </p>
                  <p className="text-slate-700">
                    <span className="font-semibold">{language === 'bn' ? 'সাক্ষাৎ:' : 'Meet:'}</span> {printVisitor.personToMeet}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-dashed border-slate-300">
                <div className="text-xs space-y-1 font-mono">
                  <p>{language === 'bn' ? 'তারিখ:' : 'Date:'} {formatBDDate(printVisitor.entryDate, language)}</p>
                  <p>{language === 'bn' ? 'প্রবেশ:' : 'Check-In:'} <strong>{printVisitor.checkInTime}</strong></p>
                  {printVisitor.checkOutTime && (
                    <p>{language === 'bn' ? 'প্রস্থান:' : 'Check-Out:'} <strong>{printVisitor.checkOutTime}</strong></p>
                  )}
                </div>
                <div className="p-1.5 rounded-lg border border-slate-200 bg-white">
                  <QRCodeSVG value={`VIS:${printVisitor.passCode}`} size={68} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 pt-5 text-center text-[11px] text-slate-600">
                <div className="border-t border-slate-400 pt-1">
                  {language === 'bn' ? 'সাক্ষাৎকারীর স্বাক্ষর' : 'Host Signature'}
                </div>
                <div className="border-t border-slate-400 pt-1">
                  {language === 'bn' ? 'নিরাপত্তা প্রহরী / গেট' : 'Security Officer'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= PRINTABLE EARLY-LEAVE GATE PASS MODAL ================= */}
      {printGatePass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="no-print flex items-center justify-between px-4 py-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold text-slate-700">
                {language === 'bn' ? 'শিক্ষার্থী আর্লি-লিভ গেট পাস' : 'Student Early-Leave Gate Pass'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'গেট পাস প্রিন্ট' : 'Print Gate Pass'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintGatePass(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="print-surface p-6 space-y-4">
              <div className="border-b-2 border-orange-500 pb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-orange-600">
                    {language === 'bn' ? 'ডিজিটাল আর্লি-লিভ গেট পাস' : 'OFFICIAL EARLY-LEAVE GATE PASS'}
                  </p>
                  <h4 className="font-display text-lg font-bold text-slate-900">{schoolDisplayName}</h4>
                  <p className="text-xs font-mono text-slate-500">
                    {printGatePass.passCode} · {formatBDDate(printGatePass.issueDate, language)}
                  </p>
                </div>
                <div className="p-1.5 rounded-lg border border-slate-200 bg-white shrink-0">
                  <QRCodeSVG value={`PASS:${printGatePass.passCode}`} size={64} />
                </div>
              </div>

              <div className="flex items-center gap-4 bg-orange-50/70 rounded-xl p-3 border border-orange-200/80">
                {getStudentPhoto(printGatePass.studentId) ? (
                  <img
                    src={getStudentPhoto(printGatePass.studentId)}
                    alt={printGatePass.studentName}
                    className="w-16 h-16 rounded-xl object-cover border border-orange-300 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-orange-600 text-white flex items-center justify-center font-display text-xl font-bold shrink-0">
                    {printGatePass.studentName.slice(0, 1)}
                  </div>
                )}
                <div className="text-xs space-y-0.5">
                  <p className="text-sm font-bold text-slate-900">{printGatePass.studentName}</p>
                  <p className="font-mono text-slate-600">
                    ID: {printGatePass.studentCode} · {language === 'bn' ? CLASS_BN[printGatePass.className] || printGatePass.className : printGatePass.className} ({printGatePass.section})
                  </p>
                  <p className="text-slate-700">
                    <strong>{language === 'bn' ? 'কারণ:' : 'Reason:'}</strong> {printGatePass.reason}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border border-slate-200 rounded-xl p-3.5">
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-semibold">
                    {language === 'bn' ? 'গ্রহণকারী অভিভাবক' : 'Pickup Guardian'}
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">{printGatePass.guardianName}</p>
                  <p className="text-slate-600">{printGatePass.relation} · {printGatePass.guardianPhone}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-400 font-semibold">
                    {language === 'bn' ? 'প্রস্থান ও অনুমোদন' : 'Exit & Authorization'}
                  </p>
                  <p className="font-mono font-bold text-orange-700 mt-0.5">
                    Exit: {printGatePass.exitTime}
                    {printGatePass.expectedReturnTime ? ` (Ret: ${printGatePass.expectedReturnTime})` : ''}
                  </p>
                  <p className="text-slate-600">{language === 'bn' ? 'অনুমোদন:' : 'By:'} {printGatePass.authorizedBy}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-7 text-center text-[11px] text-slate-600">
                <div className="border-t border-slate-400 pt-1">
                  {language === 'bn' ? 'অভিভাবকের স্বাক্ষর' : 'Guardian Sign'}
                </div>
                <div className="border-t border-slate-400 pt-1">
                  {language === 'bn' ? 'প্রধান শিক্ষক / অ্যাডমিন' : 'Authorized Sign'}
                </div>
                <div className="border-t border-slate-400 pt-1">
                  {language === 'bn' ? 'গেট গার্ড ভেরিফাইড' : 'Gate Security'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
