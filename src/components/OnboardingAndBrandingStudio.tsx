import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eraser,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Palette,
  PenTool,
  Rocket,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import {
  applyBrandTheme,
  BRAND_THEME_PRESETS,
  compressImageToDataUrl,
  NEXT_CLASS_MAP,
  parseDelimitedTable,
  STAFF_CSV_SAMPLE_ROWS,
  STAFF_CSV_TEMPLATE_HEADERS,
  STUDENT_CSV_SAMPLE_ROWS,
  STUDENT_CSV_TEMPLATE_HEADERS,
} from '../lib/brandingTheme';
import { CLASS_BN, CLASSES_LIST, exportToCSV, formatNumber, getTodayISO } from '../lib/utils';
import { BrandThemePreset, SchoolBranding, Student } from '../types';

interface Props {
  canEdit: boolean;
}

type StudioTab = 'onboarding' | 'branding' | 'bulk_import' | 'promotion';

interface ParsedStudentRow {
  rowNum: number;
  valid: boolean;
  error?: string;
  payload: {
    studentCode: string;
    nameBn: string;
    nameEn: string;
    className: string;
    section: string;
    group: Student['group'];
    roll: number;
    gender: 'Male' | 'Female' | 'Other';
    guardianName: string;
    guardianPhone: string;
    bloodGroup: string;
    address: string;
    status: 'Active';
    admissionDate: string;
  };
}

interface ParsedStaffRow {
  rowNum: number;
  valid: boolean;
  error?: string;
  payload: {
    employeeCode: string;
    nameBn: string;
    nameEn: string;
    department: string;
    designation: string;
    qualification: string;
    phone: string;
    email: string;
    baseSalary: number;
    role: string;
    joiningDate: string;
    status: 'Active';
  };
}

const VALID_GROUPS: Student['group'][] = ['General', 'Science', 'Humanities', 'Business Studies'];

function normalizeGroup(val: string): Student['group'] {
  const lower = val.trim().toLowerCase();
  if (lower.includes('sci') || lower.includes('বিজ্ঞান')) return 'Science';
  if (lower.includes('hum') || lower.includes('art') || lower.includes('মানবিক')) return 'Humanities';
  if (lower.includes('bus') || lower.includes('com') || lower.includes('ব্যবসায়')) return 'Business Studies';
  const exact = VALID_GROUPS.find((g) => g.toLowerCase() === lower);
  return exact || 'General';
}

function normalizeGender(val: string): 'Male' | 'Female' | 'Other' {
  const lower = val.trim().toLowerCase();
  if (lower.startsWith('f') || lower.includes('ছাত্রী') || lower.includes('মেয়ে')) return 'Female';
  if (lower.startsWith('o')) return 'Other';
  return 'Male';
}

function normalizeClassName(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return 'Class 6';
  const match = trimmed.match(/(\d{1,2})/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 6 && num <= 12) return `Class ${num}`;
  }
  if (CLASSES_LIST.includes(trimmed)) return trimmed;
  return trimmed.slice(0, 50);
}

