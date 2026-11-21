import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  FileText,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  DEFAULT_EXAM_RESULT_CONFIG,
  evaluateSubjectResult,
  EXAM_SETUP_PRESETS,
  resolveExamResultConfig,
} from '../lib/examConfig';
import { DEFAULT_NCTB_GRADING } from '../lib/utils';
import { AssessmentComponent, ExamResultConfig, GradeRule } from '../types';

interface Props {
  canEdit: boolean;
  gradingScale: GradeRule[];
  onApplyPresetScale?: (scale: GradeRule[]) => void;
}

export const ExamResultSetupPanel: React.FC<Props> = ({
  canEdit,
  gradingScale,
  onApplyPresetScale,
}) => {
  const { data, language, updateSchoolSettings, logAudit, pushToast } = useSchool();

  const savedConfig = useMemo(
    () => resolveExamResultConfig(data.school?.examResultConfig),
    [data.school?.examResultConfig]
  );

  const [config, setConfig] = useState<ExamResultConfig>(savedConfig);
  const [activeScale, setActiveScale] = useState<GradeRule[]>(gradingScale);
  const [saving, setSaving] = useState(false);

  // Live sandbox simulator inputs
  const [simScores, setSimScores] = useState({ cq: 38, mcq: 19, practical: 22, sba: 16 });

  useEffect(() => {
    setConfig(savedConfig);
  }, [savedConfig]);

  useEffect(() => {
    setActiveScale(gradingScale);
  }, [gradingScale]);

  const enabledComponents = useMemo(
    () => config.components.filter((c) => c.enabled),
    [config.components]
  );

  const totalFullMarks = useMemo(
    () => enabledComponents.reduce((sum, c) => sum + (Number(c.maxMarks) || 0), 0),
    [enabledComponents]
  );

  const totalComponentPass = useMemo(
    () => enabledComponents.reduce((sum, c) => sum + (Number(c.passMarks) || 0), 0),
    [enabledComponents]
  );

  const hasInvalidComponent = useMemo(
    () =>
      enabledComponents.some(
        (c) => c.maxMarks <= 0 || c.passMarks < 0 || c.passMarks > c.maxMarks
      ),
    [enabledComponents]
  );

  const simEvaluation = useMemo(
    () => evaluateSubjectResult(simScores, config, activeScale),
    [simScores, config, activeScale]
  );

  const applyPreset = (presetId: ExamResultConfig['presetName']) => {
    const preset = EXAM_SETUP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig(preset.config);
    setActiveScale(preset.gradingScale);
    if (onApplyPresetScale) onApplyPresetScale(preset.gradingScale);
    pushToast({
      title:
        language === 'bn'
          ? `প্রিসেট লোড হয়েছে: ${preset.titleBn}`
          : `Preset loaded: ${preset.titleEn}`,
      message:
        language === 'bn'
          ? 'পরিবর্তন স্থায়ী করতে "সেটআপ সংরক্ষণ করুন" বাটনে ক্লিক করুন।'
          : 'Click "Save Exam Setup" to persist these rules.',
      type: 'info',
    });
  };

  const updateComponent = (
    id: string,
    patch: Partial<AssessmentComponent>
  ) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'custom',
      components: prev.components.map((comp) =>
        comp.id === id ? { ...comp, ...patch } : comp
      ),
    }));
  };

  const handleResetDefault = () => {
    setConfig(DEFAULT_EXAM_RESULT_CONFIG);
    setActiveScale(DEFAULT_NCTB_GRADING);
    if (onApplyPresetScale) onApplyPresetScale(DEFAULT_NCTB_GRADING);
  };

  const handleSave = async () => {
    if (!canEdit) return;
    if (enabledComponents.length === 0) {
      pushToast({
        title:
          language === 'bn'
            ? 'কমপক্ষে একটি মূল্যায়ন অংশ সক্রিয় রাখুন'
            : 'Enable at least one assessment component',
        type: 'warning',
      });
      return;
    }
    if (hasInvalidComponent) {
      pushToast({
        title:
          language === 'bn'
            ? 'পাস নম্বর পূর্ণমানের চেয়ে বেশি হতে পারবে না'
            : 'Component pass marks cannot exceed max marks',
        type: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      await updateSchoolSettings({
        examResultConfig: config,
        gradingScale: activeScale,
      });
      await logAudit(
        'UPDATE_EXAM_SETUP',
        'Exams',
        `Saved exam setup (${config.presetName}, ${config.passStrategy}, pass ${config.overallPassPercent}%, fullMarks ${totalFullMarks})`
      );
      pushToast({
        title:
          language === 'bn'
            ? 'স্মার্ট পরীক্ষা ও ফলাফল সেটআপ সংরক্ষিত হয়েছে'
            : 'Smart Exam & Result Setup saved',
        message:
          language === 'bn'
            ? 'নম্বর এন্ট্রি, মেধা তালিকা ও মার্কশিটে নতুন নীতিমালা তাৎক্ষণিকভাবে কার্যকর হয়েছে।'
            : 'Updated rules are now live across marks entry, merit rankings, and report cards.',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ ব্যর্থ হয়েছে' : 'Failed to save setup',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {language === 'bn'
              ? 'স্মার্ট কাস্টমাইজযোগ্য পরীক্ষা ও ফলাফল সেটআপ স্টুডিও'
              : 'Smart Customizable Exam & Result Setup Studio'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'প্রতিষ্ঠানের কারিকুলাম অনুযায়ী নম্বর বিভাজন (CQ, MCQ, ব্যবহারিক, SBA), পাস নীতিমালা, গ্রেস মার্ক ও মার্কশিট লেআউট কাস্টমাইজ করুন।'
              : 'Configure assessment components (CQ, MCQ, Practical, SBA), pass policies, grace marks, merit tie-breakers, and report card layouts.'}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {language === 'bn' ? 'ডিফল্ট রিসেট' : 'Reset NCTB'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? language === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving...'
                : language === 'bn'
                ? 'সেটআপ সংরক্ষণ করুন'
                : 'Save Exam Setup'}
            </button>
          </div>
        )}
      </div>

      {/* 1. One-Click Curriculum Presets */}
      <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            {language === 'bn' ? 'এক ক্লিকে স্মার্ট কারিকুলাম প্রিসেট' : 'One-Click Curriculum Presets'}
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সক্রিয় মোড: ' : 'Active Mode: '}
            <strong className="text-slate-800 dark:text-slate-200">{config.presetName}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {EXAM_SETUP_PRESETS.map((preset) => {
            const isSelected = config.presetName === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!canEdit}
                onClick={() => applyPreset(preset.id)}
                className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  isSelected
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? preset.titleBn : preset.titleEn}
                  </span>
                  {isSelected && <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? preset.subtitleBn : preset.subtitleEn}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 12-Col Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Component Builder + Pass Policy Engine */}
        <div className="lg:col-span-7 space-y-6">
          {/* 2. Assessment Component Structure */}
          <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn'
                    ? 'নম্বর বিভাজন কাঠামো (Assessment Components)'
                    : 'Assessment Marks Breakdown'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {language === 'bn'
                    ? 'কোন কোন অংশে পরীক্ষা হবে এবং প্রতিটির পূর্ণমান ও পাস নম্বর নির্ধারণ করুন।'
                    : 'Toggle exam sections and set maximum & minimum pass marks per component.'}
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {language === 'bn' ? 'মোট পূর্ণমান: ' : 'Total Full: '}
                <strong
                  className={
                    totalFullMarks === 100
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }
                >
                  {totalFullMarks}
                </strong>
                {' · '}
                {language === 'bn' ? 'অংশভিত্তিক পাস: ' : 'Comp. Pass: '}
                <strong>{totalComponentPass}</strong>
              </div>
            </div>

            {totalFullMarks !== 100 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'bn'
                    ? `বর্তমান সক্রিয় অংশগুলোর যোগফল ${totalFullMarks} নম্বর। সাধারণত পূর্ণমান ১০০ হলে গ্রেড হিসাব সবচেয়ে নির্ভুল হয় (অন্য পূর্ণমানও সমর্থিত)।`
                    : `Enabled components currently total ${totalFullMarks} marks. Percentage scaling automatically adjusts to any full mark total.`}
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-2 font-semibold">{language === 'bn' ? 'সক্রিয়' : 'Active'}</th>
                    <th className="py-2 px-2 font-semibold">{language === 'bn' ? 'অংশের নাম' : 'Component Label'}</th>
                    <th className="py-2 px-2 font-semibold text-right">{language === 'bn' ? 'পূর্ণমান' : 'Max Marks'}</th>
                    <th className="py-2 pl-2 font-semibold text-right">{language === 'bn' ? 'পাস নম্বর' : 'Min Pass'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {config.components.map((comp) => (
                    <tr key={comp.id} className={!comp.enabled ? 'opacity-55' : ''}>
                      <td className="py-2.5 pr-2">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={comp.enabled}
                          onChange={(e) =>
                            updateComponent(comp.id, {
                              enabled: e.target.checked,
                              maxMarks: e.target.checked && comp.maxMarks === 0 ? 20 : comp.maxMarks,
                              passMarks: e.target.checked && comp.passMarks === 0 ? 7 : comp.passMarks,
                            })
                          }
                          className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="text"
                          disabled={!canEdit || !comp.enabled}
                          value={language === 'bn' ? comp.labelBn : comp.labelEn}
                          onChange={(e) =>
                            updateComponent(
                              comp.id,
                              language === 'bn'
                                ? { labelBn: e.target.value }
                                : { labelEn: e.target.value }
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={200}
                          disabled={!canEdit || !comp.enabled}
                          value={comp.maxMarks}
                          onChange={(e) =>
                            updateComponent(comp.id, {
                              maxMarks: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={comp.maxMarks}
                          disabled={!canEdit || !comp.enabled || config.passStrategy !== 'component_wise'}
                          value={comp.passMarks}
                          onChange={(e) =>
                            updateComponent(comp.id, {
                              passMarks: Math.max(0, Math.min(comp.maxMarks, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-50"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Pass Policy, Rounding, Merit Tie-Breaker & Grace Marks */}
          <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'bn'
                ? 'ফলাফল গণনা, পাস নীতি ও মেধাক্রম নিয়মাবলি'
                : 'Calculation Rules, Pass Policy & Merit Ranking'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'মূল্যায়ন স্কেল' : 'Evaluation Mode'}
                </label>
                <select
                  disabled={!canEdit}
                  value={config.evaluationMode}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      presetName: 'custom',
                      evaluationMode: e.target.value as ExamResultConfig['evaluationMode'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="gpa_5">{language === 'bn' ? 'GPA 5.0 (বাংলাদেশ NCTB)' : 'GPA 5.0 (Bangladesh NCTB)'}</option>
                  <option value="gpa_4">{language === 'bn' ? 'GPA 4.0 (আন্তর্জাতিক)' : 'GPA 4.0 (International)'}</option>
                  <option value="percentage">{language === 'bn' ? 'শতাংশ ভিত্তিক (%)' : 'Percentage Only (%)'}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'পাস যাচাইয়ের পদ্ধতি' : 'Pass Verification Strategy'}
                </label>
                <select
                  disabled={!canEdit}
                  value={config.passStrategy}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      presetName: 'custom',
                      passStrategy: e.target.value as ExamResultConfig['passStrategy'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="component_wise">
                    {language === 'bn'
                      ? 'অংশভিত্তিক পাস (CQ, MCQ, ব্যবহারিক আলাদা পাস)'
                      : 'Component-Wise Pass (Must pass each part)'}
                  </option>
                  <option value="combined">
                    {language === 'bn'
                      ? 'সম্মিলিত পাস (মোট নম্বরের ওপর পাস)'
                      : 'Combined Total Pass'}
                  </option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'ন্যূনতম পাস শতকরা হার (%)' : 'Overall Pass Threshold (%)'}
                </label>
                <input
                  type="number"
                  min={20}
                  max={70}
                  disabled={!canEdit}
                  value={config.overallPassPercent}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      presetName: 'custom',
                      overallPassPercent: Math.max(20, Math.min(70, Number(e.target.value) || 33)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'মেধাক্রম টাই-ব্রেকার' : 'Merit List Tie-Breaker'}
                </label>
                <select
                  disabled={!canEdit}
                  value={config.meritTieBreaker}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      meritTieBreaker: e.target.value as ExamResultConfig['meritTieBreaker'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="gpa_then_marks">
                    {language === 'bn' ? 'প্রথমে GPA, তারপর মোট নম্বর' : 'Highest GPA, then Total Marks'}
                  </option>
                  <option value="total_marks">
                    {language === 'bn' ? 'সরাসরি সর্বোচ্চ মোট নম্বর' : 'Highest Total Marks Only'}
                  </option>
                  <option value="gpa_then_roll">
                    {language === 'bn' ? 'প্রথমে GPA, তারপর রোল ক্রম' : 'Highest GPA, then Roll Order'}
                  </option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'নম্বর রাউন্ডিং নীতি' : 'Marks Rounding Policy'}
                </label>
                <select
                  disabled={!canEdit}
                  value={config.roundMarks}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      roundMarks: e.target.value as ExamResultConfig['roundMarks'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="nearest">{language === 'bn' ? 'নিকটতম পূর্ণসংখ্যা' : 'Round to Nearest Integer'}</option>
                  <option value="ceil">{language === 'bn' ? 'উপরের পূর্ণসংখ্যা (Ceil)' : 'Always Round Up (Ceil)'}</option>
                  <option value="none">{language === 'bn' ? 'দশমিকসহ অপরিবর্তিত' : 'Keep Exact Value'}</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={config.allowGraceMarks}
                    onChange={(e) =>
                      setConfig({ ...config, allowGraceMarks: e.target.checked })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-blue-700"
                  />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {language === 'bn' ? 'স্মার্ট গ্রেস মার্ক চালু করুন' : 'Enable Smart Grace Marks'}
                  </span>
                </label>
                {config.allowGraceMarks && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">
                      {language === 'bn' ? 'সর্বোচ্চ গ্রেস:' : 'Max grace:'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      disabled={!canEdit}
                      value={config.maxGraceMarks}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          maxGraceMarks: Math.max(1, Math.min(10, Number(e.target.value) || 2)),
                        })
                      }
                      className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono tabular-nums"
                    />
                    <span className="text-[11px] text-slate-500">
                      {language === 'bn' ? 'নম্বর' : 'marks'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={config.includeFourthSubjectBonus}
                  onChange={(e) =>
                    setConfig({ ...config, includeFourthSubjectBonus: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {language === 'bn'
                    ? '৪র্থ বিষয় (Optional Subject) GPA বোনাস গণনায় প্রদর্শন করুন (SSC/HSC নীতিমালা)'
                    : 'Include 4th / Optional Subject GPA Bonus (SSC/HSC standard)'}
                </span>
              </label>
            </div>
          </section>
        </div>

        {/* Right 5 Cols: Live Simulator + Report Card Customizer */}
        <div className="lg:col-span-5 space-y-6">
          {/* 4. Live Smart Result Simulator */}
          <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                {language === 'bn' ? 'লাইভ ফলাফল সিমুলেটর (টেস্ট করুন)' : 'Live Result Simulator'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'নমুনা নম্বর বসিয়ে সংরক্ষণের আগেই আপনার সেটআপের ফলাফল যাচাই করুন।'
                  : 'Test sample scores against your active rules before saving.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {enabledComponents.map((comp) => (
                <div key={comp.id}>
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span className="truncate">{language === 'bn' ? comp.labelBn : comp.labelEn}</span>
                    <span className="font-mono text-slate-400">/{comp.maxMarks}</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={comp.maxMarks}
                    value={simScores[comp.key]}
                    onChange={(e) =>
                      setSimScores((prev) => ({
                        ...prev,
                        [comp.key]: Math.max(0, Math.min(comp.maxMarks, Number(e.target.value) || 0)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'মোট প্রাপ্ত নম্বর' : 'Calculated Total'}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {simEvaluation.finalTotal} / {simEvaluation.fullMarks} ({simEvaluation.percentage.toFixed(1)}%)
                  {simEvaluation.graceApplied > 0 && (
                    <span className="ml-1.5 text-blue-700 dark:text-blue-400">
                      (+{simEvaluation.graceApplied} grace)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'গ্রেড ও জিপিএ' : 'Grade & GPA'}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    simEvaluation.passed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {simEvaluation.grade}
                  {config.evaluationMode !== 'percentage' && ` · GPA ${simEvaluation.gpa.toFixed(2)}`}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'চূড়ান্ত অবস্থান' : 'Verdict'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    simEvaluation.passed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {simEvaluation.passed ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'উত্তীর্ণ (PASSED)' : 'PASSED'}
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {language === 'bn' ? 'অকৃতকার্য (FAILED)' : 'FAILED'}
                    </>
                  )}
                </span>
              </div>

              {simEvaluation.failedComponents.length > 0 && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {language === 'bn' ? 'অংশভিত্তিক অকৃতকার্য: ' : 'Failed component(s): '}
                  {simEvaluation.failedComponents
                    .map((c) => `${language === 'bn' ? c.labelBn : c.labelEn} (min ${c.passMarks})`)
                    .join(', ')}
                </p>
              )}
            </div>
          </section>

          {/* 5. Report Card & Signature Layout Customizer */}
          <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              {language === 'bn' ? 'মার্কশিট ও স্বাক্ষর লেআউট সেটআপ' : 'Report Card & Signature Layout'}
            </h3>

            <div className="space-y-2.5 text-xs">
              {[
                {
                  key: 'showComponentBreakdown' as const,
                  bn: 'CQ / MCQ / ব্যবহারিক / SBA আলাদা কলাম দেখান',
                  en: 'Show CQ / MCQ / Practical / SBA breakdown columns',
                },
                {
                  key: 'showPosition' as const,
                  bn: 'মার্কশিটে শ্রেণি মেধাক্রম (Merit Position) দেখান',
                  en: 'Display class merit rank on transcript',
                },
                {
                  key: 'showAttendanceSummary' as const,
                  bn: 'উপস্থিতির সারসংক্ষেপ যুক্ত করুন',
                  en: 'Include attendance summary block',
                },
                {
                  key: 'showClassTeacherRemark' as const,
                  bn: 'শ্রেণি শিক্ষকের স্বয়ংক্রিয় মন্তব্য দেখান',
                  en: 'Show class teacher performance remarks',
                },
                {
                  key: 'showGradingTable' as const,
                  bn: 'নিচে গ্রেডিং স্কেল রেফারেন্স টেবিল যুক্ত করুন',
                  en: 'Include grading scale legend at bottom',
                },
                {
                  key: 'showClassTeacherSign' as const,
                  bn: 'শ্রেণি শিক্ষকের স্বাক্ষর লাইন',
                  en: 'Class Teacher signature line',
                },
                {
                  key: 'showVicePrincipalSign' as const,
                  bn: 'উপাধ্যক্ষের (Vice Principal) স্বাক্ষর লাইন',
                  en: 'Vice Principal signature line',
                },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={config.reportCard[item.key]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        reportCard: {
                          ...config.reportCard,
                          [item.key]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 rounded border-slate-300 text-blue-700"
                  />
                  <span className="text-slate-700 dark:text-slate-200">
                    {language === 'bn' ? item.bn : item.en}
                  </span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {language === 'bn' ? 'প্রধান স্বাক্ষর শিরোনাম' : 'Principal Title'}
                </label>
                <input
                  disabled={!canEdit}
                  value={
                    language === 'bn'
                      ? config.reportCard.principalTitleBn
                      : config.reportCard.principalTitleEn
                  }
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      reportCard: {
                        ...config.reportCard,
                        ...(language === 'bn'
                          ? { principalTitleBn: e.target.value }
                          : { principalTitleEn: e.target.value }),
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">
                  {language === 'bn' ? 'উপাধ্যক্ষ স্বাক্ষর শিরোনাম' : 'Vice Principal Title'}
                </label>
                <input
                  disabled={!canEdit}
                  value={
                    language === 'bn'
                      ? config.reportCard.vicePrincipalTitleBn
                      : config.reportCard.vicePrincipalTitleEn
                  }
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      reportCard: {
                        ...config.reportCard,
                        ...(language === 'bn'
                          ? { vicePrincipalTitleBn: e.target.value }
                          : { vicePrincipalTitleEn: e.target.value }),
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
