import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, DEFAULT_SCHOOL_ID } from './firebase';
import {
  AdmissionApplication,
  FeeInvoice,
  IssuedCertificate,
  PublicPortalNotice,
  PublicPortalSnapshot,
  PublicVerificationDoc,
  School,
  SchoolDataState,
} from '../types';

export const PENDING_PUBLIC_ADMISSION_KEY = 'ss360_pending_public_admission_v1';

export interface PendingPublicAdmissionDraft {
  applicantNameBn: string;
  applicantNameEn: string;
  targetClass: string;
  group: 'General' | 'Science' | 'Humanities' | 'Business Studies';
  gender: 'Male' | 'Female' | 'Other';
  dob: string;
  bloodGroup: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation: string;
  address: string;
  previousSchool: string;
  previousGpa: string;
  paymentMethod: 'Cash' | 'bKash' | 'Nagad' | 'Bank' | 'Unpaid';
  paymentTrxId: string;
  applicationFee: number;
  createdAtIso: string;
}

export function normalizeVerificationCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);
}

export async function fetchPublicPortalSnapshot(
  schoolId: string = DEFAULT_SCHOOL_ID
): Promise<PublicPortalSnapshot | null> {
  const safeId = schoolId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, 'public_portal', safeId));
    if (!snap.exists()) return null;
    return snap.data() as PublicPortalSnapshot;
  } catch (error) {
    console.warn('Public portal snapshot read skipped:', error);
    return null;
  }
}

export async function lookupPublicVerification(
  rawCode: string
): Promise<PublicVerificationDoc | null> {
  const code = normalizeVerificationCode(rawCode);
  if (!code) return null;
  try {
    const snap = await getDoc(doc(db, 'public_verifications', code));
    if (!snap.exists()) return null;
    return snap.data() as PublicVerificationDoc;
  } catch (error) {
    console.warn('Public verification lookup skipped:', error);
    return null;
  }
}

export async function upsertPublicVerificationDoc(params: {
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  code: string;
  docType: 'Certificate' | 'Fee Receipt' | 'Admission';
  title: string;
  holderNameBn: string;
  holderNameEn: string;
  className: string;
  rollOrCode?: string;
  issueDate: string;
  status: string;
  metaSummary?: string;
  school?: School | null;
}): Promise<boolean> {
  const cleanCode = normalizeVerificationCode(params.code);
  if (!cleanCode) return false;

  const schoolNameBn = (params.school?.nameBn || 'ঢাকা একাডেমি উচ্চ বিদ্যালয়').slice(0, 200);
  const schoolNameEn = (params.school?.nameEn || 'The Dhaka Academy High School').slice(0, 200);
  const eiin = (params.school?.eiin || 'EIIN-197116').slice(0, 40);
  const safeLinked = Array.from(new Set([params.ownerUid, ...params.linkedUserUids])).slice(0, 50);

  const ref = doc(db, 'public_verifications', cleanCode);
  const fields = {
    title: params.title.trim().slice(0, 160) || params.docType,
    holderNameBn: params.holderNameBn.trim().slice(0, 120) || params.holderNameEn.trim().slice(0, 120) || 'Student',
    holderNameEn: params.holderNameEn.trim().slice(0, 120) || params.holderNameBn.trim().slice(0, 120) || 'Student',
    className: params.className.trim().slice(0, 60) || 'General',
    rollOrCode: (params.rollOrCode || '').trim().slice(0, 50),
    issueDate: params.issueDate.trim().slice(0, 30) || new Date().toISOString().slice(0, 10),
    status: params.status.trim().slice(0, 40) || 'Valid',
    metaSummary: (params.metaSummary || '').trim().slice(0, 240),
    schoolNameBn,
    schoolNameEn,
    eiin,
    linkedUserUids: safeLinked,
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        schoolId: params.schoolId,
        ownerUid: params.ownerUid,
        code: cleanCode,
        docType: params.docType,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    console.warn('Public verification upsert skipped:', cleanCode, error);
    return false;
  }
}

