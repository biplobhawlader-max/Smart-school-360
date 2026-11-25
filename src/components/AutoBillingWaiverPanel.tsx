import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Layers,
  Percent,
  Sparkles,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  formatBDDate,
  formatBDT,
  formatNumber,
  getTodayISO,
  toBnDigits,
} from '../lib/utils';
import { FeeInvoice } from '../types';

type WaiverType = NonNullable<FeeInvoice['waiverType']>;

const WAIVER_TYPES: Array<{ value: WaiverType; bn: string; en: string; defaultPct: number }> = [
  { value: 'None', bn: 'মওকুফ নেই', en: 'No Waiver', defaultPct: 0 },
  { value: 'Merit Scholarship', bn: 'মেধাবৃত্তি (Merit)', en: 'Merit Scholarship', defaultPct: 50 },
  { value: 'Sibling Discount', bn: 'সহোদর ছাড় (Sibling)', en: 'Sibling Discount', defaultPct: 25 },
  { value: 'Financial Aid', bn: 'আর্থিক সহায়তা', en: 'Financial Aid', defaultPct: 50 },
  { value: 'Staff Child', bn: 'শিক্ষক/কর্মী সন্তান', en: 'Staff Child', defaultPct: 50 },
  { value: 'Full Free', bn: 'সম্পূর্ণ ফ্রি (১০০%)', en: 'Full Free (100%)', defaultPct: 100 },
];

const MONTHS_OPTIONS = [
  'January 2026',
  'February 2026',
  'March 2026',
  'April 2026',
  'May 2026',
  'June 2026',
  'July 2026',
  'August 2026',
  'September 2026',
  'October 2026',
  'November 2026',
  'December 2026',
];

interface StudentWaiverDraft {
  waiverType: WaiverType;
  waiverPercent: number;
  waiverReason: string;
}

