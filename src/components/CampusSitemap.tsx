import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Globe,
  ListTree,
  MapPin,
  Monitor,
  Network,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { DEFAULT_SCHOOL_ID } from '../lib/firebase';
import {
  getCampusPublicUrl,
  getCampusStatusLabel,
  getCampusTypeLabel,
  isMainCampusDoc,
  resolveCampusCapacity,
} from '../lib/multiCampus';
import { formatBDT } from '../lib/utils';
import { CampusMetricsSummary, Language, School } from '../types';

export interface CampusSitemapProps {
  campuses: School[];
  campusMetrics: Record<string, CampusMetricsSummary>;
  activeSchoolId: string;
  groupDisplayName: string;
  language: Language;
  loading: boolean;
  canManageCampuses: boolean;
  copiedKey: string | null;
  onSwitchCampus: (campusId: string) => void;
  onCopyUrl: (campusId: string, mode: 'portal' | 'tv') => void;
  onEditCampus: (campus: School) => void;
  onCreateCampus: () => void;
}

type SitemapView = 'hierarchy' | 'list';
type GroupByMode = 'none' | 'type' | 'city';

export const CampusSitemap: React.FC<CampusSitemapProps> = ({
  campuses,
  campusMetrics,
  activeSchoolId,
  groupDisplayName,
  language,
  loading,
  canManageCampuses,
  copiedKey,
  onSwitchCampus,
  onCopyUrl,
  onEditCampus,
  onCreateCampus,
}) => {
  const [view, setView] = useState<SitemapView>('hierarchy');
  const [groupBy, setGroupBy] = useState<GroupByMode>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedRoutes, setExpandedRoutes] = useState<Record<string, boolean>>({});
  const [allExpanded, setAllExpanded] = useState(false);

  const activeCampuses = useMemo(
    () => campuses.filter((c) => (c.campusStatus || 'Active') !== 'Archived'),
    [campuses]
  );

  const archivedCount = campuses.length - activeCampuses.length;

  const filteredActive = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeCampuses;
    return activeCampuses.filter((c) => {
      const hay = [
        c.nameBn,
        c.nameEn,
        c.campusCode,
        c.campusCity,
        c.campusHeadName,
        c.eiin,
        c.campusType,
        c.address,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeCampuses, searchQuery]);

  const mainCampus = useMemo(
    () =>
      activeCampuses.find((c) => isMainCampusDoc(c)) ||
      activeCampuses[0] ||
      null,
    [activeCampuses]
  );

  const branchCampuses = useMemo(
    () =>
      filteredActive.filter((c) => (mainCampus ? c.id !== mainCampus.id : true)),
    [filteredActive, mainCampus]
  );

  const mainMatchesSearch = useMemo(() => {
    if (!mainCampus) return false;
    if (!searchQuery.trim()) return true;
    return filteredActive.some((c) => c.id === mainCampus.id);
  }, [mainCampus, filteredActive, searchQuery]);

  const groupedBranches = useMemo(() => {
    if (groupBy === 'none') {
      return [{ groupLabel: '', items: branchCampuses }];
    }
    const map = new Map<string, School[]>();
    for (const branch of branchCampuses) {
      const key =
        groupBy === 'type'
          ? getCampusTypeLabel(branch.campusType, language)
          : branch.campusCity?.trim() ||
            (language === 'bn' ? 'অনির্ধারিত শহর' : 'Unassigned City');
      const list = map.get(key) || [];
      list.push(branch);
      map.set(key, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([groupLabel, items]) => ({ groupLabel, items }));
  }, [branchCampuses, groupBy, language]);

  const activeTotals = useMemo(() => {
    let students = 0;
    let staff = 0;
    let feeCollected = 0;
    let totalCapacity = 0;
    for (const c of activeCampuses) {
      totalCapacity += resolveCampusCapacity(c);
      const m = campusMetrics[c.id];
      if (m) {
        students += m.activeStudents;
        staff += m.activeStaff;
        feeCollected += m.feeCollected;
      }
    }
    return { students, staff, feeCollected, totalCapacity };
  }, [activeCampuses, campusMetrics]);

  const getCapacityStats = (enrolled: number, capacity: number) => {
    const safeCapacity = Math.max(1, capacity);
    const rawPercent = Math.round((enrolled / safeCapacity) * 100);
    const barWidth = Math.min(100, Math.max(0, rawPercent));
    const tone: 'nominal' | 'warning' | 'critical' =
      rawPercent >= 95 ? 'critical' : rawPercent >= 80 ? 'warning' : 'nominal';
    const barClass =
      tone === 'critical'
        ? 'bg-rose-600 dark:bg-rose-500'
        : tone === 'warning'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-orange-500 dark:bg-orange-400';
    const textClass =
      tone === 'critical'
        ? 'text-rose-700 dark:text-rose-400'
        : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-slate-700 dark:text-slate-300';
    const stateLabel =
      rawPercent >= 100
        ? language === 'bn'
          ? 'পূর্ণ'
          : 'Full'
        : rawPercent >= 85
        ? language === 'bn'
          ? 'প্রায় পূর্ণ'
          : 'Near Full'
        : '';
    return { rawPercent, barWidth, barClass, textClass, stateLabel };
  };

  const toggleNodeRoutes = (campusId: string) => {
    setExpandedRoutes((prev) => ({
      ...prev,
      [campusId]: !(prev[campusId] ?? allExpanded),
    }));
  };

  const handleToggleAllRoutes = () => {
    const next = !allExpanded;
    setAllExpanded(next);
    const nextMap: Record<string, boolean> = {};
    for (const c of activeCampuses) {
      nextMap[c.id] = next;
    }
    setExpandedRoutes(nextMap);
  };

  const getDisplayName = (campus: School) =>
    language === 'bn'
      ? campus.nameBn || campus.nameEn
      : campus.nameEn || campus.nameBn;

  const getRouteSlug = (campusId: string, suffix?: string) => {
    const isMain = campusId === DEFAULT_SCHOOL_ID;
    if (isMain) {
      return suffix ? `/?${suffix}` : '/';
    }
    return suffix ? `/?campus=${campusId}&${suffix}` : `/?campus=${campusId}`;
  };

  const renderEndpointDrawer = (campus: School, isMain: boolean) => {
    const isOpen = expandedRoutes[campus.id] ?? allExpanded;
    if (!isOpen) return null;

    const endpoints = [
      {
        label: language === 'bn' ? 'পাবলিক পোর্টাল' : 'Public Portal',
        slug: getRouteSlug(campus.id),
        fullUrl: getCampusPublicUrl(campus.id, 'portal'),
        copyMode: 'portal' as const,
      },
      {
        label: language === 'bn' ? 'অনলাইন ভর্তি' : 'Online Admissions',
        slug: getRouteSlug(campus.id, 'admissions=1'),
        fullUrl: `${getCampusPublicUrl(campus.id, 'portal')}${
          campus.id === DEFAULT_SCHOOL_ID ? '?admissions=1' : '&admissions=1'
        }`,
        copyMode: null,
      },
      {
        label: language === 'bn' ? 'লবি টিভি স্ক্রিন' : 'Lobby TV Kiosk',
        slug: getRouteSlug(campus.id, 'tv=1'),
        fullUrl: getCampusPublicUrl(campus.id, 'tv'),
        copyMode: 'tv' as const,
      },
      {
        label: language === 'bn' ? 'রোল-ভিত্তিক ওয়ার্কস্পেস' : 'Isolated RBAC Workspace',
        slug: isMain
          ? language === 'bn'
            ? 'কেন্দ্রীয় নিয়ন্ত্রণ + সকল মডিউল'
            : 'Central Control + All Modules'
          : language === 'bn'
          ? 'শাখা-ভিত্তিক স্বতন্ত্র মডিউল'
          : 'Branch-Scoped Modules',
        fullUrl: '',
        copyMode: null,
      },
    ];

    return (
      <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {language === 'bn' ? 'সক্রিয় এন্ট্রি পয়েন্ট ও রুট' : 'Active Entry Points & Routes'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {endpoints.map((ep) => (
            <div
              key={ep.label}
              className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/70 px-2.5 py-1.5 text-[11px]"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-700 dark:text-slate-200 truncate">
                  {ep.label}
                </div>
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {ep.slug}
                </div>
              </div>
              {ep.copyMode && (
                <button
                  type="button"
                  onClick={() => onCopyUrl(campus.id, ep.copyMode)}
                  title={
                    language === 'bn'
                      ? `${ep.label} লিংক কপি করুন`
                      : `Copy ${ep.label} URL`
                  }
                  className="p-1 rounded-md text-slate-500 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                  {copiedKey === `${campus.id}_${ep.copyMode}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderCampusNodeCard = (campus: School, isMain: boolean) => {
    const isCurrent = campus.id === activeSchoolId;
    const m = campusMetrics[campus.id];
    const displayName = getDisplayName(campus);
    const code = campus.campusCode || (isMain ? 'MAIN' : 'BR');
    const routesOpen = expandedRoutes[campus.id] ?? allExpanded;
    const enrolled = m ? m.activeStudents : 0;
    const capacity = resolveCampusCapacity(campus);
    const cap = getCapacityStats(enrolled, capacity);

    return (
      <div
        key={campus.id}
        className={`rounded-2xl border bg-white dark:bg-slate-900 p-4 sm:p-5 transition-colors ${
          isMain
            ? 'border-orange-300 dark:border-orange-500/45 shadow-xs'
            : isCurrent
            ? 'border-orange-400/70 dark:border-orange-500/50'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        {/* Quiet Unboxed Metadata Header (Zero-Pill Discipline) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-mono font-semibold text-orange-700 dark:text-orange-400">
              {code}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isMain
                ? language === 'bn'
                  ? 'কেন্দ্রীয় নিয়ন্ত্রণ (মূল ক্যাম্পাস)'
                  : 'Central HQ Authority'
                : getCampusTypeLabel(campus.campusType, language)}
            </span>
            {campus.campusCity && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{campus.campusCity}</span>
              </>
            )}
          </div>

          <span
            className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              isCurrent
                ? 'text-orange-600 dark:text-orange-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {isCurrent
              ? language === 'bn'
                ? 'বর্তমানে সক্রিয়'
                : 'Currently Active'
              : getCampusStatusLabel(campus.campusStatus, language)}
          </span>
        </div>

        {/* Title & Head */}
        <div className="mt-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="font-display text-base font-bold text-slate-950 dark:text-white leading-snug">
              {displayName}
            </h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {campus.eiin ? `${campus.eiin}` : ''}
              {campus.eiin && campus.campusHeadName ? ' · ' : ''}
              {campus.campusHeadName
                ? `${language === 'bn' ? 'প্রধান:' : 'Head:'} ${campus.campusHeadName}`
                : campus.address || (language === 'bn' ? 'সক্রিয় শিক্ষাপ্রতিষ্ঠান শাখা' : 'Active Institutional Campus')}
            </p>
          </div>
          {isMain && (
            <ShieldCheck
              className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
          )}
        </div>

        {/* Enrollment vs Capacity Visual Progress Bar */}
        <div className="mt-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'শিক্ষার্থী ধারণক্ষমতা' : 'Enrollment Capacity'}
            </span>
            <span className={`font-mono font-semibold tabular-nums ${cap.textClass}`}>
              {m ? enrolled.toLocaleString() : '—'} / {capacity.toLocaleString()}
              {m ? ` · ${cap.rawPercent}%` : ''}
              {m && cap.stateLabel ? ` (${cap.stateLabel})` : ''}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={
              language === 'bn'
                ? `${displayName} শিক্ষার্থী ভর্তি অগ্রগতি`
                : `${displayName} student enrollment capacity`
            }
            aria-valuenow={m ? enrolled : 0}
            aria-valuemin={0}
            aria-valuemax={capacity}
            className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${cap.barClass}`}
              style={{ width: m ? `${cap.barWidth}%` : '0%' }}
            />
          </div>
        </div>

        {/* Clean Tabular Metric Row (Whitespace & Hairline Dividers, No Nested Cards) */}
        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-3 gap-3">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'শিক্ষার্থী' : 'Students'}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              {m ? m.activeStudents.toLocaleString() : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'শিক্ষক/স্টাফ' : 'Staff'}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
              {m ? m.activeStaff.toLocaleString() : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {language === 'bn' ? 'ফি আদায়' : 'Fee Paid'}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums truncate">
              {m ? formatBDT(m.feeCollected) : '—'}
            </div>
          </div>
        </div>

        {/* Action Strip */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => toggleNodeRoutes(campus.id)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {routesOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>
              {routesOpen
                ? language === 'bn'
                  ? 'রুট লুকান'
                  : 'Hide Routes'
                : language === 'bn'
                ? 'পোর্টাল রুট'
                : 'Routes'}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            {!isCurrent && (
              <button
                type="button"
                onClick={() => onSwitchCampus(campus.id)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-orange-400 hover:text-orange-600 dark:hover:text-orange-400 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {language === 'bn' ? 'প্রবেশ করুন' : 'Open'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onCopyUrl(campus.id, 'portal')}
              title={language === 'bn' ? 'পাবলিক পোর্টাল লিংক কপি করুন' : 'Copy Public Portal URL'}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-300 transition-colors cursor-pointer shrink-0"
            >
              {copiedKey === `${campus.id}_portal` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onCopyUrl(campus.id, 'tv')}
              title={language === 'bn' ? 'টিভি কিওস্ক লিংক কপি করুন' : 'Copy TV Kiosk URL'}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-300 transition-colors cursor-pointer shrink-0"
            >
              {copiedKey === `${campus.id}_tv` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Monitor className="w-3.5 h-3.5" />
              )}
            </button>

            {canManageCampuses && (
              <button
                type="button"
                onClick={() => onEditCampus(campus)}
                title={language === 'bn' ? 'ক্যাম্পাস সম্পাদনা করুন' : 'Edit Campus'}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-300 transition-colors cursor-pointer shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Expandable Sub-Route Endpoints */}
        {renderEndpointDrawer(campus, isMain)}
      </div>
    );
  };

  if (loading && campuses.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-4">
        <div className="h-5 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-28 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label={language === 'bn' ? 'ক্যাম্পাস সাইটম্যাপ' : 'Campus Sitemap'}
      className="space-y-6"
    >
      {/* Sitemap Control Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'মাল্টি-ক্যাম্পাস হাব সাইটম্যাপ ও কাঠামো'
              : 'Multi-Campus Hub Sitemap & Hierarchy'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `${activeCampuses.length}টি সক্রিয় ক্যাম্পাস · ১টি মূল কেন্দ্রীয় হাব ও ${Math.max(
                  0,
                  activeCampuses.length - 1
                )}টি সংযুক্ত শাখা${archivedCount > 0 ? ` · ${archivedCount}টি আর্কাইভ বাদে` : ''}`
              : `${activeCampuses.length} active campuses · 1 Central HQ Hub and ${Math.max(
                  0,
                  activeCampuses.length - 1
                )} connected branches${archivedCount > 0 ? ` · ${archivedCount} archived omitted` : ''}`}
          </p>
        </div>

        {/* Controls: Search, Group By, Expand Routes, Layout Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'bn' ? 'সাইটম্যাপে খুঁজুন...' : 'Filter sitemap...'}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>

          {view === 'hierarchy' && branchCampuses.length > 0 && (
            <div className="inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900 text-xs">
              {(
                [
                  { id: 'none', bn: 'সব শাখা', en: 'All' },
                  { id: 'type', bn: 'ধরন অনুযায়ী', en: 'By Type' },
                  { id: 'city', bn: 'শহর অনুযায়ী', en: 'By City' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGroupBy(opt.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    groupBy === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {language === 'bn' ? opt.bn : opt.en}
                </button>
              ))}
            </div>
          )}

          {view === 'hierarchy' && (
            <button
              type="button"
              onClick={handleToggleAllRoutes}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-orange-400 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {allExpanded
                ? language === 'bn'
                  ? 'সব রুট বন্ধ'
                  : 'Collapse Routes'
                : language === 'bn'
                ? 'সব রুট দেখুন'
                : 'Expand All Routes'}
            </button>
          )}

          <div className="inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setView('hierarchy')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                view === 'hierarchy'
                  ? 'bg-white dark:bg-slate-800 text-orange-700 dark:text-orange-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'হায়ারার্কি' : 'Hierarchy'}</span>
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                view === 'list'
                  ? 'bg-white dark:bg-slate-800 text-orange-700 dark:text-orange-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListTree className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'তালিকা' : 'Tree List'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Empty Search State */}
      {filteredActive.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {language === 'bn'
              ? 'কোনো সক্রিয় ক্যাম্পাস পাওয়া যায়নি'
              : 'No active campuses match your filter'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? 'অন্য নাম, কোড বা শহর দিয়ে পুনরায় অনুসন্ধান করুন।'
              : 'Try clearing the search query or searching by code, city, or campus head.'}
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-4 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-orange-400 cursor-pointer"
            >
              {language === 'bn' ? 'ফিল্টার রিসেট করুন' : 'Reset Filter'}
            </button>
          )}
        </div>
      ) : view === 'hierarchy' ? (
        /* VISUAL HIERARCHY TREE VIEW */
        <div className="space-y-0">
          {/* LEVEL 1: Institutional Group Root Node */}
          <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 dark:bg-slate-900 text-white px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-orange-400">
                  {language === 'bn' ? 'স্তর ০১ · প্রাতিষ্ঠানিক গ্রুপ হাব' : 'Level 01 · Institutional Group Hub'}
                </div>
                <div className="mt-0.5 font-display text-lg font-bold tracking-tight text-white">
                  {groupDisplayName}
                </div>
              </div>
              <div className="flex items-center gap-5 text-right font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-400">
                    {language === 'bn' ? 'সক্রিয় ক্যাম্পাস' : 'Campuses'}
                  </div>
                  <div className="text-sm font-bold text-white">{activeCampuses.length}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    {language === 'bn' ? 'মোট শিক্ষার্থী' : 'Students'}
                  </div>
                  <div className="text-sm font-bold text-white">
                    {activeTotals.students.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    {language === 'bn' ? 'শিক্ষক/স্টাফ' : 'Staff'}
                  </div>
                  <div className="text-sm font-bold text-white">
                    {activeTotals.staff.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {(() => {
              const groupCap = getCapacityStats(
                activeTotals.students,
                activeTotals.totalCapacity
              );
              return (
                <div className="pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400">
                      {language === 'bn' ? 'গ্রুপ মোট ধারণক্ষমতা' : 'Total Group Enrollment Capacity'}
                    </span>
                    <span className="font-mono font-semibold text-slate-200 tabular-nums">
                      {activeTotals.students.toLocaleString()} /{' '}
                      {activeTotals.totalCapacity.toLocaleString()} · {groupCap.rawPercent}%
                      {groupCap.stateLabel ? ` (${groupCap.stateLabel})` : ''}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={
                      language === 'bn'
                        ? 'গ্রুপ মোট শিক্ষার্থী ধারণক্ষমতা'
                        : 'Total group student enrollment capacity'
                    }
                    aria-valuenow={activeTotals.students}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, activeTotals.totalCapacity)}
                    className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${groupCap.barClass}`}
                      style={{ width: `${groupCap.barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Hairline Vertical Trunk Connector: Level 1 -> Level 2 */}
          {mainCampus && (
            <>
              <div className="flex justify-center" aria-hidden="true">
                <div className="w-px h-7 bg-slate-300 dark:bg-slate-700" />
              </div>

              {/* LEVEL 2: Main Campus HQ Authority Node */}
              <div className="max-w-2xl mx-auto">
                <div className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {language === 'bn'
                    ? 'স্তর ০২ · মূল ক্যাম্পাস ও কেন্দ্রীয় শাসনব্যবস্থা'
                    : 'Level 02 · Main Campus & Central Governance'}
                </div>
                {mainMatchesSearch ? (
                  renderCampusNodeCard(mainCampus, true)
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                    {getDisplayName(mainCampus)} ({language === 'bn' ? 'মূল ক্যাম্পাস' : 'Main Campus'})
                  </div>
                )}
              </div>
            </>
          )}

          {/* Hairline Vertical Trunk + Horizontal Distribution Bar: Level 2 -> Level 3 */}
          <div className="flex flex-col items-center" aria-hidden="true">
            <div className="w-px h-7 bg-slate-300 dark:bg-slate-700" />
            {branchCampuses.length > 1 && (
              <div className="w-full max-w-5xl px-8">
                <div className="h-px w-full bg-slate-300 dark:bg-slate-700" />
              </div>
            )}
          </div>

          {/* LEVEL 3: Connected Active Branch Campuses */}
          <div className="pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn'
                  ? `স্তর ০৩ · সংযুক্ত সক্রিয় শাখা ক্যাম্পাস (${branchCampuses.length})`
                  : `Level 03 · Connected Active Branch Campuses (${branchCampuses.length})`}
              </div>
              {canManageCampuses && (
                <button
                  type="button"
                  onClick={onCreateCampus}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 dark:border-orange-500/40 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 px-3 py-1.5 text-xs font-semibold text-orange-700 dark:text-orange-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'নতুন শাখা যুক্ত করুন' : 'Add Branch Campus'}</span>
                </button>
              )}
            </div>

            {branchCampuses.length === 0 ? (
              <div className="max-w-xl mx-auto rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-7 text-center">
                <Building2 className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {language === 'bn'
                    ? 'এখনো কোনো শাখা ক্যাম্পাস সংযুক্ত নেই'
                    : 'No branch campuses connected yet'}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {language === 'bn'
                    ? 'মূল ক্যাম্পাস থেকে নতুন শাখা তৈরি করলে সেটি স্বয়ংক্রিয়ভাবে এই হায়ারার্কি ট্রি এবং পাবলিক ক্যাম্পাস সিলেক্টরে যুক্ত হবে।'
                    : 'Branch campuses provisioned from the Main Campus automatically appear in this hierarchy tree and the public campus switcher.'}
                </p>
                {canManageCampuses && (
                  <button
                    type="button"
                    onClick={onCreateCampus}
                    className="mt-4 inline-flex items-center gap-1.5 btn-3d-orange rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'প্রথম শাখা তৈরি করুন' : 'Create First Branch'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {groupedBranches.map((group) => (
                  <div key={group.groupLabel || 'all-branches'} className="space-y-3">
                    {group.groupLabel && (
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
                        <MapPin className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                        <span>{group.groupLabel}</span>
                        <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                          ({group.items.length})
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {group.items.map((branch) => renderCampusNodeCard(branch, false))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* STRUCTURED TREE LIST VIEW */
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">
                    {language === 'bn' ? 'ক্যাম্পাস কাঠামো' : 'Campus Hierarchy'}
                  </th>
                  <th className="py-3 px-4">
                    {language === 'bn' ? 'ধরন ও অবস্থান' : 'Type & Location'}
                  </th>
                  <th className="py-3 px-4">
                    {language === 'bn' ? 'পাবলিক রুট' : 'Public Endpoint'}
                  </th>
                  <th className="py-3 px-4">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {language === 'bn' ? 'ভর্তি / ধারণক্ষমতা' : 'Enrollment / Capacity'}
                    </span>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3 h-3" />
                      {language === 'bn' ? 'শিক্ষক' : 'Staff'}
                    </span>
                  </th>
                  <th className="py-3 px-4 text-right">
                    {language === 'bn' ? 'ফি আদায়' : 'Fee Paid'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {language === 'bn' ? 'কার্যক্রম' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {/* Root Group Summary Row */}
                {(() => {
                  const groupCap = getCapacityStats(
                    activeTotals.students,
                    activeTotals.totalCapacity
                  );
                  return (
                    <tr className="bg-slate-50/70 dark:bg-slate-950/40">
                      <td className="py-3 px-4" colSpan={3}>
                        <div className="font-display font-bold text-slate-950 dark:text-white">
                          {groupDisplayName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {language === 'bn'
                            ? `মূল প্রাতিষ্ঠানিক গ্রুপ · ${activeCampuses.length}টি সক্রিয় ক্যাম্পাস`
                            : `Root Institutional Group · ${activeCampuses.length} active campuses`}
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[165px]">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {activeTotals.students.toLocaleString()} /{' '}
                            {activeTotals.totalCapacity.toLocaleString()}
                          </span>
                          <span className={`font-semibold ${groupCap.textClass}`}>
                            {groupCap.rawPercent}%
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={
                            language === 'bn'
                              ? 'গ্রুপ মোট শিক্ষার্থী ধারণক্ষমতা'
                              : 'Group student enrollment capacity'
                          }
                          aria-valuenow={activeTotals.students}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(1, activeTotals.totalCapacity)}
                          className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${groupCap.barClass}`}
                            style={{ width: `${groupCap.barWidth}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {activeTotals.staff.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatBDT(activeTotals.feeCollected)}
                      </td>
                      <td className="py-3 px-4 text-right text-[11px] text-slate-400">
                        {language === 'bn' ? 'গ্রুপ রুট' : 'Group Root'}
                      </td>
                    </tr>
                  );
                })()}

                {/* Campus Hierarchy Rows */}
                {filteredActive.map((campus) => {
                  const isMain = isMainCampusDoc(campus);
                  const isCurrent = campus.id === activeSchoolId;
                  const m = campusMetrics[campus.id];
                  const code = campus.campusCode || (isMain ? 'MAIN' : 'BR');
                  const enrolled = m ? m.activeStudents : 0;
                  const capacity = resolveCampusCapacity(campus);
                  const cap = getCapacityStats(enrolled, capacity);

                  return (
                    <tr
                      key={campus.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                        isCurrent ? 'bg-orange-50/50 dark:bg-orange-950/15' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className={`flex items-start gap-2.5 ${isMain ? 'pl-2' : 'pl-7'}`}>
                          <span
                            aria-hidden="true"
                            className="mt-2 w-3 h-3 border-l border-b border-slate-300 dark:border-slate-700 rounded-bl-sm shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-950 dark:text-white">
                              {getDisplayName(campus)}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono text-orange-700 dark:text-orange-400 font-semibold">
                                {code}
                              </span>
                              {' · '}
                              {isMain
                                ? language === 'bn'
                                  ? 'মূল ক্যাম্পাস (কেন্দ্রীয় নিয়ন্ত্রণ)'
                                  : 'Main Campus (HQ)'
                                : campus.campusHeadName ||
                                  (language === 'bn' ? 'শাখা ক্যাম্পাস' : 'Branch Campus')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <div>{getCampusTypeLabel(campus.campusType, language)}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {campus.campusCity || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {getRouteSlug(campus.id)}
                      </td>
                      <td className="py-3 px-4 min-w-[165px]">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {m ? enrolled.toLocaleString() : '—'} / {capacity.toLocaleString()}
                          </span>
                          <span className={`font-semibold ${cap.textClass}`}>
                            {m ? `${cap.rawPercent}%` : '—'}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={
                            language === 'bn'
                              ? `${getDisplayName(campus)} শিক্ষার্থী ধারণক্ষমতা`
                              : `${getDisplayName(campus)} student enrollment capacity`
                          }
                          aria-valuenow={m ? enrolled : 0}
                          aria-valuemin={0}
                          aria-valuemax={capacity}
                          className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${cap.barClass}`}
                            style={{ width: m ? `${cap.barWidth}%` : '0%' }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                        {m ? m.activeStaff.toLocaleString() : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {m ? formatBDT(m.feeCollected) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isCurrent ? (
                            <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 px-2 py-1 whitespace-nowrap">
                              {language === 'bn' ? 'সক্রিয়' : 'Active'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSwitchCampus(campus.id)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:text-orange-600 cursor-pointer whitespace-nowrap"
                            >
                              {language === 'bn' ? 'প্রবেশ' : 'Open'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onCopyUrl(campus.id, 'portal')}
                            title={language === 'bn' ? 'পোর্টাল লিংক কপি' : 'Copy Portal URL'}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-orange-600 cursor-pointer"
                          >
                            {copiedKey === `${campus.id}_portal` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Globe className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onCopyUrl(campus.id, 'tv')}
                            title={language === 'bn' ? 'টিভি লিংক কপি' : 'Copy TV URL'}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-orange-600 cursor-pointer"
                          >
                            {copiedKey === `${campus.id}_tv` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Monitor className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {canManageCampuses && (
                            <button
                              type="button"
                              onClick={() => onEditCampus(campus)}
                              title={language === 'bn' ? 'সম্পাদনা' : 'Edit'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-orange-600 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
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
        </div>
      )}
    </section>
  );
};
