import React, { useState } from 'react';
import {
  Briefcase,
  CalendarClock,
  Check,
  Edit3,
  Plus,
  Printer,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { InstitutionLogo } from '../components/InstitutionLogo';
import { UserPhotoUploader } from '../components/UserPhotoUploader';
import { useSchool } from '../context/SchoolContext';
import { ASSETS } from '../lib/seedData';
import { formatBDDate, formatBDT, getTodayISO, ROLE_LABELS } from '../lib/utils';
import { LeaveRequest, PayrollRecord, StaffMember, UserRole } from '../types';

export const StaffHrModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, deleteRecord, logAudit, pushToast, effectiveRole } = useSchool();
  const [tab, setTab] = useState<'directory' | 'leaves' | 'payroll'>('directory');
  const [staffModal, setStaffModal] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [leaveModal, setLeaveModal] = useState(false);
  const [payslip, setPayslip] = useState<PayrollRecord | null>(null);

  const [staffForm, setStaffForm] = useState({
    employeeCode: `EMP-2026-00${data.staff.length + 1}`,
    nameBn: '',
    nameEn: '',
    role: 'teacher' as UserRole,
    department: 'Science',
    designation: 'Assistant Teacher',
    qualification: 'M.Sc / B.Ed',
    experienceYears: 4,
    phone: '',
    email: '',
    dob: '',
    baseSalary: 32000,
    photoUrl: '',
    status: 'Active' as StaffMember['status'],
    biometricPin: '',
  });

  const [leaveForm, setLeaveForm] = useState({
    staffName: data.staff[0]?.nameBn || '',
    leaveType: 'Casual' as LeaveRequest['leaveType'],
    fromDate: getTodayISO(),
    toDate: getTodayISO(),
    reason: '',
  });

  const canManageHr = ['super_admin', 'principal', 'vice_principal', 'admin', 'hr_manager'].includes(effectiveRole);

  const openCreateStaffModal = () => {
    setEditingStaffId(null);
    setStaffForm({
      employeeCode: `EMP-2026-${String(data.staff.length + 1).padStart(3, '0')}`,
      nameBn: '',
      nameEn: '',
      role: 'teacher',
      department: 'Science',
      designation: 'Assistant Teacher',
      qualification: 'M.Sc / B.Ed',
      experienceYears: 4,
      phone: '',
      email: '',
      dob: '',
      baseSalary: 32000,
      photoUrl: '',
      status: 'Active',
      biometricPin: '',
    });
    setStaffModal(true);
  };

  const openEditStaffModal = (emp: StaffMember) => {
    setEditingStaffId(emp.id);
    setStaffForm({
      employeeCode: emp.employeeCode,
      nameBn: emp.nameBn,
      nameEn: emp.nameEn,
      role: (emp.role as UserRole) || 'teacher',
      department: emp.department,
      designation: emp.designation,
      qualification: emp.qualification || '',
      experienceYears: emp.experienceYears ?? 0,
      phone: emp.phone || '',
      email: emp.email || '',
      dob: emp.dob || '',
      baseSalary: emp.baseSalary,
      photoUrl: emp.photoUrl || '',
      status: emp.status,
      biometricPin: emp.biometricPin || '',
    });
    setStaffModal(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        employeeCode: staffForm.employeeCode.trim().slice(0, 40),
        nameBn: staffForm.nameBn.trim().slice(0, 120),
        nameEn: staffForm.nameEn.trim().slice(0, 120),
        role: staffForm.role || 'teacher',
        department: staffForm.department.trim().slice(0, 80),
        designation: staffForm.designation.trim().slice(0, 80),
        qualification: staffForm.qualification.trim().slice(0, 120),
        experienceYears: Math.max(0, Math.round(Number(staffForm.experienceYears) || 0)),
        phone: staffForm.phone.trim().slice(0, 30),
        email: staffForm.email.trim().slice(0, 150),
        dob: staffForm.dob.trim().slice(0, 30),
        baseSalary: Math.max(0, Number(staffForm.baseSalary) || 0),
        photoUrl: staffForm.photoUrl.trim().slice(0, 65000),
        status: staffForm.status,
        biometricPin: staffForm.biometricPin.trim().slice(0, 40),
      };
      if (editingStaffId) {
        await updateRecord('staff', editingStaffId, payload);
        await logAudit('UPDATE_STAFF', 'HR & Staff', `Updated ${payload.nameEn} (${payload.employeeCode})`);
        pushToast({ title: language === 'bn' ? 'শিক্ষক/কর্মীর তথ্য হালনাগাদ হয়েছে' : 'Staff profile updated', type: 'success' });
      } else {
        await createRecord('staff', {
          ...payload,
          joiningDate: getTodayISO(),
          assignedClasses: ['Class 9'],
          performanceScore: 90,
        });
        await logAudit('ADD_STAFF', 'HR & Staff', `Added ${payload.nameEn} (${payload.employeeCode})`);
        pushToast({ title: language === 'bn' ? 'শিক্ষক/কর্মী সফলভাবে যুক্ত হয়েছে' : 'Staff profile added', type: 'success' });
      }
      setStaffModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('leaves', {
        ...leaveForm,
        staffName: leaveForm.staffName || data.staff[0]?.nameBn || 'Staff Member',
        status: 'Pending',
      });
      await logAudit('APPLY_LEAVE', 'HR & Staff', `Leave request submitted by ${leaveForm.staffName}`);
      pushToast({ title: language === 'bn' ? 'ছুটির আবেদন জমা হয়েছে' : 'Leave application submitted', type: 'success' });
      setLeaveModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleLeaveStatus = async (leave: LeaveRequest, status: 'Approved' | 'Rejected') => {
    try {
      await updateRecord('leaves', leave.id, { status });
      await logAudit('LEAVE_DECISION', 'HR & Staff', `${status} leave for ${leave.staffName}`);
      pushToast({ title: `${leave.staffName} — ${status}`, type: status === 'Approved' ? 'success' : 'info' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleGeneratePayroll = async () => {
    const monthLabel = 'November 2026';
    const existingStaffIds = new Set(data.payroll.filter((p) => p.month === monthLabel).map((p) => p.staffId));
    const toCreate = data.staff.filter((s) => s.status === 'Active' && !existingStaffIds.has(s.id));
    if (toCreate.length === 0) {
      pushToast({
        title: language === 'bn' ? 'এই মাসের বেতন তালিকা ইতিমধ্যে তৈরি হয়েছে' : 'Payroll for this month already generated',
        type: 'info',
      });
      return;
    }
    try {
      for (const s of toCreate) {
        const allowances = Math.round(s.baseSalary * 0.2);
        const deductions = Math.round(s.baseSalary * 0.04);
        await createRecord('payroll', {
          staffId: s.id,
          staffName: s.nameBn,
          designation: s.designation,
          month: monthLabel,
          baseSalary: s.baseSalary,
          allowances,
          deductions,
          netSalary: s.baseSalary + allowances - deductions,
          status: 'Pending',
          paidDate: '',
        });
      }
      await logAudit('GENERATE_PAYROLL', 'Payroll', `Generated ${toCreate.length} payroll slips for ${monthLabel}`);
      pushToast({ title: language === 'bn' ? `${toCreate.length} জনের বেতন শিট তৈরি হয়েছে` : `Generated ${toCreate.length} payroll entries`, type: 'success' });
    } catch (err) {
      pushToast({ title: 'Payroll Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handlePaySalary = async (rec: PayrollRecord) => {
    try {
      await updateRecord('payroll', rec.id, { status: 'Paid', paidDate: getTodayISO() });
      await logAudit('DISBURSE_SALARY', 'Payroll', `Paid ${formatBDT(rec.netSalary, 'en')} to ${rec.staffName}`);
      pushToast({ title: language === 'bn' ? `${rec.staffName}-এর বেতন পরিশোধিত` : `Salary disbursed to ${rec.staffName}`, type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const totalMonthlyPayroll = data.payroll.reduce((s, p) => s + p.netSalary, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'শিক্ষক, কর্মী, এইচআর ও বেতন ব্যবস্থাপনা' : 'Teachers, Staff, HR & Payroll'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `${data.staff.length} জন শিক্ষক ও কর্মী · মাসিক পেরোল ${formatBDT(totalMonthlyPayroll, language)}`
              : `${data.staff.length} staff members · Monthly payroll ${formatBDT(totalMonthlyPayroll, language)}`}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          {[
            { id: 'directory', label: language === 'bn' ? 'ডিরেক্টরি' : 'Directory', icon: Briefcase },
            { id: 'leaves', label: language === 'bn' ? 'ছুটির আবেদন' : 'Leaves', icon: CalendarClock },
            { id: 'payroll', label: language === 'bn' ? 'বেতন ও পে-স্লিপ' : 'Payroll', icon: Wallet },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'directory' && (
        <div className="space-y-4">
          {canManageHr && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openCreateStaffModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'নতুন শিক্ষক/কর্মী যোগ' : 'Add Teacher / Staff'}
              </button>
            </div>
          )}

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'নাম ও আইডি' : 'Name & Code'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'পদবি ও বিভাগ' : 'Designation & Dept'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'যোগ্যতা ও অভিজ্ঞতা' : 'Qualification'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'মূল বেতন (BDT)' : 'Base Salary'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    {canManageHr && <th className="px-4 py-3 text-right">{language === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.staff.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={emp.photoUrl || ASSETS.teacherAvatar}
                            alt={emp.nameEn}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{language === 'bn' ? emp.nameBn : emp.nameEn}</p>
                            <p className="text-xs font-mono text-slate-500">{emp.employeeCode} · {emp.phone}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        <p>{emp.designation}</p>
                        <p className="text-xs text-slate-500">{emp.department}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        <p>{emp.qualification || '—'}</p>
                        <p>{emp.experienceYears || 0} {language === 'bn' ? 'বছরের অভিজ্ঞতা' : 'yrs exp'}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatBDT(emp.baseSalary, language)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {emp.status}
                      </td>
                      {canManageHr && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title={language === 'bn' ? 'সম্পাদনা' : 'Edit'}
                              onClick={() => openEditStaffModal(emp)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/40 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title={language === 'bn' ? 'মুছুন' : 'Delete'}
                              onClick={() => void deleteRecord('staff', emp.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setLeaveModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              {language === 'bn' ? 'ছুটির আবেদন করুন' : 'Apply for Leave'}
            </button>
          </div>
          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.leaves.map((lv) => (
              <div key={lv.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lv.staffName} · <span className="text-blue-700 dark:text-blue-400">{lv.leaveType}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    {formatBDDate(lv.fromDate, language)} — {formatBDDate(lv.toDate, language)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">{lv.reason}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-xs font-semibold ${
                      lv.status === 'Approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : lv.status === 'Rejected'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {lv.status}
                  </span>
                  {canManageHr && lv.status === 'Pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleLeaveStatus(lv, 'Approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" /> {language === 'bn' ? 'অনুমোদন' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLeaveStatus(lv, 'Rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 px-3 py-1.5 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <X className="w-3.5 h-3.5" /> {language === 'bn' ? 'বাতিল' : 'Reject'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {data.leaves.length === 0 && (
              <p className="p-8 text-center text-sm text-slate-500">{language === 'bn' ? 'কোনো ছুটির আবেদন নেই।' : 'No leave requests.'}</p>
            )}
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-4">
          {canManageHr && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleGeneratePayroll()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'মাসিক বেতন শিট তৈরি করুন' : 'Generate Monthly Payroll'}
              </button>
            </div>
          )}

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'কর্মকর্তা / শিক্ষক' : 'Employee'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'মাস' : 'Month'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'মূল বেতন' : 'Base'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'ভাতা' : 'Allowances'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'কর্তন' : 'Deductions'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'নিট বেতন' : 'Net Salary'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'কার্যক্রম' : 'Status / Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.payroll.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{rec.staffName}</p>
                        <p className="text-xs text-slate-500">{rec.designation}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{rec.month}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{formatBDT(rec.baseSalary, language)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">+{formatBDT(rec.allowances, language)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">-{formatBDT(rec.deductions, language)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-white">{formatBDT(rec.netSalary, language)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {rec.status === 'Pending' && canManageHr ? (
                            <button
                              type="button"
                              onClick={() => void handlePaySalary(rec)}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                            >
                              {language === 'bn' ? 'পরিশোধ করুন' : 'Pay Now'}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Paid</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPayslip(rec)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            title="Payslip"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {staffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingStaffId
                  ? language === 'bn'
                    ? 'শিক্ষক / কর্মীর তথ্য সম্পাদনা'
                    : 'Edit Teacher / Staff Profile'
                  : language === 'bn'
                  ? 'নতুন শিক্ষক / কর্মী নিবন্ধন'
                  : 'Register Teacher / Staff'}
              </h3>
              <button type="button" onClick={() => setStaffModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveStaff} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div className="sm:col-span-2">
                <UserPhotoUploader
                  value={staffForm.photoUrl}
                  onChange={(nextUrl) => setStaffForm((prev) => ({ ...prev, photoUrl: nextUrl }))}
                  language={language}
                  fallbackSrc={ASSETS.teacherAvatar}
                  labelBn="শিক্ষক / কর্মীর ছবি"
                  labelEn="Teacher / Staff Photo"
                />
              </div>
              <input required placeholder="Employee ID" value={staffForm.employeeCode} onChange={(e) => setStaffForm({ ...staffForm, employeeCode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              <select
                value={staffForm.role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setStaffForm({
                    ...staffForm,
                    role: nextRole,
                    designation:
                      nextRole === 'vice_principal'
                        ? 'Vice Principal'
                        : nextRole === 'principal'
                        ? 'Principal / Head Teacher'
                        : staffForm.designation,
                  });
                }}
                aria-label={language === 'bn' ? 'রোল' : 'Staff Role'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                {(
                  [
                    'principal',
                    'vice_principal',
                    'admin',
                    'teacher',
                    'accountant',
                    'librarian',
                    'hr_manager',
                    'transport_manager',
                  ] as UserRole[]
                ).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r][language]}
                  </option>
                ))}
              </select>
              <input required placeholder={language === 'bn' ? 'নাম (বাংলায়)' : 'Name (BN)'} value={staffForm.nameBn} onChange={(e) => setStaffForm({ ...staffForm, nameBn: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Full Name (English)" value={staffForm.nameEn} onChange={(e) => setStaffForm({ ...staffForm, nameEn: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder={language === 'bn' ? 'বিভাগ' : 'Department'} value={staffForm.department} onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder={language === 'bn' ? 'পদবি' : 'Designation'} value={staffForm.designation} onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder={language === 'bn' ? 'শিক্ষাগত যোগ্যতা' : 'Qualification'} value={staffForm.qualification} onChange={(e) => setStaffForm({ ...staffForm, qualification: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input placeholder={language === 'bn' ? 'ফোন নম্বর' : 'Phone'} value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {language === 'bn' ? 'জন্মতারিখ (টিভি বার্থডে উইশ)' : 'Date of Birth (TV Birthday Wish)'}
                </label>
                <input
                  type="date"
                  value={staffForm.dob}
                  onChange={(e) => setStaffForm({ ...staffForm, dob: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {language === 'bn' ? 'মূল বেতন (টাকা)' : 'Base Salary (BDT)'}
                </label>
                <input required type="number" min={0} placeholder="Base Salary (BDT)" value={staffForm.baseSalary} onChange={(e) => setStaffForm({ ...staffForm, baseSalary: Number(e.target.value) })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {language === 'bn' ? 'ZKTeco ফিঙ্গারপ্রিন্ট PIN (ঐচ্ছিক)' : 'ZKTeco Fingerprint PIN (Optional)'}
                </label>
                <input placeholder="e.g. 101 or EMP-2026-001" value={staffForm.biometricPin} onChange={(e) => setStaffForm({ ...staffForm, biometricPin: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setStaffModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button type="submit" className="btn-3d-orange rounded-lg px-5 py-2 text-xs font-semibold cursor-pointer">
                  {language === 'bn' ? 'সংরক্ষণ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Modal */}
      {leaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'ছুটির আবেদন ফর্ম' : 'Leave Request Form'}</h3>
              <button type="button" onClick={() => setLeaveModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddLeave} className="mt-4 space-y-3 text-sm">
              <select value={leaveForm.staffName} onChange={(e) => setLeaveForm({ ...leaveForm, staffName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                {data.staff.map((s) => <option key={s.id} value={s.nameBn}>{s.nameBn}</option>)}
              </select>
              <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveRequest['leaveType'] })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="Casual">Casual</option>
                <option value="Medical">Medical</option>
                <option value="Earned">Earned</option>
                <option value="Maternity">Maternity</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={leaveForm.fromDate} onChange={(e) => setLeaveForm({ ...leaveForm, fromDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input type="date" value={leaveForm.toDate} onChange={(e) => setLeaveForm({ ...leaveForm, toDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <textarea required rows={3} placeholder={language === 'bn' ? 'ছুটির কারণ লিখুন...' : 'Reason for leave...'} value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setLeaveModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Payslip Modal */}
      {payslip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="no-print flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">{language === 'bn' ? 'বেতন রসিদ (Payslip)' : 'Employee Payslip'}</h3>
              <button type="button" onClick={() => setPayslip(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="print-surface rounded-xl border border-slate-200 p-5 bg-white text-slate-900 text-sm space-y-3">
              <div className="border-b border-slate-200 pb-3 flex items-center gap-3">
                <InstitutionLogo
                  src={data.school?.branding?.logoDataUrl}
                  alt={data.school?.nameEn || "Dreamer's School & College"}
                  size="sm"
                />
                <div>
                  <h4 className="font-bold text-base">{data.school?.nameBn || "Dreamer's School & College"}</h4>
                  <p className="text-xs text-slate-500">Salary Payslip · {payslip.month}</p>
                </div>
              </div>
              <div className="text-xs space-y-1">
                <p><strong>Employee:</strong> {payslip.staffName}</p>
                <p><strong>Designation:</strong> {payslip.designation}</p>
                <p><strong>Status:</strong> {payslip.status} {payslip.paidDate ? `(${payslip.paidDate})` : ''}</p>
              </div>
              <div className="border-t border-slate-200 pt-3 space-y-1.5 font-mono text-xs">
                <div className="flex justify-between"><span>Base Salary</span><span>{formatBDT(payslip.baseSalary, 'en')}</span></div>
                <div className="flex justify-between text-emerald-700"><span>House & Medical Allowances</span><span>+{formatBDT(payslip.allowances, 'en')}</span></div>
                <div className="flex justify-between text-red-700"><span>Provident / Tax Deduction</span><span>-{formatBDT(payslip.deductions, 'en')}</span></div>
                <div className="flex justify-between font-bold text-sm border-t border-slate-200 pt-2">
                  <span>Net Payable</span><span>{formatBDT(payslip.netSalary, 'en')}</span>
                </div>
              </div>
            </div>
            <div className="no-print mt-4 flex justify-end">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">
                <Printer className="w-3.5 h-3.5" /> {language === 'bn' ? 'প্রিন্ট / PDF' : 'Print / PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
