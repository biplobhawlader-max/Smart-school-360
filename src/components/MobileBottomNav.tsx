import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileBarChart2,
  Globe,
  IdCard,
  LayoutDashboard,
  LayoutGrid,
  Library,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { NAV_LABELS } from '../i18n';
import { ROLE_LABELS } from '../lib/utils';
import { Language, ModuleKey, UserRole } from '../types';

interface MobileBottomNavProps {
  activeModule: ModuleKey;
  allowedModules: ModuleKey[];
  effectiveRole: UserRole;
  previewRole: UserRole | null;
  canSwitchRole: boolean;
  onSetPreviewRole: (role: UserRole) => void;
  language: Language;
  unreadNotices: number;
  onNavigate: (mod: ModuleKey) => void;
  onOpenSearch: () => void;
  onOpenPublicPortal: () => void;
  onOpenFullDrawer: () => void;
}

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

const COMPACT_LABELS: Record<ModuleKey, { bn: string; en: string }> = {
  dashboard: { bn: 'হোম', en: 'Home' },
  campuses: { bn: 'ক্যাম্পাস হাব', en: 'Campuses' },
  students: { bn: 'শিক্ষার্থী', en: 'Students' },
  staff: { bn: 'স্টাফ', en: 'Staff' },
  attendance: { bn: 'হাজিরা', en: 'Attend' },
  academics: { bn: 'রুটিন', en: 'Routine' },
  exams: { bn: 'পরীক্ষা', en: 'Exams' },
  cards: { bn: 'কার্ড', en: 'Cards' },
  certificates: { bn: 'সনদ', en: 'Certs' },
  admissions: { bn: 'ভর্তি', en: 'Admit' },
  finance: { bn: 'ফি ও হিসাব', en: 'Fees' },
  lms: { bn: 'পড়াশোনা', en: 'LMS' },
  notices: { bn: 'নোটিশ', en: 'Notices' },
  reports: { bn: 'রিপোর্ট', en: 'Reports' },
  operations: { bn: 'ক্যাম্পাস', en: 'Campus' },
  ai: { bn: 'AI সহায়ক', en: 'AI Help' },
  settings: { bn: 'সেটিংস', en: 'Settings' },
};