export const OnboardingAndBrandingStudio: React.FC<Props> = ({ canEdit }) => {
  const {
    data,
    language,
    schoolId,
    isSuperAdmin,
    updateSchoolSettings,
    createRecord,
    updateRecord,
    seedDemoSchool,
    seeding,
    syncPublicPortal,
    logAudit,
    pushToast,
  } = useSchool();

  const [activeTab, setActiveTab] = useState<StudioTab>('onboarding');

  // --- Branding Form State ---
  const [brandingForm, setBrandingForm] = useState<SchoolBranding>({
    logoDataUrl: data.school?.branding?.logoDataUrl || '',
    principalSignatureUrl: data.school?.branding?.principalSignatureUrl || '',
    principalNameBn: data.school?.branding?.principalNameBn || 'অধ্যক্ষ মো. কামরুল ইসলাম',
    principalNameEn: data.school?.branding?.principalNameEn || 'Principal Md. Kamrul Islam',
    schoolMottoBn: data.school?.branding?.schoolMottoBn || 'জ্ঞান, শৃঙ্খলা ও নৈতিকতার আলোকবর্তিকা',
    schoolMottoEn: data.school?.branding?.schoolMottoEn || 'Beacon of Knowledge, Discipline & Character',
    establishedYear: data.school?.branding?.establishedYear || '1986',
    boardName: data.school?.branding?.boardName || 'Board of Intermediate and Secondary Education, Dhaka',
    themePreset: data.school?.branding?.themePreset || 'sunset_orange',
    onboardingCompleted: Boolean(data.school?.branding?.onboardingCompleted),
  });
  const [savingBranding, setSavingBranding] = useState(false);

  // Sync branding form when Firestore school document arrives/changes
  useEffect(() => {
    if (!data.school?.branding) return;
    const b = data.school.branding;
    setBrandingForm((prev) => ({
      ...prev,
      logoDataUrl: b.logoDataUrl ?? prev.logoDataUrl,
      principalSignatureUrl: b.principalSignatureUrl ?? prev.principalSignatureUrl,
      principalNameBn: b.principalNameBn ?? prev.principalNameBn,
      principalNameEn: b.principalNameEn ?? prev.principalNameEn,
      schoolMottoBn: b.schoolMottoBn ?? prev.schoolMottoBn,
      schoolMottoEn: b.schoolMottoEn ?? prev.schoolMottoEn,
      establishedYear: b.establishedYear ?? prev.establishedYear,
      boardName: b.boardName ?? prev.boardName,
      themePreset: b.themePreset ?? prev.themePreset,
      onboardingCompleted: Boolean(b.onboardingCompleted),
    }));
  }, [data.school?.branding]);

  // --- Live Signature Canvas State ---
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [sigInk, setSigInk] = useState<'#0f172a' | '#1e3a8a'>('#1e3a8a');
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);

  // --- Onboarding Quick Actions State ---
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // --- Bulk CSV Import State ---
  const [importTarget, setImportTarget] = useState<'students' | 'staff'>('students');
  const [rawCsvText, setRawCsvText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);

  // --- Year-End Promotion State ---
  const [sourceClass, setSourceClass] = useState<string>('Class 6');
  const [targetDestination, setTargetDestination] = useState<string>('Class 7');
  const [nextAcademicYear, setNextAcademicYear] = useState<string>(() => {
    const cur = parseInt(data.school?.academicYear || '2026', 10);
    return Number.isFinite(cur) ? String(cur + 1) : '2027';
  });
  const [reassignMeritRolls, setReassignMeritRolls] = useState(true);
  const [bumpSchoolYear, setBumpSchoolYear] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [promoting, setPromoting] = useState(false);

  // Update target destination when sourceClass changes
  useEffect(() => {
    const suggested = NEXT_CLASS_MAP[sourceClass] || 'Graduated';
    setTargetDestination(suggested);
  }, [sourceClass]);

  // --- Signature Pad Drawing Handlers ---
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canEdit) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = sigInk;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    setHasDrawnSignature(true);
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigPointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleClearSigPad = () => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSignature(false);
  };

  const handleApplyDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !hasDrawnSignature) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 62000) {
      pushToast({
        title: language === 'bn' ? 'স্বাক্ষর ফাইল বড় হয়ে গেছে' : 'Signature image too large',
        type: 'warning',
      });
      return;
    }
    setBrandingForm((prev) => ({ ...prev, principalSignatureUrl: dataUrl }));
    pushToast({
      title: language === 'bn' ? 'স্বাক্ষর প্রিভিউতে যুক্ত হয়েছে (সংরক্ষণ করুন)' : 'Signature applied to preview — click Save Branding',
      type: 'success',
    });
  };

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoDataUrl' | 'principalSignatureUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: field === 'logoDataUrl' ? 260 : 340,
        maxHeight: field === 'logoDataUrl' ? 260 : 130,
        preserveTransparency: true,
      });
      setBrandingForm((prev) => ({ ...prev, [field]: dataUrl }));
      pushToast({
        title:
          field === 'logoDataUrl'
            ? language === 'bn'
              ? 'লোগো প্রস্তুত — সংরক্ষণ করুন'
              : 'Logo ready — click Save Branding'
            : language === 'bn'
            ? 'স্বাক্ষর প্রস্তুত — সংরক্ষণ করুন'
            : 'Signature ready — click Save Branding',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ছবি আপলোড ব্যর্থ' : 'Image upload failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSelectTheme = (preset: BrandThemePreset) => {
    setBrandingForm((prev) => ({ ...prev, themePreset: preset }));
    applyBrandTheme(preset);
  };

  const handleSaveBranding = async (markOnboardingDone?: boolean) => {
    if (!canEdit) return;
    setSavingBranding(true);
    try {
      const cleanBranding: SchoolBranding = {
        logoDataUrl: (brandingForm.logoDataUrl || '').slice(0, 64500),
        principalSignatureUrl: (brandingForm.principalSignatureUrl || '').slice(0, 64500),
        principalNameBn: (brandingForm.principalNameBn || '').trim().slice(0, 120),
        principalNameEn: (brandingForm.principalNameEn || '').trim().slice(0, 120),
        schoolMottoBn: (brandingForm.schoolMottoBn || '').trim().slice(0, 200),
        schoolMottoEn: (brandingForm.schoolMottoEn || '').trim().slice(0, 200),
        establishedYear: (brandingForm.establishedYear || '').trim().slice(0, 16),
        boardName: (brandingForm.boardName || '').trim().slice(0, 120),
        themePreset: brandingForm.themePreset || 'sunset_orange',
        onboardingCompleted:
          typeof markOnboardingDone === 'boolean'
            ? markOnboardingDone
            : Boolean(brandingForm.onboardingCompleted),
      };
      await updateSchoolSettings({ branding: cleanBranding });
      applyBrandTheme(cleanBranding.themePreset);
      await logAudit(
        'UPDATE_BRANDING',
        'Branding Studio',
        `Updated school branding (theme=${cleanBranding.themePreset}, logo=${cleanBranding.logoDataUrl ? 'yes' : 'no'}, signature=${cleanBranding.principalSignatureUrl ? 'yes' : 'no'})`
      );
      setBrandingForm(cleanBranding);
      pushToast({
        title: language === 'bn' ? 'ব্র্যান্ডিং ও অটো-প্রিন্ট সেটিংস সংরক্ষিত হয়েছে' : 'Branding & auto-print settings saved',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ ব্যর্থ হয়েছে' : 'Failed to save branding',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingBranding(false);
    }
  };

  // --- Onboarding Live Progress ---
  const onboardingSteps = useMemo(() => {
    const hasIdentity = Boolean(data.school?.nameBn && data.school?.eiin);
    const hasBrandingAsset = Boolean(
      data.school?.branding?.logoDataUrl || data.school?.branding?.principalSignatureUrl
    );
    const hasPeople = data.students.length > 0 && data.staff.length > 0;
    const hasCurriculum = data.academics.length > 0;
    const hasPublicReady = data.notices.length > 0 || Boolean(data.school?.branding?.onboardingCompleted);

    return [
      {
        id: 'identity',
        done: hasIdentity && hasBrandingAsset,
        partial: hasIdentity,
        titleBn: '১. প্রতিষ্ঠানের পরিচয়, লোগো ও প্রিন্সিপালের স্বাক্ষর',
        titleEn: '1. School Identity, Logo & Principal Signature',
        descBn: hasBrandingAsset
          ? 'প্রতিষ্ঠানের লোগো/স্বাক্ষর যুক্ত আছে — মার্কশিট, সনদ ও রসিদে স্বয়ংক্রিয়ভাবে প্রিন্ট হবে।'
          : 'লোগো ও প্রিন্সিপালের স্বাক্ষর যুক্ত করলে সকল মার্কশিট, সনদ ও ফি রসিদে স্বয়ংক্রিয়ভাবে প্রিন্ট হবে।',
        descEn: hasBrandingAsset
          ? 'Logo/signature active — auto-printing on marksheets, certificates & receipts.'
          : 'Upload your school logo & principal signature for automatic letterhead printing.',
        actionLabelBn: 'ব্র্যান্ডিং স্টুডিও খুলুন',
        actionLabelEn: 'Open Branding Studio',
        onAction: () => setActiveTab('branding'),
      },
      {
        id: 'people',
        done: hasPeople,
        partial: data.students.length > 0 || data.staff.length > 0,
        titleBn: '২. শিক্ষার্থী ও শিক্ষক ডাটাবেস যুক্ত করুন',
        titleEn: '2. Import Students & Teachers',
        descBn: `বর্তমানে ${formatNumber(data.students.length, 'bn')} জন শিক্ষার্থী ও ${formatNumber(data.staff.length, 'bn')} জন শিক্ষক/স্টাফ নিবন্ধিত। Excel/CSV থেকে একসাথে শত শত ডাটা ইম্পোর্ট করুন।`,
        descEn: `${data.students.length} students and ${data.staff.length} staff currently enrolled. Import hundreds at once from Excel/CSV.`,
        actionLabelBn: 'বাল্ক CSV ইম্পোর্ট',
        actionLabelEn: 'Bulk CSV Import',
        onAction: () => setActiveTab('bulk_import'),
      },
      {
        id: 'curriculum',
        done: hasCurriculum,
        partial: false,
        titleBn: '৩. NCTB শ্রেণি ও বিষয় কনফিগার করুন',
        titleEn: '3. Configure NCTB Classes & Subjects',
        descBn: hasCurriculum
          ? `${formatNumber(data.academics.length, 'bn')}টি বিষয় সক্রিয় রয়েছে। নতুন শিক্ষাবর্ষে ১ ক্লিকে শ্রেণি প্রমোশন দিতে পারবেন।`
          : 'এখনও কোনো বিষয় যুক্ত হয়নি। ১ ক্লিকে বাংলা, ইংরেজি, গণিত, বিজ্ঞান ও ICT যুক্ত করুন।',
        descEn: hasCurriculum
          ? `${data.academics.length} subjects configured. Ready for exams & year-end promotion.`
          : 'No subjects added yet. Add core NCTB subjects in 1 click.',
        actionLabelBn: hasCurriculum ? 'বার্ষিক প্রমোশন দেখুন' : 'NCTB বিষয় যুক্ত করুন',
        actionLabelEn: hasCurriculum ? 'Open Year-End Promotion' : 'Add Core NCTB Subjects',
        onAction: async () => {
          if (hasCurriculum) {
            setActiveTab('promotion');
            return;
          }
          if (!canEdit) return;
          setBusyAction('nctb');
          try {
            const leadTeacher = data.staff[0]?.nameBn || 'শ্রেণি শিক্ষক';
            const starterSubjects = [
              { className: 'Class 6', subjectCode: 'BAN-101', subjectName: 'বাংলা ১ম পত্র', fullMarks: 100, passMarks: 33 },
              { className: 'Class 6', subjectCode: 'ENG-107', subjectName: 'English 1st Paper', fullMarks: 100, passMarks: 33 },
              { className: 'Class 6', subjectCode: 'MAT-109', subjectName: 'গণিত (Mathematics)', fullMarks: 100, passMarks: 33 },
              { className: 'Class 9', subjectCode: 'ICT-154', subjectName: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)', fullMarks: 50, passMarks: 17 },
              { className: 'Class 9', subjectCode: 'SCI-127', subjectName: 'সাধারণ বিজ্ঞান / পদার্থবিজ্ঞান', fullMarks: 100, passMarks: 33 },
            ];
            for (const sub of starterSubjects) {
              await createRecord('academics', {
                ...sub,
                section: 'A',
                group: 'General',
                teacherName: leadTeacher,
                syllabusProgress: 10,
                nctbAligned: true,
              });
            }
            await logAudit('ONBOARDING_NCTB', 'Onboarding', `Added ${starterSubjects.length} starter NCTB subjects`);
            pushToast({
              title: language === 'bn' ? '৫টি NCTB বিষয় যুক্ত হয়েছে' : 'Added 5 core NCTB subjects',
              type: 'success',
            });
          } catch (err) {
            pushToast({
              title: 'Error',
              message: err instanceof Error ? err.message : String(err),
              type: 'error',
            });
          } finally {
            setBusyAction(null);
          }
        },
      },
      {
        id: 'portal',
        done: hasPublicReady,
        partial: false,
        titleBn: '৪. পাবলিক পোর্টাল ও QR ভেরিফিকেশন লাইভ করুন',
        titleEn: '4. Go Live with Public Portal & QR Verification',
        descBn: 'অভিভাবক ও ভর্তিচ্ছুদের জন্য লগইন-ছাড়া স্কুল ওয়েবসাইট, অনলাইন ভর্তি এবং QR সনদ যাচাই সচল করুন।',
        descEn: 'Publish your zero-login school homepage, online admission form, and QR certificate verification.',
        actionLabelBn: 'পাবলিক পোর্টাল সিঙ্ক করুন',
        actionLabelEn: 'Sync Public Portal',
        onAction: async () => {
          setBusyAction('portal');
          try {
            const res = await syncPublicPortal();
            pushToast({
              title:
                language === 'bn'
                  ? `পাবলিক পোর্টাল সিঙ্ক সম্পন্ন (${formatNumber(res.syncedVerifications, 'bn')}টি QR কোড)`
                  : `Public portal synced (${res.syncedVerifications} QR records)`,
              type: 'success',
            });
          } catch (err) {
            pushToast({
              title: 'Sync failed',
              message: err instanceof Error ? err.message : String(err),
              type: 'error',
            });
          } finally {
            setBusyAction(null);
          }
        },
      },
    ];
  }, [data.school, data.students.length, data.staff, data.academics.length, data.notices.length, canEdit, createRecord, logAudit, pushToast, syncPublicPortal, language]);

  const completedStepsCount = onboardingSteps.filter((s) => s.done).length;
  const onboardingPct = Math.round((completedStepsCount / onboardingSteps.length) * 100);

  // --- Bulk CSV Parsing ---
  const parsedStudents = useMemo<ParsedStudentRow[]>(() => {
    if (importTarget !== 'students' || !rawCsvText.trim()) return [];
    const matrix = parseDelimitedTable(rawCsvText);
    if (matrix.length === 0) return [];

    // Detect if first row is header
    const firstLower = matrix[0].map((c) => c.toLowerCase());
    const hasHeader = firstLower.some(
      (h) => h.includes('name') || h.includes('student') || h.includes('class') || h.includes('roll') || h.includes('নাম')
    );
    const headerRow = hasHeader ? firstLower : STUDENT_CSV_TEMPLATE_HEADERS.map((h) => h.toLowerCase());
    const dataRows = hasHeader ? matrix.slice(1) : matrix;

    const findCol = (aliases: string[], fallbackIdx: number) => {
      const idx = headerRow.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
      return idx >= 0 ? idx : fallbackIdx;
    };

    const idxCode = findCol(['studentcode', 'code', 'id'], 0);
    const idxNameBn = findCol(['namebn', 'bangla', 'নাম'], 1);
    const idxNameEn = findCol(['nameen', 'english', 'name'], 2);
    const idxClass = findCol(['classname', 'class', 'শ্রেণি'], 3);
    const idxSec = findCol(['section', 'sec', 'শাখা'], 4);
    const idxGroup = findCol(['group', 'বিভাগ'], 5);
    const idxRoll = findCol(['roll', 'রোল'], 6);
    const idxGender = findCol(['gender', 'sex', 'লিঙ্গ'], 7);
    const idxGName = findCol(['guardianname', 'guardian', 'father', 'অভিভাবক'], 8);
    const idxGPhone = findCol(['guardianphone', 'phone', 'mobile', 'ফোন'], 9);
    const idxBlood = findCol(['blood', 'রক্ত'], 10);
    const idxAddr = findCol(['address', 'ঠিকানা'], 11);

    const today = getTodayISO();
    const year = data.school?.academicYear || '2026';

    return dataRows.slice(0, 200).map((row, idx) => {
      const get = (colIdx: number) => (row[colIdx] || '').trim();
      const rawNameBn = get(idxNameBn);
      const rawNameEn = get(idxNameEn);
      const nameBn = (rawNameBn || rawNameEn).slice(0, 120);
      const nameEn = (rawNameEn || rawNameBn).slice(0, 120);
      const className = normalizeClassName(get(idxClass) || 'Class 6');
      const section = (get(idxSec) || 'A').slice(0, 30);
      const group = normalizeGroup(get(idxGroup) || 'General');
      const rollNum = Math.max(1, Math.min(9999, parseInt(get(idxRoll), 10) || idx + 1));
      const gender = normalizeGender(get(idxGender) || 'Male');
      const guardianName = get(idxGName).slice(0, 120);
      const guardianPhone = get(idxGPhone).slice(0, 30);
      const bloodGroup = get(idxBlood).slice(0, 10);
      const address = get(idxAddr).slice(0, 250);
      const studentCode = (
        get(idxCode) || `STU-${year}-${String(data.students.length + idx + 101).padStart(3, '0')}`
      ).slice(0, 40);

      const errors: string[] = [];
      if (!nameBn || !nameEn) errors.push(language === 'bn' ? 'নাম আবশ্যক' : 'Name required');
      if (!guardianName) errors.push(language === 'bn' ? 'অভিভাবকের নাম আবশ্যক' : 'Guardian name required');
      if (guardianPhone.length < 5) errors.push(language === 'bn' ? 'সঠিক ফোন নম্বর দিন' : 'Valid phone required');

      return {
        rowNum: idx + 1,
        valid: errors.length === 0,
        error: errors.join(', '),
        payload: {
          studentCode,
          nameBn,
          nameEn,
          className,
          section,
          group,
          roll: rollNum,
          gender,
          guardianName,
          guardianPhone,
          bloodGroup,
          address,
          status: 'Active',
          admissionDate: today,
        },
      };
    });
  }, [importTarget, rawCsvText, data.school?.academicYear, data.students.length, language]);

  const parsedStaff = useMemo<ParsedStaffRow[]>(() => {
    if (importTarget !== 'staff' || !rawCsvText.trim()) return [];
    const matrix = parseDelimitedTable(rawCsvText);
    if (matrix.length === 0) return [];

    const firstLower = matrix[0].map((c) => c.toLowerCase());
    const hasHeader = firstLower.some(
      (h) => h.includes('name') || h.includes('employee') || h.includes('department') || h.includes('salary')
    );
    const headerRow = hasHeader ? firstLower : STAFF_CSV_TEMPLATE_HEADERS.map((h) => h.toLowerCase());
    const dataRows = hasHeader ? matrix.slice(1) : matrix;

    const findCol = (aliases: string[], fallbackIdx: number) => {
      const idx = headerRow.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
      return idx >= 0 ? idx : fallbackIdx;
    };

    const idxCode = findCol(['employeecode', 'code', 'id'], 0);
    const idxNameBn = findCol(['namebn', 'bangla', 'নাম'], 1);
    const idxNameEn = findCol(['nameen', 'english', 'name'], 2);
    const idxDept = findCol(['department', 'dept', 'বিভাগ'], 3);
    const idxDesig = findCol(['designation', 'title', 'পদবি'], 4);
    const idxQual = findCol(['qualification', 'degree', 'যোগ্যতা'], 5);
    const idxPhone = findCol(['phone', 'mobile', 'ফোন'], 6);
    const idxEmail = findCol(['email', 'ইমেইল'], 7);
    const idxSalary = findCol(['basesalary', 'salary', 'বেতন'], 8);
    const idxRole = findCol(['role', 'রোল'], 9);

    const today = getTodayISO();
    const year = data.school?.academicYear || '2026';

    return dataRows.slice(0, 150).map((row, idx) => {
      const get = (colIdx: number) => (row[colIdx] || '').trim();
      const rawNameBn = get(idxNameBn);
      const rawNameEn = get(idxNameEn);
      const nameBn = (rawNameBn || rawNameEn).slice(0, 120);
      const nameEn = (rawNameEn || rawNameBn).slice(0, 120);
      const department = (get(idxDept) || 'General').slice(0, 80);
      const designation = (get(idxDesig) || 'Assistant Teacher').slice(0, 80);
      const qualification = get(idxQual).slice(0, 120);
      const phone = get(idxPhone).slice(0, 30);
      const email = get(idxEmail).slice(0, 150);
      const salaryNum = Math.max(0, Math.min(10000000, Number(get(idxSalary).replace(/[^\d.]/g, '')) || 25000));
      const role = (get(idxRole) || 'teacher').slice(0, 50);
      const employeeCode = (
        get(idxCode) || `EMP-${year}-${String(data.staff.length + idx + 20).padStart(3, '0')}`
      ).slice(0, 40);

      const errors: string[] = [];
      if (!nameBn || !nameEn) errors.push(language === 'bn' ? 'নাম আবশ্যক' : 'Name required');
      if (!department) errors.push(language === 'bn' ? 'বিভাগ আবশ্যক' : 'Department required');

      return {
        rowNum: idx + 1,
        valid: errors.length === 0,
        error: errors.join(', '),
        payload: {
          employeeCode,
          nameBn,
          nameEn,
          department,
          designation,
          qualification,
          phone,
          email,
          baseSalary: salaryNum,
          role,
          joiningDate: today,
          status: 'Active',
        },
      };
    });
  }, [importTarget, rawCsvText, data.school?.academicYear, data.staff.length, language]);

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawCsvText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleDownloadSampleCsv = () => {
    if (importTarget === 'students') {
      exportToCSV('smart-school-360-students-template.csv', STUDENT_CSV_TEMPLATE_HEADERS, STUDENT_CSV_SAMPLE_ROWS);
    } else {
      exportToCSV('smart-school-360-staff-template.csv', STAFF_CSV_TEMPLATE_HEADERS, STAFF_CSV_SAMPLE_ROWS);
    }
    pushToast({
      title: language === 'bn' ? 'স্যাম্পল CSV টেমপ্লেট ডাউনলোড হয়েছে' : 'Sample CSV template downloaded',
      type: 'info',
    });
  };

  const handleCommitBulkImport = async () => {
    if (!canEdit) return;
    const rows =
      importTarget === 'students'
        ? parsedStudents.filter((r) => r.valid)
        : parsedStaff.filter((r) => r.valid);

    if (rows.length === 0) {
      pushToast({
        title: language === 'bn' ? 'ইম্পোর্ট করার মতো কোনো বৈধ সারি নেই' : 'No valid rows to import',
        type: 'warning',
      });
      return;
    }

    setImporting(true);
    setImportProgress({ done: 0, total: rows.length });
    let importedCount = 0;

    try {
      const colName = importTarget === 'students' ? 'students' : 'staff';
      for (const item of rows) {
        await createRecord(colName, item.payload as Record<string, unknown>);
        importedCount += 1;
        setImportProgress({ done: importedCount, total: rows.length });
      }
      await logAudit(
        'BULK_CSV_IMPORT',
        'Onboarding Studio',
        `Imported ${importedCount} ${colName} records via CSV`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${formatNumber(importedCount, 'bn')}টি ${importTarget === 'students' ? 'শিক্ষার্থী' : 'শিক্ষক/স্টাফ'} সফলভাবে ইম্পোর্ট হয়েছে`
            : `Successfully imported ${importedCount} ${importTarget} records`,
        type: 'success',
      });
      setRawCsvText('');
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'ইম্পোর্টে আংশিক ত্রুটি ঘটেছে' : 'Import interrupted',
        message: `${importedCount}/${rows.length} imported · ${err instanceof Error ? err.message : String(err)}`,
        type: 'error',
      });
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  // --- Year-End Class Promotion Calculations ---
  const promotionCandidates = useMemo(() => {
    const classStudents = data.students.filter(
      (s) => s.status === 'Active' && s.className === sourceClass
    );
    const enriched = classStudents.map((s) => {
      const stMarks = data.marks.filter((m) => m.studentId === s.id);
      const hasFailedSubject = stMarks.some((m) => !m.passed);
      const avgGpa =
        stMarks.length > 0
          ? Number((stMarks.reduce((sum, m) => sum + m.gpa, 0) / stMarks.length).toFixed(2))
          : null;
      const passed = stMarks.length === 0 ? true : !hasFailedSubject;

      const stAtt = data.attendance.filter((a) => a.targetType === 'student' && a.targetId === s.id);
      const present = stAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
      const attPct = stAtt.length > 0 ? Math.round((present / stAtt.length) * 100) : null;

      return {
        student: s,
        avgGpa,
        passed,
        attPct,
      };
    });

    // Sort by merit (GPA desc, then current roll asc) for roll reassignment preview
    const meritSorted = [...enriched].sort((a, b) => {
      const ga = a.passed ? (a.avgGpa ?? -1) : -2;
      const gb = b.passed ? (b.avgGpa ?? -1) : -2;
      if (gb !== ga) return gb - ga;
      return a.student.roll - b.student.roll;
    });

    const meritRollMap = new Map<string, number>();
    meritSorted.forEach((item, idx) => {
      meritRollMap.set(item.student.id, idx + 1);
    });

    return enriched
      .sort((a, b) => a.student.roll - b.student.roll)
      .map((item) => ({
        ...item,
        nextRoll: reassignMeritRolls ? meritRollMap.get(item.student.id) || item.student.roll : item.student.roll,
      }));
  }, [data.students, data.marks, data.attendance, sourceClass, reassignMeritRolls]);

  // Auto-select all passing students when sourceClass changes
  useEffect(() => {
    setSelectedStudentIds(
      new Set(promotionCandidates.filter((c) => c.passed).map((c) => c.student.id))
    );
  }, [sourceClass, data.students.length]);

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRunYearEndPromotion = async () => {
    if (!canEdit) return;
    const toPromote = promotionCandidates.filter((c) => selectedStudentIds.has(c.student.id));
    if (toPromote.length === 0) {
      pushToast({
        title: language === 'bn' ? 'প্রমোশনের জন্য অন্তত ১ জন শিক্ষার্থী নির্বাচন করুন' : 'Select at least 1 student to promote',
        type: 'warning',
      });
      return;
    }

    setPromoting(true);
    let updatedCount = 0;
    try {
      const isGraduation = targetDestination === 'Graduated';
      // Re-index new rolls cleanly among only promoted students if reassignMeritRolls is enabled
      const sortedPromoted = [...toPromote].sort((a, b) => {
        if (reassignMeritRolls) {
          const ga = a.passed ? (a.avgGpa ?? -1) : -2;
          const gb = b.passed ? (b.avgGpa ?? -1) : -2;
          if (gb !== ga) return gb - ga;
        }
        return a.student.roll - b.student.roll;
      });

      for (let i = 0; i < sortedPromoted.length; i++) {
        const item = sortedPromoted[i];
        const newRoll = reassignMeritRolls ? i + 1 : item.student.roll;
        if (isGraduation) {
          await updateRecord('students', item.student.id, { status: 'Graduated' });
        } else {
          await updateRecord('students', item.student.id, {
            className: targetDestination,
            roll: newRoll,
          });
        }
        updatedCount += 1;
      }

      if (bumpSchoolYear && nextAcademicYear.trim().length >= 4) {
        await updateSchoolSettings({ academicYear: nextAcademicYear.trim().slice(0, 20) });
      }

      await logAudit(
        'YEAR_END_PROMOTION',
        'Onboarding Studio',
        `${isGraduation ? 'Graduated' : `Promoted to ${targetDestination}`}: ${updatedCount} students from ${sourceClass}${bumpSchoolYear ? ` (Academic Year -> ${nextAcademicYear})` : ''}`
      );

      pushToast({
        title: isGraduation
          ? language === 'bn'
            ? `${formatNumber(updatedCount, 'bn')} জন শিক্ষার্থী গ্র্যাজুয়েট হিসেবে চিহ্নিত হয়েছে`
            : `Marked ${updatedCount} students as Graduated`
          : language === 'bn'
          ? `${formatNumber(updatedCount, 'bn')} জন শিক্ষার্থী ${CLASS_BN[targetDestination] || targetDestination}-এ প্রমোশন পেয়েছে`
          : `Promoted ${updatedCount} students to ${targetDestination}`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'প্রমোশন ব্যর্থ হয়েছে' : 'Promotion failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setPromoting(false);
    }
  };

  const publicPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';

  const handleCopyPortalUrl = async () => {
    if (!publicPortalUrl) return;
    try {
      await navigator.clipboard.writeText(publicPortalUrl);
      pushToast({
        title: language === 'bn' ? 'পাবলিক পোর্টাল লিংক কপি হয়েছে' : 'Public portal URL copied',
        type: 'success',
      });
    } catch {
      pushToast({ title: publicPortalUrl, type: 'info' });
    }
  };

  const validImportCount =
    importTarget === 'students'
      ? parsedStudents.filter((r) => r.valid).length
      : parsedStaff.filter((r) => r.valid).length;
  const totalImportCount =
    importTarget === 'students' ? parsedStudents.length : parsedStaff.length;

  return (
    <section className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-6">
      {/* Studio Header + Segmented Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            {language === 'bn'
              ? 'ইনস্টিটিউশন লঞ্চপ্যাড · ৫-মিনিট অনবোর্ডিং, ব্র্যান্ডিং ও ডাটা মাইগ্রেশন'
              : 'Institution Launchpad · 5-Min Onboarding, Branding & Data Migration'}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'স্মার্ট অনবোর্ডিং, ব্র্যান্ডিং স্টুডিও, বাল্ক CSV ও বার্ষিক প্রমোশন'
              : 'Smart Onboarding, Branding Studio, Bulk CSV & Year-End Promotion'}
          </h2>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl glass-control gap-1 self-start">
          {[
            { id: 'onboarding' as const, icon: Rocket, bn: '৫-মিনিট সেটআপ', en: '5-Min Setup' },
            { id: 'branding' as const, icon: Palette, bn: 'ব্র্যান্ডিং স্টুডিও', en: 'Branding Studio' },
            { id: 'bulk_import' as const, icon: FileSpreadsheet, bn: 'বাল্ক CSV ইম্পোর্ট', en: 'Bulk CSV Import' },
            { id: 'promotion' as const, icon: GraduationCap, bn: 'বার্ষিক প্রমোশন', en: 'Year-End Promotion' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {language === 'bn' ? tab.bn : tab.en}
            </button>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: 5-MINUTE SMART ONBOARDING WIZARD                               */}
      {/* ===================================================================== */}
      {activeTab === 'onboarding' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'প্রতিষ্ঠান চালুর প্রস্তুতি অগ্রগতি' : 'Institution Launch Readiness'}
                </span>
                <span className="font-mono tabular-nums font-bold text-orange-600 dark:text-orange-400">
                  {formatNumber(completedStepsCount, language)} / {formatNumber(onboardingSteps.length, language)} ({onboardingPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-emerald-500 transition-all duration-300"
                  style={{ width: `${onboardingPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? `টেন্যান্ট আইডি: ${schoolId} · যেকোনো শিক্ষা প্রতিষ্ঠান মাত্র ৫ মিনিটে ডিজিটাল রূপান্তর সম্পন্ন করতে পারবে।`
                  : `Tenant: ${schoolId} · Complete these 4 steps to take your institution fully digital in 5 minutes.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyPortalUrl()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                {language === 'bn' ? 'পাবলিক লিংক কপি' : 'Copy Portal Link'}
              </button>
              {isSuperAdmin && data.students.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void seedDemoSchool()}
                  className="rounded-xl border border-orange-300 dark:border-orange-700 px-3 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/30 cursor-pointer whitespace-nowrap"
                >
                  {seeding ? '...' : language === 'bn' ? 'ডেমো ডাটা লোড' : 'Load Demo Data'}
                </button>
              )}
              {canEdit && !brandingForm.onboardingCompleted && (
                <button
                  type="button"
                  disabled={savingBranding}
                  onClick={() => void handleSaveBranding(true)}
                  className="btn-3d-orange inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'অনবোর্ডিং সম্পন্ন চিহ্নিত করুন' : 'Mark Setup Complete'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onboardingSteps.map((step) => (
              <div
                key={step.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/40 p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold inline-flex items-center gap-1 ${
                        step.done
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : step.partial
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {step.done
                        ? language === 'bn'
                          ? 'সম্পন্ন'
                          : 'Completed'
                        : step.partial
                        ? language === 'bn'
                          ? 'চলমান'
                          : 'In Progress'
                        : language === 'bn'
                        ? 'অপেক্ষমাণ'
                        : 'Pending'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-sm font-bold text-slate-950 dark:text-white">
                    {language === 'bn' ? step.titleBn : step.titleEn}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {language === 'bn' ? step.descBn : step.descEn}
                  </p>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void step.onAction()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-orange-400 dark:hover:border-orange-500 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {busyAction && ((step.id === 'curriculum' && busyAction === 'nctb') || (step.id === 'portal' && busyAction === 'portal'))
                      ? '...'
                      : language === 'bn'
                      ? step.actionLabelBn
                      : step.actionLabelEn}
                    <ArrowRight className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: BRANDING STUDIO (LOGO, PRINCIPAL SIGNATURE, COLOR THEMES)      */}
      {/* ===================================================================== */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left 7 cols: Controls */}
          <div className="xl:col-span-7 space-y-5">
            {/* Logo & Principal Signature Uploads */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* School Logo */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    {language === 'bn' ? 'প্রতিষ্ঠানের লোগো / মনোগ্রাম' : 'School Logo / Crest'}
                  </h3>
                  {canEdit && brandingForm.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setBrandingForm((p) => ({ ...p, logoDataUrl: '' }))}
                      className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      {language === 'bn' ? 'মুছুন' : 'Remove'}
                    </button>
                  )}
                </div>

                <div className="h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center p-2">
                  {brandingForm.logoDataUrl ? (
                    <img
                      src={brandingForm.logoDataUrl}
                      alt="School logo preview"
                      referrerPolicy="no-referrer"
                      className="max-h-24 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400 text-center">
                      {language === 'bn' ? 'PNG/JPG লোগো আপলোড করুন' : 'Upload PNG/JPG emblem'}
                    </span>
                  )}
                </div>

                {canEdit && (
                  <label className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'লোগো আপলোড করুন' : 'Upload School Logo'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadImage(e, 'logoDataUrl')}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Principal Signature Image */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <PenTool className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                    {language === 'bn' ? 'প্রধান শিক্ষকের ডিজিটাল স্বাক্ষর' : 'Principal Digital Signature'}
                  </h3>
                  {canEdit && brandingForm.principalSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => setBrandingForm((p) => ({ ...p, principalSignatureUrl: '' }))}
                      className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      {language === 'bn' ? 'মুছুন' : 'Remove'}
                    </button>
                  )}
                </div>

                <div className="h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white flex items-center justify-center p-2">
                  {brandingForm.principalSignatureUrl ? (
                    <img
                      src={brandingForm.principalSignatureUrl}
                      alt="Principal signature preview"
                      referrerPolicy="no-referrer"
                      className="max-h-20 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400 text-center">
                      {language === 'bn' ? 'স্বাক্ষরের ছবি দিন বা নিচে আঁকুন' : 'Upload image or sign live below'}
                    </span>
                  )}
                </div>

                {canEdit && (
                  <label className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'স্বাক্ষর ইমেজ আপলোড' : 'Upload Signature PNG'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleUploadImage(e, 'principalSignatureUrl')}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Interactive Live Signature Pad */}
            {canEdit && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {language === 'bn' ? 'অথবা এখানে সরাসরি স্বাক্ষর আঁকুন (মাউস / টাচ)' : 'Or Draw Principal Signature Live (Mouse / Touch)'}
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSigInk('#1e3a8a')}
                      className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                        sigInk === '#1e3a8a'
                          ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {language === 'bn' ? 'নীল কালি' : 'Blue Ink'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSigInk('#0f172a')}
                      className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                        sigInk === '#0f172a'
                          ? 'border-slate-900 bg-slate-100 text-slate-900 dark:border-slate-400 dark:bg-slate-800 dark:text-white'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {language === 'bn' ? 'কালো কালি' : 'Black Ink'}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSigPad}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Eraser className="w-3 h-3" />
                      {language === 'bn' ? 'মুছুন' : 'Clear'}
                    </button>
                    <button
                      type="button"
                      disabled={!hasDrawnSignature}
                      onClick={handleApplyDrawnSignature}
                      className="rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      {language === 'bn' ? 'স্বাক্ষর সেট করুন' : 'Use Drawing'}
                    </button>
                  </div>
                </div>
                <canvas
                  ref={sigCanvasRef}
                  width={560}
                  height={120}
                  onPointerDown={handleSigPointerDown}
                  onPointerMove={handleSigPointerMove}
                  onPointerUp={handleSigPointerUp}
                  onPointerLeave={handleSigPointerUp}
                  className="w-full h-24 rounded-lg border border-slate-300 bg-white touch-none cursor-crosshair"
                />
              </div>
            )}

            {/* Text Metadata Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষের নাম (বাংলা)' : 'Principal Name (Bangla)'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.principalNameBn || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, principalNameBn: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষের নাম (ইংরেজি)' : 'Principal Name (English)'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.principalNameEn || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, principalNameEn: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'প্রতিষ্ঠানের স্লোগান / মূলমন্ত্র (বাংলা)' : 'School Motto (Bangla)'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.schoolMottoBn || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, schoolMottoBn: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'প্রতিষ্ঠানের স্লোগান (ইংরেজি)' : 'School Motto (English)'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.schoolMottoEn || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, schoolMottoEn: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'শিক্ষা বোর্ড' : 'Education Board'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.boardName || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, boardName: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'স্থাপিত সন' : 'Established Year'}
                </label>
                <input
                  disabled={!canEdit}
                  value={brandingForm.establishedYear || ''}
                  onChange={(e) => setBrandingForm((p) => ({ ...p, establishedYear: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            {/* 5 Institutional Color Theme Selector */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'প্রতিষ্ঠানের কালার থিম নির্বাচন করুন (লাইভ প্রিভিউ)' : 'Institution Color Theme (Live Preview)'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {BRAND_THEME_PRESETS.map((theme) => {
                  const active = (brandingForm.themePreset || 'sunset_orange') === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleSelectTheme(theme.id)}
                      className={`text-left rounded-xl border p-3 transition-all cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'border-slate-900 dark:border-white bg-white dark:bg-slate-900 shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-6 h-6 rounded-lg shrink-0"
                          style={{
                            background: `linear-gradient(145deg, ${theme.swatchTop}, ${theme.swatchBottom})`,
                          }}
                        />
                        {active && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                      </div>
                      <p className="mt-2 text-xs font-bold text-slate-900 dark:text-white">
                        {language === 'bn' ? theme.nameBn : theme.nameEn}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {language === 'bn' ? theme.descBn : theme.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={savingBranding}
                  onClick={() => void handleSaveBranding()}
                  className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {savingBranding
                    ? language === 'bn'
                      ? 'সংরক্ষণ হচ্ছে...'
                      : 'Saving...'
                    : language === 'bn'
                    ? 'ব্র্যান্ডিং ও অটো-প্রিন্ট সংরক্ষণ করুন'
                    : 'Save Branding & Auto-Print'}
                </button>
              </div>
            )}
          </div>

          {/* Right 5 cols: Live Auto-Print Official Document Preview */}
          <div className="xl:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {language === 'bn' ? 'অফিসিয়াল ডকুমেন্ট অটো-প্রিন্ট লাইভ প্রিভিউ' : 'Live Auto-Print Document Preview'}
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মার্কশিট · সনদ · রসিদ' : 'Marksheet · Cert · Receipt'}
              </span>
            </div>

            <div className="rounded-xl border border-slate-300 bg-white text-slate-900 p-5 shadow-sm space-y-5">
              {/* Letterhead Header */}
              <div className="flex items-center gap-3.5 border-b border-slate-200 pb-4">
                {brandingForm.logoDataUrl ? (
                  <img
                    src={brandingForm.logoDataUrl}
                    alt="School emblem"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-contain shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                    <Award className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="font-display text-base font-extrabold text-slate-950 leading-tight">
                    {data.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়'}
                  </h4>
                  <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                    {data.school?.nameEn || 'The Dhaka Academy High School'}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                    {data.school?.eiin || 'EIIN-197116'}
                    {brandingForm.establishedYear ? ` · Est. ${brandingForm.establishedYear}` : ''}
                    {brandingForm.boardName ? ` · ${brandingForm.boardName}` : ''}
                  </p>
                  {(brandingForm.schoolMottoBn || brandingForm.schoolMottoEn) && (
                    <p className="text-[10px] italic text-slate-600 mt-0.5">
                      “{language === 'bn' ? brandingForm.schoolMottoBn : brandingForm.schoolMottoEn}”
                    </p>
                  )}
                </div>
              </div>

              {/* Sample Document Body */}
              <div className="space-y-2 text-[11px] text-slate-600 py-2">
                <p className="font-bold text-center text-xs tracking-wide text-slate-900">
                  {language === 'bn'
                    ? 'অফিসিয়াল একাডেমিক ট্রান্সক্রিপ্ট / প্রশংসাপত্র'
                    : 'OFFICIAL ACADEMIC TRANSCRIPT / CERTIFICATE'}
                </p>
                <div className="h-2.5 w-3/4 rounded bg-slate-100" />
                <div className="h-2.5 w-full rounded bg-slate-100" />
                <div className="h-2.5 w-5/6 rounded bg-slate-100" />
              </div>

              {/* Auto-Print Signature Footer */}
              <div className="pt-4 border-t border-dashed border-slate-200 flex items-end justify-between gap-4 text-[10px] text-slate-600">
                <div className="text-center">
                  <div className="h-10" />
                  <div className="w-28 border-t border-slate-400 pt-1 font-semibold">
                    {language === 'bn' ? 'শ্রেণি শিক্ষক' : 'Class Teacher'}
                  </div>
                </div>
                <div className="text-center">
                  <div className="h-10 flex items-end justify-center pb-1">
                    {brandingForm.principalSignatureUrl ? (
                      <img
                        src={brandingForm.principalSignatureUrl}
                        alt="Principal signature"
                        referrerPolicy="no-referrer"
                        className="max-h-10 max-w-[130px] object-contain"
                      />
                    ) : (
                      <span className="text-[10px] italic text-slate-400">
                        {language === 'bn' ? '(ডিজিটাল স্বাক্ষর)' : '(Digital signature)'}
                      </span>
                    )}
                  </div>
                  <div className="w-36 border-t border-slate-700 pt-1 font-bold text-slate-950">
                    {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Principal / Headmaster'}
                  </div>
                  <p className="text-[9px] text-slate-500 mt-0.5">
                    {language === 'bn' ? brandingForm.principalNameBn : brandingForm.principalNameEn}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {language === 'bn'
                ? 'সংরক্ষণ করার সাথে সাথে এই লোগো ও প্রিন্সিপালের স্বাক্ষর আপনার মার্কশিট, প্রশংসাপত্র/টিসি, ফি রসিদ এবং সাইডবার ব্র্যান্ডিংয়ে স্বয়ংক্রিয়ভাবে যুক্ত হয়ে যাবে।'
                : 'Once saved, this logo and principal signature automatically appear across Marksheets, Certificates, Fee Receipts, and your workspace navigation.'}
            </p>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: BULK EXCEL / CSV IMPORT (STUDENTS & STAFF)                     */}
      {/* ===================================================================== */}
      {activeTab === 'bulk_import' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-xl glass-control gap-1 self-start">
              <button
                type="button"
                onClick={() => {
                  setImportTarget('students');
                  setRawCsvText('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  importTarget === 'students'
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {language === 'bn' ? 'শিক্ষার্থী ইম্পোর্ট (Students)' : 'Import Students'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportTarget('staff');
                  setRawCsvText('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  importTarget === 'staff'
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                {language === 'bn' ? 'শিক্ষক ও স্টাফ (Staff)' : 'Import Staff'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {language === 'bn' ? 'স্যাম্পল CSV টেমপ্লেট' : 'Download Sample CSV'}
              </button>

              {canEdit && (
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50/70 dark:bg-orange-950/30 px-3.5 py-2 text-xs font-semibold text-orange-800 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-950/50 cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'CSV ফাইল আপলোড করুন' : 'Upload CSV File'}
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block">
              {language === 'bn'
                ? 'অথবা Excel / Google Sheets থেকে কপি করে সরাসরি এখানে পেস্ট করুন (CSV বা Tab-separated সমর্থিত):'
                : 'Or copy rows directly from Excel / Google Sheets and paste below (CSV or Tab-separated supported):'}
            </label>
            <textarea
              rows={5}
              disabled={!canEdit || importing}
              value={rawCsvText}
              onChange={(e) => setRawCsvText(e.target.value)}
              placeholder={
                importTarget === 'students'
                  ? 'studentCode,nameBn,nameEn,className,section,group,roll,gender,guardianName,guardianPhone,bloodGroup,address\nSTU-2026-201,তানভীর আহমেদ,Tanvir Ahmed,Class 8,A,General,1,Male,রফিকুল ইসলাম,01711001122,B+,ঢাকা'
                  : 'employeeCode,nameBn,nameEn,department,designation,qualification,phone,email,baseSalary,role\nEMP-2026-021,নাসরিন সুলতানা,Nasrin Sultana,Bangla,Senior Teacher,M.A,01811223344,nasrin@school.edu.bd,34000,teacher'
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>

          {totalImportCount > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <p className="text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'মোট সারি:' : 'Parsed rows:'}{' '}
                  <strong className="font-mono tabular-nums">{formatNumber(totalImportCount, language)}</strong>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono tabular-nums">
                    {formatNumber(validImportCount, language)} {language === 'bn' ? 'বৈধ' : 'valid'}
                  </span>
                  {totalImportCount - validImportCount > 0 && (
                    <>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold font-mono tabular-nums">
                        {formatNumber(totalImportCount - validImportCount, language)}{' '}
                        {language === 'bn' ? 'ত্রুটিপূর্ণ' : 'invalid'}
                      </span>
                    </>
                  )}
                </p>

                {canEdit && (
                  <button
                    type="button"
                    disabled={importing || validImportCount === 0}
                    onClick={() => void handleCommitBulkImport()}
                    className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {importing && importProgress
                      ? `${importProgress.done}/${importProgress.total}...`
                      : language === 'bn'
                      ? `${formatNumber(validImportCount, 'bn')}টি রেকর্ড ক্লাউডে ইম্পোর্ট করুন`
                      : `Import ${validImportCount} Valid Records`}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                      <th className="p-2.5">#</th>
                      <th className="p-2.5">{language === 'bn' ? 'কোড' : 'Code'}</th>
                      <th className="p-2.5">{language === 'bn' ? 'নাম (বাংলা / ইংরেজি)' : 'Name (BN / EN)'}</th>
                      <th className="p-2.5">
                        {importTarget === 'students'
                          ? language === 'bn'
                            ? 'শ্রেণি ও রোল'
                            : 'Class & Roll'
                          : language === 'bn'
                          ? 'বিভাগ ও পদবি'
                          : 'Dept & Designation'}
                      </th>
                      <th className="p-2.5">
                        {importTarget === 'students'
                          ? language === 'bn'
                            ? 'অভিভাবক ও ফোন'
                            : 'Guardian & Phone'
                          : language === 'bn'
                          ? 'বেতন ও ফোন'
                          : 'Salary & Phone'}
                      </th>
                      <th className="p-2.5 text-right">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importTarget === 'students'
                      ? parsedStudents.slice(0, 15).map((r) => (
                          <tr key={r.rowNum}>
                            <td className="p-2.5 font-mono tabular-nums text-slate-400">{r.rowNum}</td>
                            <td className="p-2.5 font-mono">{r.payload.studentCode}</td>
                            <td className="p-2.5">
                              <span className="font-semibold text-slate-900 dark:text-white">{r.payload.nameBn}</span>
                              <span className="block text-[11px] text-slate-500">{r.payload.nameEn}</span>
                            </td>
                            <td className="p-2.5 font-mono tabular-nums">
                              {r.payload.className} ({r.payload.section}) · #{r.payload.roll}
                            </td>
                            <td className="p-2.5">
                              <span>{r.payload.guardianName || '—'}</span>
                              <span className="block font-mono text-[11px] text-slate-500">{r.payload.guardianPhone || '—'}</span>
                            </td>
                            <td className="p-2.5 text-right font-semibold">
                              {r.valid ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {language === 'bn' ? 'বৈধ' : 'Valid'}
                                </span>
                              ) : (
                                <span className="text-rose-600 dark:text-rose-400">{r.error}</span>
                              )}
                            </td>
                          </tr>
                        ))
                      : parsedStaff.slice(0, 15).map((r) => (
                          <tr key={r.rowNum}>
                            <td className="p-2.5 font-mono tabular-nums text-slate-400">{r.rowNum}</td>
                            <td className="p-2.5 font-mono">{r.payload.employeeCode}</td>
                            <td className="p-2.5">
                              <span className="font-semibold text-slate-900 dark:text-white">{r.payload.nameBn}</span>
                              <span className="block text-[11px] text-slate-500">{r.payload.nameEn}</span>
                            </td>
                            <td className="p-2.5">
                              {r.payload.department} · {r.payload.designation}
                            </td>
                            <td className="p-2.5 font-mono tabular-nums">
                              ৳{r.payload.baseSalary} · {r.payload.phone || '—'}
                            </td>
                            <td className="p-2.5 text-right font-semibold">
                              {r.valid ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {language === 'bn' ? 'বৈধ' : 'Valid'}
                                </span>
                              ) : (
                                <span className="text-rose-600 dark:text-rose-400">{r.error}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
              {totalImportCount > 15 && (
                <p className="text-[11px] text-slate-500">
                  {language === 'bn'
                    ? `প্রথম ১৫টি সারি প্রদর্শিত হচ্ছে (মোট ${formatNumber(totalImportCount, 'bn')}টি সারি প্রস্তুত)।`
                    : `Showing first 15 rows (${totalImportCount} total rows parsed).`}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: 1-CLICK YEAR-END CLASS PROMOTION ENGINE                        */}
      {/* ===================================================================== */}
      {activeTab === 'promotion' && (
        <div className="space-y-5">
          {/* Promotion Controls Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 text-xs">
            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'বর্তমান শ্রেণি (Source Class)' : 'Current Class'}
              </label>
              <select
                value={sourceClass}
                onChange={(e) => setSourceClass(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-medium"
              >
                {CLASSES_LIST.map((cls) => (
                  <option key={cls} value={cls}>
                    {language === 'bn' ? `${CLASS_BN[cls] || cls} (${cls})` : cls}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'পরবর্তী শ্রেণি / গ্র্যাজুয়েশন' : 'Promote To / Graduate'}
              </label>
              <select
                value={targetDestination}
                onChange={(e) => setTargetDestination(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-medium"
              >
                {CLASSES_LIST.map((cls) => (
                  <option key={cls} value={cls}>
                    {language === 'bn' ? `${CLASS_BN[cls] || cls} (${cls})` : cls}
                  </option>
                ))}
                <option value="Graduated">
                  {language === 'bn' ? 'গ্র্যাজুয়েটেড / প্রাক্তন (Graduated)' : 'Mark as Graduated (Alumni)'}
                </option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-400">
                {language === 'bn' ? 'নতুন শিক্ষাবর্ষ' : 'Next Academic Year'}
              </label>
              <input
                value={nextAcademicYear}
                onChange={(e) => setNextAcademicYear(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="flex flex-col justify-center gap-2 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={reassignMeritRolls}
                  onChange={(e) => setReassignMeritRolls(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span className="font-medium">
                  {language === 'bn' ? 'GPA মেধাক্রমে নতুন রোল দিন' : 'Re-assign rolls by GPA merit'}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={bumpSchoolYear}
                  onChange={(e) => setBumpSchoolYear(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span className="font-medium">
                  {language === 'bn' ? 'স্কুলের শিক্ষাবর্ষ আপডেট করুন' : 'Also update school year'}
                </span>
              </label>
            </div>
          </div>

          {/* Selection Actions + Primary Execute CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                {language === 'bn'
                  ? `নির্বাচিত: ${formatNumber(selectedStudentIds.size, 'bn')} / ${formatNumber(promotionCandidates.length, 'bn')} জন`
                  : `Selected: ${selectedStudentIds.size} / ${promotionCandidates.length}`}
              </span>
              <button
                type="button"
                onClick={() => setSelectedStudentIds(new Set(promotionCandidates.map((c) => c.student.id)))}
                className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'সবাই' : 'Select All'}
              </button>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedStudentIds(
                    new Set(promotionCandidates.filter((c) => c.passed).map((c) => c.student.id))
                  )
                }
                className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'শুধু উত্তীর্ণ' : 'Passing Only'}
              </button>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <button
                type="button"
                onClick={() => setSelectedStudentIds(new Set())}
                className="font-semibold text-slate-500 hover:underline cursor-pointer"
              >
                {language === 'bn' ? 'মুছুন' : 'Clear'}
              </button>
            </div>

            {canEdit && (
              <button
                type="button"
                disabled={promoting || selectedStudentIds.size === 0}
                onClick={() => void handleRunYearEndPromotion()}
                className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <GraduationCap className="w-4 h-4" />
                {promoting
                  ? language === 'bn'
                    ? 'প্রমোশন চলছে...'
                    : 'Promoting...'
                  : targetDestination === 'Graduated'
                  ? language === 'bn'
                    ? `${formatNumber(selectedStudentIds.size, 'bn')} জনকে গ্র্যাজুয়েট করুন`
                    : `Graduate ${selectedStudentIds.size} Students`
                  : language === 'bn'
                  ? `${formatNumber(selectedStudentIds.size, 'bn')} জনকে ${CLASS_BN[targetDestination] || targetDestination}-এ প্রমোশন দিন`
                  : `Promote ${selectedStudentIds.size} to ${targetDestination}`}
              </button>
            )}
          </div>

          {/* Promotion Roster Table */}
          {promotionCandidates.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? `${CLASS_BN[sourceClass] || sourceClass}-এ কোনো সক্রিয় শিক্ষার্থী পাওয়া যায়নি। অন্য শ্রেণি নির্বাচন করুন।`
                : `No active students found in ${sourceClass}. Choose another class above.`}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                    <th className="p-2.5 w-10"></th>
                    <th className="p-2.5">{language === 'bn' ? 'রোল' : 'Roll'}</th>
                    <th className="p-2.5">{language === 'bn' ? 'শিক্ষার্থী' : 'Student'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'গড় GPA' : 'Avg GPA'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'উপস্থিতি' : 'Attendance'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'ফলাফল' : 'Exam Status'}</th>
                    <th className="p-2.5 text-right">{language === 'bn' ? 'নতুন অবস্থান' : 'New Placement'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {promotionCandidates.map((item) => {
                    const checked = selectedStudentIds.has(item.student.id);
                    return (
                      <tr
                        key={item.student.id}
                        className={!checked ? 'opacity-55' : undefined}
                      >
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentSelection(item.student.id)}
                            className="rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                          />
                        </td>
                        <td className="p-2.5 font-mono tabular-nums font-semibold">
                          #{item.student.roll}
                        </td>
                        <td className="p-2.5">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {language === 'bn' ? item.student.nameBn : item.student.nameEn}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {item.student.studentCode} · Sec {item.student.section}
                          </p>
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-semibold">
                          {item.avgGpa !== null ? item.avgGpa.toFixed(2) : '—'}
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums">
                          {item.attPct !== null ? `${item.attPct}%` : '—'}
                        </td>
                        <td className="p-2.5 text-right font-semibold">
                          <span
                            className={
                              item.passed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {item.passed
                              ? language === 'bn'
                                ? 'উত্তীর্ণ'
                                : 'Passed'
                              : language === 'bn'
                              ? 'অকৃতকার্য'
                              : 'Detained / Fail'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-orange-700 dark:text-orange-400">
                          {!checked
                            ? language === 'bn'
                              ? 'অপরিবর্তিত'
                              : 'Unchanged'
                            : targetDestination === 'Graduated'
                            ? language === 'bn'
                              ? 'গ্র্যাজুয়েট'
                              : 'Graduated'
                            : `${targetDestination} · #${item.nextRoll}`}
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

      {/* Footer note */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
          {language === 'bn'
            ? 'সকল ব্র্যান্ডিং পরিবর্তন ও বাল্ক অপারেশন অডিট লগে স্বয়ংক্রিয়ভাবে সংরক্ষিত হয়।'
            : 'All branding updates, bulk imports, and class promotions are automatically logged in the Audit Trail.'}
        </span>
      </div>
    </section>
  );
};
