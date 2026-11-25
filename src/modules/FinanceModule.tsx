import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Download,
  Layers,
  Plus,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { AutoBillingWaiverPanel } from '../components/AutoBillingWaiverPanel';
import { MobilePaymentVerifyPanel } from '../components/MobilePaymentVerifyPanel';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToExcel,
  formatBDDate,
  formatBDT,
  getTodayISO,
  toBnDigits,
} from '../lib/utils';
import { ExpenseRecord, FeeInvoice } from '../types';

type WaiverType = NonNullable<FeeInvoice['waiverType']>;
type CollectMethod = 'Cash' | 'Bank' | 'bKash' | 'Nagad' | 'Rocket';

const WAIVER_OPTIONS: Array<{ value: WaiverType; bn: string; en: string }> = [
  { value: 'None', bn: 'মওকুফ নেই', en: 'No Waiver' },
  { value: 'Merit Scholarship', bn: 'মেধাবৃত্তি (Merit)', en: 'Merit Scholarship' },
  { value: 'Sibling Discount', bn: 'সহোদর ছাড় (Sibling)', en: 'Sibling Discount' },
  { value: 'Financial Aid', bn: 'আর্থিক সহায়তা', en: 'Financial Aid' },
  { value: 'Staff Child', bn: 'শিক্ষক/কর্মী সন্তান', en: 'Staff Child' },
  { value: 'Full Free', bn: 'সম্পূর্ণ ফ্রি', en: 'Full Free' },
];