export async function syncPublicPortalAndVerifications(params: {
  schoolId: string;
  ownerUid: string;
  data: SchoolDataState;
}): Promise<{ syncedVerifications: number }> {
  const { schoolId, ownerUid, data } = params;
  const school = data.school;
  if (!school) return { syncedVerifications: 0 };

  const activeStudents = data.students.filter((s) => s.status === 'Active');
  const activeTeachers = data.staff.filter((s) => s.status === 'Active');
  const passedMarks = data.marks.filter((m) => m.passed).length;
  const passRatePercent =
    data.marks.length > 0 ? Math.round((passedMarks / data.marks.length) * 100) : 98;
  const activeClasses = Math.max(
    6,
    new Set(activeStudents.map((s) => s.className).filter(Boolean)).size
  );

  const publicNotices: PublicPortalNotice[] = [...data.notices]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 12)
    .map((n) => ({
      id: n.id,
      title: n.title.slice(0, 180),
      content: n.content.slice(0, 700),
      category: n.category,
      date: n.date,
      authorName: n.authorName.slice(0, 100),
    }));

  const linkedUserUids = Array.from(
    new Set([ownerUid, ...(school.linkedUserUids || [])])
  ).slice(0, 50);

  // Sync recent certificates, paid/partial fee receipts, and admission applications for QR verification
  const syncedCodes: string[] = [];
  let syncedVerifications = 0;

  const recentCerts: IssuedCertificate[] = [...data.certificates].slice(0, 15);
  for (const cert of recentCerts) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: cert.certificateNo,
      docType: 'Certificate',
      title: cert.certificateType,
      holderNameBn: cert.studentNameBn,
      holderNameEn: cert.studentNameEn,
      className: cert.className,
      rollOrCode: `Roll ${cert.roll} · ${cert.studentCode}`,
      issueDate: cert.issueDate,
      status: cert.status,
      metaSummary: `Session ${cert.session}${cert.gpa ? ` · GPA ${cert.gpa}` : ''}${cert.conduct ? ` · ${cert.conduct}` : ''}`,
      school,
    });
    if (ok) {
      syncedVerifications += 1;
      if (syncedCodes.length < 6) syncedCodes.push(normalizeVerificationCode(cert.certificateNo));
    }
  }

  const recentReceipts: FeeInvoice[] = data.fees
    .filter((f) => f.paidAmount > 0 || f.status === 'Paid' || f.status === 'Partial')
    .slice(0, 15);
  for (const fee of recentReceipts) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: fee.invoiceNo,
      docType: 'Fee Receipt',
      title: `${fee.category} Fee Receipt`,
      holderNameBn: fee.studentName,
      holderNameEn: fee.studentName,
      className: fee.className,
      rollOrCode: fee.studentCode || fee.invoiceNo,
      issueDate: fee.paidDate || fee.dueDate,
      status: fee.status,
      metaSummary: `Paid ৳${fee.paidAmount.toLocaleString('en-US')} / ৳${fee.amount.toLocaleString('en-US')}${fee.paymentMethod ? ` · ${fee.paymentMethod}` : ''}`,
      school,
    });
    if (ok) {
      syncedVerifications += 1;
      if (syncedCodes.length < 6) syncedCodes.push(normalizeVerificationCode(fee.invoiceNo));
    }
  }

  const recentAdmissions: AdmissionApplication[] = [...data.admissions].slice(0, 15);
  for (const adm of recentAdmissions) {
    const ok = await upsertPublicVerificationDoc({
      schoolId,
      ownerUid,
      linkedUserUids,
      code: adm.applicationNo,
      docType: 'Admission',
      title: `Online Admission (${adm.academicYear})`,
      holderNameBn: adm.applicantNameBn,
      holderNameEn: adm.applicantNameEn,
      className: adm.targetClass,
      rollOrCode: adm.meritRank ? `Merit #${adm.meritRank}` : adm.applicationNo,
      issueDate: adm.appliedDate,
      status: adm.status,
      metaSummary: `${adm.group} · Payment: ${adm.paymentStatus}${adm.examScore !== undefined ? ` · Score: ${adm.examScore}/${adm.examFullMarks || 100}` : ''}`,
      school,
    });
    if (ok) {
      syncedVerifications += 1;
      if (syncedCodes.length < 6) syncedCodes.push(normalizeVerificationCode(adm.applicationNo));
    }
  }

  const principalStaff = data.staff.find(
    (s) =>
      s.designation.toLowerCase().includes('principal') ||
      s.designation.includes('অধ্যক্ষ') ||
      s.designation.includes('প্রধান শিক্ষক')
  );

  const portalRef = doc(db, 'public_portal', schoolId);
  const existingPortal = await getDoc(portalRef);

  const portalFields = {
    nameBn: school.nameBn.slice(0, 200),
    nameEn: school.nameEn.slice(0, 200),
    eiin: school.eiin.slice(0, 40),
    boardName: (school.branding?.boardName || 'মাধ্যমিক ও উচ্চমাধ্যমিক শিক্ষা বোর্ড, ঢাকা').slice(0, 120),
    establishedYear: (school.branding?.establishedYear || '1998').slice(0, 16),
    address: (school.address || 'ধানমন্ডি, ঢাকা-১২০৯').slice(0, 300),
    phone: (school.phone || '+880 1711-004582').slice(0, 40),
    email: (school.email || 'info@dhakaacademy.edu.bd').slice(0, 150),
    academicYear: school.academicYear.slice(0, 20),
    principalNameBn: (school.branding?.principalNameBn || principalStaff?.nameBn || 'অধ্যক্ষ মোঃ আবদুর রহমান').slice(0, 120),
    principalNameEn: (school.branding?.principalNameEn || principalStaff?.nameEn || 'Principal Md. Abdur Rahman').slice(0, 120),
    principalMessageBn:
      'মানসম্মত শিক্ষা, নৈতিক মূল্যবোধ এবং আধুনিক ডিজিটাল ব্যবস্থাপনার সমন্বয়ে প্রতিটি শিক্ষার্থীকে আগামীর যোগ্য নাগরিক হিসেবে গড়ে তোলাই আমাদের লক্ষ্য। অভিভাবক, শিক্ষক ও প্রশাসনের স্বচ্ছ সংযোগ আমাদের বিদ্যালয়কে একটি আধুনিক মডেল শিক্ষা প্রতিষ্ঠানে পরিণত করেছে।',
    principalMessageEn:
      'Our mission is to combine academic rigor, moral character, and transparent digital governance so every student thrives. Through real-time attendance, board-standard assessment, and open guardian collaboration, we uphold a model school standard.',
    admissionOpen: true,
    admissionDeadline: `${school.academicYear || '2026'}-12-31`,
    admissionFeeDefault: 500,
    admissionClasses: ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'],
    stats: {
      totalStudents: activeStudents.length,
      totalTeachers: activeTeachers.length,
      passRatePercent,
      activeClasses,
    },
    publicNotices,
    sampleVerificationCodes: Array.from(new Set(syncedCodes)).slice(0, 6),
    linkedUserUids,
    updatedAt: serverTimestamp(),
  };

  if (existingPortal.exists()) {
    await updateDoc(portalRef, portalFields);
  } else {
    await setDoc(portalRef, {
      schoolId,
      ownerUid,
      ...portalFields,
      createdAt: serverTimestamp(),
    });
  }

  return { syncedVerifications };
}
