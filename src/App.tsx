import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileBarChart2,
  GraduationCap,
  IdCard,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
  BellRing,
  Library,
  Database,
  Globe,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { CampusSwitcher } from './components/CampusSwitcher';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PublicSchoolPortal } from './components/PublicSchoolPortal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SchoolProvider, useSchool } from './context/SchoolContext';
import { NAV_LABELS, t } from './i18n';
import { formatDisplayLoginId } from './lib/authCredentials';
import { applyBrandTheme } from './lib/brandingTheme';
import { DEFAULT_SCHOOL_ID } from './lib/firebase';
import { formatBDDate, ROLE_LABELS, ROLE_PERMISSIONS } from './lib/utils';
import { AcademicsModule } from './modules/AcademicsModule';
import { AdmissionsModule } from './modules/AdmissionsModule';
import { AiAssistantModule } from './modules/AiAssistantModule';
import { AttendanceModule } from './modules/AttendanceModule';
import { CardsAndSeatPlanModule } from './modules/CardsAndSeatPlanModule';
import { CertificatesModule } from './modules/CertificatesModule';
import { DashboardView } from './modules/DashboardView';
import { ExamsModule } from './modules/ExamsModule';
import { FinanceModule } from './modules/FinanceModule';
import { LmsModule } from './modules/LmsModule';
import { MultiCampusModule } from './modules/MultiCampusModule';
import { NoticesModule } from './modules/NoticesModule';
import { OperationsModule } from './modules/OperationsModule';
import { ReportGeneratorModule } from './modules/ReportGeneratorModule';
import { SettingsModule } from './modules/SettingsModule';
import { StaffHrModule } from './modules/StaffHrModule';
import { StudentsModule } from './modules/StudentsModule';
import { ModuleKey, UserRole } from './types';

const MODULE_ICONS: Record<ModuleKey, React.FC<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  campuses: Building2,
  students: Users,
  staff: UserCheck,
  attendance: ClipboardCheck,
  academics: CalendarDays,
  exams: Award,
  cards: IdCard,
  certificates: ScrollText,
  admissions: UserPlus,
  finance: Wallet,
  lms: BookOpen,
  notices: Bell,
  reports: FileBarChart2,
  operations: Library,
  ai: Sparkles,
  settings: Settings,
};

const ALL_ROLES: UserRole[] = [
  'super_admin',
  'principal',
  'vice_principal',
  'admin',
  'teacher',
  'accountant',
  'librarian',
  'student',
  'parent',
  'hr_manager',
  'transport_manager',
];

interface NavGroupConfig {
  id: string;
  labelBn: string;
  labelEn: string;
  modules: ModuleKey[];
}

const SIDEBAR_NAV_GROUPS: NavGroupConfig[] = [
  {
    id: 'academics_group',
    labelBn: 'শিক্ষার্থী ও একাডেমিক',
    labelEn: 'Students & Academics',
    modules: ['students', 'attendance', 'academics', 'lms'],
  },
  {
    id: 'exams_group',
    labelBn: 'পরীক্ষা, কার্ড ও সনদ',
    labelEn: 'Exams, Cards & Certs',
    modules: ['exams', 'cards', 'certificates'],
  },
  {
    id: 'finance_group',
    labelBn: 'ভর্তি, অর্থ ও যোগাযোগ',
    labelEn: 'Admissions & Finance',
    modules: ['admissions', 'finance', 'notices'],
  },
  {
    id: 'operations_group',
    labelBn: 'প্রশাসন ও বিশ্লেষণ',
    labelEn: 'Admin & Insights',
    modules: ['staff', 'operations', 'reports', 'ai', 'settings'],
  },
];

const SIDEBAR_GROUPS_STORAGE_KEY = 'ss360_sidebar_groups_v1';

const AmbientGlassBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="no-print pointer-events-none fixed inset-0 overflow-hidden -z-10"
  >
    <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-orange-400/24 dark:bg-orange-600/22 blur-3xl" />
    <div className="absolute top-1/4 -right-28 w-[420px] h-[420px] rounded-full bg-amber-400/22 dark:bg-amber-600/18 blur-3xl" />
    <div className="absolute -bottom-32 left-1/3 w-[500px] h-[420px] rounded-full bg-orange-300/22 dark:bg-orange-700/16 blur-3xl" />
  </div>
);

