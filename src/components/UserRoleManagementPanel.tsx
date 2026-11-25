import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Link2,
  MailPlus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { UserPhotoUploader } from './UserPhotoUploader';
import { useSchool } from '../context/SchoolContext';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';
import { ASSETS } from '../lib/seedData';
import { CLASS_BN, ROLE_LABELS } from '../lib/utils';
import { SchoolMember, UserRole } from '../types';

const ALL_ROLES: UserRole[] = [
  'super_admin',
  'principal',
  'vice_principal',
  'admin',
  'teacher',
  'accountant',
  'hr_manager',
  'librarian',
  'transport_manager',
  'student',
  'parent',
];

const ADMIN_TIER_ROLES: UserRole[] = ['super_admin', 'principal', 'vice_principal', 'admin'];

interface MemberDraft {
  role: UserRole;
  status: 'active' | 'inactive';
  linkedStudentIds: string[];
}

export const UserRoleManagementPanel: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const {
    data,
    language,
    firebaseUser,
    isSuperAdmin,
    updateMemberAccess,
    updateMemberPhoto,
    createRoleInvite,
    deleteRoleInvite,
    pushToast,
  } = useSchool();

  const assignableRoles = useMemo(
    () => (isSuperAdmin ? ALL_ROLES : ALL_ROLES.filter((r) => !ADMIN_TIER_ROLES.includes(r))),
    [isSuperAdmin]
  );

  const [activeTab, setActiveTab] = useState<'members' | 'invites'>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  // Draft overrides keyed by member.uid
  const [drafts, setDrafts] = useState<Record<string, MemberDraft>>({});
  const [savingUid, setSavingUid] = useState<string | null>(null);

  // Member photo editor modal
  const [photoModalMember, setPhotoModalMember] = useState<SchoolMember | null>(null);
  const [memberPhotoDraft, setMemberPhotoDraft] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Student linking modal state
  const [linkingTarget, setLinkingTarget] = useState<
    | { mode: 'member'; member: SchoolMember }
    | { mode: 'invite' }
    | null
  >(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('all');

  // Pre-assign email invite form
  const [inviteForm, setInviteForm] = useState<{
    name: string;
    email: string;
    role: UserRole;
    linkedStudentIds: string[];
    photoUrl: string;
  }>({
    name: '',
    email: '',
    role: 'teacher',
    linkedStudentIds: [],
    photoUrl: '',
  });
  const [creatingInvite, setCreatingInvite] = useState(false);

  const studentById = useMemo(() => {
    const map = new Map(data.students.map((s) => [s.id, s]));
    return map;
  }, [data.students]);

  const classOptions = useMemo(() => {
    const set = new Set(data.students.map((s) => s.className));
    return Array.from(set).sort();
  }, [data.students]);

  const getDraft = (m: SchoolMember): MemberDraft => {
    return (
      drafts[m.uid] || {
        role: m.role,
        status: m.status,
        linkedStudentIds: Array.isArray(m.linkedStudentIds) ? m.linkedStudentIds : [],
      }
    );
  };

  const setMemberDraft = (m: SchoolMember, patch: Partial<MemberDraft>) => {
    setDrafts((prev) => {
      const current = prev[m.uid] || {
        role: m.role,
        status: m.status,
        linkedStudentIds: Array.isArray(m.linkedStudentIds) ? m.linkedStudentIds : [],
      };
      return {
        ...prev,
        [m.uid]: { ...current, ...patch },
      };
    });
  };

  const hasUnsavedChanges = (m: SchoolMember): boolean => {
    const d = drafts[m.uid];
    if (!d) return false;
    const origLinked = Array.isArray(m.linkedStudentIds) ? [...m.linkedStudentIds].sort().join(',') : '';
    const nextLinked = [...d.linkedStudentIds].sort().join(',');
    return d.role !== m.role || d.status !== m.status || origLinked !== nextLinked;
  };

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...data.members]
      .filter((m) => {
        if (roleFilter !== 'all' && m.role !== roleFilter) return false;
        if (!q) return true;
        return (
          m.name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          ROLE_LABELS[m.role].en.toLowerCase().includes(q) ||
          ROLE_LABELS[m.role].bn.includes(q)
        );
      })
      .sort((a, b) => {
        const aIsBoot = a.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() ? 0 : 1;
        const bIsBoot = b.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() ? 0 : 1;
        if (aIsBoot !== bIsBoot) return aIsBoot - bIsBoot;
        return a.name.localeCompare(b.name);
      });
  }, [data.members, searchQuery, roleFilter]);

  const stats = useMemo(() => {
    const staffRoles: UserRole[] = [
      'super_admin',
      'principal',
      'vice_principal',
      'admin',
      'teacher',
      'accountant',
      'hr_manager',
      'librarian',
      'transport_manager',
    ];
    const activeStaff = data.members.filter(
      (m) => m.status === 'active' && staffRoles.includes(m.role)
    ).length;
    const linkedFamilies = data.members.filter(
      (m) =>
        (m.role === 'parent' || m.role === 'student') &&
        Array.isArray(m.linkedStudentIds) &&
        m.linkedStudentIds.length > 0
    ).length;
    const pendingInvites = data.roleInvites.filter((i) => i.status === 'pending').length;
    return {
      totalMembers: data.members.length,
      activeStaff,
      linkedFamilies,
      pendingInvites,
    };
  }, [data.members, data.roleInvites]);

  const handleSaveMember = async (member: SchoolMember) => {
    if (!canEdit) return;
    const draft = getDraft(member);
    setSavingUid(member.uid);
    try {
      const { syncedDocs } = await updateMemberAccess(member, draft);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[member.uid];
        return next;
      });
      pushToast({
        title:
          language === 'bn'
            ? `${member.name}-এর রোল ও অ্যাক্সেস সংরক্ষিত হয়েছে`
            : `Updated role & access for ${member.name}`,
        message:
          language === 'bn'
            ? `${ROLE_LABELS[draft.role].bn} · ${syncedDocs}টি রেকর্ড সিঙ্ক হয়েছে`
            : `${ROLE_LABELS[draft.role].en} · ${syncedDocs} records synced`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'অ্যাক্সেস হালনাগাদ ব্যর্থ হয়েছে' : 'Failed to update access',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingUid(null);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setCreatingInvite(true);
    try {
      await createRoleInvite(inviteForm);
      pushToast({
        title:
          language === 'bn'
            ? 'ইমেইল রোল আমন্ত্রণ সংরক্ষিত হয়েছে'
            : 'Pre-assigned role invitation saved',
        message:
          language === 'bn'
            ? `${inviteForm.email.trim().toLowerCase()} লগইন করলে স্বয়ংক্রিয়ভাবে ${ROLE_LABELS[inviteForm.role].bn} রোল পাবে।`
            : `${inviteForm.email.trim().toLowerCase()} will automatically receive the ${ROLE_LABELS[inviteForm.role].en} role on Google sign-in.`,
        type: 'success',
      });
      setInviteForm({ name: '', email: '', role: 'teacher', linkedStudentIds: [], photoUrl: '' });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আমন্ত্রণ তৈরি করা যায়নি' : 'Could not create invite',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleSaveMemberPhoto = async () => {
    if (!photoModalMember || !canEdit) return;
    setSavingPhoto(true);
    try {
      await updateMemberPhoto(photoModalMember, memberPhotoDraft);
      pushToast({
        title:
          language === 'bn'
            ? `${photoModalMember.name}-এর ছবি হালনাগাদ হয়েছে`
            : `Updated photo for ${photoModalMember.name}`,
        type: 'success',
      });
      setPhotoModalMember(null);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ছবি সংরক্ষণ ব্যর্থ হয়েছে' : 'Failed to save photo',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleDeleteInvite = async (inviteId: string) => {
    if (!canEdit) return;
    try {
      await deleteRoleInvite(inviteId);
      pushToast({
        title: language === 'bn' ? 'আমন্ত্রণ বাতিল করা হয়েছে' : 'Invitation removed',
        type: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const modalSelectedIds: string[] = useMemo(() => {
    if (!linkingTarget) return [];
    if (linkingTarget.mode === 'invite') return inviteForm.linkedStudentIds;
    return getDraft(linkingTarget.member).linkedStudentIds;
  }, [linkingTarget, inviteForm.linkedStudentIds, drafts]);

  const toggleStudentLink = (studentId: string) => {
    if (!linkingTarget) return;
    const exists = modalSelectedIds.includes(studentId);
    const nextIds = exists
      ? modalSelectedIds.filter((id) => id !== studentId)
      : [...modalSelectedIds, studentId].slice(0, 20);

    if (linkingTarget.mode === 'invite') {
      setInviteForm((prev) => ({ ...prev, linkedStudentIds: nextIds }));
    } else {
      setMemberDraft(linkingTarget.member, { linkedStudentIds: nextIds });
    }
  };

  const filteredModalStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return data.students.filter((s) => {
      if (studentClassFilter !== 'all' && s.className !== studentClassFilter) return false;
      if (!q) return true;
      return (
        s.nameBn.toLowerCase().includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        String(s.roll).includes(q)
      );
    });
  }, [data.students, studentSearch, studentClassFilter]);

  return (
    <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
      {/* Header + Segmented View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {language === 'bn'
              ? 'ইউজার, রোল ও শিক্ষার্থী লিঙ্ক ম্যানেজমেন্ট'
              : 'User, Role & Student Access Management'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'Google লগইন করা যেকোনো ইউজারের রোল পরিবর্তন, সক্রিয়/নিষ্ক্রিয় করা এবং অভিভাবক বা শিক্ষার্থীকে নির্দিষ্ট স্টুডেন্টের সাথে লিঙ্ক করুন।'
              : 'Assign roles to signed-in Google accounts, pre-assign roles by email before sign-in, and link parents or students to specific student profiles.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'members'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {language === 'bn'
              ? `নিবন্ধিত ইউজার (${stats.totalMembers})`
              : `Registered Users (${stats.totalMembers})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('invites')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'invites'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {language === 'bn'
              ? `ইমেইল আমন্ত্রণ (${stats.pendingInvites})`
              : `Email Pre-Assign (${stats.pendingInvites})`}
          </button>
        </div>
      </div>

      {/* Quiet Tabular Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-200/70 dark:border-slate-800/80 text-xs">
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'মোট নিবন্ধিত অ্যাকাউন্ট' : 'Registered Accounts'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
            {stats.totalMembers}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সক্রিয় অ্যাডমিন ও স্টাফ' : 'Active Staff & Admins'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-blue-700 dark:text-blue-400">
            {stats.activeStaff}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'লিঙ্ককৃত অভিভাবক/শিক্ষার্থী' : 'Linked Parents / Students'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {stats.linkedFamilies}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'অপেক্ষমাণ ইমেইল আমন্ত্রণ' : 'Pending Email Invites'}
          </p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-amber-700 dark:text-amber-400">
            {stats.pendingInvites}
          </p>
        </div>
      </div>

      {/* TAB 1: REGISTERED MEMBERS */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'নাম বা Google ইমেইল দিয়ে খুঁজুন...'
                    : 'Search by name or Google email...'
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="all">{language === 'bn' ? 'সব রোল' : 'All Roles'}</option>
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r][language]}
                </option>
              ))}
            </select>
          </div>

          {filteredMembers.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <Users className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p>
                {language === 'bn'
                  ? 'কোনো নিবন্ধিত ইউজার পাওয়া যায়নি। নতুন কেউ Google দিয়ে লগইন করলে এখানে স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                  : 'No matching users found. New users appear here automatically after signing in with Google.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">
                      {language === 'bn' ? 'ইউজার ও ইমেইল' : 'User & Google Email'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {language === 'bn' ? 'নির্ধারিত রোল' : 'Assigned Role'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {language === 'bn' ? 'স্ট্যাটাস' : 'Status'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {language === 'bn' ? 'লিঙ্ককৃত শিক্ষার্থী' : 'Linked Students'}
                    </th>
                    <th className="py-2.5 pl-3 text-right font-semibold">
                      {language === 'bn' ? 'অ্যাক্সেস সিঙ্ক' : 'Access Action'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredMembers.map((member) => {
                    const draft = getDraft(member);
                    const isBootstrapRow =
                      member.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                    const isAdminTierRow = ADMIN_TIER_ROLES.includes(member.role);
                    const isLockedRow = isBootstrapRow || (!isSuperAdmin && isAdminTierRow);
                    const isCurrentUser = firebaseUser?.uid === member.uid;
                    const dirty = hasUnsavedChanges(member);
                    const isFamilyRole = draft.role === 'parent' || draft.role === 'student';
                    const isSaving = savingUid === member.uid;

                    return (
                      <tr
                        key={member.uid}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                      >
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            <div className="relative shrink-0">
                              <img
                                src={
                                  member.photoUrl ||
                                  (member.role === 'student'
                                    ? ASSETS.studentAvatar
                                    : member.role === 'principal' || member.role === 'super_admin'
                                    ? ASSETS.principalAvatar
                                    : ASSETS.teacherAvatar)
                                }
                                alt={member.name}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                              />
                              {canEdit && !isLockedRow && (
                                <button
                                  type="button"
                                  title={language === 'bn' ? 'ছবি পরিবর্তন করুন' : 'Update photo'}
                                  onClick={() => {
                                    setPhotoModalMember(member);
                                    setMemberPhotoDraft(member.photoUrl || '');
                                  }}
                                  className="absolute -bottom-1 -right-1 w-5 h-5 rounded-md bg-orange-600 hover:bg-orange-500 text-white flex items-center justify-center shadow-sm cursor-pointer"
                                >
                                  <Camera className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {member.name}
                                {isCurrentUser && (
                                  <span className="ml-1.5 text-[11px] font-normal text-blue-700 dark:text-blue-400">
                                    · {language === 'bn' ? 'আপনি' : 'You'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                {member.email}
                                {isBootstrapRow && (
                                  <span className="ml-1.5 font-sans text-slate-500">
                                    · {language === 'bn' ? 'মূল অ্যাডমিন' : 'Root Admin'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <select
                            disabled={!canEdit || isLockedRow || isSaving}
                            value={draft.role}
                            onChange={(e) =>
                              setMemberDraft(member, { role: e.target.value as UserRole })
                            }
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-60"
                          >
                            {(isLockedRow ? ALL_ROLES : assignableRoles).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r][language]}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-3">
                          <select
                            disabled={!canEdit || isLockedRow || isSaving}
                            value={draft.status}
                            onChange={(e) =>
                              setMemberDraft(member, {
                                status: e.target.value as 'active' | 'inactive',
                              })
                            }
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-60 ${
                              draft.status === 'active'
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                                : 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            <option value="active">
                              {language === 'bn' ? 'সক্রিয় (Active)' : 'Active'}
                            </option>
                            <option value="inactive">
                              {language === 'bn' ? 'নিষ্ক্রিয় (Inactive)' : 'Inactive'}
                            </option>
                          </select>
                        </td>

                        <td className="py-3 px-3">
                          {isFamilyRole ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-slate-600 dark:text-slate-300">
                                {draft.linkedStudentIds.length === 0
                                  ? language === 'bn'
                                    ? 'কোনো শিক্ষার্থী লিঙ্ক নেই'
                                    : 'No students linked'
                                  : draft.linkedStudentIds
                                      .map((sid) => {
                                        const st = studentById.get(sid);
                                        return st
                                          ? language === 'bn'
                                            ? st.nameBn
                                            : st.nameEn
                                          : sid;
                                      })
                                      .join(', ')}
                              </span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStudentSearch('');
                                    setStudentClassFilter('all');
                                    setLinkingTarget({ mode: 'member', member });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap cursor-pointer"
                                >
                                  <Link2 className="w-3 h-3" />
                                  {language === 'bn' ? 'শিক্ষার্থী লিঙ্ক' : 'Link Students'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {language === 'bn'
                                ? 'প্রতিষ্ঠান-ভিত্তিক স্টাফ অ্যাক্সেস'
                                : 'Role-scoped school access'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 pl-3 text-right">
                          {isLockedRow ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <ShieldCheck className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                              {isBootstrapRow
                                ? language === 'bn'
                                  ? 'সুরক্ষিত'
                                  : 'Protected'
                                : language === 'bn'
                                ? 'সুপার অ্যাডমিন নিয়ন্ত্রিত'
                                : 'Super Admin Only'}
                            </span>
                          ) : canEdit ? (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleSaveMember(member)}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                                dirty
                                  ? 'bg-blue-700 hover:bg-blue-800 text-white'
                                  : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {isSaving ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : dirty ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                              {isSaving
                                ? language === 'bn'
                                  ? 'সিঙ্ক হচ্ছে...'
                                  : 'Syncing...'
                                : dirty
                                ? language === 'bn'
                                  ? 'সংরক্ষণ ও সিঙ্ক'
                                  : 'Save & Sync'
                                : language === 'bn'
                                ? 'অ্যাক্সেস সিঙ্ক'
                                : 'Sync Access'}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PRE-ASSIGN ROLE BY GOOGLE EMAIL */}
      {activeTab === 'invites' && (
        <div className="space-y-5">
          {canEdit && (
            <form
              onSubmit={handleCreateInvite}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MailPlus className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    {language === 'bn'
                      ? 'লগইনের আগেই Google ইমেইলে রোল নির্ধারণ করুন'
                      : 'Pre-Assign a Role by Google Email'}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {language === 'bn'
                      ? 'উপাধ্যক্ষ, শিক্ষক, হিসাবরক্ষক, শিক্ষার্থী বা অভিভাবকের Google ইমেইল এখানে যোগ করুন — তারা লগইন করলেই স্বয়ংক্রিয়ভাবে নির্ধারিত রোল পাবেন। লগইন করার পর "নিবন্ধিত ইউজার" ট্যাব থেকে এক ক্লিকে "অ্যাক্সেস সিঙ্ক" চাপলেই স্কুলের সব পূর্ববর্তী ডাটা তাদের ড্যাশবোর্ডে যুক্ত হবে।'
                      : 'Add a Google email for a Vice Principal, Teacher, Accountant, Student, or Parent. When they sign in with Google, their role is assigned automatically; click "Sync Access" in Registered Users afterward to share historical school records.'}
                  </p>
                </div>
              </div>

              <UserPhotoUploader
                value={inviteForm.photoUrl}
                onChange={(nextUrl) => setInviteForm((prev) => ({ ...prev, photoUrl: nextUrl }))}
                language={language}
                fallbackSrc={
                  inviteForm.role === 'student'
                    ? ASSETS.studentAvatar
                    : inviteForm.role === 'principal' || inviteForm.role === 'super_admin'
                    ? ASSETS.principalAvatar
                    : ASSETS.teacherAvatar
                }
                labelBn="নতুন ইউজারের ছবি (ঐচ্ছিক)"
                labelEn="New User Photo (Optional)"
                disabled={creatingInvite}
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    {language === 'bn' ? 'পূর্ণ নাম' : 'Full Name'}
                  </label>
                  <input
                    required
                    value={inviteForm.name}
                    onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                    placeholder={language === 'bn' ? 'যেমন: ড. শামীমা নাসরিন' : 'e.g. Dr. Shamima Nasrin'}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    {language === 'bn' ? 'Google ইমেইল' : 'Google Email'}
                  </label>
                  <input
                    required
                    type="email"
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                    placeholder="user@gmail.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    {language === 'bn' ? 'নির্ধারিত রোল' : 'Assigned Role'}
                  </label>
                  <select
                    value={inviteForm.role}
                    onChange={(e) =>
                      setInviteForm({ ...inviteForm, role: e.target.value as UserRole })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r][language]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  {(inviteForm.role === 'parent' || inviteForm.role === 'student') && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentSearch('');
                        setStudentClassFilter('all');
                        setLinkingTarget({ mode: 'invite' });
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap cursor-pointer"
                    >
                      {language === 'bn'
                        ? `শিক্ষার্থী (${inviteForm.linkedStudentIds.length})`
                        : `Students (${inviteForm.linkedStudentIds.length})`}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={creatingInvite}
                    className="flex-1 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white px-4 py-2 font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {creatingInvite
                      ? language === 'bn'
                        ? 'সংরক্ষণ হচ্ছে...'
                        : 'Saving...'
                      : language === 'bn'
                      ? 'আমন্ত্রণ সংরক্ষণ'
                      : 'Save Invite'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {data.roleInvites.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'এখনো কোনো ইমেইল আমন্ত্রণ তৈরি করা হয়নি।'
                : 'No pre-assigned role invitations yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {data.roleInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={
                        invite.photoUrl ||
                        (invite.role === 'student'
                          ? ASSETS.studentAvatar
                          : invite.role === 'principal' || invite.role === 'super_admin'
                          ? ASSETS.principalAvatar
                          : ASSETS.teacherAvatar)
                      }
                      alt={invite.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {invite.name}
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-mono font-normal text-slate-600 dark:text-slate-300">
                          {invite.email}
                        </span>
                      </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{ROLE_LABELS[invite.role][language]}</span>
                      <span className="mx-1.5">·</span>
                      <span
                        className={
                          invite.status === 'claimed'
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-amber-700 dark:text-amber-400 font-semibold'
                        }
                      >
                        {invite.status === 'claimed'
                          ? language === 'bn'
                            ? 'গৃহীত (লগইন সম্পন্ন)'
                            : 'Claimed (Signed In)'
                          : language === 'bn'
                          ? 'অপেক্ষমাণ (লগইনের অপেক্ষায়)'
                          : 'Pending Sign-In'}
                      </span>
                      {Array.isArray(invite.linkedStudentIds) &&
                        invite.linkedStudentIds.length > 0 && (
                          <>
                            <span className="mx-1.5">·</span>
                            <span>
                              {language === 'bn'
                                ? `${invite.linkedStudentIds.length} জন শিক্ষার্থী লিঙ্ককৃত`
                                : `${invite.linkedStudentIds.length} student(s) linked`}
                            </span>
                          </>
                        )}
                    </div>
                    </div>
                  </div>

                  {canEdit && (isSuperAdmin || !ADMIN_TIER_ROLES.includes(invite.role)) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteInvite(invite.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 self-start sm:self-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'মুছুন' : 'Remove'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STUDENT LINKING MODAL */}
      {linkingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'শিক্ষার্থী লিঙ্ক নির্বাচন করুন' : 'Select Linked Students'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {linkingTarget.mode === 'member'
                    ? `${linkingTarget.member.name} (${linkingTarget.member.email})`
                    : inviteForm.email || (language === 'bn' ? 'নতুন আমন্ত্রণ' : 'New Invite')}
                  {' · '}
                  {language === 'bn'
                    ? `${modalSelectedIds.length} জন নির্বাচিত`
                    : `${modalSelectedIds.length} selected`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkingTarget(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2 text-xs">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder={
                    language === 'bn' ? 'শিক্ষার্থীর নাম, রোল বা কোড...' : 'Name, roll, or code...'
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={studentClassFilter}
                onChange={(e) => setStudentClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
              >
                <option value="all">{language === 'bn' ? 'সব শ্রেণি' : 'All Classes'}</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {language === 'bn' ? CLASS_BN[cls] || cls : cls}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-5">
              {filteredModalStudents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  {language === 'bn' ? 'কোনো শিক্ষার্থী পাওয়া যায়নি' : 'No students found'}
                </p>
              ) : (
                filteredModalStudents.map((st) => {
                  const checked = modalSelectedIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudentLink(st.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {language === 'bn' ? st.nameBn : st.nameEn}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className}{' '}
                            · {language === 'bn' ? `শাখা ${st.section}` : `Sec ${st.section}`} ·{' '}
                            {language === 'bn' ? `রোল ${st.roll}` : `Roll ${st.roll}`} ·{' '}
                            <span className="font-mono">{st.studentCode}</span>
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">{st.guardianName}</span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {linkingTarget.mode === 'member'
                  ? language === 'bn'
                    ? 'নির্বাচন শেষে মূল তালিকায় "সংরক্ষণ ও সিঙ্ক" চাপুন।'
                    : 'Click "Save & Sync" in the table to apply.'
                  : language === 'bn'
                  ? 'আমন্ত্রণ সংরক্ষণ করলে এই শিক্ষার্থী লিঙ্ক যুক্ত থাকবে।'
                  : 'Links will be saved with the invitation.'}
              </span>
              <button
                type="button"
                onClick={() => setLinkingTarget(null)}
                className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 font-semibold cursor-pointer"
              >
                {language === 'bn' ? 'সম্পন্ন' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MEMBER PHOTO UPDATE MODAL */}
      {photoModalMember && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'ইউজারের ছবি পরিবর্তন' : 'Update User Photo'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {photoModalMember.name} · <span className="font-mono">{photoModalMember.email}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalMember(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <UserPhotoUploader
              value={memberPhotoDraft}
              onChange={setMemberPhotoDraft}
              language={language}
              fallbackSrc={
                photoModalMember.role === 'student'
                  ? ASSETS.studentAvatar
                  : photoModalMember.role === 'principal' || photoModalMember.role === 'super_admin'
                  ? ASSETS.principalAvatar
                  : ASSETS.teacherAvatar
              }
              labelBn="প্রোফাইল ছবি নির্বাচন করুন"
              labelEn="Choose Profile Photo"
              disabled={savingPhoto}
            />

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPhotoModalMember(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={savingPhoto}
                onClick={() => void handleSaveMemberPhoto()}
                className="btn-3d-orange rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {savingPhoto
                  ? language === 'bn'
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Saving...'
                  : language === 'bn'
                  ? 'ছবি সংরক্ষণ'
                  : 'Save Photo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
