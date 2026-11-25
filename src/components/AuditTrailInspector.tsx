import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  History,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { exportToCSV, exportToExcel, formatNumber, ROLE_LABELS } from '../lib/utils';
import { AuditLog, UserRole } from '../types';

type AuditCategory = 'all' | 'security' | 'finance' | 'academics' | 'admin';

function formatAuditTimestamp(createdAt: unknown, lang: 'bn' | 'en'): string {
  if (!createdAt) return '—';
  let date: Date | null = null;
  if (typeof createdAt === 'object' && createdAt !== null) {
    const maybeTs = createdAt as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      date = maybeTs.toDate();
    } else if (typeof maybeTs.seconds === 'number') {
      date = new Date(maybeTs.seconds * 1000);
    }
  } else if (typeof createdAt === 'string' || typeof createdAt === 'number') {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function classifyLog(log: AuditLog): Exclude<AuditCategory, 'all'> {
  const text = `${log.action} ${log.module}`.toUpperCase();
  if (
    text.includes('ROLE') ||
    text.includes('INVITE') ||
    text.includes('ACCESS') ||
    text.includes('SUPER_ADMIN') ||
    text.includes('DELETE') ||
    text.includes('REVOKE')
  ) {
    return 'security';
  }
  if (
    text.includes('FEE') ||
    text.includes('PAY') ||
    text.includes('FINANCE') ||
    text.includes('EXPENSE') ||
    text.includes('PAYROLL') ||
    text.includes('BKASH')
  ) {
    return 'finance';
  }
  if (
    text.includes('MARK') ||
    text.includes('EXAM') ||
    text.includes('CERT') ||
    text.includes('ATTEND') ||
    text.includes('PROMOTION') ||
    text.includes('ADMISSION') ||
    text.includes('DIARY') ||
    text.includes('QUIZ')
  ) {
    return 'academics';
  }
  return 'admin';
}

export const AuditTrailInspector: React.FC = () => {
  const { data, language, pushToast } = useSchool();
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<AuditCategory>('all');
  const [moduleFilter, setModuleFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [visibleLimit, setVisibleLimit] = useState(25);

  const uniqueModules = useMemo(() => {
    const set = new Set<string>();
    for (const log of data.auditLogs) {
      if (log.module) set.add(log.module);
    }
    return Array.from(set).sort();
  }, [data.auditLogs]);

  const uniqueRoles = useMemo(() => {
    const set = new Set<string>();
    for (const log of data.auditLogs) {
      if (log.actorRole) set.add(log.actorRole);
    }
    return Array.from(set).sort();
  }, [data.auditLogs]);

  const uniqueActorsCount = useMemo(() => {
    return new Set(data.auditLogs.map((l) => l.actorName).filter(Boolean)).size;
  }, [data.auditLogs]);

  const securityEventsCount = useMemo(() => {
    return data.auditLogs.filter((l) => classifyLog(l) === 'security').length;
  }, [data.auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.auditLogs.filter((log) => {
      if (category !== 'all' && classifyLog(log) !== category) return false;
      if (moduleFilter !== 'All' && log.module !== moduleFilter) return false;
      if (roleFilter !== 'All' && log.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.actorRole.toLowerCase().includes(q)
      );
    });
  }, [data.auditLogs, category, moduleFilter, roleFilter, searchQuery]);

  const handleExport = (format: 'csv' | 'excel') => {
    const headers = ['Timestamp', 'Action', 'Module', 'Actor', 'Role', 'Details'];
    const rows = filteredLogs.map((l) => [
      formatAuditTimestamp(l.createdAt, 'en'),
      l.action,
      l.module,
      l.actorName,
      l.actorRole,
      l.details,
    ]);
    if (format === 'excel') {
      exportToExcel(
        `audit-trail-${data.school?.eiin || 'school'}.xls`,
        `Immutable Audit Trail — ${data.school?.nameEn || 'Smart School 360'}`,
        headers,
        rows
      );
    } else {
      exportToCSV(`audit-trail-${data.school?.eiin || 'school'}.csv`, headers, rows);
    }
    pushToast({
      title:
        language === 'bn'
          ? `অডিট ট্রেইল (${formatNumber(filteredLogs.length, 'bn')}টি ইভেন্ট) ডাউনলোড হয়েছে`
          : `Exported ${filteredLogs.length} audit log events`,
      type: 'success',
    });
  };

  const categoryTabs: Array<{ id: AuditCategory; bn: string; en: string }> = [
    { id: 'all', bn: 'সব ইভেন্ট', en: 'All Events' },
    { id: 'security', bn: 'নিরাপত্তা ও রোল', en: 'Security & RBAC' },
    { id: 'finance', bn: 'আর্থিক ও ফি', en: 'Finance' },
    { id: 'academics', bn: 'একাডেমিক ও সনদ', en: 'Academic & Certs' },
    { id: 'admin', bn: 'ব্র্যান্ডিং ও প্রশাসন', en: 'Admin & Branding' },
  ];

  return (
    <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      {/* Header + Export Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h3 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            {language === 'bn'
              ? 'উন্নত কমপ্লায়েন্স অডিট ট্রেইল ভিউয়ার (অপরিবর্তনীয়)'
              : 'Compliance Audit Trail Inspector (Immutable)'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {language === 'bn'
              ? `মোট ${formatNumber(data.auditLogs.length, 'bn')}টি ইভেন্ট · ${formatNumber(uniqueActorsCount, 'bn')} জন ব্যবহারকারী · ${formatNumber(securityEventsCount, 'bn')}টি রোল/নিরাপত্তা পরিবর্তন`
              : `${data.auditLogs.length} total events · ${uniqueActorsCount} active actors · ${securityEventsCount} security/RBAC actions`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {language === 'bn' ? 'CSV এক্সপোর্ট' : 'Export CSV'}
          </button>
          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {language === 'bn' ? 'Excel অডিট শিট' : 'Export Excel'}
          </button>
        </div>
      </div>

      {/* Category Tabs + Search & Dropdown Filters */}
      <div className="space-y-3">
        <div className="inline-flex flex-wrap items-center p-1 rounded-xl glass-control gap-1">
          {categoryTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategory(tab.id);
                setVisibleLimit(25);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                category === tab.id
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {language === 'bn' ? tab.bn : tab.en}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-6 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'অ্যাকশন, বিবরণ, মডিউল বা ব্যবহারকারীর নাম খুঁজুন...'
                  : 'Search action, details, module, or actor...'
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="All">{language === 'bn' ? 'সকল মডিউল' : 'All Modules'}</option>
              {uniqueModules.map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="All">{language === 'bn' ? 'সকল রোল' : 'All Roles'}</option>
              {uniqueRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r as UserRole]?.[language] || r}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Audit Log High-Density Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
        <table className="w-full text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
            <tr>
              <th className="p-2.5 whitespace-nowrap">{language === 'bn' ? 'সময়' : 'Timestamp'}</th>
              <th className="p-2.5 whitespace-nowrap">{language === 'bn' ? 'অ্যাকশন ও মডিউল' : 'Action & Module'}</th>
              <th className="p-2.5">{language === 'bn' ? 'বিস্তারিত বিবরণ' : 'Details'}</th>
              <th className="p-2.5 text-right whitespace-nowrap">{language === 'bn' ? 'সম্পাদনকারী' : 'Actor'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredLogs.slice(0, visibleLimit).map((log) => {
              const cat = classifyLog(log);
              const actionColor =
                cat === 'security'
                  ? 'text-rose-600 dark:text-rose-400'
                  : cat === 'finance'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : cat === 'academics'
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-orange-700 dark:text-orange-400';

              return (
                <tr key={log.id}>
                  <td className="p-2.5 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                    {formatAuditTimestamp(log.createdAt, language)}
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    <span className={`font-mono font-bold ${actionColor}`}>{log.action}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{log.module}</span>
                  </td>
                  <td className="p-2.5 text-slate-600 dark:text-slate-400 max-w-md">
                    {log.details}
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    <span className="font-semibold text-slate-900 dark:text-white">{log.actorName}</span>
                    <span className="block text-[11px] text-slate-500">
                      {ROLE_LABELS[log.actorRole as UserRole]?.[language] || log.actorRole}
                    </span>
                  </td>
                </tr>
              );
            })}
            {filteredLogs.length === 0 && (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-500">
                  {language === 'bn'
                    ? 'এই ফিল্টারে কোনো অডিট লগ পাওয়া যায়নি।'
                    : 'No matching audit trail events found.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Immutability Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          {language === 'bn'
            ? `প্রদর্শিত: ${formatNumber(Math.min(visibleLimit, filteredLogs.length), 'bn')} / ${formatNumber(filteredLogs.length, 'bn')}টি অপরিবর্তনীয় রেকর্ড`
            : `Showing ${Math.min(visibleLimit, filteredLogs.length)} of ${filteredLogs.length} immutable records`}
        </span>

        {filteredLogs.length > visibleLimit && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 25)}
            className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
          >
            {language === 'bn' ? 'আরও ২৫টি রেকর্ড দেখুন' : 'Load 25 More Events'}
          </button>
        )}
      </div>
    </section>
  );
};