export const FinanceModule: React.FC = () => {
  const {
    data,
    language,
    profile,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
    effectiveRole,
  } = useSchool();

  const [tab, setTab] = useState<'fees' | 'billing' | 'verify' | 'expenses'>('fees');
  const [feeModal, setFeeModal] = useState(false);
  const [expModal, setExpModal] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<FeeInvoice | null>(null);
  const [collectInvoice, setCollectInvoice] = useState<FeeInvoice | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Fee ledger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | FeeInvoice['status']>('All');

  // Single invoice modal state
  const [feeForm, setFeeForm] = useState({
    studentId: data.students[0]?.id || '',
    category: 'Tuition' as FeeInvoice['category'],
    month: 'November 2026',
    grossAmount: 3500,
    waiverType: 'None' as WaiverType,
    waiverAmount: 0,
    waiverReason: '',
    dueDate: getTodayISO(),
  });

  // Partial / Full collect modal state
  const [collectForm, setCollectForm] = useState<{
    amount: number;
    method: CollectMethod;
    trxId: string;
    senderPhone: string;
  }>({
    amount: 0,
    method: 'Cash',
    trxId: '',
    senderPhone: '',
  });
  const [collecting, setCollecting] = useState(false);

  // Income / Expense modal state
  const [expForm, setExpForm] = useState({
    type: 'Expense' as ExpenseRecord['type'],
    category: 'Utilities & Internet',
    title: '',
    amount: 0,
    date: getTodayISO(),
    referenceNo: '',
  });

  const canManageFinance = [
    'super_admin',
    'principal',
    'vice_principal',
    'admin',
    'accountant',
  ].includes(effectiveRole);

  const isAdminRole = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(
    effectiveRole
  );

  const totals = useMemo(() => {
    const feeCollected = data.fees.reduce((s, f) => s + f.paidAmount, 0);
    const feeDue = data.fees.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0);
    const totalWaivers = data.fees.reduce((s, f) => s + (f.waiverAmount || 0), 0);
    const waivedCount = data.fees.filter((f) => (f.waiverAmount || 0) > 0).length;
    const paidCount = data.fees.filter((f) => f.status === 'Paid').length;
    const dueCount = data.fees.filter((f) => f.status !== 'Paid').length;
    const pendingTrxCount = data.fees.filter(
      (f) => f.verificationStatus === 'Pending Verification'
    ).length;
    const otherIncome = data.expenses
      .filter((e) => e.type === 'Income')
      .reduce((s, e) => s + e.amount, 0);
    const totalExpense = data.expenses
      .filter((e) => e.type === 'Expense')
      .reduce((s, e) => s + e.amount, 0);
    const totalIncome = feeCollected + otherIncome;
    const netCashflow = totalIncome - totalExpense;
    return {
      feeCollected,
      feeDue,
      totalWaivers,
      waivedCount,
      paidCount,
      dueCount,
      pendingTrxCount,
      totalIncome,
      totalExpense,
      netCashflow,
    };
  }, [data.fees, data.expenses]);

  const filteredFees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.fees
      .filter((inv) => {
        if (classFilter !== 'All' && inv.className !== classFilter) return false;
        if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
        if (!q) return true;
        return (
          inv.invoiceNo.toLowerCase().includes(q) ||
          inv.studentName.toLowerCase().includes(q) ||
          (inv.studentCode || '').toLowerCase().includes(q) ||
          (inv.trxId || '').toLowerCase().includes(q) ||
          (inv.month || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
  }, [data.fees, searchQuery, classFilter, statusFilter]);

  const singleInvoiceNet = useMemo(() => {
    const gross = Math.max(0, Number(feeForm.grossAmount) || 0);
    const waiver =
      feeForm.waiverType === 'Full Free'
        ? gross
        : feeForm.waiverType === 'None'
        ? 0
        : Math.max(0, Math.min(gross, Number(feeForm.waiverAmount) || 0));
    return { gross, waiver, net: Math.max(0, gross - waiver) };
  }, [feeForm.grossAmount, feeForm.waiverType, feeForm.waiverAmount]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = data.students.find((s) => s.id === feeForm.studentId) || data.students[0];
    if (!st) return;
    const year = data.school?.academicYear || String(new Date().getFullYear());
    const invNo = `INV-${year}-${1001 + data.fees.length}`;
    const isFullyFree = singleInvoiceNet.net === 0;
    try {
      await createRecord('fees', {
        invoiceNo: invNo,
        studentId: st.id,
        studentName: st.nameBn,
        studentCode: st.studentCode,
        className: st.className,
        category: feeForm.category,
        month: feeForm.month.trim().slice(0, 30),
        grossAmount: singleInvoiceNet.gross,
        waiverAmount: singleInvoiceNet.waiver,
        waiverType: singleInvoiceNet.waiver > 0 ? feeForm.waiverType : 'None',
        waiverReason: feeForm.waiverReason.trim().slice(0, 200),
        amount: singleInvoiceNet.net,
        paidAmount: 0,
        dueDate: feeForm.dueDate || getTodayISO(),
        paidDate: isFullyFree ? getTodayISO() : '',
        paymentMethod: isFullyFree ? 'Cash' : 'Unpaid',
        verificationStatus: 'None',
        status: isFullyFree ? 'Paid' : 'Unpaid',
      });
      await logAudit(
        'CREATE_INVOICE',
        'Finance',
        `Generated ${invNo} (Net ${formatBDT(singleInvoiceNet.net, 'en')}, Waiver ${formatBDT(singleInvoiceNet.waiver, 'en')}) for ${st.nameEn}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `ইনভয়েস ${invNo} তৈরি হয়েছে`
            : `Invoice ${invNo} created`,
        type: 'success',
      });
      setFeeModal(false);
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleQuickCashCollect = async (inv: FeeInvoice) => {
    try {
      await updateRecord('fees', inv.id, {
        paidAmount: inv.amount,
        paidDate: getTodayISO(),
        paymentMethod: 'Cash',
        verificationStatus: 'Verified',
        verifiedBy: (profile?.displayName || 'Accountant').slice(0, 120),
        status: 'Paid',
      });
      await logAudit(
        'COLLECT_FEE',
        'Finance',
        `Collected full ${formatBDT(inv.amount, 'en')} via Cash for ${inv.invoiceNo}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${inv.invoiceNo} নগদে পরিশোধিত হয়েছে`
            : `${inv.invoiceNo} marked Paid (Cash)`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const openCollectModal = (inv: FeeInvoice) => {
    const remaining = Math.max(0, inv.amount - inv.paidAmount);
    setCollectInvoice(inv);
    setCollectForm({
      amount: remaining,
      method: 'Cash',
      trxId: inv.trxId || '',
      senderPhone: inv.senderPhone || '',
    });
  };

  const handlePartialOrFullCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectInvoice) return;
    const remaining = Math.max(0, collectInvoice.amount - collectInvoice.paidAmount);
    const payNow = Math.max(1, Math.min(remaining, Number(collectForm.amount) || 0));
    const nextPaid = Math.min(collectInvoice.amount, collectInvoice.paidAmount + payNow);
    const nextStatus: FeeInvoice['status'] =
      nextPaid >= collectInvoice.amount ? 'Paid' : 'Partial';

    setCollecting(true);
    try {
      const updates: Record<string, unknown> = {
        paidAmount: nextPaid,
        paidDate: getTodayISO(),
        paymentMethod: collectForm.method,
        verificationStatus: 'Verified',
        verifiedBy: (profile?.displayName || 'Accountant').slice(0, 120),
        status: nextStatus,
      };
      if (collectForm.trxId.trim()) {
        updates.trxId = collectForm.trxId.trim().toUpperCase().slice(0, 60);
      }
      if (collectForm.senderPhone.trim()) {
        updates.senderPhone = collectForm.senderPhone.trim().slice(0, 30);
      }

      await updateRecord('fees', collectInvoice.id, updates);
      await logAudit(
        'COLLECT_FEE',
        'Finance',
        `Collected ${formatBDT(payNow, 'en')} via ${collectForm.method} for ${collectInvoice.invoiceNo} (${nextStatus})`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${formatBDT(payNow, 'bn')} আদায় হয়েছে (${nextStatus === 'Paid' ? 'পরিশোধিত' : 'আংশিক'})`
            : `Collected ${formatBDT(payNow, 'en')} (${nextStatus})`,
        message: `${collectInvoice.invoiceNo} · ${collectForm.method}`,
        type: 'success',
      });
      setCollectInvoice(null);
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setCollecting(false);
    }
  };

  const handleDeleteInvoice = async (inv: FeeInvoice) => {
    try {
      await deleteRecord('fees', inv.id);
      await logAudit('DELETE_INVOICE', 'Finance', `Deleted invoice ${inv.invoiceNo}`);
      pushToast({
        title:
          language === 'bn'
            ? `ইনভয়েস ${inv.invoiceNo} মুছে ফেলা হয়েছে`
            : `Invoice ${inv.invoiceNo} deleted`,
        type: 'warning',
      });
      setConfirmDeleteId(null);
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('expenses', {
        ...expForm,
        amount: Math.max(0, Number(expForm.amount) || 0),
        referenceNo: expForm.referenceNo || `TX-${Date.now().toString().slice(-4)}`,
      });
      await logAudit(
        'RECORD_LEDGER',
        'Finance',
        `Recorded ${expForm.type}: ${expForm.title} (${formatBDT(expForm.amount, 'en')})`
      );
      pushToast({
        title: language === 'bn' ? 'হিসাব এন্ট্রি সংরক্ষিত হয়েছে' : 'Ledger entry recorded',
        type: 'success',
      });
      setExpModal(false);
      setExpForm({
        type: 'Expense',
        category: 'Utilities & Internet',
        title: '',
        amount: 0,
        date: getTodayISO(),
        referenceNo: '',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleExportStatement = () => {
    exportToExcel(
      `smart-school-360-fee-statement-${getTodayISO()}.xls`,
      'Smart School 360 - Fee Collection & Waiver Statement (BDT)',
      [
        'Invoice',
        'Student',
        'Code',
        'Class',
        'Category',
        'Month',
        'Gross (BDT)',
        'Waiver (BDT)',
        'Waiver Type',
        'Net Payable (BDT)',
        'Paid (BDT)',
        'Due (BDT)',
        'Status',
        'Method',
        'TrxID',
      ],
      filteredFees.map((f) => [
        f.invoiceNo,
        f.studentName,
        f.studentCode || '',
        f.className,
        f.category,
        f.month || '',
        f.grossAmount ?? f.amount + (f.waiverAmount || 0),
        f.waiverAmount || 0,
        f.waiverType || 'None',
        f.amount,
        f.paidAmount,
        Math.max(0, f.amount - f.paidAmount),
        f.status,
        f.paymentMethod || 'Unpaid',
        f.trxId || '',
      ])
    );
  };

  const verifyUrl = receiptInvoice
    ? `${window.location.origin}${window.location.pathname}?verify=${encodeURIComponent(
        receiptInvoice.studentCode || receiptInvoice.invoiceNo
      )}`
    : '';

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'স্মার্ট ফাইন্যান্স, অটো বিলিং ও ফি আদায় (BDT)'
              : 'Smart Finance, Auto-Billing & Fee Collection (BDT)'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'অটো মাসিক ইনভয়েস · স্কলারশিপ ও ফি মওকুফ · বিকাশ/নগদ TrxID যাচাই · বকেয়া রিমাইন্ডার ও QR রসিদ'
              : 'Automated monthly billing · Scholarships & waivers · bKash/Nagad TrxID verification · Due reminders & QR receipts'}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
          {[
            {
              id: 'fees' as const,
              label: language === 'bn' ? 'ফি লেজার ও আদায়' : 'Fee Ledger',
              icon: Receipt,
            },
            {
              id: 'billing' as const,
              label: language === 'bn' ? 'অটো বিলিং ও মওকুফ' : 'Auto Billing & Waivers',
              icon: Layers,
            },
            {
              id: 'verify' as const,
              label:
                totals.pendingTrxCount > 0
                  ? language === 'bn'
                    ? `বিকাশ/নগদ যাচাই (${toBnDigits(totals.pendingTrxCount)})`
                    : `bKash/Nagad Verify (${totals.pendingTrxCount})`
                  : language === 'bn'
                  ? 'বিকাশ/নগদ যাচাই ও বকেয়া'
                  : 'Mobile Verify & Dues',
              icon: Smartphone,
            },
            {
              id: 'expenses' as const,
              label: language === 'bn' ? 'আয়-ব্যয় হিসাব' : 'Income & Expense',
              icon: TrendingUp,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Finance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'মোট ফি আদায়' : 'Fee Collected'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatBDT(totals.feeCollected, language)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {language === 'bn'
              ? `${toBnDigits(totals.paidCount)}টি পরিশোধিত ইনভয়েস`
              : `${totals.paidCount} paid invoices`}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'বকেয়া ফি' : 'Outstanding Dues'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatBDT(totals.feeDue, language)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {language === 'bn'
              ? `${toBnDigits(totals.dueCount)}টি অপরিশোধিত · ${toBnDigits(totals.pendingTrxCount)}টি TrxID অপেক্ষমাণ`
              : `${totals.dueCount} open · ${totals.pendingTrxCount} TrxID pending`}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'স্কলারশিপ ও ফি মওকুফ' : 'Scholarships & Waivers'}
          </p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400">
            {formatBDT(totals.totalWaivers, language)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {language === 'bn'
              ? `${toBnDigits(totals.waivedCount)}টি ইনভয়েসে বৃত্তি/ছাড়`
              : `${totals.waivedCount} waived invoices`}
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'নিট নগদ ব্যালেন্স' : 'Net Cash Balance'}
          </p>
          <p
            className={`mt-2 font-display text-2xl font-bold font-mono tabular-nums ${
              totals.netCashflow >= 0
                ? 'text-slate-900 dark:text-white'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatBDT(totals.netCashflow, language)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {language === 'bn'
              ? `আয় ${formatBDT(totals.totalIncome, 'bn')} · ব্যয় ${formatBDT(totals.totalExpense, 'bn')}`
              : `In ${formatBDT(totals.totalIncome, 'en')} · Out ${formatBDT(totals.totalExpense, 'en')}`}
          </p>
        </div>
      </div>

      {/* TAB 1: FEE LEDGER & COLLECTION */}
      {tab === 'fees' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    language === 'bn'
                      ? 'ইনভয়েস, শিক্ষার্থী বা TrxID খুঁজুন...'
                      : 'Search invoice, student, TrxID...'
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
                <option value="Unpaid">{language === 'bn' ? 'বকেয়া (Unpaid)' : 'Unpaid'}</option>
                <option value="Partial">{language === 'bn' ? 'আংশিক (Partial)' : 'Partial'}</option>
                <option value="Overdue">{language === 'bn' ? 'মেয়াদোত্তীর্ণ (Overdue)' : 'Overdue'}</option>
                <option value="Paid">{language === 'bn' ? 'পরিশোধিত (Paid)' : 'Paid'}</option>
              </select>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportStatement}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'Excel স্টেটমেন্ট' : 'Excel Statement'}</span>
              </button>

              {canManageFinance && (
                <button
                  type="button"
                  onClick={() => {
                    setFeeForm((prev) => ({
                      ...prev,
                      studentId: data.students[0]?.id || '',
                      waiverType: 'None',
                      waiverAmount: 0,
                      waiverReason: '',
                    }));
                    setFeeModal(true);
                  }}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'নতুন ফি ইনভয়েস' : 'Generate Invoice'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'ইনভয়েস ও শিক্ষার্থী' : 'Invoice & Student'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'খাত, মওকুফ ও মাধ্যম' : 'Category & Details'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'নেট ফি' : 'Net Fee'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'আদায় / বকেয়া' : 'Paid / Due'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'আদায় / রসিদ' : 'Collect / Receipt'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredFees.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                        {language === 'bn'
                          ? 'এই ফিল্টারে কোনো ফি ইনভয়েস পাওয়া যায়নি।'
                          : 'No fee invoices match your current filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredFees.map((inv) => {
                      const due = Math.max(0, inv.amount - inv.paidAmount);
                      const hasWaiver = (inv.waiverAmount || 0) > 0;
                      const gross = inv.grossAmount ?? inv.amount + (inv.waiverAmount || 0);
                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-bold text-orange-600 dark:text-orange-400">
                              {inv.invoiceNo}
                            </p>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {inv.studentName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {language === 'bn' ? CLASS_BN[inv.className] || inv.className : inv.className}
                              {inv.studentCode ? ` · ${inv.studentCode}` : ''}
                            </p>
                          </td>

                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {inv.category}
                              {inv.month ? ` · ${inv.month}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {language === 'bn' ? 'শেষ তারিখ:' : 'Due:'}{' '}
                              {formatBDDate(inv.dueDate, language)}
                              {inv.paymentMethod && inv.paymentMethod !== 'Unpaid'
                                ? ` · ${inv.paymentMethod}`
                                : ''}
                            </p>
                            {hasWaiver && (
                              <p className="text-[11px] font-medium text-orange-600 dark:text-orange-400 mt-0.5">
                                {inv.waiverType || 'Waiver'} (-{formatBDT(inv.waiverAmount || 0, language)})
                              </p>
                            )}
                            {inv.trxId && (
                              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                                TrxID: {inv.trxId}
                                {inv.verificationStatus === 'Pending Verification' && (
                                  <span className="ml-1.5 font-sans font-semibold text-amber-600 dark:text-amber-400">
                                    · {language === 'bn' ? 'যাচাই অপেক্ষমাণ' : 'Pending Verify'}
                                  </span>
                                )}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {formatBDT(inv.amount, language)}
                            </p>
                            {hasWaiver && gross > inv.amount && (
                              <p className="text-[11px] text-slate-400 line-through">
                                {formatBDT(gross, language)}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {formatBDT(inv.paidAmount, language)}
                            </p>
                            {due > 0 && (
                              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                {language === 'bn' ? 'বকেয়া' : 'Due'} {formatBDT(due, language)}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${
                                inv.status === 'Paid'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : inv.status === 'Overdue'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : inv.status === 'Partial'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {inv.status !== 'Paid' && canManageFinance && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleQuickCashCollect(inv)}
                                    className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    {language === 'bn' ? 'নগদ পূর্ণ' : 'Full Cash'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openCollectModal(inv)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                                  >
                                    <Banknote className="w-3.5 h-3.5" />
                                    <span>{language === 'bn' ? 'আংশিক / মাধ্যম' : 'Collect'}</span>
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => setReceiptInvoice(inv)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/30 cursor-pointer"
                                title={language === 'bn' ? 'রসিদ প্রিন্ট' : 'Print Receipt'}
                              >
                                <Printer className="w-4 h-4" />
                              </button>

                              {isAdminRole &&
                                (confirmDeleteId === inv.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteInvoice(inv)}
                                      className="rounded-md bg-rose-600 text-white px-2 py-1 text-[11px] font-semibold cursor-pointer"
                                    >
                                      {language === 'bn' ? 'নিশ্চিত' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="rounded-md border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-[11px] cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(inv.id)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                    title={language === 'bn' ? 'মুছুন' : 'Delete'}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: AUTO MONTHLY BILLING & SCHOLARSHIP WAIVERS */}
      {tab === 'billing' && <AutoBillingWaiverPanel />}

      {/* TAB 3: BKASH / NAGAD TRXID VERIFICATION & DEFAULTER REMINDERS */}
      {tab === 'verify' && <MobilePaymentVerifyPanel />}

      {/* TAB 4: INCOME & EXPENSE CASHBOOK */}
      {tab === 'expenses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'মোট আয়:' : 'Total Income:'}{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatBDT(totals.totalIncome, language)}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'মোট ব্যয়:' : 'Total Expense:'}{' '}
                <strong className="text-rose-600 dark:text-rose-400">
                  {formatBDT(totals.totalExpense, language)}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'নিট উদ্বৃত্ত:' : 'Net Surplus:'}{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatBDT(totals.netCashflow, language)}
                </strong>
              </span>
            </div>

            {canManageFinance && (
              <button
                type="button"
                onClick={() => setExpModal(true)}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'আয় / ব্যয় এন্ট্রি' : 'Add Income / Expense'}</span>
              </button>
            )}
          </div>

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.expenses.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {language === 'bn' ? 'কোনো আয়-ব্যয় এন্ট্রি নেই।' : 'No income or expense entries recorded yet.'}
              </div>
            ) : (
              data.expenses.map((ex) => (
                <div key={ex.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {ex.type === 'Income' ? (
                      <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ex.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {ex.category} · {formatBDDate(ex.date, language)} · Ref: {ex.referenceNo || '—'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-bold text-sm ${
                      ex.type === 'Income'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {ex.type === 'Income' ? '+' : '-'}
                    {formatBDT(ex.amount, language)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: SINGLE INVOICE CREATION (WITH SCHOLARSHIP / WAIVER) */}
      {feeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'নতুন ফি ইনভয়েস তৈরি' : 'Generate Fee Invoice'}
              </h3>
              <button type="button" onClick={() => setFeeModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'শিক্ষার্থী' : 'Student'}
                </label>
                <select
                  value={feeForm.studentId}
                  onChange={(e) => setFeeForm({ ...feeForm, studentId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {data.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameBn} ({s.className})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'খাত' : 'Category'}
                  </label>
                  <select
                    value={feeForm.category}
                    onChange={(e) =>
                      setFeeForm({ ...feeForm, category: e.target.value as FeeInvoice['category'] })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Tuition">Tuition</option>
                    <option value="Admission">Admission</option>
                    <option value="Examination">Examination</option>
                    <option value="Transport">Transport</option>
                    <option value="Library Fine">Library Fine</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'বিলিং মাস' : 'Month'}
                  </label>
                  <input
                    value={feeForm.month}
                    onChange={(e) => setFeeForm({ ...feeForm, month: e.target.value })}
                    placeholder="November 2026"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'মূল ফি (টাকা)' : 'Gross Fee (BDT)'}
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={feeForm.grossAmount}
                    onChange={(e) =>
                      setFeeForm({ ...feeForm, grossAmount: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'শেষ তারিখ' : 'Due Date'}
                  </label>
                  <input
                    type="date"
                    value={feeForm.dueDate}
                    onChange={(e) => setFeeForm({ ...feeForm, dueDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'স্কলারশিপ / মওকুফ' : 'Scholarship / Waiver'}
                  </label>
                  <select
                    value={feeForm.waiverType}
                    onChange={(e) => {
                      const next = e.target.value as WaiverType;
                      setFeeForm((prev) => ({
                        ...prev,
                        waiverType: next,
                        waiverAmount:
                          next === 'Full Free'
                            ? prev.grossAmount
                            : next === 'None'
                            ? 0
                            : prev.waiverAmount,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    {WAIVER_OPTIONS.map((w) => (
                      <option key={w.value} value={w.value}>
                        {language === 'bn' ? w.bn : w.en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'মওকুফ (টাকা)' : 'Waiver (BDT)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={feeForm.grossAmount}
                    disabled={feeForm.waiverType === 'None' || feeForm.waiverType === 'Full Free'}
                    value={singleInvoiceNet.waiver}
                    onChange={(e) =>
                      setFeeForm({
                        ...feeForm,
                        waiverAmount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                </div>
              </div>

              {feeForm.waiverType !== 'None' && (
                <input
                  value={feeForm.waiverReason}
                  onChange={(e) => setFeeForm({ ...feeForm, waiverReason: e.target.value })}
                  placeholder={language === 'bn' ? 'বৃত্তি/মওকুফের কারণ (ঐচ্ছিক)' : 'Waiver reason (optional)'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              )}

              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-300 font-sans font-semibold">
                  {language === 'bn' ? 'প্রদেয় নেট বিল:' : 'Net Payable:'}
                </span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {formatBDT(singleInvoiceNet.net, language)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFeeModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-3d-orange rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'ইনভয়েস তৈরি করুন' : 'Generate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: PARTIAL / FULL FEE COLLECTION MODAL */}
      {collectInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'ফি আদায় (পূর্ণ বা আংশিক)' : 'Collect Fee (Full or Partial)'}
                </h3>
                <p className="text-xs font-mono text-orange-600 dark:text-orange-400">
                  {collectInvoice.invoiceNo} · {collectInvoice.studentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollectInvoice(null)}
                className="cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-xs font-mono tabular-nums">
              <div>
                <p className="text-[11px] font-sans text-slate-500">
                  {language === 'bn' ? 'মোট বিল' : 'Net Bill'}
                </p>
                <p className="font-bold text-slate-900 dark:text-white">
                  {formatBDT(collectInvoice.amount, language)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">
                  {language === 'bn' ? 'পূর্বের জমা' : 'Paid'}
                </p>
                <p className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatBDT(collectInvoice.paidAmount, language)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-sans text-slate-500">
                  {language === 'bn' ? 'বকেয়া' : 'Due'}
                </p>
                <p className="font-bold text-amber-600 dark:text-amber-400">
                  {formatBDT(Math.max(0, collectInvoice.amount - collectInvoice.paidAmount), language)}
                </p>
              </div>
            </div>

            <form onSubmit={handlePartialOrFullCollect} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'আদায়ের পরিমাণ (টাকা) *' : 'Collect Amount (BDT) *'}
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={Math.max(1, collectInvoice.amount - collectInvoice.paidAmount)}
                    value={collectForm.amount}
                    onChange={(e) =>
                      setCollectForm({
                        ...collectForm,
                        amount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                  </label>
                  <select
                    value={collectForm.method}
                    onChange={(e) =>
                      setCollectForm({ ...collectForm, method: e.target.value as CollectMethod })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Rocket">Rocket</option>
                  </select>
                </div>
              </div>

              {collectForm.method !== 'Cash' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      {language === 'bn' ? 'TrxID / রেফারেন্স' : 'TrxID / Ref No.'}
                    </label>
                    <input
                      value={collectForm.trxId}
                      onChange={(e) => setCollectForm({ ...collectForm, trxId: e.target.value })}
                      placeholder="BK94X8M2P1"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      {language === 'bn' ? 'প্রেরকের নম্বর' : 'Sender Phone'}
                    </label>
                    <input
                      value={collectForm.senderPhone}
                      onChange={(e) =>
                        setCollectForm({ ...collectForm, senderPhone: e.target.value })
                      }
                      placeholder="017XXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCollectInvoice(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={collecting}
                  className="btn-3d-orange rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {collecting
                    ? language === 'bn'
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Saving...'
                    : language === 'bn'
                    ? 'ফি গ্রহণ নিশ্চিত করুন'
                    : 'Confirm Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: EXPENSE / INCOME MODAL */}
      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'আয় / ব্যয় নিবন্ধন' : 'Record Income / Expense'}
              </h3>
              <button type="button" onClick={() => setExpModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateExpense} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={expForm.type}
                  onChange={(e) =>
                    setExpForm({ ...expForm, type: e.target.value as ExpenseRecord['type'] })
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                </select>
                <input
                  required
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  placeholder="Category"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <input
                required
                value={expForm.title}
                onChange={(e) => setExpForm({ ...expForm, title: e.target.value })}
                placeholder={language === 'bn' ? 'বিবরণ' : 'Description'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  min={1}
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })}
                  placeholder="Amount (BDT)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums"
                />
                <input
                  type="date"
                  value={expForm.date}
                  onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <input
                value={expForm.referenceNo}
                onChange={(e) => setExpForm({ ...expForm, referenceNo: e.target.value })}
                placeholder={language === 'bn' ? 'ভাউচার / রেফারেন্স নং (ঐচ্ছিক)' : 'Voucher / Ref No (Optional)'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExpModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-3d-orange rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'সংরক্ষণ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: ENHANCED PRINTABLE QR PAYMENT RECEIPT */}
      {receiptInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="no-print flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'অফিসিয়াল ফি পরিশোধের QR রসিদ' : 'Official QR Payment Receipt'}
              </h3>
              <button
                type="button"
                onClick={() => setReceiptInvoice(null)}
                className="cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div className="print-surface rounded-xl border border-slate-300 p-5 bg-white text-slate-900 text-xs space-y-4">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                <div className="flex items-start gap-3">
                  {data.school?.branding?.logoDataUrl && (
                    <img
                      src={data.school.branding.logoDataUrl}
                      alt="School logo"
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 object-contain shrink-0"
                    />
                  )}
                  <div>
                    <h4 className="font-bold text-base text-slate-950">
                      {data.school?.nameBn || "Dreamer's School & College"}
                    </h4>
                    <p className="text-[11px] text-slate-600">
                      {data.school?.nameEn || "Dreamer's School & College"}
                      {data.school?.eiin ? ` · EIIN: ${data.school.eiin}` : ''}
                    </p>
                    <p className="text-[11px] font-semibold text-orange-700 mt-1">
                      OFFICIAL MONEY RECEIPT · {receiptInvoice.invoiceNo}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <QRCodeSVG value={verifyUrl} size={60} level="M" />
                  <p className="text-[9px] text-slate-500 mt-1">Scan to Verify</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
                <p>
                  <strong>Student:</strong> {receiptInvoice.studentName}
                </p>
                <p>
                  <strong>Code:</strong> <span className="font-mono">{receiptInvoice.studentCode || '—'}</span>
                </p>
                <p>
                  <strong>Class:</strong> {receiptInvoice.className}
                </p>
                <p>
                  <strong>Category:</strong> {receiptInvoice.category} ({receiptInvoice.month || '—'})
                </p>
                <p>
                  <strong>Payment Method:</strong> {receiptInvoice.paymentMethod || 'Unpaid'}
                </p>
                <p>
                  <strong>Date:</strong>{' '}
                  {formatBDDate(receiptInvoice.paidDate || receiptInvoice.dueDate, 'en')}
                </p>
                {receiptInvoice.trxId && (
                  <p className="col-span-2 font-mono">
                    <strong>TrxID:</strong> {receiptInvoice.trxId}
                    {receiptInvoice.senderPhone ? ` · Sender: ${receiptInvoice.senderPhone}` : ''}
                    {receiptInvoice.verifiedBy ? ` · Verified by ${receiptInvoice.verifiedBy}` : ''}
                  </p>
                )}
              </div>

              <div className="border-t border-b border-slate-200 py-3 font-mono tabular-nums space-y-1.5 text-xs">
                {(receiptInvoice.waiverAmount || 0) > 0 && (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>Gross Fee:</span>
                      <span>
                        {formatBDT(
                          receiptInvoice.grossAmount ??
                            receiptInvoice.amount + (receiptInvoice.waiverAmount || 0),
                          'en'
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between text-orange-700">
                      <span>Waiver ({receiptInvoice.waiverType || 'Scholarship'}):</span>
                      <span>-{formatBDT(receiptInvoice.waiverAmount || 0, 'en')}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>Net Payable:</span>
                  <span>{formatBDT(receiptInvoice.amount, 'en')}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Amount Paid:</span>
                  <span>{formatBDT(receiptInvoice.paidAmount, 'en')}</span>
                </div>
                <div className="flex justify-between text-amber-700 font-semibold">
                  <span>Balance Due:</span>
                  <span>
                    {formatBDT(Math.max(0, receiptInvoice.amount - receiptInvoice.paidAmount), 'en')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 pt-3 items-end text-[10px] text-slate-600">
                <div>
                  <div className="h-9" />
                  <div className="border-t border-slate-300 pt-1 text-center">
                    Guardian / Student Signature
                  </div>
                </div>
                <div>
                  <div className="h-9 flex items-end justify-center pb-0.5">
                    {data.school?.branding?.principalSignatureUrl && (
                      <img
                        src={data.school.branding.principalSignatureUrl}
                        alt="Authorized signature"
                        referrerPolicy="no-referrer"
                        className="max-h-9 max-w-[110px] object-contain"
                      />
                    )}
                  </div>
                  <div className="border-t border-slate-300 pt-1 text-center">
                    Accounts Officer / Authorized Sign
                  </div>
                </div>
              </div>
            </div>

            <div className="no-print mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiptInvoice(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-3d-orange inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'রসিদ প্রিন্ট / PDF' : 'Print Receipt'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
