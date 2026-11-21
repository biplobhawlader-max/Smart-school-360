import { AssessmentComponent, ExamResultConfig, GradeRule } from '../types';
import { calculateGrade, DEFAULT_NCTB_GRADING } from './utils';

export const GPA4_GRADING_SCALE: GradeRule[] = [
  { grade: 'A+', gpa: 4.0, minMarks: 90, maxMarks: 100, remarks: 'Outstanding' },
  { grade: 'A', gpa: 3.75, minMarks: 80, maxMarks: 89, remarks: 'Excellent' },
  { grade: 'B+', gpa: 3.25, minMarks: 70, maxMarks: 79, remarks: 'Very Good' },
  { grade: 'B', gpa: 3.0, minMarks: 60, maxMarks: 69, remarks: 'Good' },
  { grade: 'C', gpa: 2.25, minMarks: 50, maxMarks: 59, remarks: 'Satisfactory' },
  { grade: 'D', gpa: 1.5, minMarks: 40, maxMarks: 49, remarks: 'Pass' },
  { grade: 'F', gpa: 0.0, minMarks: 0, maxMarks: 39, remarks: 'Fail' },
];

export const DEFAULT_EXAM_RESULT_CONFIG: ExamResultConfig = {
  presetName: 'nctb_ssc',
  evaluationMode: 'gpa_5',
  passStrategy: 'component_wise',
  overallPassPercent: 33,
  roundMarks: 'nearest',
  meritTieBreaker: 'gpa_then_marks',
  includeFourthSubjectBonus: true,
  allowGraceMarks: false,
  maxGraceMarks: 2,
  components: [
    { id: 'cq', key: 'cq', labelBn: 'সৃজনশীল / লিখিত (CQ)', labelEn: 'Written / CQ', maxMarks: 50, passMarks: 17, enabled: true },
    { id: 'mcq', key: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', labelEn: 'MCQ / Objective', maxMarks: 25, passMarks: 8, enabled: true },
    { id: 'practical', key: 'practical', labelBn: 'ব্যবহারিক (Practical)', labelEn: 'Practical / Lab', maxMarks: 25, passMarks: 8, enabled: true },
    { id: 'sba', key: 'sba', labelBn: 'শ্রেণি পরীক্ষা / SBA', labelEn: 'Class Test / SBA', maxMarks: 0, passMarks: 0, enabled: false },
  ],
  reportCard: {
    showPosition: true,
    showAttendanceSummary: true,
    showClassTeacherRemark: true,
    showComponentBreakdown: true,
    showGradingTable: true,
    principalTitleBn: 'অধ্যক্ষ / প্রধান শিক্ষক',
    principalTitleEn: 'Principal / Headmaster',
    vicePrincipalTitleBn: 'উপাধ্যক্ষ',
    vicePrincipalTitleEn: 'Vice Principal',
    showVicePrincipalSign: true,
    showClassTeacherSign: true,
  },
};

export interface ExamSetupPreset {
  id: ExamResultConfig['presetName'];
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  config: ExamResultConfig;
  gradingScale: GradeRule[];
}

export const EXAM_SETUP_PRESETS: ExamSetupPreset[] = [
  {
    id: 'nctb_ssc',
    titleBn: 'এনসিটিবি মাধ্যমিক (SSC · ৬ষ্ঠ–১০ম)',
    titleEn: 'NCTB Secondary (SSC · Class 6–10)',
    subtitleBn: 'GPA 5.0 · ৩৩% পাস · CQ ৫০ + MCQ ২৫ + ব্যবহারিক ২৫ · অংশভিত্তিক পাস',
    subtitleEn: 'GPA 5.0 · 33% Pass · CQ 50 + MCQ 25 + Practical 25 · Component-wise pass',
    config: DEFAULT_EXAM_RESULT_CONFIG,
    gradingScale: DEFAULT_NCTB_GRADING,
  },
  {
    id: 'college_hsc',
    titleBn: 'কলেজ / উচ্চ মাধ্যমিক (HSC · ১১–১২)',
    titleEn: 'College / Higher Secondary (HSC · 11–12)',
    subtitleBn: 'GPA 5.0 · CQ ৫০ + MCQ ২৫ + ব্যবহারিক ২৫ · ৪র্থ বিষয় বোনাস ও উপাধ্যক্ষ স্বাক্ষর',
    subtitleEn: 'GPA 5.0 · CQ 50 + MCQ 25 + Practical 25 · 4th subject bonus & VP sign',
    config: {
      ...DEFAULT_EXAM_RESULT_CONFIG,
      presetName: 'college_hsc',
      passStrategy: 'component_wise',
      includeFourthSubjectBonus: true,
      reportCard: {
        ...DEFAULT_EXAM_RESULT_CONFIG.reportCard,
        principalTitleBn: 'অধ্যক্ষ',
        principalTitleEn: 'Principal',
        showVicePrincipalSign: true,
      },
    },
    gradingScale: DEFAULT_NCTB_GRADING,
  },
  {
    id: 'nctb_primary',
    titleBn: 'সমন্বিত লিখিত + শ্রেণি পরীক্ষা (জুনিয়র)',
    titleEn: 'Combined Written + Class Test (Junior)',
    subtitleBn: 'GPA 5.0 · লিখিত ৮০ + শ্রেণি পরীক্ষা/SBA ২০ · সম্মিলিত ৩৩% পাস',
    subtitleEn: 'GPA 5.0 · Written 80 + CT/SBA 20 · Combined 33% pass threshold',
    config: {
      ...DEFAULT_EXAM_RESULT_CONFIG,
      presetName: 'nctb_primary',
      passStrategy: 'combined',
      includeFourthSubjectBonus: false,
      components: [
        { id: 'cq', key: 'cq', labelBn: 'লিখিত পরীক্ষা', labelEn: 'Written Exam', maxMarks: 80, passMarks: 26, enabled: true },
        { id: 'mcq', key: 'mcq', labelBn: 'বহুনির্বাচনি (MCQ)', labelEn: 'MCQ / Objective', maxMarks: 0, passMarks: 0, enabled: false },
        { id: 'practical', key: 'practical', labelBn: 'ব্যবহারিক', labelEn: 'Practical', maxMarks: 0, passMarks: 0, enabled: false },
        { id: 'sba', key: 'sba', labelBn: 'শ্রেণি পরীক্ষা / SBA', labelEn: 'Class Test / SBA', maxMarks: 20, passMarks: 7, enabled: true },
      ],
    },
    gradingScale: DEFAULT_NCTB_GRADING,
  },
  {
    id: 'international_gpa4',
    titleBn: 'আন্তর্জাতিক / ৪.০ জিপিএ স্কেল',
    titleEn: 'International / GPA 4.0 Scale',
    subtitleBn: 'GPA 4.0 · ৪০% পাস · লিখিত ৬০ + প্রজেক্ট/SBA ২৫ + ল্যাব ১৫',
    subtitleEn: 'GPA 4.0 · 40% Pass · Written 60 + Project/SBA 25 + Lab 15',
    config: {
      ...DEFAULT_EXAM_RESULT_CONFIG,
      presetName: 'international_gpa4',
      evaluationMode: 'gpa_4',
      passStrategy: 'combined',
      overallPassPercent: 40,
      includeFourthSubjectBonus: false,
      components: [
        { id: 'cq', key: 'cq', labelBn: 'লিখিত মূল্যায়ন', labelEn: 'Written Assessment', maxMarks: 60, passMarks: 24, enabled: true },
        { id: 'mcq', key: 'mcq', labelBn: 'কুইজ / অবজেক্টিভ', labelEn: 'Quiz / Objective', maxMarks: 0, passMarks: 0, enabled: false },
        { id: 'practical', key: 'practical', labelBn: 'ল্যাব / ব্যবহারিক', labelEn: 'Lab / Practical', maxMarks: 15, passMarks: 6, enabled: true },
        { id: 'sba', key: 'sba', labelBn: 'প্রজেক্ট ও SBA', labelEn: 'Project & SBA', maxMarks: 25, passMarks: 10, enabled: true },
      ],
    },
    gradingScale: GPA4_GRADING_SCALE,
  },
];

export function resolveExamResultConfig(saved?: ExamResultConfig): ExamResultConfig {
  if (!saved || !Array.isArray(saved.components) || saved.components.length === 0) {
    return DEFAULT_EXAM_RESULT_CONFIG;
  }
  return {
    ...DEFAULT_EXAM_RESULT_CONFIG,
    ...saved,
    components: saved.components,
    reportCard: {
      ...DEFAULT_EXAM_RESULT_CONFIG.reportCard,
      ...(saved.reportCard || {}),
    },
  };
}

export interface SubjectScoreInput {
  cq: number;
  mcq: number;
  practical: number;
  sba: number;
  fullMarksOverride?: number;
}

export interface EvaluatedSubjectResult {
  rawTotal: number;
  finalTotal: number;
  fullMarks: number;
  graceApplied: number;
  percentage: number;
  grade: string;
  gpa: number;
  passed: boolean;
  failedComponents: AssessmentComponent[];
}

export function evaluateSubjectResult(
  input: SubjectScoreInput,
  config: ExamResultConfig,
  scale: GradeRule[]
): EvaluatedSubjectResult {
  const enabledComponents = config.components.filter((c) => c.enabled);
  const scoreMap: Record<AssessmentComponent['key'], number> = {
    cq: Math.max(0, Number(input.cq) || 0),
    mcq: Math.max(0, Number(input.mcq) || 0),
    practical: Math.max(0, Number(input.practical) || 0),
    sba: Math.max(0, Number(input.sba) || 0),
  };

  const sumMax = enabledComponents.reduce((s, c) => s + (Number(c.maxMarks) || 0), 0);
  const fullMarks = Math.max(10, Number(input.fullMarksOverride) || sumMax || 100);

  let rawTotal = enabledComponents.reduce((sum, c) => sum + scoreMap[c.key], 0);
  if (config.roundMarks === 'nearest') rawTotal = Math.round(rawTotal);
  else if (config.roundMarks === 'ceil') rawTotal = Math.ceil(rawTotal);

  const minPassMarks = Math.ceil((fullMarks * (config.overallPassPercent || 33)) / 100);

  const failedComponents: AssessmentComponent[] = [];
  if (config.passStrategy === 'component_wise') {
    for (const comp of enabledComponents) {
      if (comp.passMarks > 0 && scoreMap[comp.key] < comp.passMarks) {
        failedComponents.push(comp);
      }
    }
  }

  let graceApplied = 0;
  let finalTotal = rawTotal;
  const maxGrace = config.allowGraceMarks ? Math.max(0, Math.min(20, Number(config.maxGraceMarks) || 0)) : 0;

  // Apply smart grace marks only if overall total is within grace range AND no unrecoverable component fail
  if (
    maxGrace > 0 &&
    failedComponents.length === 0 &&
    rawTotal < minPassMarks &&
    minPassMarks - rawTotal <= maxGrace
  ) {
    graceApplied = minPassMarks - rawTotal;
    finalTotal = rawTotal + graceApplied;
  }

  const percentage = fullMarks > 0 ? Math.min(100, (finalTotal / fullMarks) * 100) : 0;
  const baseGrade = calculateGrade(finalTotal, fullMarks, scale);
  const passedOverall = finalTotal >= minPassMarks && baseGrade.passed && failedComponents.length === 0;

  return {
    rawTotal,
    finalTotal,
    fullMarks,
    graceApplied,
    percentage,
    grade: passedOverall ? baseGrade.grade : 'F',
    gpa: passedOverall ? baseGrade.gpa : 0,
    passed: passedOverall,
    failedComponents,
  };
}
