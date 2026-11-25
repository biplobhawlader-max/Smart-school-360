import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MessageSquare,
  Send,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  formatBDDate,
  formatBDT,
  getTodayISO,
  toBnDigits,
} from '../lib/utils';
import { FeeInvoice } from '../types';

export const MobilePaymentVerifyPanel: React.FC = () => {
  const { data, language, effectiveRole, profile, updateRecord, logAudit, pushToast } = useSchool();

  const canManageFinance = ['super_admin', 'principal', 'vice_principal', 'admin', 'accountant'].includes(
    effectiveRole
  );

  // Submit bKash/Nagad TrxID form (works for Parents, Students, and Desk Staff)
  const unpaidInvoices = useMemo(
    () => data.fees.filter((f) => f.status !== 'Paid'),
    [data.fees]
  );

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(() => unpaidInvoices[0]?.id || '');
  const [walletMethod, setWalletMethod] = useState<'bKash' | 'Nagad' | 'Rocket' | 'Bank'>('bKash');
  const [senderPhone, setSenderPhone] = useState<string>('');
  const [trxId, setTrxId] = useState<string>('');
  const [submittedAmount, setSubmittedAmount] = useState<number>(0);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Verification filter
  const [verifyFilter, setVerifyFilter] = useState<'Pending Verification' | 'Verified' | 'Rejected' | 'All'>(
    'Pending Verification'
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // Defaulter reminder filters
  const [dueClassFilter, setDueClassFilter] = useState<string>('All');
  const [overdueOnly, setOverdueOnly] = useState<boolean>(false);

  const activeInvoiceForSubmit = useMemo(() => {
    return (
      unpaidInvoices.find((f) => f.id === selectedInvoiceId) || unpaidInvoices[0] || null
    );
  }, [unpaidInvoices, selectedInvoiceId]);

  const effectiveAmount =
    submittedAmount > 0
      ? submittedAmount
      : activeInvoiceForSubmit
      ? Math.max(0, activeInvoiceForSubmit.amount - activeInvoiceForSubmit.paidAmount)
      : 0;

  const trxQueue = useMemo(() => {
    return data.fees
      .filter((f) => {
        const hasTrx = Boolean(f.trxId) || (f.verificationStatus && f.verificationStatus !== 'None');
        if (!hasTrx) return false;
        if (verifyFilter === 'All') return true;
        return f.verificationStatus === verifyFilter;
      })
      .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
  }, [data.fees, verifyFilter]);

  const pendingCount = useMemo(
    () => data.fees.filter((f) => f.verificationStatus === 'Pending Verification').length,
    [data.fees]
  );

  // Grouped Defaulters for Due Reminder Center
  const todayIso = getTodayISO();
  const defaulters = useMemo(() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        studentCode: string;
        className: string;
        guardianName: string;
        guardianPhone: string;
        dueTotal: number;
        invoiceCount: number;
        invoiceNos: string[];
        oldestDueDate: string;
        hasOverdue: boolean;
      }
    >();

    for (const inv of data.fees) {
      const due = Math.max(0, inv.amount - inv.paidAmount);
      if (due <= 0 || inv.status === 'Paid') continue;
      if (dueClassFilter !== 'All' && inv.className !== dueClassFilter) continue;
      const isOverdue = inv.status === 'Overdue' || (inv.dueDate && inv.dueDate < todayIso);
      if (overdueOnly && !isOverdue) continue;

      const st = data.students.find((s) => s.id === inv.studentId);
      const existing = map.get(inv.studentId);
      if (!existing) {
        map.set(inv.studentId, {
          studentId: inv.studentId,
          studentName: language === 'bn' ? st?.nameBn || inv.studentName : st?.nameEn || inv.studentName,
          studentCode: st?.studentCode || inv.studentCode || '',
          className: inv.className,
          guardianName: st?.guardianName || 'Guardian',
          guardianPhone: st?.guardianPhone || '',
          dueTotal: due,
          invoiceCount: 1,
          invoiceNos: [inv.invoiceNo],
          oldestDueDate: inv.dueDate,
          hasOverdue: Boolean(isOverdue),
        });
      } else {
        existing.dueTotal += due;
        existing.invoiceCount += 1;
        existing.invoiceNos.push(inv.invoiceNo);
        if (inv.dueDate < existing.oldestDueDate) existing.oldestDueDate = inv.dueDate;
        if (isOverdue) existing.hasOverdue = true;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.dueTotal - a.dueTotal);
  }, [data.fees, data.students, dueClassFilter, overdueOnly, todayIso, language]);

  const handleSubmitTrx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoiceForSubmit) return;
    if (!trxId.trim()) return;
    setSubmitting(true);
    try {
      const remaining = Math.max(0, activeInvoiceForSubmit.amount - activeInvoiceForSubmit.paidAmount);
      const claimed = Math.max(1, Math.min(remaining, effectiveAmount || remaining));

      await updateRecord('fees', activeInvoiceForSubmit.id, {
        paymentMethod: walletMethod,
        trxId: trxId.trim().toUpperCase().slice(0, 60),
        senderPhone: senderPhone.trim().slice(0, 30),
        submittedAmount: claimed,
        verificationStatus: 'Pending Verification',
      });

      await logAudit(
        'SUBMIT_MOBILE_TRX',
        'Finance',
        `Submitted ${walletMethod} TrxID ${trxId.trim().toUpperCase()} (${formatBDT(claimed, 'en')}) for ${activeInvoiceForSubmit.invoiceNo}`
      );

      pushToast({
        title:
          language === 'bn'
            ? `${walletMethod} TrxID যাচাইয়ের জন্য জমা হয়েছে`
            : `${walletMethod} TrxID Submitted for Verification`,
        message: `${activeInvoiceForSubmit.invoiceNo} · TrxID: ${trxId.trim().toUpperCase()}`,
        type: 'success',
      });
      setTrxId('');
      setSenderPhone('');
      setSubmittedAmount(0);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'TrxID জমা ব্যর্থ হয়েছে' : 'Failed to Submit TrxID',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveTrx = async (inv: FeeInvoice) => {
    if (!canManageFinance) return;
    setBusyId(inv.id);
    try {
      const remaining = Math.max(0, inv.amount - inv.paidAmount);
      const credit = Math.min(remaining, inv.submittedAmount || remaining);
      const nextPaid = Math.min(inv.amount, inv.paidAmount + credit);
      const nextStatus: FeeInvoice['status'] = nextPaid >= inv.amount ? 'Paid' : 'Partial';

      await updateRecord('fees', inv.id, {
        paidAmount: nextPaid,
        paidDate: getTodayISO(),
        verificationStatus: 'Verified',
        verifiedBy: (profile?.displayName || 'Accountant').slice(0, 120),
        status: nextStatus,
      });

      await logAudit(
        'VERIFY_MOBILE_TRX',
        'Finance',
        `Verified ${inv.paymentMethod} TrxID ${inv.trxId || ''} (${formatBDT(credit, 'en')}) for ${inv.invoiceNo}`
      );

      pushToast({
        title: language === 'bn' ? 'TrxID ভেরিফাই ও ফি গ্রহণ সম্পন্ন!' : 'TrxID Verified & Payment Credited!',
        message: `${inv.invoiceNo} · ${formatBDT(credit, language)} (${nextStatus})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'যাচাই ব্যর্থ হয়েছে' : 'Verification Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectTrx = async (inv: FeeInvoice) => {
    if (!canManageFinance) return;
    setBusyId(inv.id);
    try {
      await updateRecord('fees', inv.id, {
        verificationStatus: 'Rejected',
        verifiedBy: (profile?.displayName || 'Accountant').slice(0, 120),
      });
      await logAudit(
        'REJECT_MOBILE_TRX',
        'Finance',
        `Rejected ${inv.paymentMethod} TrxID ${inv.trxId || ''} for ${inv.invoiceNo}`
      );
      pushToast({
        title: language === 'bn' ? 'TrxID বাতিল করা হয়েছে' : 'TrxID Marked Rejected',
        message: `${inv.invoiceNo} · ${inv.trxId || ''}`,
        type: 'warning',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const schoolTitle =
    language === 'bn'
      ? data.school?.nameBn || 'Smart School 360'
      : data.school?.nameEn || 'Smart School 360';

  const buildReminderMessage = (d: (typeof defaulters)[number]) => {
    if (language === 'bn') {
      return `সম্মানিত অভিভাবক (${d.guardianName}), ${schoolTitle}-এর শিক্ষার্থী ${d.studentName} (${CLASS_BN[d.className] || d.className})-এর ${formatBDT(d.dueTotal, 'bn')} ফি বকেয়া রয়েছে (ইনভয়েস: ${d.invoiceNos.join(', ')})। অনুগ্রহ করে বিকাশ/নগদ বা স্কুল কাউন্টারে দ্রুত পরিশোধ করুন। ধন্যবাদ।`;
    }
    return `Dear ${d.guardianName}, student ${d.studentName} (${d.className}) at ${schoolTitle} has an outstanding fee balance of ${formatBDT(d.dueTotal, 'en')} (Invoices: ${d.invoiceNos.join(', ')}). Kindly settle via bKash/Nagad or school accounts desk. Thank you.`;
  };

  const normalizeBdPhoneForWhatsApp = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('880')) return digits;
    if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
    return digits;
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title: label, type: 'success' });
    } catch {
      pushToast({ title: label, message: text.slice(0, 100), type: 'info' });
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: SUBMIT BKASH / NAGAD TRXID FORM */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {language === 'bn'
                ? 'বিকাশ / নগদ / রকেট পেমেন্ট TrxID জমা দিন'
                : 'Submit bKash / Nagad / Rocket Payment TrxID'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {language === 'bn'
                ? 'অভিভাবক বা ক্যাশ ডেস্ক থেকে মোবাইল ব্যাংকিং ট্রানজেকশন আইডি (TrxID) জমা দিন; হিসাবরক্ষক যাচাই করে ১ ক্লিকে রসিদ অনুমোদন করবেন।'
                : 'Guardians or accounts desk can submit a mobile wallet TrxID for verification; the accountant approves and credits the invoice in 1 click.'}
            </p>
          </div>
        </div>

        {unpaidInvoices.length === 0 ? (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold py-2">
            {language === 'bn' ? 'কোনো বকেয়া ইনভয়েস নেই!' : 'No unpaid invoices pending.'}
          </p>
        ) : (
          <form onSubmit={handleSubmitTrx} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
            <div className="lg:col-span-2">
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'বকেয়া ইনভয়েস নির্বাচন *' : 'Select Unpaid Invoice *'}
              </label>
              <select
                value={activeInvoiceForSubmit?.id || ''}
                onChange={(e) => {
                  setSelectedInvoiceId(e.target.value);
                  const found = unpaidInvoices.find((x) => x.id === e.target.value);
                  if (found) setSubmittedAmount(Math.max(0, found.amount - found.paidAmount));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              >
                {unpaidInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNo} — {inv.studentName} (Due {formatBDT(Math.max(0, inv.amount - inv.paidAmount), 'en')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'মাধ্যম' : 'Method'}
              </label>
              <select
                value={walletMethod}
                onChange={(e) => setWalletMethod(e.target.value as typeof walletMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
              >
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
                <option value="Rocket">Rocket</option>
                <option value="Bank">Bank Transfer</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'প্রেরকের নম্বর' : 'Sender Phone'}
              </label>
              <input
                required
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'ট্রানজেকশন আইডি (TrxID) *' : 'Transaction ID (TrxID) *'}
              </label>
              <input
                required
                value={trxId}
                onChange={(e) => setTrxId(e.target.value)}
                placeholder="e.g. BK94X8M2P1"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'টাকা (BDT)' : 'Amount'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={effectiveAmount}
                  onChange={(e) => setSubmittedAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'জমা দিন' : 'Submit'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* SECTION 2: TRXID VERIFICATION QUEUE */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'bn'
                ? `বিকাশ / নগদ TrxID যাচাই ডেস্ক (${toBnDigits(pendingCount)}টি অপেক্ষমাণ)`
                : `Mobile Payment TrxID Verification Queue (${pendingCount} Pending)`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'অ্যাকাউন্টে টাকা নিশ্চিত হয়ে অনুমোদন করলে স্বয়ংক্রিয়ভাবে ইনভয়েস পরিশোধিত হবে।'
                : 'Confirm receipt in merchant account and approve to automatically credit the invoice.'}
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-xs">
            {(
              [
                ['Pending Verification', 'অপেক্ষমাণ', 'Pending'],
                ['Verified', 'যাচাইকৃত', 'Verified'],
                ['Rejected', 'বাতিল', 'Rejected'],
                ['All', 'সব', 'All'],
              ] as Array<[typeof verifyFilter, string, string]>
            ).map(([key, bn, en]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVerifyFilter(key)}
                className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                  verifyFilter === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {language === 'bn' ? bn : en}
              </button>
            ))}
          </div>
        </div>

        {trxQueue.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {language === 'bn'
              ? 'এই ফিল্টারে কোনো মোবাইল পেমেন্ট TrxID রেকর্ড নেই।'
              : 'No mobile payment TrxID records match this filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'ইনভয়েস ও শিক্ষার্থী' : 'Invoice & Student'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'মাধ্যম ও নম্বর' : 'Wallet & Phone'}</th>
                  <th className="py-2.5 px-3 font-semibold">TrxID</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'জমাকৃত / বকেয়া' : 'Claimed / Due'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'যাচাই অবস্থা' : 'Verification'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'সিদ্ধান্ত' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {trxQueue.map((inv) => {
                  const due = Math.max(0, inv.amount - inv.paidAmount);
                  const isBusy = busyId === inv.id;
                  return (
                    <tr key={inv.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-slate-900 dark:text-white">{inv.invoiceNo}</p>
                        <p className="text-[11px] text-slate-500">
                          {inv.studentName} · {inv.className}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{inv.paymentMethod}</p>
                        <p className="font-mono text-[11px] text-slate-500">{inv.senderPhone || '—'}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => void handleCopyText(inv.trxId || '', 'TrxID Copied')}
                          className="inline-flex items-center gap-1 font-mono font-bold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                        >
                          <span>{inv.trxId || '—'}</span>
                          <Copy className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatBDT(inv.submittedAmount || inv.paidAmount, language)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {language === 'bn' ? 'বকেয়া:' : 'Due:'} {formatBDT(due, language)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            inv.verificationStatus === 'Verified'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : inv.verificationStatus === 'Rejected'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {inv.verificationStatus}
                        </span>
                        {inv.verifiedBy && (
                          <p className="text-[11px] text-slate-500">{inv.verifiedBy}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {canManageFinance && inv.verificationStatus === 'Pending Verification' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApproveTrx(inv)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{language === 'bn' ? 'অনুমোদন' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRejectTrx(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-2.5 py-1.5 font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{language === 'bn' ? 'বাতিল' : 'Reject'}</span>
                            </button>
                          </div>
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
      </section>

      {/* SECTION 3: DEFAULTER DUE REMINDER CENTER (SMS / WHATSAPP) */}
      {canManageFinance && (
        <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn'
                    ? `বকেয়া ফি রিমাইন্ডার সেন্টার (${toBnDigits(defaulters.length)} জন শিক্ষার্থী)`
                    : `Outstanding Fee Due Reminder Center (${defaulters.length} Students)`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'অভিভাবকদের বাংলা/ইংরেজি SMS কপি করুন অথবা ১ ক্লিকে WhatsApp বকেয়া নোটিশ পাঠান।'
                    : 'Copy bilingual due SMS reminders or launch 1-click WhatsApp guardian messages.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={dueClassFilter}
                onChange={(e) => setDueClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2">
                <input
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(e) => setOverdueOnly(e.target.checked)}
                  className="accent-orange-600"
                />
                <span>{language === 'bn' ? 'শুধু মেয়াদোত্তীর্ণ' : 'Overdue Only'}</span>
              </label>

              {defaulters.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        defaulters
                          .map((d) => d.guardianPhone)
                          .filter(Boolean)
                          .join(', '),
                        language === 'bn' ? 'সকল অভিভাবকের নম্বর কপি হয়েছে' : 'All Guardian Phones Copied'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'সব নম্বর কপি' : 'Copy Phones'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportToCSV(
                        `fee_defaulters_${todayIso}.csv`,
                        ['Student', 'Code', 'Class', 'Guardian', 'Phone', 'Total Due (BDT)', 'Invoices', 'Oldest Due Date'],
                        defaulters.map((d) => [
                          d.studentName,
                          d.studentCode,
                          d.className,
                          d.guardianName,
                          d.guardianPhone,
                          d.dueTotal,
                          d.invoiceNos.join(' | '),
                          d.oldestDueDate,
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {defaulters.length === 0 ? (
            <div className="py-6 text-center text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
              {language === 'bn'
                ? 'এই ফিল্টারে কোনো বকেয়া শিক্ষার্থী নেই!'
                : 'No students with outstanding dues match this filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শিক্ষার্থী ও শ্রেণি' : 'Student & Class'}</th>
                    <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'অভিভাবক ও ফোন' : 'Guardian & Phone'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'মোট বকেয়া' : 'Total Due'}</th>
                    <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শেষ তারিখ' : 'Oldest Due'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'রিমাইন্ডার' : 'Send Reminder'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {defaulters.map((d) => {
                    const msg = buildReminderMessage(d);
                    const waPhone = normalizeBdPhoneForWhatsApp(d.guardianPhone);
                    return (
                      <tr key={d.studentId}>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-slate-900 dark:text-white">{d.studentName}</p>
                          <p className="text-[11px] text-slate-500">
                            {language === 'bn' ? CLASS_BN[d.className] || d.className : d.className} ·{' '}
                            {d.invoiceCount} {language === 'bn' ? 'টি বিল' : 'inv'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{d.guardianName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{d.guardianPhone || '—'}</p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                          {formatBDT(d.dueTotal, language)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          <span className={d.hasOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
                            {formatBDDate(d.oldestDueDate, language)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyText(
                                  msg,
                                  language === 'bn' ? 'বকেয়া SMS কপি হয়েছে' : 'Due Reminder SMS Copied'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>{language === 'bn' ? 'SMS কপি' : 'Copy SMS'}</span>
                            </button>
                            {waPhone && (
                              <a
                                href={`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 font-semibold whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
