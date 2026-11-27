import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  BACKUP_COLLECTIONS,
  buildFullSchoolBackup,
  parseBackupJson,
  ParsedBackupPreview,
  RestoreMode,
  RestoreProgress,
  restoreSchoolBackup,
  RestoreSummary,
  triggerBackupJsonDownload,
} from '../lib/backupRestore';
import { formatNumber } from '../lib/utils';

interface BackupRestorePanelProps {
  canEdit: boolean;
}

const MAX_BACKUP_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safeguard

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = ({ canEdit }) => {
  const {
    data,
    language,
    schoolId,
    firebaseUser,
    isSuperAdmin,
    logAudit,
    pushToast,
    syncPublicPortal,
  } = useSchool();

  const [activeTab, setActiveTab] = useState<'export' | 'restore'>('export');

  // Export state
  const [exportSelected, setExportSelected] = useState<string[]>(() =>
    BACKUP_COLLECTIONS.map((c) => c.key)
  );
  const [exportIncludeSchool, setExportIncludeSchool] = useState(true);
  const [showExportBreakdown, setShowExportBreakdown] = useState(false);

  // Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedFileSize, setUploadedFileSize] = useState(0);
  const [parseError, setParseError] = useState('');
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupPreview | null>(null);
  const [restoreSelected, setRestoreSelected] = useState<string[]>([]);
  const [restoreIncludeSchool, setRestoreIncludeSchool] = useState(true);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [progress, setProgress] = useState<RestoreProgress | null>(null);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);
  const [showErrorDetails, setShowErrorDetails] = useState(false);

  const liveCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    for (const spec of BACKUP_COLLECTIONS) {
      const list = data[spec.stateKey];
      const len = Array.isArray(list) ? list.length : 0;
      counts[spec.key] = len;
      total += len;
    }
    return { counts, total };
  }, [data]);

  const selectedExportCount = useMemo(() => {
    return exportSelected.reduce((sum, key) => sum + (liveCounts.counts[key] || 0), 0);
  }, [exportSelected, liveCounts]);

  const selectedRestoreCount = useMemo(() => {
    if (!parsedBackup) return 0;
    return restoreSelected.reduce((sum, key) => sum + (parsedBackup.counts[key] || 0), 0);
  }, [parsedBackup, restoreSelected]);

  const toggleExportKey = (key: string) => {
    setExportSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleRestoreKey = (key: string) => {
    setRestoreSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleExportFullBackup = async () => {
    if (exportSelected.length === 0 && !exportIncludeSchool) {
      pushToast({
        title: language === 'bn' ? 'অন্তত একটি কালেকশন নির্বাচন করুন' : 'Select at least one collection',
        type: 'warning',
      });
      return;
    }
    const payload = buildFullSchoolBackup({
      schoolId,
      exportedBy: firebaseUser?.email || 'admin',
      data,
      selectedCollections: exportSelected,
      includeSchoolProfile: exportIncludeSchool,
    });
    const filename = triggerBackupJsonDownload(payload);

    pushToast({
      title: language === 'bn' ? 'ডাটাবেস ব্যাকআপ ডাউনলোড হয়েছে' : 'Full JSON backup exported',
      message: `${filename} · ${formatNumber(payload.totalRecords, language)} ${
        language === 'bn' ? 'টি রেকর্ড' : 'records'
      }`,
      type: 'success',
    });

    try {
      await logAudit(
        'EXPORT_BACKUP',
        'Settings',
        `Exported JSON backup (${exportSelected.length} collections, ${payload.totalRecords} records)`
      );
    } catch {
      // ignore audit failure on export
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError('');
    setSummary(null);
    setProgress(null);
    setConfirmChecked(false);
    setShowErrorDetails(false);

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setParseError(
        language === 'bn'
          ? 'ফাইলটির আকার ১৫ MB-এর বেশি। অনুগ্রহ করে ছোট ব্যাকআপ ফাইল ব্যবহার করুন।'
          : 'Backup file exceeds the 15 MB safety limit.'
      );
      setParsedBackup(null);
      return;
    }

    setUploadedFileName(file.name);
    setUploadedFileSize(file.size);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const preview = parseBackupJson(text);
        setParsedBackup(preview);

        // Pre-select all non-empty collections except sensitive RBAC members (opt-in for safety)
        const initialKeys = BACKUP_COLLECTIONS.filter(
          (spec) => (preview.counts[spec.key] || 0) > 0 && !spec.sensitive
        ).map((spec) => spec.key);
        setRestoreSelected(initialKeys);
        setRestoreIncludeSchool(Boolean(preview.school));
      } catch (err) {
        setParsedBackup(null);
        setRestoreSelected([]);
        setParseError(err instanceof Error ? err.message : String(err));
      }
    };
    reader.onerror = () => {
      setParsedBackup(null);
      setParseError(
        language === 'bn' ? 'ব্যাকআপ ফাইলটি পড়া যায়নি।' : 'Failed to read the selected file.'
      );
    };
    reader.readAsText(file);
  };

  const clearUploadedFile = () => {
    setUploadedFileName('');
    setUploadedFileSize(0);
    setParseError('');
    setParsedBackup(null);
    setRestoreSelected([]);
    setConfirmChecked(false);
    setProgress(null);
    setSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRunRestore = async () => {
    if (!canEdit || !firebaseUser || !parsedBackup) return;
    if (restoreSelected.length === 0 && !restoreIncludeSchool) {
      pushToast({
        title: language === 'bn' ? 'রিস্টোরের জন্য কালেকশন নির্বাচন করুন' : 'Select collections to restore',
        type: 'warning',
      });
      return;
    }

    setRestoring(true);
    setSummary(null);
    setProgress(null);

    try {
      const result = await restoreSchoolBackup({
        schoolId,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        isSuperAdmin,
        parsed: parsedBackup,
        selectedCollections: restoreSelected,
        includeSchoolProfile: restoreIncludeSchool,
        mode: restoreMode,
        onProgress: (p) => setProgress(p),
      });

      setSummary(result);
      setConfirmChecked(false);

      await logAudit(
        'RESTORE_BACKUP',
        'Settings',
        `Restored JSON backup (mode=${restoreMode}, created=${result.created}, updated=${result.updated}, skipped=${result.skipped}, failed=${result.failed})`
      );

      // Refresh public portal snapshot so restored school settings & notices propagate globally
      void syncPublicPortal().catch(() => {});

      pushToast({
        title:
          result.failed === 0
            ? language === 'bn'
              ? 'ডাটাবেস রিস্টোর সম্পন্ন হয়েছে'
              : 'Database restore completed'
            : language === 'bn'
            ? 'রিস্টোর আংশিকভাবে সম্পন্ন হয়েছে'
            : 'Restore finished with some skipped/failed items',
        message:
          language === 'bn'
            ? `নতুন: ${formatNumber(result.created, 'bn')} · আপডেট: ${formatNumber(result.updated, 'bn')} · স্কিপ: ${formatNumber(result.skipped, 'bn')}`
            : `Created: ${result.created} · Updated: ${result.updated} · Skipped: ${result.skipped}`,
        type: result.failed === 0 ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'রিস্টোর ব্যর্থ হয়েছে' : 'Restore failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setRestoring(false);
    }
  };

  const availableBackupSpecs = useMemo(() => {
    if (!parsedBackup) return [];
    return BACKUP_COLLECTIONS.filter((spec) => (parsedBackup.counts[spec.key] || 0) > 0);
  }, [parsedBackup]);

  const progressPct = progress
    ? Math.min(100, Math.round((progress.processed / Math.max(1, progress.total)) * 100))
    : 0;

  return (
    <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span>
              {language === 'bn'
                ? 'ক্লাউড ডাটাবেস ব্যাকআপ ও রিস্টোর সেন্টার'
                : 'Cloud Database Backup & Restore Center'}
            </span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `সকল ${formatNumber(BACKUP_COLLECTIONS.length, 'bn')}টি Firestore কালেকশন ও প্রতিষ্ঠানের প্রোফাইল JSON ফাইলে সংরক্ষণ করুন এবং প্রয়োজনে নিরাপদে রিস্টোর করুন।`
              : `Export all ${BACKUP_COLLECTIONS.length} Firestore collections and school settings to a portable JSON file, and safely re-import with dry-run validation.`}
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'export'
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'ব্যাকআপ এক্সপোর্ট' : 'Export Backup'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('restore')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'restore'
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'ব্যাকআপ রিস্টোর' : 'Restore JSON'}</span>
          </button>
        </div>
      </div>

      {/* EXPORT TAB */}
      {activeTab === 'export' && (
        <div className="space-y-5">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মোট কালেকশন' : 'Firestore Collections'}
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(exportSelected.length, language)} / {formatNumber(BACKUP_COLLECTIONS.length, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'নির্বাচিত রেকর্ড' : 'Selected Records'}
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(selectedExportCount, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'শিক্ষার্থী ও স্টাফ' : 'Students & Staff'}
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                {formatNumber(data.students.length + data.staff.length, language)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'ফরম্যাট' : 'Archive Format'}
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-orange-700 dark:text-orange-400">
                JSON v2
              </p>
            </div>
          </div>

          {/* Primary Action & Scope Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportIncludeSchool}
                  onChange={(e) => setExportIncludeSchool(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>
                  {language === 'bn'
                    ? 'প্রতিষ্ঠানের প্রোফাইল ও ব্র্যান্ডিং যুক্ত করুন'
                    : 'Include institution profile & branding'}
                </span>
              </label>

              <button
                type="button"
                onClick={() => setShowExportBreakdown((v) => !v)}
                className="inline-flex items-center gap-1 font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                {showExportBreakdown ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>
                  {language === 'bn'
                    ? 'কালেকশন নির্বাচন কাস্টমাইজ করুন'
                    : 'Customize collections'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleExportFullBackup()}
              className="btn-3d-orange inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {language === 'bn'
                  ? `সম্পূর্ণ ব্যাকআপ ডাউনলোড (${formatNumber(selectedExportCount, 'bn')} রেকর্ড)`
                  : `Download Full JSON Backup (${selectedExportCount} records)`}
              </span>
            </button>
          </div>

          {/* Optional Collection Selection Breakdown */}
          {showExportBreakdown && (
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn'
                    ? 'ব্যাকআপে অন্তর্ভুক্ত কালেকশনসমূহ'
                    : 'Collections included in export'}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setExportSelected(BACKUP_COLLECTIONS.map((c) => c.key))}
                    className="font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                  >
                    {language === 'bn' ? 'সব নির্বাচন' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportSelected([])}
                    className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {language === 'bn' ? 'সব বাদ দিন' : 'Clear'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {BACKUP_COLLECTIONS.map((spec) => {
                  const checked = exportSelected.includes(spec.key);
                  const count = liveCounts.counts[spec.key] || 0;
                  return (
                    <label
                      key={spec.key}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-orange-300 dark:border-orange-500/40 bg-orange-50/50 dark:bg-orange-500/10'
                          : 'border-slate-200/80 dark:border-slate-800 bg-white/50 dark:bg-slate-950/30 opacity-75'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExportKey(spec.key)}
                          className="rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0"
                        />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {language === 'bn' ? spec.labelBn : spec.labelEn}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                        {formatNumber(count, language)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* RESTORE TAB */}
      {activeTab === 'restore' && (
        <div className="space-y-5">
          {!canEdit ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                {language === 'bn'
                  ? 'শুধুমাত্র সুপার অ্যাডমিন, অধ্যক্ষ, উপাধ্যক্ষ বা অ্যাডমিন ডাটাবেস রিস্টোর করতে পারবেন।'
                  : 'Only Super Admin, Principal, Vice Principal, or Admin roles can restore database backups.'}
              </span>
            </div>
          ) : (
            <>
              {/* File Drop / Upload Trigger */}
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/12 dark:bg-orange-500/15 text-orange-700 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <FileJson className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {uploadedFileName ||
                        (language === 'bn'
                          ? 'ব্যাকআপ JSON ফাইল নির্বাচন করুন'
                          : 'Select a Smart School 360 JSON backup file')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {uploadedFileName
                        ? `${(uploadedFileSize / 1024).toFixed(1)} KB · ${
                            parsedBackup
                              ? `${formatNumber(parsedBackup.totalRecords, language)} ${
                                  language === 'bn' ? 'টি রেকর্ড পাওয়া গেছে' : 'records detected'
                                }`
                              : ''
                          }`
                        : language === 'bn'
                        ? 'আপলোড করার সাথে সাথেই ডাটা যাচাই হবে—আপনার চূড়ান্ত অনুমোদন ছাড়া কোনো ডাটা লেখা হবে না।'
                        : 'Files are inspected locally first. No Firestore records are modified until you confirm restore.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {uploadedFileName && !restoring && (
                    <button
                      type="button"
                      onClick={clearUploadedFile}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{language === 'bn' ? 'মুছুন' : 'Clear'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadedFileName
                        ? language === 'bn'
                          ? 'অন্য ফাইল বেছে নিন'
                          : 'Choose Another File'
                        : language === 'bn'
                        ? 'JSON ফাইল আপলোড'
                        : 'Choose JSON File'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Parse Error */}
              {parseError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
                >
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{parseError}</span>
                </div>
              )}

              {/* Dry-Run Backup Preview & Restore Options */}
              {parsedBackup && (
                <div className="space-y-5">
                  {/* Metadata Line (Zero-pill clean metadata) */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {parsedBackup.sourceSchoolName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      Schema v{parsedBackup.schemaVersion}
                    </span>
                    {parsedBackup.exportedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(parsedBackup.exportedAt).toLocaleString(
                            language === 'bn' ? 'bn-BD' : 'en-GB'
                          )}
                        </span>
                      </>
                    )}
                    {parsedBackup.exportedBy && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{parsedBackup.exportedBy}</span>
                      </>
                    )}
                  </div>

                  {parsedBackup.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                      {parsedBackup.warnings.join(' ')}
                    </div>
                  )}

                  {/* Restore Mode Selector */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => setRestoreMode('merge')}
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        restoreMode === 'merge'
                          ? 'border-orange-500 bg-orange-50/60 dark:bg-orange-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-950 dark:text-white">
                        {language === 'bn'
                          ? 'মার্জ ও আপডেট রিস্টোর (প্রস্তাবিত)'
                          : 'Merge & Update Restore (Recommended)'}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {language === 'bn'
                          ? 'হারানো রেকর্ড নতুন করে তৈরি করবে এবং একই ID-এর পুরনো রেকর্ড ব্যাকআপ অনুযায়ী আপডেট করবে। বর্তমান কোনো রেকর্ড মুছবে না।'
                          : 'Creates missing documents and updates existing matching IDs safely. Never deletes extra records currently in Firestore.'}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => setRestoreMode('missing_only')}
                      className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        restoreMode === 'missing_only'
                          ? 'border-orange-500 bg-orange-50/60 dark:bg-orange-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-950 dark:text-white">
                        {language === 'bn'
                          ? 'শুধু হারানো রেকর্ড রিস্টোর (নন-ডেস্ট্রাক্টিভ)'
                          : 'Missing Records Only (Non-Destructive)'}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {language === 'bn'
                          ? 'ডাটাবেসে যেসব রেকর্ড বর্তমানে নেই শুধু সেগুলোই যুক্ত করবে; বিদ্যমান কোনো তথ্য পরিবর্তন করবে না।'
                          : 'Only inserts documents that do not exist yet; existing documents are strictly preserved untouched.'}
                      </p>
                    </button>
                  </div>

                  {/* Per-Collection Selection */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {language === 'bn'
                          ? `ব্যাকআপে প্রাপ্ত কালেকশনসমূহ (${formatNumber(availableBackupSpecs.length, 'bn')}টি)`
                          : `Collections in backup (${availableBackupSpecs.length})`}
                      </span>
                      <div className="flex items-center gap-3">
                        {parsedBackup.school && (
                          <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={restoring}
                              checked={restoreIncludeSchool}
                              onChange={(e) => setRestoreIncludeSchool(e.target.checked)}
                              className="rounded border-slate-300 text-orange-600"
                            />
                            <span>
                              {language === 'bn' ? 'প্রতিষ্ঠান প্রোফাইল' : 'School Profile'}
                            </span>
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={restoring}
                          onClick={() =>
                            setRestoreSelected(availableBackupSpecs.map((s) => s.key))
                          }
                          className="font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                        >
                          {language === 'bn' ? 'সব নির্বাচন' : 'Select All'}
                        </button>
                        <button
                          type="button"
                          disabled={restoring}
                          onClick={() => setRestoreSelected([])}
                          className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {language === 'bn' ? 'সব বাদ দিন' : 'Clear'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {availableBackupSpecs.map((spec) => {
                        const checked = restoreSelected.includes(spec.key);
                        const count = parsedBackup.counts[spec.key] || 0;
                        return (
                          <label
                            key={spec.key}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'border-orange-300 dark:border-orange-500/40 bg-orange-50/50 dark:bg-orange-500/10'
                                : 'border-slate-200/80 dark:border-slate-800 bg-white/50 dark:bg-slate-950/30 opacity-75'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                disabled={restoring}
                                checked={checked}
                                onChange={() => toggleRestoreKey(spec.key)}
                                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500 shrink-0"
                              />
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {language === 'bn' ? spec.labelBn : spec.labelEn}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                              {formatNumber(count, language)}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === 'bn'
                        ? 'নিরাপত্তার স্বার্থে আপনার নিজের অ্যাডমিন অ্যাকাউন্ট কখনো ওভাররাইট হবে না এবং অপরিবর্তনীয় অডিট লগ বা কুইজ স্কোর আগে থাকলে স্বয়ংক্রিয়ভাবে স্কিপ হবে।'
                        : 'Safeguard: Your active admin account is never overwritten, and existing immutable audit logs or quiz attempts are skipped automatically.'}
                    </p>
                  </div>

                  {/* Live Restore Progress Bar */}
                  {progress && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          {restoring ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600 dark:text-orange-400" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span>
                            {restoring
                              ? language === 'bn'
                                ? `রিস্টোর চলছে: ${progress.currentCollection}`
                                : `Restoring: ${progress.currentCollection}`
                              : language === 'bn'
                              ? 'রিস্টোর প্রক্রিয়া সম্পন্ন'
                              : 'Restore process finished'}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300">
                          {progressPct}% ({formatNumber(progress.processed, language)} /{' '}
                          {formatNumber(progress.total, language)})
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-orange-600 dark:bg-orange-500 transition-all duration-200"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {language === 'bn' ? 'নতুন' : 'Created'}: {formatNumber(progress.created, language)}
                        </span>
                        <span className="text-blue-700 dark:text-blue-400">
                          {language === 'bn' ? 'আপডেট' : 'Updated'}: {formatNumber(progress.updated, language)}
                        </span>
                        <span>
                          {language === 'bn' ? 'স্কিপ' : 'Skipped'}: {formatNumber(progress.skipped, language)}
                        </span>
                        {progress.failed > 0 && (
                          <span className="text-rose-700 dark:text-rose-400">
                            {language === 'bn' ? 'ব্যর্থ' : 'Failed'}: {formatNumber(progress.failed, language)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Post-Restore Summary & Expandable Error Log */}
                  {summary && (
                    <div
                      className={`rounded-xl border p-4 space-y-2 text-xs ${
                        summary.failed === 0
                          ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
                          : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {language === 'bn'
                              ? `রিস্টোর সম্পন্ন (${(summary.durationMs / 1000).toFixed(1)} সেকেন্ড)`
                              : `Restore Complete (${(summary.durationMs / 1000).toFixed(1)}s)`}
                          </span>
                        </span>
                        {summary.errors.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowErrorDetails((v) => !v)}
                            className="font-semibold underline cursor-pointer"
                          >
                            {showErrorDetails
                              ? language === 'bn'
                                ? 'ত্রুটি লুকান'
                                : 'Hide details'
                              : language === 'bn'
                              ? `${formatNumber(summary.errors.length, 'bn')}টি ত্রুটি দেখুন`
                              : `View ${summary.errors.length} error(s)`}
                          </button>
                        )}
                      </div>

                      {showErrorDetails && summary.errors.length > 0 && (
                        <div className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-white/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1 font-mono text-[11px] text-rose-700 dark:text-rose-300">
                          {summary.errors.slice(0, 30).map((e, idx) => (
                            <div key={`${e.collection}-${e.docId}-${idx}`}>
                              {e.collection}/{e.docId}: {e.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Explicit Confirmation + Execute Restore */}
                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={restoring}
                        checked={confirmChecked}
                        onChange={(e) => setConfirmChecked(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                      />
                      <span>
                        {language === 'bn'
                          ? `আমি নিশ্চিত যে নির্বাচিত ${formatNumber(selectedRestoreCount, 'bn')}টি রেকর্ড ক্লাউড Firestore-এ (${restoreMode === 'merge' ? 'মার্জ ও আপডেট' : 'শুধু হারানো রেকর্ড'}) রিস্টোর করতে চাই।`
                          : `I confirm restoring ${selectedRestoreCount} selected record(s) into Cloud Firestore (${restoreMode === 'merge' ? 'Merge & Update' : 'Missing Only'}).`}
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={
                        restoring ||
                        !confirmChecked ||
                        (restoreSelected.length === 0 && !restoreIncludeSchool)
                      }
                      onClick={() => void handleRunRestore()}
                      className="btn-3d-orange inline-flex items-center justify-center gap-2 rounded-xl disabled:opacity-50 px-5 py-2.5 text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
                    >
                      {restoring ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RotateCcw className="w-4 h-4" />
                      )}
                      <span>
                        {restoring
                          ? language === 'bn'
                            ? 'রিস্টোর চলছে...'
                            : 'Restoring...'
                          : language === 'bn'
                          ? 'ডাটাবেস রিস্টোর শুরু করুন'
                          : 'Start Cloud Restore'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
