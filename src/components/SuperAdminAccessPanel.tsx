import React, { useMemo, useState } from 'react';
import {
  Check,
  Crown,
  Edit3,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { NAV_LABELS } from '../i18n';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';
import { ASSETS } from '../lib/seedData';
import { ROLE_LABELS } from '../lib/utils';
import { ModuleKey, SchoolMember, UserRole } from '../types';
import { UserPhotoUploader } from './UserPhotoUploader';

const DELEGATED_ADMIN_ROLES: UserRole[] = ['admin', 'principal', 'vice_principal'];

const CONFIGURABLE_MODULES: ModuleKey[] = [
  'campuses',
  'students',
  'staff',
  'attendance',
  'academics',
  'exams',
  'cards',
  'certificates',
  'admissions',
  'finance',
  'lms',
  'notices',
  'reports',
  'operations',
  'ai',
  'settings',
];

const ADMIN_PRESETS: Array<{
  id: string;
  labelBn: string;
  labelEn: string;
  scopeBn: string;
  scopeEn: string;
  modules: ModuleKey[];
}> = [
  {
    id: 'full',
    labelBn: 'পূর্ণ প্রশাসনিক অ্যাক্সেস',
    labelEn: 'Full Admin Access',
    scopeBn: 'পূর্ণ প্রতিষ্ঠান প্রশাসন',
    scopeEn: 'Full Institution Administration',
    modules: [...CONFIGURABLE_MODULES],
  },
  {
    id: 'academic',
    labelBn: 'একাডেমিক ও পরীক্ষা অ্যাডমিন',
    labelEn: 'Academic & Exams Admin',
    scopeBn: 'একাডেমিক, ক্লাস ও পরীক্ষা নিয়ন্ত্রণ',
    scopeEn: 'Academics, Classes & Exams Control',
    modules: ['students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'lms', 'notices', 'reports', 'ai'],
  },
  {
    id: 'finance_ops',
    labelBn: 'হিসাব ও অপারেশন অ্যাডমিন',
    labelEn: 'Finance & Operations Admin',
    scopeBn: 'হিসাবরক্ষণ, ফি, পরিবহন ও স্টোর',
    scopeEn: 'Accounts, Fees, Transport & Store',
    modules: ['students', 'finance', 'operations', 'notices', 'reports'],
  },
  {
    id: 'admissions',
    labelBn: 'ভর্তি ও শিক্ষার্থী অ্যাডমিন',
    labelEn: 'Admissions & Student Admin',
    scopeBn: 'ভর্তি, আইডি কার্ড ও উপস্থিতি',
    scopeEn: 'Admissions, ID Cards & Attendance',
    modules: ['students', 'cards', 'certificates', 'admissions', 'attendance', 'notices', 'reports'],
  },
];

export const SuperAdminAccessPanel: React.FC = () => {
  const {
    data,
    language,
    isSuperAdmin,
    isMainCampusActive,
    effectiveRole,
    currentMember,
    createRoleInvite,
    deleteRoleInvite,
    updateMemberAccess,
    pushToast,
  } = useSchool();

  const visibleConfigurableModules = useMemo(
    () =>
      isMainCampusActive
        ? CONFIGURABLE_MODULES
        : CONFIGURABLE_MODULES.filter((mod) => mod !== 'campuses'),
    [isMainCampusActive]
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const [newAdminForm, setNewAdminForm] = useState<{
    name: string;
    email: string;
    role: UserRole;
    adminScope: string;
    photoUrl: string;
    allowedModules: ModuleKey[];
  }>({
    name: '',
    email: '',
    role: 'admin',
    adminScope: language === 'bn' ? 'একাডেমিক ও ভর্তি প্রশাসন' : 'Academic & Admissions Admin',
    photoUrl: '',
    allowedModules: ['students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'notices', 'reports'],
  });

  // Edit modal for existing delegated admin
  const [editingAdmin, setEditingAdmin] = useState<SchoolMember | null>(null);
  const [editDraft, setEditDraft] = useState<{
    role: UserRole;
    status: 'active' | 'inactive';
    adminScope: string;
    allowedModules: ModuleKey[];
  }>({
    role: 'admin',
    status: 'active',
    adminScope: '',
    allowedModules: [...CONFIGURABLE_MODULES],
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const subAdmins = useMemo(() => {
    return data.members
      .filter((m) => DELEGATED_ADMIN_ROLES.includes(m.role))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.members]);

  const superAdmins = useMemo(() => {
    return data.members.filter(
      (m) =>
        m.role === 'super_admin' ||
        m.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
    );
  }, [data.members]);

  const pendingAdminInvites = useMemo(() => {
    return data.roleInvites.filter(
      (inv) => inv.status === 'pending' && DELEGATED_ADMIN_ROLES.includes(inv.role)
    );
  }, [data.roleInvites]);

  const restrictedCount = useMemo(() => {
    return subAdmins.filter(
      (m) =>
        Array.isArray(m.allowedModules) &&
        m.allowedModules.length > 0 &&
        m.allowedModules.length < CONFIGURABLE_MODULES.length + 1
    ).length;
  }, [subAdmins]);

  const toggleModuleInList = (list: ModuleKey[], mod: ModuleKey): ModuleKey[] => {
    return list.includes(mod) ? list.filter((item) => item !== mod) : [...list, mod];
  };

  const applyPresetToNewForm = (presetId: string) => {
    const preset = ADMIN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setNewAdminForm((prev) => ({
      ...prev,
      adminScope: language === 'bn' ? preset.scopeBn : preset.scopeEn,
      allowedModules: [...preset.modules],
    }));
  };

  const handleCreateAdminInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setCreating(true);
    try {
      await createRoleInvite({
        name: newAdminForm.name,
        email: newAdminForm.email,
        role: newAdminForm.role,
        linkedStudentIds: [],
        photoUrl: newAdminForm.photoUrl,
        allowedModules: Array.from(new Set<ModuleKey>(['dashboard', ...newAdminForm.allowedModules])),
        adminScope: newAdminForm.adminScope,
      });
      pushToast({
        title:
          language === 'bn'
            ? 'সুপার অ্যাডমিনের অধীনে নতুন অ্যাডমিন আমন্ত্রণ তৈরি হয়েছে'
            : 'Delegated Admin invitation created',
        message:
          language === 'bn'
            ? `${newAdminForm.email.trim().toLowerCase()} লগইন করলেই নির্ধারিত ${newAdminForm.allowedModules.length}টি মডিউলের অ্যাডমিন অ্যাক্সেস পাবে।`
            : `${newAdminForm.email.trim().toLowerCase()} will receive access to ${newAdminForm.allowedModules.length} assigned module(s) upon Google sign-in.`,
        type: 'success',
      });
      setNewAdminForm({
        name: '',
        email: '',
        role: 'admin',
        adminScope: language === 'bn' ? 'একাডেমিক ও ভর্তি প্রশাসন' : 'Academic & Admissions Admin',
        photoUrl: '',
        allowedModules: ['students', 'staff', 'attendance', 'academics', 'exams', 'cards', 'certificates', 'admissions', 'notices', 'reports'],
      });
      setShowCreateForm(false);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'অ্যাডমিন তৈরি করা যায়নি' : 'Could not create admin',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const openEditAdmin = (member: SchoolMember) => {
    setEditingAdmin(member);
    const currentMods =
      Array.isArray(member.allowedModules) && member.allowedModules.length > 0
        ? member.allowedModules.filter((m) => m !== 'dashboard')
        : [...CONFIGURABLE_MODULES];
    setEditDraft({
      role: DELEGATED_ADMIN_ROLES.includes(member.role) ? member.role : 'admin',
      status: member.status,
      adminScope: member.adminScope || '',
      allowedModules: currentMods,
    });
  };

  const handleSaveAdminEdit = async () => {
    if (!editingAdmin || !isSuperAdmin) return;
    setSavingEdit(true);
    try {
      const { syncedDocs } = await updateMemberAccess(editingAdmin, {
        role: editDraft.role,
        status: editDraft.status,
        linkedStudentIds: editingAdmin.linkedStudentIds || [],
        allowedModules: Array.from(new Set<ModuleKey>(['dashboard', ...editDraft.allowedModules])),
        adminScope: editDraft.adminScope,
      });
      pushToast({
        title:
          language === 'bn'
            ? `${editingAdmin.name}-এর অ্যাডমিন অ্যাক্সেস হালনাগাদ হয়েছে`
            : `Updated admin access for ${editingAdmin.name}`,
        message:
          language === 'bn'
            ? `${editDraft.allowedModules.length}টি মডিউল · ${syncedDocs}টি রেকর্ড সিঙ্ক হয়েছে`
            : `${editDraft.allowedModules.length} modules · ${syncedDocs} records synced`,
        type: 'success',
      });
      setEditingAdmin(null);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আপডেট ব্যর্থ হয়েছে' : 'Failed to update admin',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleSuspend = async (member: SchoolMember) => {
    if (!isSuperAdmin) return;
    setBusyUid(member.uid);
    const nextStatus = member.status === 'active' ? 'inactive' : 'active';
    try {
      const { syncedDocs } = await updateMemberAccess(member, {
        role: member.role,
        status: nextStatus,
        linkedStudentIds: member.linkedStudentIds || [],
        allowedModules:
          Array.isArray(member.allowedModules) && member.allowedModules.length > 0
            ? member.allowedModules
            : ['dashboard', ...CONFIGURABLE_MODULES],
        adminScope: member.adminScope || '',
      });
      pushToast({
        title:
          nextStatus === 'active'
            ? language === 'bn'
              ? `${member.name}-এর অ্যাডমিন অ্যাক্সেস পুনরায় চালু হয়েছে`
              : `Reactivated admin access for ${member.name}`
            : language === 'bn'
            ? `${member.name}-এর অ্যাডমিন অ্যাক্সেস স্থগিত করা হয়েছে`
            : `Suspended admin access for ${member.name}`,
        message: `${syncedDocs} ${language === 'bn' ? 'রেকর্ড সিঙ্ক হয়েছে' : 'records synced'}`,
        type: nextStatus === 'active' ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'স্ট্যাটাস পরিবর্তন ব্যর্থ' : 'Status update failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevokeToTeacher = async (member: SchoolMember) => {
    if (!isSuperAdmin) return;
    setBusyUid(member.uid);
    try {
      const { syncedDocs } = await updateMemberAccess(member, {
        role: 'teacher',
        status: 'active',
        linkedStudentIds: [],
        allowedModules: [],
        adminScope: '',
      });
      pushToast({
        title:
          language === 'bn'
            ? `${member.name}-এর অ্যাডমিন ক্ষমতা প্রত্যাহার করে শিক্ষক রোলে নেওয়া হয়েছে`
            : `Revoked admin privileges for ${member.name} (set to Teacher)`,
        message: `${syncedDocs} ${language === 'bn' ? 'রেকর্ড সিঙ্ক হয়েছে' : 'records synced'}`,
        type: 'info',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'প্রত্যাহার ব্যর্থ হয়েছে' : 'Revoke failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyUid(null);
    }
  };

  // Delegated Admin self-view (when an appointed Admin/Principal/Vice Principal opens Settings)
  if (!isSuperAdmin) {
    if (!DELEGATED_ADMIN_ROLES.includes(effectiveRole)) return null;
    const assignedMods =
      Array.isArray(currentMember?.allowedModules) && currentMember.allowedModules.length > 0
        ? currentMember.allowedModules.filter((m) => m !== 'dashboard')
        : CONFIGURABLE_MODULES;

    return (
      <section className="glass-panel rounded-2xl border border-orange-200/80 dark:border-orange-900/45 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'সুপার অ্যাডমিনের অধীনে আপনার নির্ধারিত অ্যাডমিন অ্যাক্সেস'
                  : 'Your Delegated Admin Access (Under Super Admin)'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {ROLE_LABELS[effectiveRole][language]}
                {currentMember?.adminScope ? ` · ${currentMember.adminScope}` : ''}
                {' · '}
                {language === 'bn'
                  ? 'নতুন অ্যাডমিন নিয়োগ বা মডিউল পরিবর্তন শুধুমাত্র সুপার অ্যাডমিন করতে পারবেন।'
                  : 'Creating admins or changing admin module permissions is restricted to Super Admin.'}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 dark:text-orange-300 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            {language === 'bn' ? 'সুপার অ্যাডমিন নিয়ন্ত্রিত' : 'Super Admin Controlled'}
          </span>
        </div>

        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 text-xs">
          <p className="font-semibold text-slate-700 dark:text-slate-300 mb-2">
            {language === 'bn'
              ? `আপনার অনুমোদিত মডিউলসমূহ (${assignedMods.length + 1}টি):`
              : `Your Permitted Modules (${assignedMods.length + 1}):`}
          </p>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            {NAV_LABELS.dashboard[language]} ·{' '}
            {assignedMods.map((m) => NAV_LABELS[m][language]).join(' · ')}
          </p>
        </div>
      </section>
    );
  }

  // Super Admin Control Center
  return (
    <section className="glass-panel rounded-2xl border border-orange-200/80 dark:border-orange-900/45 p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {language === 'bn'
                ? 'সুপার অ্যাডমিনের অধীনে অ্যাডমিন অ্যাক্সেস কন্ট্রোল'
                : 'Delegated Admin Access Under Super Admin'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              {language === 'bn'
                ? 'সুপার অ্যাডমিন হিসেবে আপনি নতুন অ্যাডমিন (প্রশাসক, প্রধান শিক্ষক বা উপাধ্যক্ষ) নিয়োগ করতে, প্রত্যেকের জন্য আলাদা মডিউল পারমিশন নির্ধারণ করতে এবং যেকোনো সময় অ্যাক্সেস স্থগিত বা প্রত্যাহার করতে পারবেন।'
                : 'As Super Admin, appoint sub-admins (Administrator, Principal, Vice Principal), grant exact module-by-module permissions, and suspend or revoke privileges at any time.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="btn-3d-orange inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap self-start lg:self-center cursor-pointer"
        >
          {showCreateForm ? <X className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
          {showCreateForm
            ? language === 'bn'
              ? 'ফর্ম বন্ধ করুন'
              : 'Close Form'
            : language === 'bn'
            ? 'নতুন অ্যাডমিন তৈরি করুন'
            : 'Add New Admin'}
        </button>
      </div>

      {/* Tabular Governance Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3.5 border-y border-orange-200/60 dark:border-slate-800 text-xs">
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সুপার অ্যাডমিন (সর্বোচ্চ)' : 'Super Admin (Root)'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-orange-600 dark:text-orange-400">
            {superAdmins.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সক্রিয় সাব-অ্যাডমিন' : 'Active Sub-Admins'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {subAdmins.filter((a) => a.status === 'active').length}
            <span className="text-xs font-normal text-slate-500 ml-1">/ {subAdmins.length}</span>
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'অপেক্ষমাণ অ্যাডমিন আমন্ত্রণ' : 'Pending Admin Invites'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-amber-600 dark:text-amber-400">
            {pendingAdminInvites.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সীমিত মডিউল অ্যাডমিন' : 'Scoped Module Admins'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {restrictedCount}
          </p>
        </div>
      </div>

      {/* CREATE NEW DELEGATED ADMIN FORM */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAdminInvite}
          className="rounded-xl border border-orange-200/80 dark:border-orange-900/50 bg-orange-50/40 dark:bg-slate-900/60 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              {language === 'bn'
                ? 'সুপার অ্যাডমিনের অধীনে নতুন অ্যাডমিন নিয়োগ ফর্ম'
                : 'Appoint New Admin Under Super Admin'}
            </h3>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'Google লগইন করলেই নির্ধারিত অ্যাক্সেস চালু হবে'
                : 'Activates automatically on Google sign-in'}
            </span>
          </div>

          <UserPhotoUploader
            value={newAdminForm.photoUrl}
            onChange={(nextUrl) => setNewAdminForm((prev) => ({ ...prev, photoUrl: nextUrl }))}
            language={language}
            fallbackSrc={ASSETS.principalAvatar}
            labelBn="অ্যাডমিনের ছবি (ঐচ্ছিক)"
            labelEn="Admin Photo (Optional)"
            disabled={creating}
            compact
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'অ্যাডমিনের পূর্ণ নাম' : 'Admin Full Name'}
              </label>
              <input
                required
                value={newAdminForm.name}
                onChange={(e) => setNewAdminForm({ ...newAdminForm, name: e.target.value })}
                placeholder={language === 'bn' ? 'যেমন: মো. রাশেদ করিম' : 'e.g. Md. Rashed Karim'}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'Google ইমেইল' : 'Google Email'}
              </label>
              <input
                required
                type="email"
                value={newAdminForm.email}
                onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })}
                placeholder="admin@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'অ্যাডমিন স্তর (Role)' : 'Admin Tier'}
              </label>
              <select
                value={newAdminForm.role}
                onChange={(e) => setNewAdminForm({ ...newAdminForm, role: e.target.value as UserRole })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              >
                {DELEGATED_ADMIN_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r][language]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'দায়িত্বের ক্ষেত্র (Scope)' : 'Responsibility Scope'}
              </label>
              <input
                value={newAdminForm.adminScope}
                onChange={(e) => setNewAdminForm({ ...newAdminForm, adminScope: e.target.value })}
                placeholder={language === 'bn' ? 'যেমন: একাডেমিক ও পরীক্ষা' : 'e.g. Academic & Exams'}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* 1-Click Presets */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                {language === 'bn'
                  ? `মডিউল অ্যাক্সেস নির্বাচন করুন (${newAdminForm.allowedModules.length + 1}/${CONFIGURABLE_MODULES.length + 1})`
                  : `Select Permitted Modules (${newAdminForm.allowedModules.length + 1}/${CONFIGURABLE_MODULES.length + 1})`}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {ADMIN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPresetToNewForm(preset.id)}
                    className="rounded-lg border border-orange-300/80 dark:border-orange-800/70 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/50 transition-colors cursor-pointer"
                  >
                    {language === 'bn' ? preset.labelBn : preset.labelEn}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {visibleConfigurableModules.map((mod) => {
                const checked = newAdminForm.allowedModules.includes(mod);
                return (
                  <label
                    key={mod}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                      checked
                        ? 'border-orange-400 dark:border-orange-600 bg-white dark:bg-orange-950/30 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setNewAdminForm((prev) => ({
                          ...prev,
                          allowedModules: toggleModuleInList(prev.allowedModules, mod),
                        }))
                      }
                      className="w-3.5 h-3.5 rounded accent-orange-600"
                    />
                    <span className="truncate">{NAV_LABELS[mod][language]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-orange-200/60 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'ড্যাশবোর্ড সর্বদা যুক্ত থাকবে। সাব-অ্যাডমিন কখনোই সুপার অ্যাডমিনের তথ্য পরিবর্তন করতে পারবে না।'
                : 'Dashboard is always included. Sub-admins can never modify Super Admin accounts or escalate privileges.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="btn-3d-orange rounded-lg px-4 py-2 font-semibold disabled:opacity-60 cursor-pointer"
              >
                {creating
                  ? language === 'bn'
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Creating...'
                  : language === 'bn'
                  ? 'অ্যাডমিন অ্যাক্সেস তৈরি করুন'
                  : 'Create Admin Access'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ACTIVE SUB-ADMINS LIST */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `নিবন্ধিত অ্যাডমিন তালিকা (${subAdmins.length} জন)`
              : `Registered Sub-Admins (${subAdmins.length})`}
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            {language === 'bn'
              ? 'Firestore রুলস দ্বারা সুরক্ষিত'
              : 'Enforced by Firestore Rules'}
          </span>
        </div>

        {subAdmins.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? 'সুপার অ্যাডমিনের অধীনে এখনো কোনো নিবন্ধিত সাব-অ্যাডমিন নেই। উপরের "নতুন অ্যাডমিন তৈরি করুন" বাটনে ক্লিক করে অথবা নিচের ইউজার তালিকা থেকে যেকোনো ইউজারকে অ্যাডমিন নিয়োগ করুন।'
              : 'No registered sub-admins under Super Admin yet. Click "Add New Admin" above or promote an existing user below.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40">
            {subAdmins.map((admin) => {
              const isBusy = busyUid === admin.uid;
              const mods =
                Array.isArray(admin.allowedModules) && admin.allowedModules.length > 0
                  ? admin.allowedModules.filter((m) => m !== 'dashboard')
                  : CONFIGURABLE_MODULES;
              const isFullAccess = mods.length >= CONFIGURABLE_MODULES.length;

              return (
                <div
                  key={admin.uid}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <img
                      src={admin.photoUrl || ASSETS.principalAvatar}
                      alt={admin.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-xl object-cover border border-orange-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-bold text-slate-900 dark:text-white text-sm">
                          {admin.name}
                        </span>
                        <span className="text-orange-700 dark:text-orange-400 font-semibold">
                          {ROLE_LABELS[admin.role][language]}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span
                          className={
                            admin.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-rose-600 dark:text-rose-400 font-semibold'
                          }
                        >
                          {admin.status === 'active'
                            ? language === 'bn'
                              ? 'সক্রিয়'
                              : 'Active'
                            : language === 'bn'
                            ? 'স্থগিত'
                            : 'Suspended'}
                        </span>
                      </div>

                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {admin.email}
                        {admin.adminScope ? (
                          <span className="font-sans text-slate-600 dark:text-slate-300">
                            {' '}· {admin.adminScope}
                          </span>
                        ) : null}
                      </p>

                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {isFullAccess
                            ? language === 'bn'
                              ? 'অ্যাক্সেস: সকল মডিউল'
                              : 'Access: All Modules'
                            : language === 'bn'
                            ? `অনুমোদিত মডিউল (${mods.length + 1}টি): `
                            : `Permitted Modules (${mods.length + 1}): `}
                        </span>
                        {!isFullAccess && mods.map((m) => NAV_LABELS[m][language]).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditAdmin(admin)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/40 px-3 py-1.5 text-xs font-semibold text-orange-800 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50 cursor-pointer disabled:opacity-60"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'পারমিশন এডিট' : 'Edit Access'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleSuspend(admin)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                    >
                      {isBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : admin.status === 'active' ? (
                        <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {admin.status === 'active'
                        ? language === 'bn'
                          ? 'স্থগিত'
                          : 'Suspend'
                        : language === 'bn'
                        ? 'চালু করুন'
                        : 'Activate'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRevokeToTeacher(admin)}
                      title={
                        language === 'bn'
                          ? 'অ্যাডমিন ক্ষমতা বাতিল করে শিক্ষক রোলে নামান'
                          : 'Revoke admin role and move to Teacher'
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-60"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'বাতিল' : 'Revoke'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PENDING ADMIN INVITATIONS */}
      {pendingAdminInvites.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? `অপেক্ষমাণ অ্যাডমিন আমন্ত্রণ (${pendingAdminInvites.length} জন)`
              : `Pending Admin Invitations (${pendingAdminInvites.length})`}
          </h3>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/35 dark:bg-slate-950/40">
            {pendingAdminInvites.map((inv) => {
              const modCount = Array.isArray(inv.allowedModules) && inv.allowedModules.length > 0
                ? inv.allowedModules.length
                : CONFIGURABLE_MODULES.length + 1;
              return (
                <div
                  key={inv.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={inv.photoUrl || ASSETS.principalAvatar}
                      alt={inv.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-amber-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {inv.name}
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-mono font-normal text-slate-600 dark:text-slate-300">
                          {inv.email}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-semibold text-orange-700 dark:text-orange-400">
                          {ROLE_LABELS[inv.role][language]}
                        </span>
                        {inv.adminScope ? ` · ${inv.adminScope}` : ''}
                        {' · '}
                        {language === 'bn' ? `${modCount}টি মডিউল অনুমোদিত` : `${modCount} modules granted`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void deleteRoleInvite(inv.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 self-start sm:self-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'আমন্ত্রণ বাতিল' : 'Cancel Invite'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* EDIT DELEGATED ADMIN MODAL */}
      {editingAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 space-y-4 my-8">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={editingAdmin.photoUrl || ASSETS.principalAvatar}
                  alt={editingAdmin.name}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {language === 'bn' ? 'অ্যাডমিন পারমিশন সম্পাদনা' : 'Edit Delegated Admin Permissions'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                    {editingAdmin.name} · {editingAdmin.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdmin(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'অ্যাডমিন স্তর' : 'Admin Tier'}
                </label>
                <select
                  value={editDraft.role}
                  onChange={(e) => setEditDraft({ ...editDraft, role: e.target.value as UserRole })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {DELEGATED_ADMIN_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r][language]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'অবস্থা' : 'Status'}
                </label>
                <select
                  value={editDraft.status}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="active">{language === 'bn' ? 'সক্রিয় (Active)' : 'Active'}</option>
                  <option value="inactive">{language === 'bn' ? 'স্থগিত (Suspended)' : 'Suspended'}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'দায়িত্বের ক্ষেত্র' : 'Scope Label'}
                </label>
                <input
                  value={editDraft.adminScope}
                  onChange={(e) => setEditDraft({ ...editDraft, adminScope: e.target.value })}
                  placeholder={language === 'bn' ? 'যেমন: একাডেমিক' : 'e.g. Academic'}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn'
                    ? `অনুমোদিত মডিউলসমূহ (${editDraft.allowedModules.length + 1}/${CONFIGURABLE_MODULES.length + 1})`
                    : `Permitted Modules (${editDraft.allowedModules.length + 1}/${CONFIGURABLE_MODULES.length + 1})`}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ADMIN_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setEditDraft((prev) => ({
                          ...prev,
                          adminScope: language === 'bn' ? preset.scopeBn : preset.scopeEn,
                          allowedModules: [...preset.modules],
                        }))
                      }
                      className="rounded-md border border-orange-300/80 dark:border-orange-800/70 px-2 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/50 cursor-pointer"
                    >
                      {language === 'bn' ? preset.labelBn : preset.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {visibleConfigurableModules.map((mod) => {
                  const checked = editDraft.allowedModules.includes(mod);
                  return (
                    <label
                      key={mod}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                        checked
                          ? 'border-orange-400 dark:border-orange-600 bg-orange-50/50 dark:bg-orange-950/30 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditDraft((prev) => ({
                            ...prev,
                            allowedModules: toggleModuleInList(prev.allowedModules, mod),
                          }))
                        }
                        className="w-3.5 h-3.5 rounded accent-orange-600"
                      />
                      <span className="truncate">{NAV_LABELS[mod][language]}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingAdmin(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveAdminEdit()}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {savingEdit ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                {savingEdit
                  ? language === 'bn'
                    ? 'সিঙ্ক হচ্ছে...'
                    : 'Syncing...'
                  : language === 'bn'
                  ? 'সংরক্ষণ ও সিঙ্ক করুন'
                  : 'Save & Sync Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