const WorkspaceShell: React.FC = () => {
  const {
    firebaseUser,
    profile,
    currentMember,
    authReady,
    effectiveRole,
    previewRole,
    setPreviewRole,
    canSwitchRole,
    language,
    setLanguage,
    darkMode,
    toggleDarkMode,
    data,
    toasts,
    pushToast,
    dismissToast,
    signOut,
    changeOwnPassword,
    seedDemoSchool,
    seeding,
    pushPermission,
    requestPushPermission,
    isMainCampusActive,
    hasMainCampusControl,
    switchCampus,
  } = useSchool();

  const [pendingOpenCampusHub, setPendingOpenCampusHub] = useState(false);

  const [initialVerifyCode] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('verify') || '';
    } catch {
      return '';
    }
  });
  const [initialTvMode] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('tv') === '1';
    } catch {
      return false;
    }
  });
  const [initialAdmissionsFlag] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('admissions') === '1';
    } catch {
      return false;
    }
  });
  const [activeModule, setActiveModule] = useState<ModuleKey>(() => {
    if (initialVerifyCode) return 'certificates';
    if (initialTvMode || initialAdmissionsFlag) return 'admissions';
    return 'dashboard';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [showPublicPortalPreview, setShowPublicPortalPreview] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  const isPasswordUser = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleOpenPasswordModal = () => {
    setCurrentPwd('');
    setNewPwd('');
    setConfirmPwd('');
    setPwdError(null);
    setShowPwdFields(false);
    setPasswordModalOpen(true);
  };

  const handleHeaderPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (newPwd.length < 8) {
      setPwdError(
        language === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'New password must be at least 8 characters.'
      );
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError(
        language === 'bn'
          ? 'নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মেলেনি।'
          : 'New password and confirmation do not match.'
      );
      return;
    }
    setSavingPwd(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setPasswordModalOpen(false);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      pushToast({
        title:
          language === 'bn'
            ? 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তিত হয়েছে'
            : 'Password updated successfully',
        type: 'success',
      });
    } catch (err) {
      setPwdError(
        err instanceof Error
          ? err.message
          : language === 'bn'
          ? 'পাসওয়ার্ড পরিবর্তন করা যায়নি।'
          : 'Failed to update password.'
      );
    } finally {
      setSavingPwd(false);
    }
  };
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as Record<string, boolean>;
    } catch {
      // ignore storage errors
    }
    return {
      academics_group: true,
      exams_group: true,
      finance_group: true,
      operations_group: true,
    };
  });
  const [readNoticeIds, setReadNoticeIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ss360_read_notices');
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const allowedModules = useMemo(() => {
    const roleDefaults = ROLE_PERMISSIONS[effectiveRole] || ['dashboard'];
    let resolved = roleDefaults;
    if (
      !previewRole &&
      effectiveRole !== 'super_admin' &&
      Array.isArray(currentMember?.allowedModules) &&
      currentMember.allowedModules.length > 0
    ) {
      const delegated = new Set<ModuleKey>(['dashboard', ...currentMember.allowedModules]);
      resolved = roleDefaults.filter((mod) => delegated.has(mod));
    }
    // Multi-Campus Hub control belongs strictly to the Main Campus
    if (!hasMainCampusControl || !isMainCampusActive) {
      resolved = resolved.filter((mod) => mod !== 'campuses');
    }
    return resolved;
  }, [effectiveRole, previewRole, currentMember?.allowedModules, hasMainCampusControl, isMainCampusActive]);

  useEffect(() => {
    if (pendingOpenCampusHub && isMainCampusActive && allowedModules.includes('campuses')) {
      setPendingOpenCampusHub(false);
      setActiveModule('campuses');
      return;
    }
    if (!allowedModules.includes(activeModule)) {
      setActiveModule('dashboard');
    }
  }, [allowedModules, activeModule, pendingOpenCampusHub, isMainCampusActive]);

  // Apply school's institutional color theme preset live
  useEffect(() => {
    applyBrandTheme(data.school?.branding?.themePreset);
  }, [data.school?.branding?.themePreset]);

  // Auto-expand the sidebar group containing the active module
  useEffect(() => {
    const parentGroup = SIDEBAR_NAV_GROUPS.find((g) => g.modules.includes(activeModule));
    if (parentGroup && !expandedGroups[parentGroup.id]) {
      setExpandedGroups((prev) => {
        const next = { ...prev, [parentGroup.id]: true };
        try {
          localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, [activeModule, expandedGroups]);

  // Global Ctrl+K / Cmd+K shortcut for Quick Search Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!firebaseUser || showPublicPortalPreview) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (
        e.key === '/' &&
        !commandOpen &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [firebaseUser, showPublicPortalPreview, commandOpen]);

  const toggleSidebarGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const sortedNotices = useMemo(() => {
    return [...data.notices].sort((a, b) =>
      (b.date || '').localeCompare(a.date || '')
    );
  }, [data.notices]);

  const unreadCount = useMemo(() => {
    return sortedNotices.filter((n) => !readNoticeIds.includes(n.id)).length;
  }, [sortedNotices, readNoticeIds]);

  const markAllNoticesRead = () => {
    const ids = sortedNotices.map((n) => n.id);
    setReadNoticeIds(ids);
    try {
      localStorage.setItem('ss360_read_notices', JSON.stringify(ids));
    } catch {
      // Ignore storage quota errors
    }
  };

  if (!authReady) {
    return (
      <div className="relative min-h-screen flex flex-col items-center justify-center p-6">
        <AmbientGlassBackdrop />
        <div className="glass-panel rounded-3xl px-10 py-8 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl icon-3d-orange flex items-center justify-center mb-4">
            <GraduationCap className="w-7 h-7" />
          </div>
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">Smart School 360</h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {seeding ? t(language, 'seedingData') : t(language, 'loadingData')}
          </p>
        </div>
      </div>
    );
  }

  const toastStack = toasts.length > 0 ? (
    <div className="no-print fixed top-20 right-4 z-[60] flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2rem)]">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'warning'
            ? AlertTriangle
            : toast.type === 'error'
            ? XCircle
            : Info;
        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.type === 'warning'
            ? 'text-amber-600 dark:text-amber-400'
            : toast.type === 'error'
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-blue-600 dark:text-blue-400';

        return (
          <div
            key={toast.id}
            role="alert"
            className="rounded-2xl glass-elevated p-3.5 flex items-start gap-3"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {toast.title}
              </div>
              {toast.message && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  ) : null;

  if (!firebaseUser) {
    return (
      <>
        <PublicSchoolPortal
          initialSection={
            initialVerifyCode
              ? 'verify'
              : initialAdmissionsFlag
              ? 'admissions'
              : 'home'
          }
          initialVerifyCode={initialVerifyCode}
          autoLaunchTv={initialTvMode}
        />
        {toastStack}
      </>
    );
  }

  if (showPublicPortalPreview) {
    return (
      <>
        <PublicSchoolPortal
          isPreviewMode
          onExitPreview={() => setShowPublicPortalPreview(false)}
        />
        {toastStack}
      </>
    );
  }

  const handleNavigate = (mod: ModuleKey) => {
    if (allowedModules.includes(mod)) {
      setActiveModule(mod);
      setMobileMenuOpen(false);
    }
  };

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={handleNavigate} />;
      case 'campuses':
        return <MultiCampusModule onNavigate={handleNavigate} />;
      case 'students':
        return <StudentsModule />;
      case 'staff':
        return <StaffHrModule />;
      case 'attendance':
        return <AttendanceModule />;
      case 'academics':
        return <AcademicsModule onOpenAi={() => handleNavigate('ai')} />;
      case 'exams':
        return <ExamsModule />;
      case 'cards':
        return <CardsAndSeatPlanModule />;
      case 'certificates':
        return <CertificatesModule initialVerifyCode={initialVerifyCode} />;
      case 'admissions':
        return <AdmissionsModule autoLaunchTv={initialTvMode} />;
      case 'finance':
        return <FinanceModule />;
      case 'lms':
        return <LmsModule />;
      case 'notices':
        return <NoticesModule />;
      case 'reports':
        return <ReportGeneratorModule />;
      case 'operations':
        return <OperationsModule />;
      case 'ai':
        return <AiAssistantModule />;
      case 'settings':
        return <SettingsModule />;
      default:
        return <DashboardView onNavigate={handleNavigate} />;
    }
  };

  const schoolDisplayName =
    language === 'bn'
      ? data.school?.nameBn || data.school?.nameEn || 'Smart School 360'
      : data.school?.nameEn || data.school?.nameBn || 'Smart School 360';

  const SidebarContent = (
    <div className="flex flex-col h-full glass-sidebar">
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-white/60 dark:border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
        >
          {data.school?.branding?.logoDataUrl ? (
            <img
              src={data.school.branding.logoDataUrl}
              alt={schoolDisplayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-contain bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
          )}
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                Smart School 360
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {schoolDisplayName}
              </div>
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Active Campus Switcher */}
      <CampusSwitcher
        collapsed={sidebarCollapsed}
        canOpenHub={allowedModules.includes('campuses') || hasMainCampusControl}
        onOpenCampusHub={() => {
          setMobileMenuOpen(false);
          if (isMainCampusActive) {
            handleNavigate('campuses');
          } else if (hasMainCampusControl) {
            setPendingOpenCampusHub(true);
            switchCampus(DEFAULT_SCHOOL_ID);
          }
        }}
      />

      {/* Quick Search Button inside Sidebar */}
      <div className="px-3 pt-2.5 pb-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setCommandOpen(true);
          }}
          title={language === 'bn' ? 'কুইক সার্চ (Ctrl+K)' : 'Quick Search (Ctrl+K)'}
          className={`w-full flex items-center gap-2.5 rounded-xl glass-control px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer ${
            sidebarCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          <Search className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
          {!sidebarCollapsed && (
            <>
              <span className="truncate flex-1 text-left">
                {language === 'bn' ? 'দ্রুত খুঁজুন...' : 'Quick Search...'}
              </span>
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                Ctrl+K
              </span>
            </>
          )}
        </button>
      </div>

      {/* Categorized Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {/* Pinned Dashboard & Multi-Campus Hub Entries */}
        <div className="space-y-1">
          {allowedModules.includes('dashboard') && (() => {
            const DashIcon = MODULE_ICONS.dashboard;
            const isActive = activeModule === 'dashboard';
            return (
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                title={sidebarCollapsed ? NAV_LABELS.dashboard[language] : undefined}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'btn-3d-orange font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-orange-50/80 dark:hover:bg-orange-500/10 hover:text-slate-950 dark:hover:text-white border border-transparent'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                <DashIcon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive ? 'text-white' : 'text-orange-600/85 dark:text-orange-400/90'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="truncate">{NAV_LABELS.dashboard[language]}</span>
                )}
              </button>
            );
          })()}

          {allowedModules.includes('campuses') && (() => {
            const CampusIcon = MODULE_ICONS.campuses;
            const isActive = activeModule === 'campuses';
            return (
              <button
                type="button"
                onClick={() => handleNavigate('campuses')}
                title={sidebarCollapsed ? NAV_LABELS.campuses[language] : undefined}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'btn-3d-orange font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-orange-50/80 dark:hover:bg-orange-500/10 hover:text-slate-950 dark:hover:text-white border border-transparent'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                <CampusIcon
                  className={`w-[17px] h-[17px] shrink-0 ${
                    isActive ? 'text-white' : 'text-orange-600/85 dark:text-orange-400/90'
                  }`}
                />
                {!sidebarCollapsed && (
                  <span className="truncate">{NAV_LABELS.campuses[language]}</span>
                )}
              </button>
            );
          })()}
        </div>

        {/* Collapsible Smart Module Groups */}
        {SIDEBAR_NAV_GROUPS.map((group) => {
          const groupMods = group.modules.filter((m) => allowedModules.includes(m));
          if (groupMods.length === 0) return null;
          const isExpanded = expandedGroups[group.id] !== false;
          const hasActiveInGroup = groupMods.includes(activeModule);

          return (
            <div key={group.id} className="space-y-1">
              {sidebarCollapsed ? (
                <div className="my-2 border-t border-slate-200/70 dark:border-white/10" />
              ) : (
                <button
                  type="button"
                  onClick={() => toggleSidebarGroup(group.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <span className={hasActiveInGroup ? 'text-orange-700 dark:text-orange-400' : ''}>
                    {language === 'bn' ? group.labelBn : group.labelEn}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isExpanded ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </button>
              )}

              {(sidebarCollapsed || isExpanded) && (
                <div className="space-y-0.5">
                  {groupMods.map((mod) => {
                    const Icon = MODULE_ICONS[mod];
                    const isActive = activeModule === mod;
                    return (
                      <button
                        key={mod}
                        type="button"
                        onClick={() => handleNavigate(mod)}
                        title={sidebarCollapsed ? NAV_LABELS[mod][language] : undefined}
                        className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 cursor-pointer ${
                          isActive
                            ? 'btn-3d-orange font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-orange-50/80 dark:hover:bg-orange-500/10 hover:text-slate-950 dark:hover:text-white border border-transparent'
                        } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                      >
                        <Icon
                          className={`w-[17px] h-[17px] shrink-0 ${
                            isActive ? 'text-white' : 'text-orange-600/85 dark:text-orange-400/90'
                          }`}
                        />
                        {!sidebarCollapsed && (
                          <span className="truncate">{NAV_LABELS[mod][language]}</span>
                        )}
                        {!sidebarCollapsed && mod === 'notices' && unreadCount > 0 && (
                          <span
                            className={`ml-auto text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                              isActive
                                ? 'bg-white/25 text-white'
                                : 'bg-orange-500/15 dark:bg-orange-400/20 text-orange-800 dark:text-orange-200'
                            }`}
                          >
                            {unreadCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-white/60 dark:border-white/10 shrink-0 space-y-2">
        {!data.school && !data.loading && canSwitchRole && !sidebarCollapsed && (
          <button
            type="button"
            onClick={() => void seedDemoSchool()}
            disabled={seeding}
            className="w-full flex items-center justify-center gap-2 rounded-xl glass-control text-orange-700 dark:text-orange-300 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{seeding ? t(language, 'seedingData') : t(language, 'seedDemoData')}</span>
          </button>
        )}

        <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} px-1`}>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {ROLE_LABELS[effectiveRole][language]}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {data.school?.eiin
                  ? data.school.eiin.toUpperCase().startsWith('EIIN')
                    ? data.school.eiin
                    : `EIIN-${data.school.eiin}`
                  : 'EIIN-161971'}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-lg glass-control text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex text-slate-900 dark:text-slate-100 transition-colors">
      <AmbientGlassBackdrop />

      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:block shrink-0 transition-all duration-200 sticky top-0 h-screen z-20 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Frosted Glass Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 lg:h-16 glass-header px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile Trigger & Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg glass-control text-slate-700 dark:text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 hidden sm:block" />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 hidden sm:inline truncate max-w-[210px]">
                {schoolDisplayName}
                {data.school?.campusCode ? ` (${data.school.campusCode})` : ''}
              </span>
              {hasMainCampusControl && !isMainCampusActive && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingOpenCampusHub(true);
                    switchCampus(DEFAULT_SCHOOL_ID);
                  }}
                  className="hidden md:inline-flex items-center gap-1 rounded-lg glass-control px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-300 hover:border-orange-500/40 cursor-pointer whitespace-nowrap"
                >
                  {language === 'bn' ? 'মূল ক্যাম্পাস হাব' : 'Main Campus HQ'}
                </button>
              )}
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {NAV_LABELS[activeModule][language]}
              </h1>
            </div>
          </div>

          {/* Right: Frosted Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Global Quick Search Trigger (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title={language === 'bn' ? 'গ্লোবাল কুইক সার্চ (Ctrl+K)' : 'Global Quick Search (Ctrl+K)'}
              className="inline-flex items-center gap-2 rounded-xl glass-control px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
              <span className="hidden sm:inline font-medium">
                {language === 'bn' ? 'খুঁজুন...' : 'Search...'}
              </span>
              <span className="hidden lg:inline font-mono text-[10px] text-slate-400 dark:text-slate-500">
                Ctrl+K
              </span>
            </button>

            {/* Role Preview Switcher (Admins/Principal) */}
            {canSwitchRole && (
              <div className="hidden md:flex items-center gap-1.5">
                <label htmlFor="role-preview-select" className="sr-only">
                  {t(language, 'rolePreview')}
                </label>
                <select
                  id="role-preview-select"
                  value={previewRole || effectiveRole}
                  onChange={(e) => {
                    const selected = e.target.value as UserRole;
                    setPreviewRole(selected);
                  }}
                  className="rounded-xl glass-control px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/60 cursor-pointer"
                >
                  {ALL_ROLES.map((role) => (
                    <option key={role} value={role} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      {ROLE_LABELS[role][language]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Public School Website Preview */}
            <button
              type="button"
              onClick={() => setShowPublicPortalPreview(true)}
              title={language === 'bn' ? 'পাবলিক স্কুল পোর্টাল দেখুন' : 'View Public School Portal'}
              className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">
                {language === 'bn' ? 'পাবলিক পোর্টাল' : 'Public Portal'}
              </span>
            </button>

            {/* PWA Install Button */}
            <PWAInstallButton lang={language} compact />

            {/* Language Toggle */}
            <div className="inline-flex items-center rounded-xl glass-control p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  language === 'bn'
                    ? 'btn-3d-orange'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  language === 'en'
                    ? 'btn-3d-orange'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            {/* Dark/Light Toggle */}
            <button
              type="button"
              onClick={toggleDarkMode}
              className="p-2 rounded-xl glass-control text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Real-Time Notification Bell */}
            <button
              type="button"
              onClick={() => setNotifDrawerOpen(true)}
              className="relative p-2 rounded-xl glass-control text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              aria-label={t(language, 'notifications')}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Profile, Password Change & Sign Out */}
            <div className="flex items-center gap-2 pl-2 border-l border-white/60 dark:border-white/10">
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={profile?.displayName || 'User'}
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-white/80 dark:ring-white/15 shadow-xs"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-8 h-8 rounded-full icon-3d-orange text-xs font-bold flex items-center justify-center">
                  {(profile?.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              {isPasswordUser && (
                <button
                  type="button"
                  onClick={handleOpenPasswordModal}
                  title={language === 'bn' ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change Password'}
                  className="p-2 rounded-xl glass-control text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                title={t(language, 'signOut')}
                className="p-2 rounded-xl glass-control text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Role Switcher Bar (for Admin/Principal on narrow screens) */}
        {canSwitchRole && (
          <div className="no-print md:hidden px-4 py-2 glass-header flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t(language, 'rolePreview')}:
            </span>
            <select
              value={previewRole || effectiveRole}
              onChange={(e) => setPreviewRole(e.target.value as UserRole)}
              className="rounded-lg glass-control px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {ALL_ROLES.map((role) => (
                <option key={role} value={role} className="bg-white dark:bg-slate-900">
                  {ROLE_LABELS[role][language]}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Active Module Content */}
        <main className="flex-1 p-4 pb-24 lg:p-6 lg:pb-6 max-w-[1600px] w-full mx-auto">
          {renderActiveModule()}
        </main>
      </div>

      {/* Real-Time Notification Center Slide-Over Glass Drawer */}
      {notifDrawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => setNotifDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md glass-elevated h-full flex flex-col">
            <div className="p-4 border-b border-white/60 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t(language, 'notifications')}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNoticesRead}
                    className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    {t(language, 'markAllRead')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {pushPermission === 'default' && (
              <div className="p-3.5 bg-orange-500/10 dark:bg-orange-500/15 border-b border-white/50 dark:border-white/10 flex items-center justify-between gap-3">
                <p className="text-xs text-orange-950 dark:text-orange-100">
                  {language === 'bn'
                    ? 'তাৎক্ষণিক নোটিশ ও উপস্থিতি অ্যালার্ট পেতে ব্রাউজার নোটিফিকেশন চালু করুন।'
                    : 'Enable browser alerts for instant notices and attendance updates.'}
                </p>
                <button
                  type="button"
                  onClick={() => void requestPushPermission()}
                  className="shrink-0 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  {t(language, 'enablePush')}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/10">
              {sortedNotices.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-400">
                  {t(language, 'noData')}
                </div>
              ) : (
                sortedNotices.map((notice) => {
                  const isUnread = !readNoticeIds.includes(notice.id);
                  return (
                    <div
                      key={notice.id}
                      onClick={() => {
                        if (isUnread) {
                          const next = [...readNoticeIds, notice.id];
                          setReadNoticeIds(next);
                          try {
                            localStorage.setItem('ss360_read_notices', JSON.stringify(next));
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      className={`p-4 cursor-pointer transition-colors hover:bg-orange-50/50 dark:hover:bg-orange-500/5 ${
                        isUnread ? 'bg-orange-500/8 dark:bg-orange-400/10' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                          {notice.category}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBDDate(notice.date, language)}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {notice.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                        {notice.content}
                      </p>
                      <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {notice.authorName}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {allowedModules.includes('notices') && (
              <div className="p-3.5 border-t border-white/60 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setNotifDrawerOpen(false);
                    handleNavigate('notices');
                  }}
                  className="w-full rounded-xl btn-3d-orange py-2.5 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'সকল নোটিশ ও বার্তা দেখুন' : 'Open Full Notices & Messaging'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Self-Service Password Change Modal (available for every password user role) */}
      {passwordModalOpen && isPasswordUser && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => !savingPwd && setPasswordModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl glass-elevated border border-white/70 dark:border-white/15 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change My Password'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {formatDisplayLoginId(profile?.email || firebaseUser.email || '', profile?.username)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                disabled={savingPwd}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleHeaderPasswordChange} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'}
                </label>
                <div className="relative">
                  <input
                    type={showPwdFields ? 'text' : 'password'}
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwdFields((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {showPwdFields ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New Password (min 8 chars)'}
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500/60"
                />
              </div>

              {pwdError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  {pwdError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  disabled={savingPwd}
                  className="rounded-xl glass-control px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="rounded-xl btn-3d-orange px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingPwd
                    ? language === 'bn'
                      ? 'আপডেট হচ্ছে...'
                      : 'Updating...'
                    : language === 'bn'
                    ? 'পাসওয়ার্ড আপডেট করুন'
                    : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Real-Time Frosted Toast Stack */}
      {toastStack}

      {/* Global Quick Search & Command Palette (Ctrl+K) */}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        allowedModules={allowedModules}
        onNavigate={handleNavigate}
        onOpenPublicPortal={() => setShowPublicPortalPreview(true)}
      />

      {/* Mobile-First Role-Aware Bottom Navigation Bar */}
      <MobileBottomNav
        activeModule={activeModule}
        allowedModules={allowedModules}
        effectiveRole={effectiveRole}
        previewRole={previewRole}
        canSwitchRole={canSwitchRole}
        onSetPreviewRole={(role) => setPreviewRole(role)}
        language={language}
        unreadNotices={unreadCount}
        onNavigate={handleNavigate}
        onOpenSearch={() => setCommandOpen(true)}
        onOpenPublicPortal={() => setShowPublicPortalPreview(true)}
        onOpenFullDrawer={() => setMobileMenuOpen(true)}
      />

      {/* Offline / Pending Sync Indicator */}
      <OfflineIndicator lang={language} hasPendingWrites={data.hasPendingWrites} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SchoolProvider>
        <WorkspaceShell />
      </SchoolProvider>
    </ErrorBoundary>
  );
}
