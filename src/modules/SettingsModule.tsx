import React, { useEffect, useState } from 'react';
import { Cloud, Database, Download, Shield } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '../lib/utils';
import { UserRole } from '../types';
import { AuditTrailInspector } from '../components/AuditTrailInspector';
import { BackupRestorePanel } from '../components/BackupRestorePanel';
import { OnboardingAndBrandingStudio } from '../components/OnboardingAndBrandingStudio';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SuperAdminAccessPanel } from '../components/SuperAdminAccessPanel';
import { UserRoleManagementPanel } from '../components/UserRoleManagementPanel';
import { buildFullSchoolBackup, triggerBackupJsonDownload } from '../lib/backupRestore';

export const SettingsModule: React.FC = () => {
  const {
    data,
    language,
    updateSchoolSettings,
    seedDemoSchool,
    seeding,
    logAudit,
    pushToast,
    schoolId,
    firebaseUser,
    effectiveRole,
    isSuperAdmin,
  } = useSchool();

  const [schoolForm, setSchoolForm] = useState({
    nameBn: data.school?.nameBn || "Dreamer's School & College",
    nameEn: data.school?.nameEn || "Dreamer's School & College",
    eiin: data.school?.eiin || 'EIIN-161971',
    academicYear: data.school?.academicYear || '2026',
    phone: data.school?.phone || '+880 1711-004582',
    email: data.school?.email || 'info@dreamersschool.edu.bd',
    address: data.school?.address || 'বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা-১২০৯',
  });

  useEffect(() => {
    if (!data.school) return;
    setSchoolForm({
      nameBn: data.school.nameBn || '',
      nameEn: data.school.nameEn || '',
      eiin: data.school.eiin || '',
      academicYear: data.school.academicYear || '2026',
      phone: data.school.phone || '',
      email: data.school.email || '',
      address: data.school.address || '',
    });
  }, [data.school]);

  const canEdit = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateSchoolSettings(schoolForm);
      await logAudit('UPDATE_SCHOOL', 'Settings', `Updated school profile (${schoolForm.eiin})`);
      pushToast({ title: language === 'bn' ? 'প্রতিষ্ঠানের তথ্য হালনাগাদ হয়েছে' : 'School profile updated', type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const payload = buildFullSchoolBackup({
        schoolId,
        exportedBy: firebaseUser?.email || 'admin',
        data,
        includeSchoolProfile: true,
      });
      const filename = triggerBackupJsonDownload(payload);
      await logAudit(
        'EXPORT_BACKUP',
        'Settings',
        `Exported full JSON backup (${payload.totalRecords} records across ${Object.keys(payload.collections).length} collections) -> ${filename}`
      );
      pushToast({
        title: language === 'bn' ? 'সম্পূর্ণ ডাটাবেস ব্যাকআপ ডাউনলোড হয়েছে' : 'Full database backup downloaded',
        message: `${filename} (${payload.totalRecords} ${language === 'bn' ? 'রেকর্ড' : 'records'})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ব্যাকআপ ত্রুটি' : 'Backup error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'প্রতিষ্ঠান সেটিংস, রোল পারমিশন ও অডিট লগ' : 'School Settings, RBAC & Audit Logs'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
            Tenant ID: {schoolId} · Cloud Firestore + Offline IndexedDB Persistence
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton lang={language} />
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            {language === 'bn' ? 'ডাটাবেস ব্যাকআপ (JSON)' : 'Backup JSON'}
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void seedDemoSchool()}
              className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg disabled:opacity-60 px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? '...' : language === 'bn' ? 'ডেমো ডাটা রিসেট/রিলোড' : 'Reload Demo Seed'}
            </button>
          )}
        </div>
      </div>

      {/* 5-Minute Smart Onboarding, Branding Studio, Bulk CSV Import & Year-End Promotion */}
      <OnboardingAndBrandingStudio canEdit={canEdit} />

      {/* Full Firestore JSON Backup & Rule-Compliant Restore Studio */}
      <BackupRestorePanel canEdit={canEdit} />

      {/* Super Admin Delegated Admin Access Control */}
      <SuperAdminAccessPanel />

      {/* User, Role & Student Access Management */}
      <UserRoleManagementPanel canEdit={canEdit} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* School Profile Form */}
        <div className="lg:col-span-6 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Cloud className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {language === 'bn' ? 'প্রতিষ্ঠানের তথ্য (মাল্টি-টেন্যান্ট প্রোফাইল)' : 'Institution Profile (Multi-Tenant)'}
          </h3>
          <form onSubmit={handleSaveSchool} className="space-y-3 text-sm">
            <div>
              <label className="text-xs font-semibold text-slate-500">School Name (Bengali)</label>
              <input disabled={!canEdit} value={schoolForm.nameBn} onChange={(e) => setSchoolForm({ ...schoolForm, nameBn: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">School Name (English)</label>
              <input disabled={!canEdit} value={schoolForm.nameEn} onChange={(e) => setSchoolForm({ ...schoolForm, nameEn: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-500">EIIN Number</label>
                <input disabled={!canEdit} value={schoolForm.eiin} onChange={(e) => setSchoolForm({ ...schoolForm, eiin: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Academic Year</label>
                <input disabled={!canEdit} value={schoolForm.academicYear} onChange={(e) => setSchoolForm({ ...schoolForm, academicYear: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input disabled={!canEdit} value={schoolForm.phone} onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })} placeholder="Phone" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              <input disabled={!canEdit} value={schoolForm.email} onChange={(e) => setSchoolForm({ ...schoolForm, email: e.target.value })} placeholder="Email" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <input disabled={!canEdit} value={schoolForm.address} onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })} placeholder="Address" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            {canEdit && (
              <div className="pt-2 flex justify-end">
                <button type="submit" className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-5 py-2 text-xs font-semibold">
                  {language === 'bn' ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Settings'}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* 11-Role RBAC Matrix */}
        <div className="lg:col-span-6 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {language === 'bn' ? '১১টি রোল-ভিত্তিক অ্যাক্সেস কন্ট্রোল (RBAC)' : '11-Role Access Control Matrix (RBAC)'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-[340px] overflow-y-auto pr-1">
            {(Object.keys(ROLE_PERMISSIONS) as UserRole[]).map((r) => (
              <div key={r} className="py-2.5 flex items-start justify-between gap-3">
                <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                  {ROLE_LABELS[r][language]}
                </span>
                <span className="text-slate-500 dark:text-slate-400 text-right">
                  {ROLE_PERMISSIONS[r].join(' · ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Enhanced Compliance Audit Trail Inspector */}
      <AuditTrailInspector />
    </div>
  );
};
