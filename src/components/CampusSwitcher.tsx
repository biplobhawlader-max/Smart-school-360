import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  MapPin,
  Plus,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { getCampusTypeLabel, isMainCampusDoc } from '../lib/multiCampus';

interface CampusSwitcherProps {
  collapsed: boolean;
  canOpenHub: boolean;
  onOpenCampusHub: () => void;
}

export const CampusSwitcher: React.FC<CampusSwitcherProps> = ({
  collapsed,
  canOpenHub,
  onOpenCampusHub,
}) => {
  const {
    campuses,
    campusesLoading,
    schoolId,
    data,
    language,
    switchCampus,
    canManageCampuses,
    hasMainCampusControl,
    isMainCampusActive,
  } = useSchool();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const canSwitchAcrossCampuses = hasMainCampusControl || campuses.length > 1;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeCampus =
    campuses.find((c) => c.id === schoolId) || data.school || campuses[0] || null;

  const activeName = activeCampus
    ? language === 'bn'
      ? activeCampus.nameBn || activeCampus.nameEn
      : activeCampus.nameEn || activeCampus.nameBn
    : language === 'bn'
    ? 'প্রধান ক্যাম্পাস'
    : 'Main Campus';

  const activeCode =
    activeCampus?.campusCode || (activeCampus && isMainCampusDoc(activeCampus) ? 'MAIN' : 'BR');

  const activeCity = activeCampus?.campusCity || '';
  const totalCount = Math.max(campuses.length, activeCampus ? 1 : 0);

  // Branch-only users without multi-campus authority see a clean static campus identity card
  if (!canSwitchAcrossCampuses) {
    return (
      <div className="px-3 pt-3 pb-0.5 shrink-0">
        <div
          title={collapsed ? `${activeName} (${activeCode})` : undefined}
          className={`w-full flex items-center gap-2.5 rounded-xl glass-control px-2.5 py-2 ${
            collapsed ? 'justify-center px-2' : ''
          }`}
        >
          <div className="w-7 h-7 rounded-lg bg-orange-500/12 dark:bg-orange-400/15 text-orange-700 dark:text-orange-300 flex items-center justify-center shrink-0">
            <Building2 className="w-3.5 h-3.5" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {activeName}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                <span className="font-mono uppercase">{activeCode}</span>
                {activeCity && (
                  <>
                    <span>·</span>
                    <span className="truncate">{activeCity}</span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative px-3 pt-3 pb-0.5 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={
          collapsed
            ? `${activeName} (${activeCode})`
            : language === 'bn'
            ? 'ক্যাম্পাস পরিবর্তন করুন'
            : 'Switch campus'
        }
        className={`w-full flex items-center gap-2.5 rounded-xl glass-control px-2.5 py-2 text-left transition-colors hover:border-orange-500/40 cursor-pointer ${
          collapsed ? 'justify-center px-2' : ''
        }`}
      >
        <div className="w-7 h-7 rounded-lg bg-orange-500/12 dark:bg-orange-400/15 text-orange-700 dark:text-orange-300 flex items-center justify-center shrink-0">
          <Building2 className="w-3.5 h-3.5" />
        </div>

        {!collapsed && (
          <>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {activeName}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                <span className="font-mono uppercase">{activeCode}</span>
                {activeCity && (
                  <>
                    <span>·</span>
                    <span className="truncate">{activeCity}</span>
                  </>
                )}
                <span>·</span>
                <span className="tabular-nums">
                  {language === 'bn'
                    ? `${totalCount} ক্যাম্পাস`
                    : `${totalCount} ${totalCount === 1 ? 'campus' : 'campuses'}`}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </>
        )}
      </button>

      {open && (
        <div
          className={`z-50 rounded-2xl glass-elevated border border-slate-200/80 dark:border-white/15 shadow-xl overflow-hidden ${
            collapsed
              ? 'absolute left-full top-3 ml-2 w-72'
              : 'absolute left-3 right-3 top-full mt-1.5'
          }`}
        >
          <div className="px-3 py-2.5 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {language === 'bn' ? 'ক্যাম্পাস নির্বাচন করুন' : 'Select Campus'}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {totalCount}
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/5">
            {campusesLoading && campuses.length === 0 ? (
              <div className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                {language === 'bn' ? 'ক্যাম্পাস লোড হচ্ছে...' : 'Loading campuses...'}
              </div>
            ) : campuses.length === 0 && activeCampus ? (
              <div className="px-3 py-2.5 flex items-center justify-between gap-2 bg-orange-500/8 dark:bg-orange-400/10">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {activeName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {activeCode}
                  </div>
                </div>
                <Check className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
              </div>
            ) : (
              campuses.map((campus) => {
                const isSelected = campus.id === schoolId;
                const displayName =
                  language === 'bn'
                    ? campus.nameBn || campus.nameEn
                    : campus.nameEn || campus.nameBn;
                const isMain = isMainCampusDoc(campus);
                const code = campus.campusCode || (isMain ? 'MAIN' : 'BR');

                return (
                  <button
                    key={campus.id}
                    type="button"
                    onClick={() => {
                      switchCampus(campus.id);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500/10 dark:bg-orange-400/12'
                        : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-semibold truncate ${
                            isSelected
                              ? 'text-orange-700 dark:text-orange-300'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {displayName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                        <span className="font-mono uppercase">{code}</span>
                        <span>·</span>
                        <span>
                          {isMain
                            ? language === 'bn'
                              ? 'মূল ক্যাম্পাস (HQ)'
                              : 'Main Campus (HQ)'
                            : getCampusTypeLabel(campus.campusType, language)}
                        </span>
                        {campus.campusCity && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="w-2.5 h-2.5" />
                              {campus.campusCity}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {canOpenHub && hasMainCampusControl && (
            <div className="p-2 border-t border-slate-200/70 dark:border-white/10 bg-slate-50/60 dark:bg-slate-900/40">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCampusHub();
                }}
                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-500/10 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  {canManageCampuses ? (
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {isMainCampusActive
                      ? language === 'bn'
                        ? 'মাল্টিক্যাম্পাস হাব খুলুন'
                        : 'Open Multi-Campus Hub'
                      : language === 'bn'
                      ? 'মূল ক্যাম্পাস ও হাব খুলুন'
                      : 'Return to Main Campus Hub'}
                  </span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
