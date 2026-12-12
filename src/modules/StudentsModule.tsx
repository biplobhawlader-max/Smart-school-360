import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowUpCircle,
  Download,
  Edit3,
  IdCard,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ASSETS } from '../lib/seedData';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  getTodayISO,
  SECTIONS_LIST,
} from '../lib/utils';
import { InstitutionLogo } from '../components/InstitutionLogo';
import { UserPhotoUploader } from '../components/UserPhotoUploader';
import { Student } from '../types';

const emptyStudentForm = {
  studentCode: '',
  nameBn: '',
  nameEn: '',
  className: 'Class 9',
  section: 'A',
  group: 'Science' as Student['group'],
  roll: 1,
  gender: 'Male' as NonNullable<Student['gender']>,
  dob: '2011-01-15',
  bloodGroup: 'B+',
  guardianName: '',
  guardianPhone: '',
  guardianRelation: 'Father',
  address: '',
  previousSchool: '',
  photoUrl: '',
  status: 'Active' as Student['status'],
  admissionDate: getTodayISO(),
  biometricPin: '',
};

export const StudentsModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, deleteRecord, logAudit, pushToast, effectiveRole } = useSchool();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyStudentForm);
  const [saving, setSaving] = useState(false);
  const [idCardStudent, setIdCardStudent] = useState<Student | null>(null);

  const canMutate = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  const filtered = useMemo(() => {
    return data.students.filter((s) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        s.nameBn.toLowerCase().includes(q) ||
        s.nameEn.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q) ||
        String(s.roll).includes(q);
      const matchClass = classFilter === 'All' || s.className === classFilter;
      const matchStatus = statusFilter === 'All' || s.status === statusFilter;
      return matchQ && matchClass && matchStatus;
    });
  }, [data.students, search, classFilter, statusFilter]);

  const openCreateModal = () => {
    const nextNum = String(data.students.length + 1).padStart(3, '0');
    setEditingId(null);
    setForm({
      ...emptyStudentForm,
      studentCode: `SS360-2026-${nextNum}`,
      roll: data.students.length + 1,
      admissionDate: getTodayISO(),
    });
    setModalOpen(true);
  };

  const openEditModal = (st: Student) => {
    setEditingId(st.id);
    setForm({
      studentCode: st.studentCode,
      nameBn: st.nameBn,
      nameEn: st.nameEn,
      className: st.className,
      section: st.section,
      group: st.group,
      roll: st.roll,
      gender: st.gender || 'Male',
      dob: st.dob || '2011-01-15',
      bloodGroup: st.bloodGroup || 'O+',
      guardianName: st.guardianName,
      guardianPhone: st.guardianPhone,
      guardianRelation: st.guardianRelation || 'Father',
      address: st.address || '',
      previousSchool: st.previousSchool || '',
      photoUrl: st.photoUrl || '',
      status: st.status,
      admissionDate: st.admissionDate || getTodayISO(),
      biometricPin: st.biometricPin || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameBn.trim() || !form.nameEn.trim() || !form.guardianName.trim()) return;

    // Duplicate student code check on create
    if (!editingId && data.students.some((s) => s.studentCode.toLowerCase() === form.studentCode.trim().toLowerCase())) {
      pushToast({
        title: language === 'bn' ? 'ডুপ্লিকেট শিক্ষার্থী আইডি!' : 'Duplicate Student ID',
        message: language === 'bn' ? 'এই আইডি ইতিমধ্যে নিবন্ধিত আছে।' : 'This student code already exists.',
        type: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        studentCode: form.studentCode.trim().slice(0, 40),
        nameBn: form.nameBn.trim().slice(0, 120),
        nameEn: form.nameEn.trim().slice(0, 120),
        className: form.className.slice(0, 50),
        section: form.section.slice(0, 30),
        group: form.group,
        roll: Math.max(1, Math.round(Number(form.roll) || 1)),
        gender: form.gender,
        dob: form.dob.slice(0, 30),
        bloodGroup: form.bloodGroup.slice(0, 10),
        guardianName: form.guardianName.trim().slice(0, 120),
        guardianPhone: form.guardianPhone.trim().slice(0, 30),
        guardianRelation: form.guardianRelation.slice(0, 40),
        address: form.address.trim().slice(0, 250),
        previousSchool: form.previousSchool.trim().slice(0, 150),
        photoUrl: form.photoUrl.trim().slice(0, 65000),
        status: form.status,
        admissionDate: form.admissionDate.slice(0, 30),
        biometricPin: form.biometricPin.trim().slice(0, 40),
      };

      if (editingId) {
        await updateRecord('students', editingId, payload);
        await logAudit('UPDATE_STUDENT', 'Students', `Updated student ${payload.studentCode} (${payload.nameEn})`);
        pushToast({
          title: language === 'bn' ? 'শিক্ষার্থীর তথ্য হালনাগাদ হয়েছে' : 'Student profile updated',
          type: 'success',
        });
      } else {
        await createRecord('students', payload);
        await logAudit('ADMIT_STUDENT', 'Students', `Admitted student ${payload.studentCode} (${payload.nameEn})`);
        pushToast({
          title: language === 'bn' ? 'নতুন শিক্ষার্থী ভর্তি সম্পন্ন হয়েছে' : 'New student admitted',
          type: 'success',
        });
      }
      setModalOpen(false);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ ব্যর্থ হয়েছে' : 'Failed to save student',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePromote = async (st: Student) => {
    const idx = CLASSES_LIST.indexOf(st.className);
    const nextClass = idx >= 0 && idx < CLASSES_LIST.length - 1 ? CLASSES_LIST[idx + 1] : null;
    try {
      if (nextClass) {
        await updateRecord('students', st.id, { className: nextClass });
        await logAudit('PROMOTE_STUDENT', 'Students', `Promoted ${st.studentCode} from ${st.className} to ${nextClass}`);
        pushToast({
          title: language === 'bn' ? `${st.nameBn} পরবর্তী শ্রেণিতে উত্তীর্ণ হয়েছে` : `${st.nameEn} promoted to ${nextClass}`,
          type: 'success',
        });
      } else {
        await updateRecord('students', st.id, { status: 'Graduated' });
        await logAudit('GRADUATE_STUDENT', 'Students', `Marked ${st.studentCode} as Graduated`);
        pushToast({
          title: language === 'bn' ? `${st.nameBn} স্নাতক/উত্তীর্ণ হিসেবে চিহ্নিত হয়েছে` : `${st.nameEn} marked Graduated`,
          type: 'success',
        });
      }
    } catch (err) {
      pushToast({ title: 'Promotion error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleDelete = async (st: Student) => {
    try {
      await deleteRecord('students', st.id);
      await logAudit('DELETE_STUDENT', 'Students', `Removed student ${st.studentCode}`);
      pushToast({
        title: language === 'bn' ? 'শিক্ষার্থীর রেকর্ড মুছে ফেলা হয়েছে' : 'Student record deleted',
        type: 'info',
      });
    } catch (err) {
      pushToast({ title: 'Delete failed', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleExport = (type: 'csv' | 'excel') => {
    const headers = ['Student ID', 'Name (BN)', 'Name (EN)', 'Class', 'Section', 'Group', 'Roll', 'Guardian', 'Phone', 'Status'];
    const rows = filtered.map((s) => [
      s.studentCode,
      s.nameBn,
      s.nameEn,
      s.className,
      s.section,
      s.group,
      s.roll,
      s.guardianName,
      s.guardianPhone,
      s.status,
    ]);
    if (type === 'csv') {
      exportToCSV('smart-school-360-students.csv', headers, rows);
    } else {
      exportToExcel('smart-school-360-students.xls', 'Smart School 360 - Student Roster', headers, rows);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'শিক্ষার্থী ব্যবস্থাপনা ও ভর্তি' : 'Student Information & Admissions'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `মোট ${data.students.length} জন নিবন্ধিত · ${data.students.filter((s) => s.status === 'Active').length} জন সক্রিয়`
              : `${data.students.length} total registered · ${data.students.filter((s) => s.status === 'Active').length} active`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          {canMutate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold shadow-sm whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {language === 'bn' ? 'নতুন ভর্তি' : 'Admit Student'}
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={language === 'bn' ? 'নাম, আইডি, রোল বা অভিভাবকের নাম খুঁজুন...' : 'Search by name, ID, roll, or guardian...'}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-200"
        >
          <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
          {CLASSES_LIST.map((c) => (
            <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] : c}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-200"
        >
          <option value="All">{language === 'bn' ? 'সকল অবস্থা' : 'All Status'}</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Graduated">Graduated</option>
          <option value="Transferred">Transferred</option>
        </select>
      </div>

      {/* Students Table */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
              <tr className="text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষার্থী ও আইডি' : 'Student & ID'}</th>
                <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি ও শাখা' : 'Class & Section'}</th>
                <th className="px-4 py-3 text-right">{language === 'bn' ? 'রোল' : 'Roll'}</th>
                <th className="px-4 py-3">{language === 'bn' ? 'অভিভাবক ও ফোন' : 'Guardian & Phone'}</th>
                <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                <th className="px-4 py-3 text-right">{language === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={st.photoUrl || ASSETS.studentAvatar}
                        alt={st.nameEn}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {language === 'bn' ? st.nameBn : st.nameEn}
                        </p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {st.studentCode} · {st.bloodGroup || 'O+'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className} · {st.section}
                    <div className="text-xs text-slate-500 dark:text-slate-400">{st.group}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                    {st.roll}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-800 dark:text-slate-200">{st.guardianName}</p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{st.guardianPhone}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-semibold ${
                        st.status === 'Active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : st.status === 'Graduated'
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {st.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        title={language === 'bn' ? 'আইডি কার্ড দেখুন' : 'View ID Card'}
                        onClick={() => setIdCardStudent(st)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                      >
                        <IdCard className="w-4 h-4" />
                      </button>
                      {canMutate && (
                        <>
                          <button
                            type="button"
                            title={language === 'bn' ? 'পরবর্তী শ্রেণিতে উত্তীর্ণ করুন' : 'Promote Class'}
                            onClick={() => void handlePromote(st)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                          >
                            <ArrowUpCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title={language === 'bn' ? 'সম্পাদনা' : 'Edit'}
                            onClick={() => openEditModal(st)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title={language === 'bn' ? 'মুছুন' : 'Delete'}
                            onClick={() => void handleDelete(st)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'কোনো শিক্ষার্থী খুঁজে পাওয়া যায়নি।' : 'No matching students found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admission / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingId
                  ? language === 'bn' ? 'শিক্ষার্থীর তথ্য সম্পাদনা' : 'Edit Student Profile'
                  : language === 'bn' ? 'নতুন শিক্ষার্থী ভর্তি ফর্ম' : 'New Student Admission Form'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <UserPhotoUploader
                  value={form.photoUrl}
                  onChange={(nextUrl) => setForm((prev) => ({ ...prev, photoUrl: nextUrl }))}
                  language={language}
                  fallbackSrc={ASSETS.studentAvatar}
                  labelBn="শিক্ষার্থীর ছবি (আইডি কার্ড ও প্রোফাইলের জন্য)"
                  labelEn="Student Photo (for ID Card & Profile)"
                  disabled={saving}
                />
              </div>
              <Field label={language === 'bn' ? 'শিক্ষার্থী আইডি (Unique)' : 'Student ID'}>
                <input required value={form.studentCode} onChange={(e) => setForm({ ...form, studentCode: e.target.value })} className="input-std font-mono" />
              </Field>
              <Field label={language === 'bn' ? 'রোল নম্বর' : 'Roll Number'}>
                <input required type="number" min={1} value={form.roll} onChange={(e) => setForm({ ...form, roll: Number(e.target.value) })} className="input-std font-mono" />
              </Field>
              <Field label={language === 'bn' ? 'শিক্ষার্থীর নাম (বাংলায়)' : 'Full Name (Bengali)'}>
                <input required value={form.nameBn} onChange={(e) => setForm({ ...form, nameBn: e.target.value })} className="input-std" placeholder="যেমন: রাফি আহমেদ" />
              </Field>
              <Field label={language === 'bn' ? 'শিক্ষার্থীর নাম (ইংরেজিতে)' : 'Full Name (English)'}>
                <input required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} className="input-std" placeholder="e.g. Rafi Ahmed" />
              </Field>
              <Field label={language === 'bn' ? 'শ্রেণি' : 'Class'}>
                <select value={form.className} onChange={(e) => setForm({ ...form, className: e.target.value })} className="input-std">
                  {CLASSES_LIST.map((c) => <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] : c}</option>)}
                </select>
              </Field>
              <Field label={language === 'bn' ? 'শাখা ও বিভাগ' : 'Section & Group'}>
                <div className="grid grid-cols-2 gap-2">
                  <select value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className="input-std">
                    {SECTIONS_LIST.map((sec) => <option key={sec} value={sec}>{sec}</option>)}
                  </select>
                  <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value as Student['group'] })} className="input-std">
                    <option value="General">General</option>
                    <option value="Science">Science</option>
                    <option value="Humanities">Humanities</option>
                    <option value="Business Studies">Business Studies</option>
                  </select>
                </div>
              </Field>
              <Field label={language === 'bn' ? 'অভিভাবকের নাম' : 'Guardian Name'}>
                <input required value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="input-std" />
              </Field>
              <Field label={language === 'bn' ? 'অভিভাবকের মোবাইল' : 'Guardian Phone'}>
                <input required value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} className="input-std font-mono" placeholder="017XX-XXXXXX" />
              </Field>
              <Field label={language === 'bn' ? 'জন্ম তারিখ ও রক্তের গ্রুপ' : 'DOB & Blood Group'}>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} className="input-std" />
                  <input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="input-std" placeholder="B+" />
                </div>
              </Field>
              <Field label={language === 'bn' ? 'অবস্থা' : 'Status'}>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Student['status'] })} className="input-std">
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Transferred">Transferred</option>
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label={language === 'bn' ? 'ঠিকানা, পূর্ববর্তী বিদ্যালয় ও ফিঙ্গারপ্রিন্ট PIN' : 'Address, Previous School & Biometric PIN'}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="input-std" placeholder={language === 'bn' ? 'বর্তমান ঠিকানা' : 'Address'} />
                    <input value={form.previousSchool} onChange={(e) => setForm({ ...form, previousSchool: e.target.value })} className="input-std" placeholder={language === 'bn' ? 'পূর্ববর্তী বিদ্যালয়' : 'Previous School'} />
                    <input value={form.biometricPin} onChange={(e) => setForm({ ...form, biometricPin: e.target.value })} className="input-std font-mono" placeholder={language === 'bn' ? 'ZKTeco PIN (ঐচ্ছিক)' : 'ZKTeco PIN (Optional)'} />
                  </div>
                </Field>
              </div>
              <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 px-5 py-2 text-xs font-semibold text-white">
                  {saving ? '...' : language === 'bn' ? 'সংরক্ষণ করুন' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Student ID Card Modal with real QR Code */}
      {idCardStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="no-print flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'ডিজিটাল শিক্ষার্থী আইডি কার্ড' : 'Digital Student ID Card'}
              </h3>
              <button type="button" onClick={() => setIdCardStudent(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="print-surface rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white text-slate-900">
              <div className="bg-gradient-to-r from-blue-800 to-indigo-800 px-5 py-4 text-white flex items-center gap-3">
                <InstitutionLogo
                  src={data.school?.branding?.logoDataUrl}
                  alt={data.school?.nameEn || "Dreamer's School & College"}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-[11px] opacity-90">{data.school?.eiin || 'EIIN-161971'} · Academic Year {data.school?.academicYear || '2026'}</p>
                  <h4 className="font-display text-base font-bold mt-0.5 truncate">{data.school?.nameBn || "Dreamer's School & College"}</h4>
                  <p className="text-xs opacity-90 truncate">{data.school?.nameEn || "Dreamer's School & College"}</p>
                </div>
              </div>
              <div className="p-5 flex items-center gap-4">
                <img
                  src={idCardStudent.photoUrl || ASSETS.studentAvatar}
                  alt={idCardStudent.nameEn}
                  referrerPolicy="no-referrer"
                  className="w-20 h-24 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <div className="text-xs space-y-1 flex-1">
                  <p className="text-base font-bold text-slate-900">{idCardStudent.nameBn}</p>
                  <p className="font-medium text-slate-600">{idCardStudent.nameEn}</p>
                  <p className="font-mono text-blue-700 font-semibold pt-1">ID: {idCardStudent.studentCode}</p>
                  <p>{idCardStudent.className} ({idCardStudent.section}) · Roll: {idCardStudent.roll}</p>
                  <p>Blood: {idCardStudent.bloodGroup || 'O+'} · DOB: {formatBDDate(idCardStudent.dob, 'en')}</p>
                </div>
              </div>
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 flex items-center justify-between gap-4">
                <div className="text-[11px] text-slate-600 space-y-0.5">
                  <p className="font-semibold text-slate-800">Guardian: {idCardStudent.guardianName}</p>
                  <p className="font-mono">Emergency: {idCardStudent.guardianPhone}</p>
                  <p>{data.school?.address || 'Dhanmondi, Dhaka'}</p>
                </div>
                <div className="p-1.5 bg-white rounded-lg border border-slate-200 shrink-0">
                  <QRCodeSVG value={idCardStudent.studentCode} size={64} />
                </div>
              </div>
            </div>

            <div className="no-print mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                {language === 'bn' ? 'প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">{label}</span>
    <div className="[&_.input-std]:w-full [&_.input-std]:rounded-lg [&_.input-std]:border [&_.input-std]:border-slate-300 dark:[&_.input-std]:border-slate-700 [&_.input-std]:bg-white dark:[&_.input-std]:bg-slate-950 [&_.input-std]:px-3 [&_.input-std]:py-2 [&_.input-std]:text-sm [&_.input-std]:text-slate-900 dark:[&_.input-std]:text-white">
      {children}
    </div>
  </label>
);