export const AutoBillingWaiverPanel: React.FC = () => {
  const { data, language, effectiveRole, createRecord, updateRecord, logAudit, pushToast } = useSchool();

  const canManageFinance = ['super_admin', 'principal', 'vice_principal', 'admin', 'accountant'].includes(
    effectiveRole
  );

  // Batch billing form state
  const [targetClass, setTargetClass] = useState<string>('Class 9');
  const [category, setCategory] = useState<FeeInvoice['category']>('Tuition');
  const [month, setMonth] = useState<string>('December 2026');
  const [baseAmount, setBaseAmount] = useState<number>(2500);
  const [lateFine, setLateFine] = useState<number>(0);
  const [dueDate, setDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return d.toISOString().slice(0, 10);
  });
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [studentWaivers, setStudentWaivers] = useState<Record<string, StudentWaiverDraft>>({});
  const [generating, setGenerating] = useState<boolean>(false);

  // Existing invoice waiver edit state
  const [waiverEditId, setWaiverEditId] = useState<string | null>(null);
  const [editWaiverType, setEditWaiverType] = useState<WaiverType>('Merit Scholarship');
  const [editWaiverAmount, setEditWaiverAmount] = useState<number>(0);
  const [editWaiverReason, setEditWaiverReason] = useState<string>('');
  const [savingWaiver, setSavingWaiver] = useState<boolean>(false);

  const eligibleStudents = useMemo(() => {
    return data.students
      .filter((s) => s.status === 'Active' && (targetClass === 'All' || s.className === targetClass))
      .sort((a, b) => a.className.localeCompare(b.className) || a.roll - b.roll);
  }, [data.students, targetClass]);

  const existingInvoiceSet = useMemo(() => {
    const set = new Set<string>();
    const cleanMonth = month.trim().toLowerCase();
    data.fees.forEach((f) => {
      if ((f.month || '').trim().toLowerCase() === cleanMonth && f.category === category) {
        set.add(f.studentId);
      }
    });
    return set;
  }, [data.fees, month, category]);

  const previewRows = useMemo(() => {
    return eligibleStudents.map((st) => {
      const alreadyBilled = existingInvoiceSet.has(st.id);
      const draft = studentWaivers[st.id] || {
        waiverType: 'None' as WaiverType,
        waiverPercent: 0,
        waiverReason: '',
      };
      const gross = Math.max(0, Number(baseAmount) || 0) + Math.max(0, Number(lateFine) || 0);
      const pct = Math.max(0, Math.min(100, draft.waiverPercent));
      const waiverAmt = Math.round((gross * pct) / 100);
      const net = Math.max(0, gross - waiverAmt);
      return {
        student: st,
        alreadyBilled,
        willBill: !skipDuplicates || !alreadyBilled,
        gross,
        waiverType: draft.waiverType,
        waiverPercent: pct,
        waiverReason: draft.waiverReason,
        waiverAmt,
        net,
      };
    });
  }, [eligibleStudents, existingInvoiceSet, studentWaivers, baseAmount, lateFine, skipDuplicates]);

  const batchSummary = useMemo(() => {
    const toBill = previewRows.filter((r) => r.willBill);
    const totalGross = toBill.reduce((s, r) => s + r.gross, 0);
    const totalWaiver = toBill.reduce((s, r) => s + r.waiverAmt, 0);
    const totalNet = toBill.reduce((s, r) => s + r.net, 0);
    const skippedCount = previewRows.length - toBill.length;
    return { count: toBill.length, skippedCount, totalGross, totalWaiver, totalNet };
  }, [previewRows]);

  const activeWaiverInvoices = useMemo(() => {
    return data.fees
      .filter((f) => (f.waiverAmount || 0) > 0 || (f.waiverType && f.waiverType !== 'None'))
      .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
  }, [data.fees]);

  const totalScholarshipsGranted = useMemo(() => {
    return activeWaiverInvoices.reduce((s, f) => s + (f.waiverAmount || 0), 0);
  }, [activeWaiverInvoices]);

  const updateStudentWaiver = (studentId: string, nextType: WaiverType, customPct?: number) => {
    const meta = WAIVER_TYPES.find((w) => w.value === nextType);
    setStudentWaivers((prev) => ({
      ...prev,
      [studentId]: {
        waiverType: nextType,
        waiverPercent: customPct !== undefined ? customPct : meta?.defaultPct ?? 0,
        waiverReason: prev[studentId]?.waiverReason || '',
      },
    }));
  };

  const handleGenerateBatchInvoices = async () => {
    if (!canManageFinance || batchSummary.count === 0) return;
    setGenerating(true);
    try {
      const year = data.school?.academicYear || String(new Date().getFullYear());
      let seq = data.fees.length + 1001;
      const toCreate = previewRows.filter((r) => r.willBill);

      for (const row of toCreate) {
        const invNo = `INV-${year}-${seq}`;
        seq += 1;
        const isFullyFree = row.net === 0;
        await createRecord('fees', {
          invoiceNo: invNo,
          studentId: row.student.id,
          studentName: row.student.nameBn,
          studentCode: row.student.studentCode,
          className: row.student.className,
          category,
          month: month.trim().slice(0, 30),
          grossAmount: row.gross,
          waiverAmount: row.waiverAmt,
          waiverType: row.waiverType,
          waiverReason: row.waiverReason.trim().slice(0, 200),
          lateFine: Math.max(0, Number(lateFine) || 0),
          amount: row.net,
          paidAmount: 0,
          dueDate: dueDate || getTodayISO(),
          paidDate: isFullyFree ? getTodayISO() : '',
          paymentMethod: isFullyFree ? 'Cash' : 'Unpaid',
          verificationStatus: 'None',
          status: isFullyFree ? 'Paid' : 'Unpaid',
        });
      }

      await logAudit(
        'BATCH_AUTO_BILLING',
        'Finance',
        `Generated ${toCreate.length} ${category} invoices for ${targetClass} (${month}) — Net ${formatBDT(batchSummary.totalNet, 'en')}, Waivers ${formatBDT(batchSummary.totalWaiver, 'en')}`
      );

      pushToast({
        title:
          language === 'bn'
            ? `${toBnDigits(toCreate.length)}টি মাসিক ইনভয়েস তৈরি হয়েছে`
            : `Generated ${toCreate.length} Monthly Invoices`,
        message:
          language === 'bn'
            ? `নেট বিল: ${formatBDT(batchSummary.totalNet, 'bn')} · মওকুফ: ${formatBDT(batchSummary.totalWaiver, 'bn')}`
            : `Net Billed: ${formatBDT(batchSummary.totalNet, 'en')} · Waivers: ${formatBDT(batchSummary.totalWaiver, 'en')}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'অটো বিলিং ব্যর্থ হয়েছে' : 'Auto-Billing Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setGenerating(false);
    }
  };

  const openWaiverEditor = (inv: FeeInvoice) => {
    setWaiverEditId(inv.id);
    setEditWaiverType(inv.waiverType && inv.waiverType !== 'None' ? inv.waiverType : 'Merit Scholarship');
    setEditWaiverAmount(inv.waiverAmount || 0);
    setEditWaiverReason(inv.waiverReason || '');
  };

  const handleApplyWaiverToExisting = async (inv: FeeInvoice) => {
    if (!canManageFinance) return;
    setSavingWaiver(true);
    try {
      const gross = inv.grossAmount ?? inv.amount + (inv.waiverAmount || 0);
      const safeWaiver = Math.max(0, Math.min(gross, Number(editWaiverAmount) || 0));
      const newNet = Math.max(inv.paidAmount, gross - safeWaiver);
      const actualWaiver = Math.max(0, gross - newNet);
      const nextStatus: FeeInvoice['status'] =
        inv.paidAmount >= newNet ? 'Paid' : inv.paidAmount > 0 ? 'Partial' : inv.status;

      await updateRecord('fees', inv.id, {
        grossAmount: gross,
        waiverAmount: actualWaiver,
        waiverType: actualWaiver > 0 ? editWaiverType : 'None',
        waiverReason: editWaiverReason.trim().slice(0, 200),
        amount: newNet,
        status: nextStatus,
      });

      await logAudit(
        'APPLY_FEE_WAIVER',
        'Finance',
        `Applied ${editWaiverType} (${formatBDT(actualWaiver, 'en')}) on ${inv.invoiceNo}`
      );

      pushToast({
        title: language === 'bn' ? 'স্কলারশিপ / ফি মওকুফ আপডেট হয়েছে' : 'Waiver / Scholarship Updated',
        message: `${inv.invoiceNo} · ${formatBDT(actualWaiver, language)}`,
        type: 'success',
      });
      setWaiverEditId(null);
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'আপডেট ব্যর্থ হয়েছে' : 'Update Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingWaiver(false);
    }
  };

  const unpaidInvoices = useMemo(
    () => data.fees.filter((f) => f.status !== 'Paid').slice(0, 12),
    [data.fees]
  );

  return (
    <div className="space-y-6">
      {/* SECTION 1: AUTO MONTHLY BILLING ENGINE */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl icon-3d-orange flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'স্বয়ংক্রিয় মাসিক বিলিং ও স্কলারশিপ ইঞ্জিন'
                  : 'Automated Monthly Billing & Scholarship Engine'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'এক ক্লিকে পুরো শ্রেণি বা সকল সক্রিয় শিক্ষার্থীর মাসিক ইনভয়েস তৈরি করুন—ডুপ্লিকেট বিল প্রতিরোধ ও শিক্ষার্থীভিত্তিক স্কলারশিপ মওকুফসহ।'
                  : 'Generate monthly invoices for an entire class or all active students in one batch, with duplicate protection and per-student waivers.'}
              </p>
            </div>
          </div>

          {canManageFinance && (
            <button
              type="button"
              disabled={generating || batchSummary.count === 0}
              onClick={() => void handleGenerateBatchInvoices()}
              className="btn-3d-orange inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {generating
                  ? language === 'bn'
                    ? 'বিল তৈরি হচ্ছে...'
                    : 'Generating...'
                  : language === 'bn'
                  ? `${toBnDigits(batchSummary.count)}টি ইনভয়েস একসাথে তৈরি করুন`
                  : `Generate ${batchSummary.count} Invoices`}
              </span>
            </button>
          )}
        </div>

        {/* Billing Configuration Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'শ্রেণি নির্বাচন' : 'Target Class'}
            </label>
            <select
              value={targetClass}
              onChange={(e) => setTargetClass(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
            >
              <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Active Classes'}</option>
              {CLASSES_LIST.map((c) => (
                <option key={c} value={c}>
                  {language === 'bn' ? CLASS_BN[c] || c : c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'ফি খাত' : 'Fee Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FeeInvoice['category'])}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
            >
              <option value="Tuition">Tuition</option>
              <option value="Examination">Examination</option>
              <option value="Transport">Transport</option>
              <option value="Admission">Admission</option>
              <option value="Library Fine">Library Fine</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'বিলিং মাস' : 'Billing Month'}
            </label>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
            >
              {MONTHS_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'মূল ফি (টাকা)' : 'Base Fee (BDT)'}
            </label>
            <input
              type="number"
              min={0}
              max={1000000}
              value={baseAmount}
              onChange={(e) => setBaseAmount(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'জরিমানা / অতিরিক্ত' : 'Late Fine (BDT)'}
            </label>
            <input
              type="number"
              min={0}
              max={50000}
              value={lateFine}
              onChange={(e) => setLateFine(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              {language === 'bn' ? 'শেষ তারিখ' : 'Due Date'}
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Summary Strip & Duplicate Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-y border-slate-200/70 dark:border-slate-800 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300 font-medium">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="accent-orange-600"
            />
            <span>
              {language === 'bn'
                ? `একই মাসে ইতোমধ্যে বিলকৃত শিক্ষার্থী বাদ দিন (${toBnDigits(batchSummary.skippedCount)} জন বাদ)`
                : `Skip students already billed for ${month} (${batchSummary.skippedCount} skipped)`}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
            <span className="text-slate-600 dark:text-slate-400">
              {language === 'bn' ? 'যোগ্য:' : 'To Bill:'}{' '}
              <strong className="text-slate-900 dark:text-white">{formatNumber(batchSummary.count, language)}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {language === 'bn' ? 'মোট মওকুফ:' : 'Waivers:'}{' '}
              <strong className="text-orange-600 dark:text-orange-400">{formatBDT(batchSummary.totalWaiver, language)}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {language === 'bn' ? 'নেট বিল:' : 'Net Total:'}{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{formatBDT(batchSummary.totalNet, language)}</strong>
            </span>
          </div>
        </div>

        {/* Student Preview & Inline Scholarship Waiver Table */}
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          {previewRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {language === 'bn' ? 'এই শ্রেণিতে কোনো সক্রিয় শিক্ষার্থী নেই।' : 'No active students found for this class.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'শিক্ষার্থী ও রোল' : 'Student & Roll'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'স্কলারশিপ / মওকুফ ধরন' : 'Scholarship / Waiver'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'ছাড় (%)' : 'Discount %'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'মওকুফ' : 'Waived'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'প্রদেয় (Net)' : 'Net Payable'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {previewRows.map((row) => (
                  <tr
                    key={row.student.id}
                    className={!row.willBill ? 'opacity-50' : ''}
                  >
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {language === 'bn' ? row.student.nameBn : row.student.nameEn}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {row.student.className} ({row.student.section}) · #{row.student.roll}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        disabled={!canManageFinance || !row.willBill}
                        value={row.waiverType}
                        onChange={(e) =>
                          updateStudentWaiver(row.student.id, e.target.value as WaiverType)
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                      >
                        {WAIVER_TYPES.map((w) => (
                          <option key={w.value} value={w.value}>
                            {language === 'bn' ? w.bn : w.en}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!canManageFinance || !row.willBill || row.waiverType === 'None'}
                        value={row.waiverPercent}
                        onChange={(e) =>
                          updateStudentWaiver(
                            row.student.id,
                            row.waiverType,
                            Math.max(0, Math.min(100, Number(e.target.value) || 0))
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-40"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-orange-600 dark:text-orange-400">
                      {row.waiverAmt > 0 ? `-${formatBDT(row.waiverAmt, language)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatBDT(row.net, language)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {row.alreadyBilled ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {language === 'bn' ? 'ইতোমধ্যে বিলকৃত' : 'Already Billed'}
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {language === 'bn' ? 'বিলের জন্য প্রস্তুত' : 'Ready'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* SECTION 2: SCHOLARSHIP & FEE WAIVER TRACKER */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'স্কলারশিপ ও ফি মওকুফ রেজিস্ট্রি'
                  : 'Scholarship & Fee Waiver Registry'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? `মোট ${toBnDigits(activeWaiverInvoices.length)}টি ইনভয়েসে মওকুফ · মোট বৃত্তি/ছাড়: ${formatBDT(totalScholarshipsGranted, 'bn')}`
                  : `${activeWaiverInvoices.length} waived invoices · Total granted: ${formatBDT(totalScholarshipsGranted, 'en')}`}
              </p>
            </div>
          </div>
        </div>

        {/* Apply Waiver to Existing Unpaid Invoice */}
        {canManageFinance && unpaidInvoices.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'ইনভয়েস ও শিক্ষার্থী' : 'Invoice & Student'}</th>
                  <th className="py-2.5 px-3 font-semibold">{language === 'bn' ? 'ধরন / মাস' : 'Category / Month'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'বর্তমান মওকুফ' : 'Current Waiver'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'নেট বিল' : 'Net Bill'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">{language === 'bn' ? 'কার্যক্রম' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {unpaidInvoices.map((inv) => {
                  const isEditing = waiverEditId === inv.id;
                  return (
                    <tr key={inv.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-mono font-bold text-slate-900 dark:text-white">{inv.invoiceNo}</p>
                        <p className="text-[11px] text-slate-500">
                          {inv.studentName} · {inv.className}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {inv.category} · {inv.month || formatBDDate(inv.dueDate, language)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {isEditing ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <select
                              value={editWaiverType}
                              onChange={(e) => setEditWaiverType(e.target.value as WaiverType)}
                              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                            >
                              {WAIVER_TYPES.filter((w) => w.value !== 'None').map((w) => (
                                <option key={w.value} value={w.value}>
                                  {language === 'bn' ? w.bn : w.en}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={editWaiverAmount}
                              onChange={(e) => setEditWaiverAmount(Math.max(0, Number(e.target.value) || 0))}
                              placeholder="BDT"
                              className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono"
                            />
                            <input
                              value={editWaiverReason}
                              onChange={(e) => setEditWaiverReason(e.target.value)}
                              placeholder={language === 'bn' ? 'কারণ' : 'Reason'}
                              className="w-28 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                            />
                          </div>
                        ) : (inv.waiverAmount || 0) > 0 ? (
                          <span className="text-orange-600 dark:text-orange-400 font-semibold">
                            {formatBDT(inv.waiverAmount || 0, language)} ({inv.waiverType})
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                        {formatBDT(inv.amount, language)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingWaiver}
                              onClick={() => void handleApplyWaiverToExisting(inv)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 text-white px-2.5 py-1 font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{language === 'bn' ? 'সংরক্ষণ' : 'Save'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setWaiverEditId(null)}
                              className="rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 cursor-pointer"
                            >
                              {language === 'bn' ? 'বাতিল' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openWaiverEditor(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/30 px-2.5 py-1 font-semibold text-orange-700 dark:text-orange-300 whitespace-nowrap cursor-pointer"
                          >
                            <Percent className="w-3.5 h-3.5" />
                            <span>{language === 'bn' ? 'মওকুফ / বৃত্তি' : 'Apply Waiver'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {unpaidInvoices.length === 0 && (
          <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Users className="w-4 h-4" />
            <span>
              {language === 'bn'
                ? 'সকল ইনভয়েস পরিশোধিত। নতুন মাসিক বিল তৈরি করলে এখানে বৃত্তি/মওকুফ পরিচালনা করতে পারবেন।'
                : 'All invoices are paid. Generate monthly invoices above to configure waivers.'}
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
