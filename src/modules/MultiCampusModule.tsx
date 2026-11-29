import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  Edit3,
  Globe,
  LayoutGrid,
  Lock,
  Megaphone,
  Monitor,
  Network,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Table2,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { CampusSitemap } from '../components/CampusSitemap';
import { CreateCampusInput, useSchool } from '../context/SchoolContext';
import { BRAND_THEME_PRESETS } from '../lib/brandingTheme';
import { DEFAULT_SCHOOL_ID } from '../lib/firebase';
import {
  CAMPUS_STATUS_OPTIONS,
  CAMPUS_TYPE_OPTIONS,
  getCampusPublicUrl,
  getCampusStatusLabel,
  getCampusTypeLabel,
  getDefaultCampusCapacity,
  isMainCampusDoc,
  resolveCampusCapacity,
} from '../lib/multiCampus';
import { CLASS_BN, CLASSES_LIST, formatBDT } from '../lib/utils';
import {
  BrandThemePreset,
  CampusStatus,
  CampusType,
  ModuleKey,
  Notice,
  School,
} from '../types';

interface MultiCampusModuleProps {
  onNavigate?: (mod: ModuleKey) => void;
}

type HubTab = 'directory' | 'sitemap' | 'transfer' | 'broadcast';

const EMPTY_CAMPUS_FORM = {
  nameBn: '',
  nameEn: '',
  campusCode: '',
  campusType: 'Branch Campus' as CampusType,
  campusCity: '',
  campusHeadName: '',
  address: '',
  phone: '',
  email: '',
  eiin: '',
  academicYear: '2026',
  studentCapacity: '600',
  parentGroupName: "Dreamer's Education Group",
  campusStatus: 'Active' as CampusStatus,
  themePreset: 'sunset_orange' as BrandThemePreset,
  seedStarterData: true,
  switchImmediately: true,
};

