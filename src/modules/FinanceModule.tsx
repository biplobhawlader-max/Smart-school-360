import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  Receipt,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { exportToExcel, formatBDDate, formatBDT, getTodayISO } from '../lib/utils';
import { ExpenseRecord, FeeInvoice } from '../types';

export const FinanceModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, logAudit, pushToast, effectiveRole } = useSchool();
  const [tab, setTab] = useState<'fees' | 'expenses' | 'gateways'>('fees');
  const [feeModal, setFeeModal] = useState(false);
  const [expModal, setExpModal] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<FeeInvoice | null>(null);

  const [feeForm, setFeeForm] = useState({
    studentId: data.students[0]?.id || '',
    category: 'Tuition' as FeeInvoice['category'],
    month: 'November 2026',
    amount: 3500,
    dueDate: getTodayISO(),
  });

  const [expForm, setExpForm] = useState({
    type: 'Expense' as ExpenseRecord['type'],
    category: 'Utilities & Internet',
    title: '',
    amount: 0,
    date: getTodayISO(),
    referenceNo: '',
  });

  const canManageFinance = ['super_admin', 'principal', 'vice_principal', 'admin', 'accountant'].includes(effectiveRole);

  const totals = useMemo(() => {
    const feeCollected = data.fees.reduce((s, f) => s + f.paidAmount, 0);
    const feeDue = data.fees.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0);
    const otherIncome = data.expenses.filter((e) => e.type === 'Income').reduce((s, e) => s + e.amount, 0);
    const totalExpense = data.expenses.filter((e) => e.type === 'Expense').reduce((s, e) => s + e.amount, 0);
    return { feeCollected, feeDue, totalIncome: feeCollected + otherIncome, totalExpense };
  }, [data.fees, data.expenses]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = data.students.find((s) => s.id === feeForm.studentId) || data.students[0];
    if (!st) return;
    const invNo = `INV-2026-${1001 + data.fees.length}`;
    try {
      await createRecord('fees', {
        invoiceNo: invNo,
        studentId: st.id,
        studentName: st.nameBn,
        studentCode: st.studentCode,
        className: st.className,
        category: feeForm.category,
        month: feeForm.month,
        amount: Math.max(0, Number(feeForm.amount) || 0),
        paidAmount: 0,
        dueDate: feeForm.dueDate,
        paidDate: '',
        paymentMethod: 'Unpaid',
        status: 'Unpaid',
      });
      await logAudit('CREATE_INVOICE', 'Finance', `Generated ${invNo} (${formatBDT(feeForm.amount, 'en')}) for ${st.nameEn}`);
      pushToast({ title: language === 'bn' ? `ইনভয়েস ${invNo} তৈরি হয়েছে` : `Invoice ${invNo} created`, type: 'success' });
      setFeeModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleCollectCashOrBank = async (inv: FeeInvoice, method: 'Cash' | 'Bank') => {
    try {
      await updateRecord('fees', inv.id, {
        paidAmount: inv.amount,
        paidDate: getTodayISO(),
        paymentMethod: method,
        status: 'Paid',
      });
      await logAudit('COLLECT_FEE', 'Finance', `Collected ${formatBDT(inv.amount, 'en')} via ${method} for ${inv.invoiceNo}`);
      pushToast({
        title: language === 'bn' ? `${inv.invoiceNo} পরিশোধিত (${method})` : `${inv.invoiceNo} marked Paid (${method})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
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
      await logAudit('RECORD_LEDGER', 'Finance', `Recorded ${expForm.type}: ${expForm.title} (${formatBDT(expForm.amount, 'en')})`);
      pushToast({ title: language === 'bn' ? 'হিসাব এন্ট্রি সংরক্ষিত হয়েছে' : 'Ledger entry recorded', type: 'success' });
      setExpModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleExportStatement = () => {
    exportToExcel(
      'smart-school-360-fee-statement.xls',
      'Smart School 360 - Fee Collection Statement (BDT)',
      ['Invoice', 'Student', 'Class', 'Category', 'Amount (BDT)', 'Paid (BDT)', 'Due (BDT)', 'Status', 'Method'],
      data.fees.map((f) => [
        f.invoiceNo,
        f.studentName,
        f.className,
        f.category,
        f.amount,
        f.paidAmount,
        Math.max(0, f.amount - f.paidAmount),
        f.status,
        f.paymentMethod || 'Unpaid',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'হিসাবরক্ষণ, ফি আদায় ও আর্থিক প্রতিবেদন (BDT)' : 'Accounts, Fee Collection & Finance (BDT)'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'টিউশন ফি, ভর্তি ফি, পরীক্ষার ফি, বকেয়া ট্র্যাকিং ও প্রিন্টযোগ্য রসিদ'
              : 'Tuition, admission, exam & transport fee ledgers with printable receipts'}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          {[
            { id: 'fees', label: language === 'bn' ? 'শিক্ষার্থী ফি' : 'Fee Ledger', icon: Receipt },
            { id: 'expenses', label: language === 'bn' ? 'আয়-ব্যয় হিসাব' : 'Income & Expense', icon: TrendingUp },
            { id: 'gateways', label: language === 'bn' ? 'বিকাশ / নগদ / SSL' : 'Payment Gateways', icon: CreditCard },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Finance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500">{language === 'bn' ? 'মোট ফি আদায়' : 'Fee Collected'}</p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatBDT(totals.feeCollected, language)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500">{language === 'bn' ? 'বকেয়া ফি' : 'Outstanding Dues'}</p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatBDT(totals.feeDue, language)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500">{language === 'bn' ? 'সর্বমোট আয়' : 'Total Income'}</p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {formatBDT(totals.totalIncome, language)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500">{language === 'bn' ? 'সর্বমোট ব্যয়' : 'Total Expenditure'}</p>
          <p className="mt-2 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatBDT(totals.totalExpense, language)}
          </p>
        </div>
      </div>

      {tab === 'fees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleExportStatement}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Excel Statement
            </button>
            {canManageFinance && (
              <button
                type="button"
                onClick={() => {
                  setFeeForm((prev) => ({ ...prev, studentId: data.students[0]?.id || '' }));
                  setFeeModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'নতুন ফি ইনভয়েস' : 'Generate Invoice'}
              </button>
            )}
          </div>

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'ইনভয়েস ও শিক্ষার্থী' : 'Invoice & Student'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'খাত ও মাস' : 'Category'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'মোট ফি' : 'Amount'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'পরিশোধিত' : 'Paid'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'আদায় / রসিদ' : 'Collect / Receipt'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.fees.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{inv.invoiceNo}</p>
                        <p className="font-semibold text-slate-900 dark:text-white">{inv.studentName}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        <p className="font-medium">{inv.category}</p>
                        <p className="text-slate-500">{inv.month} · Due {formatBDDate(inv.dueDate, language)}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatBDT(inv.amount, language)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatBDT(inv.paidAmount, language)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold ${
                            inv.status === 'Paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : inv.status === 'Overdue'
                              ? 'text-red-600 dark:text-red-400'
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
                                onClick={() => void handleCollectCashOrBank(inv, 'Cash')}
                                className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-xs font-semibold"
                              >
                                {language === 'bn' ? 'নগদ আদায়' : 'Cash'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCollectCashOrBank(inv, 'Bank')}
                                className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {language === 'bn' ? 'ব্যাংক' : 'Bank'}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptInvoice(inv)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            title="Print Receipt"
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

      {tab === 'expenses' && (
        <div className="space-y-4">
          {canManageFinance && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setExpModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'আয় / ব্যয় এন্ট্রি' : 'Add Income / Expense'}
              </button>
            </div>
          )}
          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {data.expenses.map((ex) => (
              <div key={ex.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {ex.type === 'Income' ? (
                    <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-red-500 shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{ex.title}</p>
                    <p className="text-xs text-slate-500">
                      {ex.category} · {formatBDDate(ex.date, language)} · Ref: {ex.referenceNo || '—'}
                    </p>
                  </div>
                </div>
                <span className={`font-mono tabular-nums font-bold text-sm ${ex.type === 'Income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {ex.type === 'Income' ? '+' : '-'}{formatBDT(ex.amount, language)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'gateways' && (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl border border-amber-300/70 dark:border-amber-800/70 p-5 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <p className="font-bold text-slate-900 dark:text-white text-sm">
                {language === 'bn'
                  ? 'অনলাইন পেমেন্ট গেটওয়ে আর্কিটেকচার (bKash · Nagad · SSLCommerz)'
                  : 'Online Payment Gateway Integration Architecture (bKash · Nagad · SSLCommerz)'}
              </p>
              <p className="mt-1">
                {language === 'bn'
                  ? 'নিরাপত্তার স্বার্থে কোনো ভুয়া বা সিমুলেটেড পেমেন্ট সাফল্য এখানে যুক্ত করা হয়নি। মার্চেন্ট API কী ও IPN ওয়েবহুক সার্ভার এনভায়রনমেন্টে কনফিগার করলেই সরাসরি অনলাইন ফি আদায় সক্রিয় হবে।'
                  : 'Real transactions are never simulated. Configure live merchant credentials and IPN webhooks in server environment variables to activate automated online fee collection.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { name: 'bKash Tokenized Checkout', env: 'BKASH_APP_KEY / BKASH_APP_SECRET', webhook: '/api/payments/bkash/callback' },
              { name: 'Nagad Merchant API', env: 'NAGAD_MERCHANT_ID / NAGAD_PRIVATE_KEY', webhook: '/api/payments/nagad/callback' },
              { name: 'SSLCommerz Bangladesh', env: 'SSLCZ_STORE_ID / SSLCZ_STORE_PASS', webhook: '/api/payments/sslcommerz/ipn' },
            ].map((gw) => (
              <div key={gw.name} className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{gw.name}</h3>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Architecture Ready · Awaiting Live Merchant Keys
                </p>
                <p className="text-[11px] font-mono text-slate-500">Env: {gw.env}</p>
                <p className="text-[11px] font-mono text-slate-500">Callback: {gw.webhook}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invoice Modal */}
      {feeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'নতুন ফি ইনভয়েস তৈরি' : 'Generate Fee Invoice'}</h3>
              <button type="button" onClick={() => setFeeModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateInvoice} className="mt-4 space-y-3 text-sm">
              <select value={feeForm.studentId} onChange={(e) => setFeeForm({ ...feeForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                {data.students.map((s) => <option key={s.id} value={s.id}>{s.nameBn} ({s.className})</option>)}
              </select>
              <select value={feeForm.category} onChange={(e) => setFeeForm({ ...feeForm, category: e.target.value as FeeInvoice['category'] })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="Tuition">Tuition</option>
                <option value="Admission">Admission</option>
                <option value="Examination">Examination</option>
                <option value="Transport">Transport</option>
                <option value="Library Fine">Library Fine</option>
                <option value="Other">Other</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" min={0} value={feeForm.amount} onChange={(e) => setFeeForm({ ...feeForm, amount: Number(e.target.value) })} placeholder="Amount (BDT)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                <input type="date" value={feeForm.dueDate} onChange={(e) => setFeeForm({ ...feeForm, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <input value={feeForm.month} onChange={(e) => setFeeForm({ ...feeForm, month: e.target.value })} placeholder="Month (e.g. November 2026)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFeeModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">Generate</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Modal */}
      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'আয় / ব্যয় নিবন্ধন' : 'Record Income / Expense'}</h3>
              <button type="button" onClick={() => setExpModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateExpense} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select value={expForm.type} onChange={(e) => setExpForm({ ...expForm, type: e.target.value as ExpenseRecord['type'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                </select>
                <input required value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} placeholder="Category" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <input required value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} placeholder={language === 'bn' ? 'বিবরণ' : 'Description'} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" min={1} value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: Number(e.target.value) })} placeholder="Amount (BDT)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                <input type="date" value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExpModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Payment Receipt */}
      {receiptInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="no-print flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">{language === 'bn' ? 'ফি পরিশোধের রসিদ' : 'Official Payment Receipt'}</h3>
              <button type="button" onClick={() => setReceiptInvoice(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="print-surface rounded-xl border border-slate-300 p-5 bg-white text-slate-900 text-xs space-y-3">
              <div className="text-center border-b border-slate-200 pb-3">
                <h4 className="font-bold text-base text-blue-900">{data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'}</h4>
                <p className="text-slate-500">Money Receipt · {receiptInvoice.invoiceNo}</p>
              </div>
              <div className="space-y-1">
                <p><strong>Student:</strong> {receiptInvoice.studentName} ({receiptInvoice.studentCode})</p>
                <p><strong>Class:</strong> {receiptInvoice.className} · <strong>Category:</strong> {receiptInvoice.category}</p>
                <p><strong>Month:</strong> {receiptInvoice.month} · <strong>Method:</strong> {receiptInvoice.paymentMethod || 'Unpaid'}</p>
              </div>
              <div className="border-t border-slate-200 pt-3 font-mono space-y-1">
                <div className="flex justify-between"><span>Total Billed:</span><span>{formatBDT(receiptInvoice.amount, 'en')}</span></div>
                <div className="flex justify-between text-emerald-700 font-bold"><span>Amount Paid:</span><span>{formatBDT(receiptInvoice.paidAmount, 'en')}</span></div>
                <div className="flex justify-between text-amber-700"><span>Balance Due:</span><span>{formatBDT(Math.max(0, receiptInvoice.amount - receiptInvoice.paidAmount), 'en')}</span></div>
              </div>
            </div>
            <div className="no-print mt-4 flex justify-end">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">
                <Printer className="w-3.5 h-3.5" /> {language === 'bn' ? 'রসিদ প্রিন্ট / PDF' : 'Print Receipt'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