const ROLE_PRIMARY_TABS: Record<UserRole, ModuleKey[]> = {
  super_admin: ['dashboard', 'students', 'attendance', 'finance'],
  principal: ['dashboard', 'students', 'attendance', 'finance'],
  vice_principal: ['dashboard', 'students', 'attendance', 'exams'],
  admin: ['dashboard', 'students', 'attendance', 'finance'],
  teacher: ['dashboard', 'attendance', 'exams', 'lms'],
  accountant: ['dashboard', 'finance', 'students', 'reports'],
  librarian: ['dashboard', 'operations', 'students', 'notices'],
  student: ['dashboard', 'attendance', 'exams', 'lms'],
  parent: ['dashboard', 'attendance', 'exams', 'finance'],
  hr_manager: ['dashboard', 'staff', 'attendance', 'reports'],
  transport_manager: ['dashboard', 'operations', 'students', 'notices'],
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

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeModule,
  allowedModules,
  effectiveRole,
  previewRole,
  canSwitchRole,
  onSetPreviewRole,
  language,
  unreadNotices,
  onNavigate,
  onOpenSearch,
  onOpenPublicPortal,
  onOpenFullDrawer,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  // Close sheet on Escape key
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  // Compute 4 role-optimized primary tabs strictly from allowedModules
  const primaryTabs = useMemo(() => {
    const preferred = ROLE_PRIMARY_TABS[effectiveRole] || ['dashboard'];
    const picked: ModuleKey[] = [];

    for (const mod of preferred) {
      if (allowedModules.includes(mod) && !picked.includes(mod)) {
        picked.push(mod);
      }
      if (picked.length === 4) break;
    }

    // Backfill from remaining allowed modules if fewer than 4
    if (picked.length < 4) {
      for (const mod of allowedModules) {
        if (!picked.includes(mod)) {
          picked.push(mod);
        }
        if (picked.length === 4) break;
      }
    }

    return picked;
  }, [effectiveRole, allowedModules]);

  const secondaryModules = useMemo(
    () => allowedModules.filter((m) => !primaryTabs.includes(m)),
    [allowedModules, primaryTabs]
  );

  const isMoreActive = moreOpen || !primaryTabs.includes(activeModule);
  const noticesInMore =
    unreadNotices > 0 &&
    allowedModules.includes('notices') &&
    !primaryTabs.includes('notices');

  const handleSelectModule = (mod: ModuleKey) => {
    setMoreOpen(false);
    onNavigate(mod);
  };

  return (
    <>
      {/* Native-Style Fixed Bottom Navigation Bar (Mobile & Tablet only) */}
      <nav
        aria-label={language === 'bn' ? 'মোবাইল প্রধান নেভিগেশন' : 'Mobile primary navigation'}
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-bottom-nav pb-safe"
      >
        <div className="grid grid-cols-5 items-stretch h-[60px] max-w-2xl mx-auto px-1">
          {primaryTabs.map((mod) => {
            const Icon = MODULE_ICONS[mod];
            const isActive = activeModule === mod && !moreOpen;
            const showNoticeCount = mod === 'notices' && unreadNotices > 0;

            return (
              <button
                key={mod}
                type="button"
                onClick={() => handleSelectModule(mod)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[44px] px-1 pt-1.5 pb-1 transition-colors cursor-pointer select-none active:scale-95 ${
                  isActive
                    ? 'bottom-nav-active-text'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="bottom-nav-active-bar absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-b-full"
                  />
                )}
                <span className="relative flex items-center justify-center">
                  <Icon className="w-[21px] h-[21px]" />
                  {showNoticeCount && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {unreadNotices > 9 ? '9+' : unreadNotices}
                    </span>
                  )}
                </span>
                <span
                  className={`mt-1 text-[10px] leading-none whitespace-nowrap truncate max-w-full ${
                    isActive ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {COMPACT_LABELS[mod][language]}
                </span>
              </button>
            );
          })}

          {/* 5th Tab: More Modules Bottom Sheet Trigger */}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className={`relative flex flex-col items-center justify-center min-h-[44px] px-1 pt-1.5 pb-1 transition-colors cursor-pointer select-none active:scale-95 ${
              isMoreActive
                ? 'bottom-nav-active-text'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {isMoreActive && (
              <span
                aria-hidden="true"
                className="bottom-nav-active-bar absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-b-full"
              />
            )}
            <span className="relative flex items-center justify-center">
              <LayoutGrid className="w-[21px] h-[21px]" />
              {noticesInMore && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotices > 9 ? '9+' : unreadNotices}
                </span>
              )}
            </span>
            <span
              className={`mt-1 text-[10px] leading-none whitespace-nowrap truncate max-w-full ${
                isMoreActive ? 'font-bold' : 'font-medium'
              }`}
            >
              {language === 'bn' ? 'আরও' : 'More'}
            </span>
          </button>
        </div>
      </nav>

      {/* Slide-Up "More Modules & Quick Actions" Bottom Sheet */}
      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={language === 'bn' ? 'সকল মডিউল ও দ্রুত অ্যাকশন' : 'All Modules & Quick Actions'}
          className="no-print lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
          />

          <div className="relative z-10 w-full max-w-2xl mx-auto rounded-t-3xl glass-elevated border-b-0 max-h-[82vh] flex flex-col sheet-slide-up pb-safe">
            {/* Drag Handle */}
            <div className="pt-3 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Sheet Header */}
            <div className="px-5 py-2.5 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 shrink-0">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'সকল মডিউল ও দ্রুত শর্টকাট' : 'All Modules & Shortcuts'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {ROLE_LABELS[effectiveRole][language]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto px-5 py-4 space-y-5">
              {/* Quick Utilities Row */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenSearch();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl glass-control px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Search className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>{language === 'bn' ? 'দ্রুত খুঁজুন' : 'Quick Search'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenPublicPortal();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl glass-control px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Globe className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>{language === 'bn' ? 'পাবলিক পোর্টাল' : 'Public Portal'}</span>
                </button>
              </div>

              {/* Additional Permitted Modules Grid */}
              {secondaryModules.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                    {language === 'bn' ? 'অন্যান্য মডিউল' : 'More Modules'}
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {secondaryModules.map((mod) => {
                      const Icon = MODULE_ICONS[mod];
                      const isActive = activeModule === mod;
                      const showNoticeCount = mod === 'notices' && unreadNotices > 0;

                      return (
                        <button
                          key={mod}
                          type="button"
                          onClick={() => handleSelectModule(mod)}
                          className={`relative min-h-[72px] flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 text-center transition-colors cursor-pointer active:scale-95 ${
                            isActive
                              ? 'btn-3d-orange font-semibold'
                              : 'glass-control text-slate-800 dark:text-slate-100 hover:border-orange-400/50'
                          }`}
                        >
                          <Icon
                            className={`w-5 h-5 shrink-0 ${
                              isActive ? 'text-white' : 'text-orange-600 dark:text-orange-400'
                            }`}
                          />
                          <span className="text-[11px] leading-tight font-medium line-clamp-2">
                            {NAV_LABELS[mod][language]}
                          </span>
                          {showNoticeCount && (
                            <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                              {unreadNotices > 9 ? '9+' : unreadNotices}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Role Preview Switcher (for Admins/Principals on mobile) */}
              {canSwitchRole && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800">
                  <label
                    htmlFor="mobile-sheet-role-select"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    {language === 'bn' ? 'রোল প্রিভিউ পরিবর্তন করুন' : 'Switch Role Preview'}
                  </label>
                  <select
                    id="mobile-sheet-role-select"
                    value={previewRole || effectiveRole}
                    onChange={(e) => {
                      onSetPreviewRole(e.target.value as UserRole);
                    }}
                    className="w-full min-h-[44px] rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {ALL_ROLES.map((role) => (
                      <option
                        key={role}
                        value={role}
                        className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        {ROLE_LABELS[role][language]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Link to Full Categorized Sidebar Drawer */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenFullDrawer();
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {language === 'bn' ? 'সম্পূর্ণ সাইডবার মেনু খুলুন' : 'Open Full Categorized Menu'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