export const MultiCampusModule: React.FC<MultiCampusModuleProps> = ({ onNavigate }) => {
  const {
    campuses,
    campusesLoading,
    isMainCampusActive,
    hasMainCampusControl,
    canManageCampuses,
    campusMetrics,
    metricsLoading,
    schoolId,
    data,
    language,
    switchCampus,
    createCampus,
    updateCampusDetails,
    deleteCampus,
    refreshAllCampusMetrics,
    transferStudentToCampus,
    broadcastNoticeToCampuses,
    pushToast,
  } = useSchool();

  const [activeTab, setActiveTab] = useState<HubTab>('directory');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create / Edit Campus Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState<School | null>(null);
  const [campusForm, setCampusForm] = useState(EMPTY_CAMPUS_FORM);
  const [savingCampus, setSavingCampus] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete Confirmation Modal
  const [deletingTarget, setDeletingTarget] = useState<School | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Inter-Campus Student Transfer State
  const [transferStudentSearch, setTransferStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [targetCampusId, setTargetCampusId] = useState('');
  const [targetClassName, setTargetClassName] = useState('Class 6');
  const [targetSection, setTargetSection] = useState('A');
  const [targetRoll, setTargetRoll] = useState('1');
  const [transferBusy, setTransferBusy] = useState(false);
  const [lastTransferResult, setLastTransferResult] = useState<{
    studentName: string;
    newCode: string;
    targetName: string;
  } | null>(null);

  // Group-Wide Notice Broadcast State
  const [selectedBroadcastCampusIds, setSelectedBroadcastCampusIds] = useState<string[]>([]);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastCategory, setBroadcastCategory] = useState<Notice['category']>('General');
  const [broadcastAudience, setBroadcastAudience] = useState<Notice['audience']>('All');
  const [broadcastContent, setBroadcastContent] = useState('');
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  // Load live metrics across all campuses on mount / campus count change
  useEffect(() => {
    if (campuses.length > 0) {
      void refreshAllCampusMetrics();
    }
  }, [campuses.length, refreshAllCampusMetrics]);

  // Keep default target campus & broadcast campus selection synced
  useEffect(() => {
    const otherCampuses = campuses.filter((c) => c.id !== schoolId);
    if (otherCampuses.length > 0 && !otherCampuses.some((c) => c.id === targetCampusId)) {
      setTargetCampusId(otherCampuses[0].id);
    }
    if (selectedBroadcastCampusIds.length === 0 && campuses.length > 0) {
      setSelectedBroadcastCampusIds(campuses.map((c) => c.id));
    }
  }, [campuses, schoolId, targetCampusId, selectedBroadcastCampusIds.length]);

  const activeCampus = useMemo(
    () => campuses.find((c) => c.id === schoolId) || data.school || null,
    [campuses, schoolId, data.school]
  );

  const groupDisplayName = useMemo(() => {
    const fromActive = activeCampus?.parentGroupName?.trim();
    if (fromActive) return fromActive;
    const fromAny = campuses.find((c) => c.parentGroupName?.trim())?.parentGroupName?.trim();
    if (fromAny) return fromAny;
    return language === 'bn' ? "ড্রিমার্স এডুকেশন গ্রুপ" : "Dreamer's Education Group";
  }, [activeCampus, campuses, language]);

  // Live group-wide aggregated KPIs
  const groupTotals = useMemo(() => {
    let activeCampuses = 0;
    let totalStudents = 0;
    let totalStaff = 0;
    let totalFeeCollected = 0;
    let totalFeeOutstanding = 0;
    let totalPendingAdmissions = 0;
    let totalPresent = 0;
    let totalMarked = 0;

    campuses.forEach((c) => {
      if ((c.campusStatus || 'Active') !== 'Archived') activeCampuses += 1;
      const m = campusMetrics[c.id];
      if (m) {
        totalStudents += m.activeStudents;
        totalStaff += m.activeStaff;
        totalFeeCollected += m.feeCollected;
        totalFeeOutstanding += m.feeOutstanding;
        totalPendingAdmissions += m.pendingAdmissions;
        totalPresent += m.todayPresentCount;
        totalMarked += m.todayAttendanceMarked;
      } else if (c.id === schoolId) {
        totalStudents += data.students.filter((s) => s.status === 'Active').length;
        totalStaff += data.staff.filter((s) => s.status === 'Active').length;
        totalFeeCollected += data.fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0);
        const billed = data.fees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0);
        const paid = data.fees.reduce((sum, f) => sum + (Number(f.paidAmount) || 0), 0);
        totalFeeOutstanding += Math.max(0, billed - paid);
      }
    });

    const avgAttendance = totalMarked > 0 ? Math.round((totalPresent / totalMarked) * 100) : 0;

    return {
      activeCampuses,
      totalCampuses: campuses.length,
      totalStudents,
      totalStaff,
      totalFeeCollected,
      totalFeeOutstanding,
      totalPendingAdmissions,
      avgAttendance,
      totalMarked,
    };
  }, [campuses, campusMetrics, schoolId, data.students, data.staff, data.fees]);

  const filteredCampuses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return campuses;
    return campuses.filter((c) => {
      const hay = [
        c.nameBn,
        c.nameEn,
        c.campusCode,
        c.campusCity,
        c.campusHeadName,
        c.eiin,
        c.address,
        c.campusType,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [campuses, searchQuery]);

  const activeOriginStudents = useMemo(() => {
    const q = transferStudentSearch.trim().toLowerCase();
    return data.students
      .filter((s) => s.status === 'Active')
      .filter((s) => {
        if (!q) return true;
        return (
          s.nameBn.toLowerCase().includes(q) ||
          s.nameEn.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.className.localeCompare(b.className) || a.roll - b.roll);
  }, [data.students, transferStudentSearch]);

  const selectedStudent = useMemo(
    () => data.students.find((s) => s.id === selectedStudentId) || null,
    [data.students, selectedStudentId]
  );

  useEffect(() => {
    if (selectedStudent) {
      setTargetClassName(selectedStudent.className || 'Class 6');
      setTargetSection(selectedStudent.section || 'A');
      setTargetRoll(String(selectedStudent.roll || 1));
    }
  }, [selectedStudent]);

  const otherCampuses = useMemo(
    () => campuses.filter((c) => c.id !== schoolId && c.campusStatus !== 'Archived'),
    [campuses, schoolId]
  );

  const handleCopyUrl = async (campusId: string, mode: 'portal' | 'tv') => {
    const url = getCampusPublicUrl(campusId, mode);
    const key = `${campusId}_${mode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
      pushToast({
        title:
          language === 'bn'
            ? mode === 'tv'
              ? 'টিভি কিওস্ক লিংক কপি হয়েছে'
              : 'পাবলিক পোর্টাল লিংক কপি হয়েছে'
            : mode === 'tv'
            ? 'TV Kiosk URL copied'
            : 'Public Portal URL copied',
        message: url,
        type: 'success',
      });
    } catch {
      pushToast({
        title: language === 'bn' ? 'কপি করা যায়নি' : 'Could not copy URL',
        message: url,
        type: 'warning',
      });
    }
  };

  const openCreateModal = () => {
    setEditingCampus(null);
    setFormError('');
    const nextIdx = campuses.length + 1;
    setCampusForm({
      ...EMPTY_CAMPUS_FORM,
      campusCode: `BR-${String(nextIdx).padStart(2, '0')}`,
      parentGroupName: groupDisplayName,
      academicYear: activeCampus?.academicYear || '2026',
    });
    setModalOpen(true);
  };

  const openEditModal = (campus: School) => {
    setEditingCampus(campus);
    setFormError('');
    setCampusForm({
      nameBn: campus.nameBn || '',
      nameEn: campus.nameEn || '',
      campusCode: campus.campusCode || (isMainCampusDoc(campus) ? 'MAIN' : 'BR-01'),
      campusType: campus.campusType || (isMainCampusDoc(campus) ? 'Main Campus' : 'Branch Campus'),
      campusCity: campus.campusCity || '',
      campusHeadName: campus.campusHeadName || '',
      address: campus.address || '',
      phone: campus.phone || '',
      email: campus.email || '',
      eiin: campus.eiin || '',
      academicYear: campus.academicYear || '2026',
      studentCapacity: String(resolveCampusCapacity(campus)),
      parentGroupName: campus.parentGroupName || groupDisplayName,
      campusStatus: campus.campusStatus || 'Active',
      themePreset: campus.branding?.themePreset || 'sunset_orange',
      seedStarterData: false,
      switchImmediately: false,
    });
    setModalOpen(true);
  };

  const handleSaveCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!campusForm.nameBn.trim() && !campusForm.nameEn.trim()) {
      setFormError(
        language === 'bn'
          ? 'ক্যাম্পাসের বাংলা অথবা ইংরেজি নাম লিখুন।'
          : 'Please enter a Bengali or English campus name.'
      );
      return;
    }

    const parsedCapacity = Number(campusForm.studentCapacity);
    const safeCapacity =
      Number.isFinite(parsedCapacity) && parsedCapacity >= 10
        ? Math.min(50000, Math.round(parsedCapacity))
        : editingCampus
          ? resolveCampusCapacity(editingCampus)
          : getDefaultCampusCapacity(campusForm.campusType, false);

    setSavingCampus(true);
    try {
      if (editingCampus) {
        await updateCampusDetails(editingCampus.id, {
          nameBn: (campusForm.nameBn || campusForm.nameEn).trim(),
          nameEn: (campusForm.nameEn || campusForm.nameBn).trim(),
          campusCode: campusForm.campusCode.trim().toUpperCase(),
          campusType: campusForm.campusType,
          campusCity: campusForm.campusCity.trim(),
          campusHeadName: campusForm.campusHeadName.trim(),
          address: campusForm.address.trim(),
          phone: campusForm.phone.trim(),
          email: campusForm.email.trim(),
          eiin: campusForm.eiin.trim(),
          academicYear: campusForm.academicYear.trim() || '2026',
          studentCapacity: safeCapacity,
          parentGroupName: campusForm.parentGroupName.trim(),
          campusStatus: campusForm.campusStatus,
        });
      } else {
        const payload: CreateCampusInput = {
          nameBn: (campusForm.nameBn || campusForm.nameEn).trim(),
          nameEn: (campusForm.nameEn || campusForm.nameBn).trim(),
          campusCode: campusForm.campusCode.trim().toUpperCase() || `BR-0${campuses.length + 1}`,
          campusType: campusForm.campusType,
          campusCity: campusForm.campusCity.trim() || 'Dhaka',
          campusHeadName: campusForm.campusHeadName.trim(),
          address: campusForm.address.trim(),
          phone: campusForm.phone.trim(),
          email: campusForm.email.trim(),
          eiin: campusForm.eiin.trim(),
          academicYear: campusForm.academicYear.trim() || '2026',
          studentCapacity: safeCapacity,
          parentGroupName: campusForm.parentGroupName.trim() || groupDisplayName,
          themePreset: campusForm.themePreset,
          seedStarterData: campusForm.seedStarterData,
          switchImmediately: campusForm.switchImmediately,
        };
        await createCampus(payload);
      }
      setModalOpen(false);
      void refreshAllCampusMetrics();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCampus(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      await deleteCampus(deletingTarget.id);
      setDeletingTarget(null);
      void refreshAllCampusMetrics();
    } catch {
      // Toast already handled by SchoolContext
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent || !targetCampusId) return;
    setTransferBusy(true);
    setLastTransferResult(null);
    try {
      const res = await transferStudentToCampus({
        student: selectedStudent,
        targetCampusId,
        targetClassName,
        targetSection: targetSection.trim() || 'A',
        targetRoll: Number(targetRoll) || 1,
      });
      const destCampus = campuses.find((c) => c.id === targetCampusId);
      setLastTransferResult({
        studentName: language === 'bn' ? selectedStudent.nameBn : selectedStudent.nameEn,
        newCode: res.newStudentCode,
        targetName: destCampus
          ? language === 'bn'
            ? destCampus.nameBn || destCampus.nameEn
            : destCampus.nameEn || destCampus.nameBn
          : targetCampusId,
      });
      setSelectedStudentId('');
      void refreshAllCampusMetrics();
    } catch {
      // Toast handled by context
    } finally {
      setTransferBusy(false);
    }
  };

  const toggleBroadcastCampus = (id: string) => {
    setSelectedBroadcastCampusIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedBroadcastCampusIds.length === 0) {
      pushToast({
        title: language === 'bn' ? 'অন্তত একটি ক্যাম্পাস নির্বাচন করুন' : 'Select at least one campus',
        type: 'warning',
      });
      return;
    }
    if (!broadcastTitle.trim() || !broadcastContent.trim()) {
      pushToast({
        title: language === 'bn' ? 'শিরোনাম ও বিস্তারিত লিখুন' : 'Enter notice title and content',
        type: 'warning',
      });
      return;
    }

    setBroadcastBusy(true);
    try {
      await broadcastNoticeToCampuses({
        targetCampusIds: selectedBroadcastCampusIds,
        title: broadcastTitle.trim(),
        content: broadcastContent.trim(),
        category: broadcastCategory,
        audience: broadcastAudience,
      });
      setBroadcastTitle('');
      setBroadcastContent('');
      void refreshAllCampusMetrics();
    } catch {
      // Toast handled by context
    } finally {
      setBroadcastBusy(false);
    }
  };

  const activeCampusName = activeCampus
    ? language === 'bn'
      ? activeCampus.nameBn || activeCampus.nameEn
      : activeCampus.nameEn || activeCampus.nameBn
    : '';

  // Enforce Main Campus exclusive control gate
  if (!hasMainCampusControl || !isMainCampusActive) {
    return (
      <div className="glass-card rounded-2xl p-8 sm:p-10 border border-slate-200/70 dark:border-white/10 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-orange-500/12 dark:bg-orange-400/15 text-orange-700 dark:text-orange-300 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
          {language === 'bn'
            ? 'মাল্টিক্যাম্পাস হাবের নিয়ন্ত্রণ শুধুমাত্র মূল ক্যাম্পাসের অধীনে'
            : 'Multi-Campus Hub Control Is Restricted to the Main Campus'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg mx-auto">
          {language === 'bn'
            ? 'নতুন শাখা চালু, ক্যাম্পাস সম্পাদনা, আন্তঃক্যাম্পাস শিক্ষার্থী স্থানান্তর ও গ্রুপ নোটিশ ব্রডকাস্টের কেন্দ্রীয় নিয়ন্ত্রণ শুধুমাত্র মূল ক্যাম্পাস (Main Campus HQ) থেকে পরিচালিত হয়।'
            : 'Branch provisioning, campus governance, inter-campus transfers, and group-wide broadcasts are controlled exclusively from the Main Campus headquarters.'}
        </p>
        <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
          {hasMainCampusControl && !isMainCampusActive && (
            <button
              type="button"
              onClick={() => switchCampus(DEFAULT_SCHOOL_ID)}
              className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-5 py-2.5 text-xs font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {language === 'bn' ? 'মূল ক্যাম্পাস (Main Campus)-এ ফিরুন' : 'Return to Main Campus'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate?.('dashboard')}
            className="rounded-xl glass-control px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {language === 'bn' ? 'ড্যাশবোর্ডে ফিরুন' : 'Back to Dashboard'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {groupDisplayName}
            {' · '}
            <span className="text-orange-700 dark:text-orange-300 font-semibold">
              {language === 'bn' ? 'মূল ক্যাম্পাস কেন্দ্রীয় নিয়ন্ত্রণ' : 'Main Campus Central Control'}
            </span>
            {activeCampusName ? ` · ${activeCampusName}` : ''}
          </div>
          <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {language === 'bn' ? 'মাল্টিক্যাম্পাস অপারেশনস হাব' : 'Multi-Campus Operations Hub'}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => void refreshAllCampusMetrics()}
            disabled={metricsLoading}
            className="inline-flex items-center gap-2 rounded-xl glass-control px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${metricsLoading ? 'animate-spin' : ''}`} />
            <span>{language === 'bn' ? 'লাইভ ডেটা রিফ্রেশ' : 'Refresh Live Metrics'}</span>
          </button>

          {canManageCampuses && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'bn' ? 'নতুন ক্যাম্পাস চালু করুন' : 'Launch New Campus'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Group-Wide 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-4 border border-slate-200/70 dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{language === 'bn' ? 'সক্রিয় ক্যাম্পাস' : 'Active Campuses'}</span>
            <Building2 className="w-4 h-4 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {groupTotals.activeCampuses}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">
              {' '}
              / {groupTotals.totalCampuses}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `মোট অপেক্ষমাণ ভর্তি আবেদন: ${groupTotals.totalPendingAdmissions}`
              : `Pending admissions across group: ${groupTotals.totalPendingAdmissions}`}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-slate-200/70 dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{language === 'bn' ? 'গ্রুপ মোট শিক্ষার্থী' : 'Group Active Students'}</span>
            <Users className="w-4 h-4 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {groupTotals.totalStudents.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {groupTotals.totalMarked > 0
              ? language === 'bn'
                ? `আজকের গড় উপস্থিতি: ${groupTotals.avgAttendance}%`
                : `Today's attendance avg: ${groupTotals.avgAttendance}%`
              : language === 'bn'
              ? 'সকল শাখার সক্রিয় শিক্ষার্থী'
              : 'Active learners across all branches'}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-slate-200/70 dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{language === 'bn' ? 'শিক্ষক ও কর্মকর্তা' : 'Teachers & Staff'}</span>
            <UserCheck className="w-4 h-4 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {groupTotals.totalStaff.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {groupTotals.totalStaff > 0
              ? language === 'bn'
                ? `শিক্ষার্থী-শিক্ষক অনুপাত ~${Math.max(1, Math.round(groupTotals.totalStudents / groupTotals.totalStaff))}:১`
                : `Student-staff ratio ~${Math.max(1, Math.round(groupTotals.totalStudents / groupTotals.totalStaff))}:1`
              : language === 'bn'
              ? 'গ্রুপ জনবল সংক্ষিপ্তসার'
              : 'Group workforce summary'}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-slate-200/70 dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{language === 'bn' ? 'গ্রুপ ফি আদায়' : 'Group Fee Collected'}</span>
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatBDT(groupTotals.totalFeeCollected)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {language === 'bn'
              ? `মোট বকেয়া: ${formatBDT(groupTotals.totalFeeOutstanding)}`
              : `Total due: ${formatBDT(groupTotals.totalFeeOutstanding)}`}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            {
              id: 'directory' as HubTab,
              icon: Building2,
              labelBn: 'ক্যাম্পাস ডিরেক্টরি ও তুলনা',
              labelEn: 'Campus Directory & Compare',
            },
            {
              id: 'sitemap' as HubTab,
              icon: Network,
              labelBn: 'ক্যাম্পাস সাইটম্যাপ',
              labelEn: 'Campus Sitemap',
            },
            {
              id: 'transfer' as HubTab,
              icon: ArrowRightLeft,
              labelBn: 'আন্তঃক্যাম্পাস শিক্ষার্থী স্থানান্তর',
              labelEn: 'Inter-Campus Transfer',
            },
            {
              id: 'broadcast' as HubTab,
              icon: Megaphone,
              labelBn: 'গ্রুপ নোটিশ ব্রডকাস্ট',
              labelEn: 'Group Notice Broadcast',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? tab.labelBn : tab.labelEn}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'directory' && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={language === 'bn' ? 'ক্যাম্পাস খুঁজুন...' : 'Search campuses...'}
                className="w-full rounded-xl glass-control pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              />
            </div>

            <div className="inline-flex items-center rounded-xl glass-control p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title={language === 'bn' ? 'কার্ড ভিউ' : 'Card Grid'}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title={language === 'bn' ? 'তুলনামূলক টেবিল' : 'Comparison Table'}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: CAMPUS DIRECTORY & LIVE COMPARISON */}
      {activeTab === 'directory' && (
        <>
          {campusesLoading && campuses.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'ক্যাম্পাস তালিকা লোড হচ্ছে...' : 'Loading campus directory...'}
            </div>
          ) : filteredCampuses.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center">
              <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {language === 'bn' ? 'কোনো ক্যাম্পাস পাওয়া যায়নি' : 'No matching campuses found'}
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCampuses.map((campus) => {
                const isCurrent = campus.id === schoolId;
                const isMain = isMainCampusDoc(campus);
                const m = campusMetrics[campus.id];
                const displayName =
                  language === 'bn'
                    ? campus.nameBn || campus.nameEn
                    : campus.nameEn || campus.nameBn;
                const secondaryName =
                  language === 'bn' ? campus.nameEn : campus.nameBn;
                const code = campus.campusCode || (isMain ? 'MAIN' : 'BR');
                const status = campus.campusStatus || 'Active';

                const statusClass =
                  status === 'Archived'
                    ? 'text-slate-500 dark:text-slate-400'
                    : status === 'Launching'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <div
                    key={campus.id}
                    className={`glass-card rounded-2xl p-5 border flex flex-col justify-between gap-4 transition-colors ${
                      isCurrent
                        ? 'border-orange-500/60 dark:border-orange-400/60'
                        : 'border-slate-200/70 dark:border-white/10'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                              {displayName}
                            </h3>
                          </div>
                          {secondaryName && secondaryName !== displayName && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {secondaryName}
                            </div>
                          )}
                        </div>
                        <span className={`text-xs font-semibold shrink-0 ${statusClass}`}>
                          {getCampusStatusLabel(status, language)}
                        </span>
                      </div>

                      <div className="mt-2 text-xs text-slate-600 dark:text-slate-300 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {code}
                        </span>
                        <span>·</span>
                        <span>{getCampusTypeLabel(campus.campusType, language)}</span>
                        {campus.campusCity && (
                          <>
                            <span>·</span>
                            <span>{campus.campusCity}</span>
                          </>
                        )}
                        {campus.eiin && (
                          <>
                            <span>·</span>
                            <span className="font-mono">
                              {campus.eiin.toUpperCase().startsWith('EIIN')
                                ? campus.eiin
                                : `EIIN-${campus.eiin}`}
                            </span>
                          </>
                        )}
                      </div>

                      {(campus.campusHeadName || campus.address) && (
                        <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                          {campus.campusHeadName && (
                            <div className="truncate">
                              {language === 'bn' ? 'প্রধান:' : 'Head:'}{' '}
                              <span className="text-slate-700 dark:text-slate-200 font-medium">
                                {campus.campusHeadName}
                              </span>
                            </div>
                          )}
                          {campus.address && <div className="truncate">{campus.address}</div>}
                        </div>
                      )}

                      {/* Live Operational Metrics Grid */}
                      <div className="mt-4 grid grid-cols-2 gap-2.5 pt-3.5 border-t border-slate-200/70 dark:border-white/10">
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'সক্রিয় শিক্ষার্থী' : 'Students'}
                          </div>
                          <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {m ? m.activeStudents.toLocaleString() : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'শিক্ষক ও স্টাফ' : 'Staff'}
                          </div>
                          <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {m ? m.activeStaff.toLocaleString() : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'আজকের উপস্থিতি' : "Today's Attend."}
                          </div>
                          <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {m
                              ? m.todayAttendanceMarked > 0
                                ? `${m.todayAttendanceRate}%`
                                : '—'
                              : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? 'ফি আদায়' : 'Collected'}
                          </div>
                          <div className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
                            {m ? formatBDT(m.feeCollected) : '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        {isCurrent ? (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('dashboard')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500/12 dark:bg-orange-400/15 text-orange-700 dark:text-orange-300 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'সক্রিয় ক্যাম্পাস' : 'Active Campus'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => switchCampus(campus.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <span>{language === 'bn' ? 'ক্যাম্পাসে প্রবেশ' : 'Switch Here'}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(campus.id, 'portal')}
                          title={
                            language === 'bn'
                              ? 'শাখার পাবলিক পোর্টাল লিংক কপি করুন'
                              : 'Copy branch Public Portal URL'
                          }
                          className="p-1.5 rounded-lg glass-control text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                        >
                          {copiedKey === `${campus.id}_portal` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Globe className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(campus.id, 'tv')}
                          title={
                            language === 'bn'
                              ? 'শাখার টিভি ডিসপ্লে লিংক কপি করুন'
                              : 'Copy branch TV Kiosk URL'
                          }
                          className="p-1.5 rounded-lg glass-control text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                        >
                          {copiedKey === `${campus.id}_tv` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {canManageCampuses && (
                          <button
                            type="button"
                            onClick={() => openEditModal(campus)}
                            title={language === 'bn' ? 'ক্যাম্পাস তথ্য সম্পাদনা' : 'Edit campus'}
                            className="p-1.5 rounded-lg glass-control text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {canManageCampuses && !isMain && (
                          <button
                            type="button"
                            onClick={() => setDeletingTarget(campus)}
                            title={language === 'bn' ? 'শাখা মুছুন' : 'Delete branch'}
                            className="p-1.5 rounded-lg glass-control text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Comparison Table View */
            <div className="glass-card rounded-2xl border border-slate-200/70 dark:border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/40 text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'ক্যাম্পাস ও কোড' : 'Campus & Code'}
                      </th>
                      <th className="py-3 px-4 font-semibold">
                        {language === 'bn' ? 'ধরন ও শহর' : 'Type & City'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'শিক্ষার্থী' : 'Students'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'স্টাফ' : 'Staff'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'আজকের হাজিরা' : 'Today Att.'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'ফি আদায়' : 'Collected'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'বকেয়া' : 'Due'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'ভর্তি আবেদন' : 'Admissions'}
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        {language === 'bn' ? 'অ্যাকশন' : 'Action'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                    {filteredCampuses.map((campus) => {
                      const isCurrent = campus.id === schoolId;
                      const isMain = isMainCampusDoc(campus);
                      const m = campusMetrics[campus.id];
                      const displayName =
                        language === 'bn'
                          ? campus.nameBn || campus.nameEn
                          : campus.nameEn || campus.nameBn;
                      const code = campus.campusCode || (isMain ? 'MAIN' : 'BR');

                      return (
                        <tr
                          key={campus.id}
                          className={`hover:bg-slate-50/60 dark:hover:bg-white/5 transition-colors ${
                            isCurrent ? 'bg-orange-500/6 dark:bg-orange-400/8' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {displayName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              {code} · {getCampusStatusLabel(campus.campusStatus, language)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            <div>{getCampusTypeLabel(campus.campusType, language)}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {campus.campusCity || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {m ? m.activeStudents.toLocaleString() : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                            {m ? m.activeStaff.toLocaleString() : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                            {m && m.todayAttendanceMarked > 0 ? `${m.todayAttendanceRate}%` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {m ? formatBDT(m.feeCollected) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                            {m ? formatBDT(m.feeOutstanding) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                            {m ? m.pendingAdmissions : '—'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isCurrent ? (
                                <span className="text-[11px] font-semibold text-orange-700 dark:text-orange-300 px-2 py-1">
                                  {language === 'bn' ? 'সক্রিয়' : 'Active'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => switchCampus(campus.id)}
                                  className="rounded-lg glass-control px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 cursor-pointer"
                                >
                                  {language === 'bn' ? 'প্রবেশ' : 'Switch'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopyUrl(campus.id, 'portal')}
                                title={language === 'bn' ? 'পোর্টাল লিংক কপি' : 'Copy Portal URL'}
                                className="p-1.5 rounded-lg glass-control text-slate-500 hover:text-orange-600 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 1B: VISUAL CAMPUS SITEMAP & HIERARCHY */}
      {activeTab === 'sitemap' && (
        <CampusSitemap
          campuses={campuses}
          campusMetrics={campusMetrics}
          activeSchoolId={schoolId}
          groupDisplayName={groupDisplayName}
          language={language}
          loading={campusesLoading}
          canManageCampuses={canManageCampuses}
          copiedKey={copiedKey}
          onSwitchCampus={switchCampus}
          onCopyUrl={(campusId, mode) => void handleCopyUrl(campusId, mode)}
          onEditCampus={openEditModal}
          onCreateCampus={openCreateModal}
        />
      )}

      {/* TAB 2: INTER-CAMPUS STUDENT TRANSFER */}
      {activeTab === 'transfer' && (
        <div className="glass-card rounded-2xl p-5 sm:p-6 border border-slate-200/70 dark:border-white/10 max-w-3xl">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'আন্তঃক্যাম্পাস শিক্ষার্থী স্থানান্তর'
                  : 'Inter-Campus Student Transfer'}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? `বর্তমান ক্যাম্পাস (${activeCampusName}) থেকে যেকোনো সক্রিয় শিক্ষার্থীকে অন্য শাখা ক্যাম্পাসে পূর্ণ অডিট লগসহ স্থানান্তর করুন।`
                  : `Transfer an active student from ${activeCampusName} to another branch campus with automatic transfer code and dual audit logs.`}
              </p>
            </div>
          </div>

          {otherCampuses.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {language === 'bn'
                  ? 'স্থানান্তরের জন্য অন্তত দুটি সক্রিয় ক্যাম্পাস প্রয়োজন'
                  : 'At least two active campuses are required for transfers'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {language === 'bn'
                  ? 'নতুন শাখা ক্যাম্পাস চালু করলে এক ক্লিকেই শিক্ষার্থীদের আন্তঃক্যাম্পাস ট্রান্সফার করা যাবে।'
                  : 'Create a second branch campus to transfer students seamlessly across campuses.'}
              </p>
              {canManageCampuses && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{language === 'bn' ? 'নতুন শাখা ক্যাম্পাস তৈরি করুন' : 'Create Branch Campus'}</span>
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={handleExecuteTransfer} className="mt-5 space-y-4">
              {/* Student Search & Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {language === 'bn'
                    ? `শিক্ষার্থী নির্বাচন করুন (${activeOriginStudents.length} জন সক্রিয়)`
                    : `Select Student (${activeOriginStudents.length} active)`}
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={transferStudentSearch}
                    onChange={(e) => setTransferStudentSearch(e.target.value)}
                    placeholder={
                      language === 'bn'
                        ? 'নাম, আইডি বা শ্রেণি দিয়ে ফিল্টার করুন...'
                        : 'Filter by name, ID, or class...'
                    }
                    className="w-full rounded-xl glass-control pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  />
                </div>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-xl glass-control px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                >
                  <option value="" className="bg-white dark:bg-slate-900">
                    {language === 'bn' ? '-- শিক্ষার্থী বাছাই করুন --' : '-- Choose a student --'}
                  </option>
                  {activeOriginStudents.map((st) => (
                    <option key={st.id} value={st.id} className="bg-white dark:bg-slate-900">
                      {language === 'bn' ? st.nameBn : st.nameEn} ({st.studentCode}) —{' '}
                      {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className}{' '}
                      {st.section} · Roll {st.roll}
                    </option>
                  ))}
                </select>
              </div>

              {/* Destination Campus & Placement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    {language === 'bn' ? 'গন্তব্য ক্যাম্পাস' : 'Destination Campus'}
                  </label>
                  <select
                    required
                    value={targetCampusId}
                    onChange={(e) => setTargetCampusId(e.target.value)}
                    className="w-full rounded-xl glass-control px-3 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  >
                    {otherCampuses.map((c) => (
                      <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? c.nameBn || c.nameEn : c.nameEn || c.nameBn} (
                        {c.campusCode || 'BR'} · {c.campusCity || getCampusTypeLabel(c.campusType, language)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    {language === 'bn' ? 'গন্তব্য শ্রেণি' : 'Target Class'}
                  </label>
                  <select
                    value={targetClassName}
                    onChange={(e) => setTargetClassName(e.target.value)}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                  >
                    {CLASSES_LIST.map((cls) => (
                      <option key={cls} value={cls} className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? CLASS_BN[cls] || cls : cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      {language === 'bn' ? 'শাখা (Section)' : 'Section'}
                    </label>
                    <input
                      type="text"
                      value={targetSection}
                      onChange={(e) => setTargetSection(e.target.value)}
                      required
                      maxLength={15}
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      {language === 'bn' ? 'নতুন রোল' : 'New Roll'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={targetRoll}
                      onChange={(e) => setTargetRoll(e.target.value)}
                      required
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                    />
                  </div>
                </div>
              </div>

              {lastTransferResult && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <div className="font-semibold">
                    {language === 'bn'
                      ? `${lastTransferResult.studentName} সফলভাবে ${lastTransferResult.targetName}-এ স্থানান্তরিত হয়েছেন।`
                      : `${lastTransferResult.studentName} has been transferred to ${lastTransferResult.targetName}.`}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px]">
                    {language === 'bn' ? 'নতুন আইডি কোড:' : 'New Student Code:'}{' '}
                    {lastTransferResult.newCode}
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={transferBusy || !selectedStudentId || !targetCampusId}
                  className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>
                    {transferBusy
                      ? language === 'bn'
                        ? 'স্থানান্তর হচ্ছে...'
                        : 'Transferring...'
                      : language === 'bn'
                      ? 'শিক্ষার্থী স্থানান্তর নিশ্চিত করুন'
                      : 'Confirm Student Transfer'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: GROUP-WIDE NOTICE BROADCAST */}
      {activeTab === 'broadcast' && (
        <div className="glass-card rounded-2xl p-5 sm:p-6 border border-slate-200/70 dark:border-white/10 max-w-3xl">
          <div className="pb-4 border-b border-slate-200/70 dark:border-white/10">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'গ্রুপ-ওয়াইড কেন্দ্রীয় নোটিশ ব্রডকাস্ট' : 'Group-Wide Central Notice Broadcast'}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'একই সাথে নির্বাচিত সকল ক্যাম্পাসের নোটিশ বোর্ড ও ড্যাশবোর্ডে কেন্দ্রীয় ঘোষণা প্রকাশ করুন।'
                : 'Publish a central notice simultaneously to the notice boards and dashboards of all selected campuses.'}
            </p>
          </div>

          <form onSubmit={handleBroadcastSubmit} className="mt-5 space-y-4">
            {/* Target Campuses Multi-Select */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {language === 'bn'
                    ? `টার্গেট ক্যাম্পাস (${selectedBroadcastCampusIds.length}/${campuses.length})`
                    : `Target Campuses (${selectedBroadcastCampusIds.length}/${campuses.length})`}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedBroadcastCampusIds(
                      selectedBroadcastCampusIds.length === campuses.length
                        ? []
                        : campuses.map((c) => c.id)
                    )
                  }
                  className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  {selectedBroadcastCampusIds.length === campuses.length
                    ? language === 'bn'
                      ? 'সব বাতিল'
                      : 'Clear All'
                    : language === 'bn'
                    ? 'সব ক্যাম্পাস নির্বাচন'
                    : 'Select All'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {campuses.map((campus) => {
                  const checked = selectedBroadcastCampusIds.includes(campus.id);
                  const label =
                    language === 'bn'
                      ? campus.nameBn || campus.nameEn
                      : campus.nameEn || campus.nameBn;
                  return (
                    <label
                      key={campus.id}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-orange-500/60 bg-orange-500/8 dark:bg-orange-400/10 text-slate-900 dark:text-white'
                          : 'border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBroadcastCampus(campus.id)}
                        className="accent-orange-600 rounded"
                      />
                      <span className="truncate font-medium flex-1">{label}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {campus.campusCode || (isMainCampusDoc(campus) ? 'MAIN' : 'BR')}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  {language === 'bn' ? 'ক্যাটাগরি' : 'Category'}
                </label>
                <select
                  value={broadcastCategory}
                  onChange={(e) => setBroadcastCategory(e.target.value as Notice['category'])}
                  className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                >
                  {(['General', 'Academic', 'Exam', 'Holiday', 'Emergency'] as Notice['category'][]).map(
                    (cat) => (
                      <option key={cat} value={cat} className="bg-white dark:bg-slate-900">
                        {cat}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  {language === 'bn' ? 'প্রাপক শ্রেণি' : 'Audience'}
                </label>
                <select
                  value={broadcastAudience}
                  onChange={(e) => setBroadcastAudience(e.target.value as Notice['audience'])}
                  className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
                >
                  {(['All', 'Students', 'Teachers', 'Parents'] as Notice['audience'][]).map((aud) => (
                    <option key={aud} value={aud} className="bg-white dark:bg-slate-900">
                      {aud}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {language === 'bn' ? 'নোটিশের শিরোনাম' : 'Notice Title'}
              </label>
              <input
                type="text"
                required
                maxLength={150}
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'যেমন: সকল ক্যাম্পাসে গ্রীষ্মকালীন ছুটির সময়সূচি'
                    : 'e.g. Summer Vacation Schedule Across All Campuses'
                }
                className="w-full rounded-xl glass-control px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {language === 'bn' ? 'বিস্তারিত বার্তা' : 'Notice Message'}
              </label>
              <textarea
                rows={4}
                required
                maxLength={1800}
                value={broadcastContent}
                onChange={(e) => setBroadcastContent(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'সকল ক্যাম্পাসের শিক্ষক, শিক্ষার্থী ও অভিভাবকদের জন্য নির্দেশনা লিখুন...'
                    : 'Write the announcement for selected campuses...'
                }
                className="w-full rounded-xl glass-control px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/50"
              />
            </div>

            <div className="pt-2 flex items-center justify-end">
              <button
                type="submit"
                disabled={broadcastBusy || selectedBroadcastCampusIds.length === 0}
                className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {broadcastBusy
                    ? language === 'bn'
                      ? 'প্রকাশ করা হচ্ছে...'
                      : 'Broadcasting...'
                    : language === 'bn'
                    ? `${selectedBroadcastCampusIds.length}টি ক্যাম্পাসে প্রকাশ করুন`
                    : `Broadcast to ${selectedBroadcastCampusIds.length} Campus(es)`}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE / EDIT CAMPUS MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => !savingCampus && setModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl glass-elevated border border-slate-200/80 dark:border-white/15 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingCampus
                    ? language === 'bn'
                      ? 'ক্যাম্পাস তথ্য সম্পাদনা'
                      : 'Edit Campus Profile'
                    : language === 'bn'
                    ? 'নতুন শাখা ক্যাম্পাস চালু করুন'
                    : 'Launch New Branch Campus'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'প্রতিটি ক্যাম্পাসের নিজস্ব শিক্ষার্থী, হিসাব, পাবলিক পোর্টাল ও টিভি কিওস্ক থাকবে।'
                    : 'Each campus maintains isolated records, finance, public portal, and TV kiosk.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingCampus && setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCampus} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ক্যাম্পাসের নাম (বাংলা)' : 'Campus Name (Bengali)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={campusForm.nameBn}
                    onChange={(e) => setCampusForm((f) => ({ ...f, nameBn: e.target.value }))}
                    placeholder="যেমন: ড্রিমার্স স্কুল — উত্তরা ক্যাম্পাস"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ক্যাম্পাসের নাম (ইংরেজি)' : 'Campus Name (English)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={campusForm.nameEn}
                    onChange={(e) => setCampusForm((f) => ({ ...f, nameEn: e.target.value }))}
                    placeholder="e.g. Dreamer's School — Uttara Campus"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ক্যাম্পাস কোড' : 'Campus Code'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={campusForm.campusCode}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, campusCode: e.target.value.toUpperCase() }))
                    }
                    placeholder="UTT-02"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono uppercase text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'শাখার ধরন' : 'Campus Type'}
                  </label>
                  <select
                    value={campusForm.campusType}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, campusType: e.target.value as CampusType }))
                    }
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {CAMPUS_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                        {language === 'bn' ? opt.labelBn : opt.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'শহর / এলাকা' : 'City / Area'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.campusCity}
                    onChange={(e) => setCampusForm((f) => ({ ...f, campusCity: e.target.value }))}
                    placeholder={language === 'bn' ? 'উত্তরা, ঢাকা' : 'Uttara, Dhaka'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ক্যাম্পাস প্রধানের নাম' : 'Campus Head / Principal'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.campusHeadName}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, campusHeadName: e.target.value }))
                    }
                    placeholder={language === 'bn' ? 'প্রিন্সিপাল / ভাইস-প্রিন্সিপাল' : 'Head of Campus'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ফোন নম্বর' : 'Phone'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.phone}
                    onChange={(e) => setCampusForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+880 1711-000000"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'ইমেইল' : 'Email'}
                  </label>
                  <input
                    type="email"
                    value={campusForm.email}
                    onChange={(e) => setCampusForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="uttara@dreamersschool.edu.bd"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    EIIN
                  </label>
                  <input
                    type="text"
                    value={campusForm.eiin}
                    onChange={(e) => setCampusForm((f) => ({ ...f, eiin: e.target.value }))}
                    placeholder="EIIN-161971"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'শিক্ষাবর্ষ' : 'Academic Year'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.academicYear}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, academicYear: e.target.value }))
                    }
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'পূর্ণ ঠিকানা' : 'Full Address'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.address}
                    onChange={(e) => setCampusForm((f) => ({ ...f, address: e.target.value }))}
                    placeholder={language === 'bn' ? 'সেক্টর ৭, উত্তরা, ঢাকা-১২৩০' : 'Sector 7, Uttara, Dhaka-1230'}
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'প্রতিষ্ঠান গ্রুপের নাম' : 'Parent Institution Group'}
                  </label>
                  <input
                    type="text"
                    value={campusForm.parentGroupName}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, parentGroupName: e.target.value }))
                    }
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {language === 'bn' ? 'সর্বোচ্চ শিক্ষার্থী আসন (Capacity)' : 'Student Seat Capacity'}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={50000}
                    step={10}
                    value={campusForm.studentCapacity}
                    onChange={(e) =>
                      setCampusForm((f) => ({ ...f, studentCapacity: e.target.value }))
                    }
                    placeholder="600"
                    className="w-full rounded-xl glass-control px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                {editingCampus && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      {language === 'bn' ? 'অবস্থা (Status)' : 'Status'}
                    </label>
                    <select
                      value={campusForm.campusStatus}
                      onChange={(e) =>
                        setCampusForm((f) => ({
                          ...f,
                          campusStatus: e.target.value as CampusStatus,
                        }))
                      }
                      className="w-full rounded-xl glass-control px-3 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      {CAMPUS_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                          {language === 'bn' ? opt.labelBn : opt.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!editingCampus && (
                <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      {language === 'bn' ? 'ক্যাম্পাস ব্র্যান্ড থিম' : 'Campus Brand Theme'}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {BRAND_THEME_PRESETS.map((preset) => {
                        const selected = campusForm.themePreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setCampusForm((f) => ({ ...f, themePreset: preset.id }))
                            }
                            className={`flex items-center gap-2 rounded-xl px-2.5 py-2 border text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'border-orange-500 bg-orange-500/8 text-slate-900 dark:text-white font-semibold'
                                : 'border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-md shrink-0"
                              style={{ backgroundColor: preset.accentHex }}
                            />
                            <span className="truncate">
                              {language === 'bn' ? preset.nameBn : preset.nameEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={campusForm.seedStarterData}
                        onChange={(e) =>
                          setCampusForm((f) => ({ ...f, seedStarterData: e.target.checked }))
                        }
                        className="accent-orange-600 rounded"
                      />
                      <span>
                        {language === 'bn'
                          ? 'প্রাথমিক ডেমো স্টার্টার ডেটা (নমুনা শিক্ষার্থী, শিক্ষক ও নোটিশ) যুক্ত করুন'
                          : 'Seed starter operational data (sample students, staff, routines & notices)'}
                      </span>
                    </label>

                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={campusForm.switchImmediately}
                        onChange={(e) =>
                          setCampusForm((f) => ({ ...f, switchImmediately: e.target.checked }))
                        }
                        className="accent-orange-600 rounded"
                      />
                      <span>
                        {language === 'bn'
                          ? 'তৈরি হওয়ার পর সাথে সাথে নতুন ক্যাম্পাসে প্রবেশ করুন'
                          : 'Switch into the new campus immediately after creation'}
                      </span>
                    </label>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={savingCampus}
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl glass-control px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingCampus}
                  className="rounded-xl btn-3d-orange px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingCampus
                    ? language === 'bn'
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Saving...'
                    : editingCampus
                    ? language === 'bn'
                      ? 'পরিবর্তন সংরক্ষণ করুন'
                      : 'Save Changes'
                    : language === 'bn'
                    ? 'ক্যাম্পাস চালু করুন'
                    : 'Launch Campus'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE BRANCH CONFIRMATION MODAL */}
      {deletingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => !deletingBusy && setDeletingTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl glass-elevated border border-slate-200/80 dark:border-white/15 p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'শাখা ক্যাম্পাস মুছে ফেলবেন?' : 'Delete Branch Campus?'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {language === 'bn'
                ? `"${deletingTarget.nameBn || deletingTarget.nameEn}" শাখাটি ডিরেক্টরি থেকে মুছে ফেলা হবে। মূল ক্যাম্পাসের কোনো তথ্য ক্ষতিগ্রস্ত হবে না।`
                : `This will remove "${deletingTarget.nameEn || deletingTarget.nameBn}" from the campus directory. Main campus records remain completely unaffected.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingTarget(null)}
                className="rounded-xl glass-control px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deletingBusy
                  ? language === 'bn'
                    ? 'মুছে ফেলা হচ্ছে...'
                    : 'Deleting...'
                  : language === 'bn'
                  ? 'নিশ্চিতভাবে মুছুন'
                  : 'Delete Branch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
