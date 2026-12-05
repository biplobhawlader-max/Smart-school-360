export type UserRole =
  | 'super_admin'
  | 'principal'
  | 'vice_principal'
  | 'admin'
  | 'teacher'
  | 'accountant'
  | 'librarian'
  | 'student'
  | 'parent'
  | 'hr_manager'
  | 'transport_manager';

export type Language = 'bn' | 'en';

export type ModuleKey =
  | 'dashboard'
  | 'campuses'
  | 'students'
  | 'staff'
  | 'attendance'
  | 'academics'
  | 'exams'
  | 'cards'
  | 'certificates'
  | 'admissions'
  | 'finance'
  | 'lms'
  | 'notices'
  | 'reports'
  | 'operations'
  | 'ai'
  | 'settings';

export interface GradeRule {
  grade: string;
  gpa: number;
  minMarks: number;
  maxMarks: number;
  remarks: string;
}

export interface SchoolIntegrations {
  bkashStatus: 'not_configured' | 'sandbox_ready';
  nagadStatus: 'not_configured' | 'sandbox_ready';
  sslCommerzStatus: 'not_configured' | 'sandbox_ready';
  rfidStatus: 'not_connected' | 'webhook_ready';
  gpsStatus: 'not_connected' | 'api_ready';
  smsGateway: 'not_configured' | 'webhook_ready';
}

export interface AssessmentComponent {
  id: string;
  key: 'cq' | 'mcq' | 'practical' | 'sba';
  labelBn: string;
  labelEn: string;
  maxMarks: number;
  passMarks: number;
  enabled: boolean;
}

export interface ExamResultConfig {
  presetName: 'nctb_ssc' | 'college_hsc' | 'nctb_primary' | 'international_gpa4' | 'custom';
  evaluationMode: 'gpa_5' | 'gpa_4' | 'percentage';
  passStrategy: 'combined' | 'component_wise';
  overallPassPercent: number;
  roundMarks: 'nearest' | 'ceil' | 'none';
  meritTieBreaker: 'gpa_then_marks' | 'total_marks' | 'gpa_then_roll';
  includeFourthSubjectBonus: boolean;
  allowGraceMarks: boolean;
  maxGraceMarks: number;
  components: AssessmentComponent[];
  reportCard: {
    showPosition: boolean;
    showAttendanceSummary: boolean;
    showClassTeacherRemark: boolean;
    showComponentBreakdown: boolean;
    showGradingTable: boolean;
    principalTitleBn: string;
    principalTitleEn: string;
    vicePrincipalTitleBn: string;
    vicePrincipalTitleEn: string;
    showVicePrincipalSign: boolean;
    showClassTeacherSign: boolean;
  };
}

export type BrandThemePreset =
  | 'sunset_orange'
  | 'emerald_bd'
  | 'royal_navy'
  | 'crimson_heritage'
  | 'indigo_modern';

export interface SchoolBranding {
  logoDataUrl?: string;
  principalSignatureUrl?: string;
  principalNameBn?: string;
  principalNameEn?: string;
  schoolMottoBn?: string;
  schoolMottoEn?: string;
  establishedYear?: string;
  boardName?: string;
  themePreset?: BrandThemePreset;
  onboardingCompleted?: boolean;
}

export type CampusType =
  | 'Main Campus'
  | 'Branch Campus'
  | 'Boys Campus'
  | 'Girls Campus'
  | 'English Version'
  | 'College Wing'
  | 'Pre-Primary Wing';

export type CampusStatus = 'Active' | 'Launching' | 'Archived';

export interface CampusMetricsSummary {
  schoolId: string;
  activeStudents: number;
  totalStudents: number;
  activeStaff: number;
  todayPresentCount: number;
  todayAttendanceMarked: number;
  todayAttendanceRate: number;
  feeCollected: number;
  feeOutstanding: number;
  pendingAdmissions: number;
  upcomingEvents: number;
  noticeCount: number;
  loadedAt: number;
}

export interface School {
  id: string;
  schoolId: string;
  nameBn: string;
  nameEn: string;
  eiin: string;
  address?: string;
  phone?: string;
  email?: string;
  academicYear: string;
  campusCode?: string;
  campusType?: CampusType;
  campusCity?: string;
  campusHeadName?: string;
  campusStatus?: CampusStatus;
  parentGroupName?: string;
  isMainCampus?: boolean;
  studentCapacity?: number;
  ownerUid: string;
  linkedUserUids: string[];
  gradingScale?: GradeRule[];
  examResultConfig?: ExamResultConfig;
  integrations?: SchoolIntegrations;
  branding?: SchoolBranding;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  schoolId: string;
  phone?: string;
  username?: string;
  authMethod?: 'google' | 'password';
  preferredLanguage?: Language;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolMember {
  id: string;
  uid: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  name: string;
  email: string;
  username?: string;
  authMethod?: 'google' | 'password';
  role: UserRole;
  status: 'active' | 'inactive';
  linkedStudentIds?: string[];
  inviteId?: string;
  photoUrl?: string;
  allowedModules?: ModuleKey[];
  adminScope?: string;
  managedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInvite {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  email: string;
  name: string;
  role: UserRole;
  linkedStudentIds?: string[];
  photoUrl?: string;
  allowedModules?: ModuleKey[];
  adminScope?: string;
  managedByUid?: string;
  status: 'pending' | 'claimed';
  claimedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  studentCode: string;
  nameBn: string;
  nameEn: string;
  className: string;
  section: string;
  group: 'General' | 'Science' | 'Humanities' | 'Business Studies';
  roll: number;
  gender?: 'Male' | 'Female' | 'Other';
  dob?: string;
  bloodGroup?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation?: string;
  address?: string;
  previousSchool?: string;
  photoUrl?: string;
  status: 'Active' | 'Inactive' | 'Graduated' | 'Transferred';
  admissionDate?: string;
  biometricPin?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  employeeCode: string;
  nameBn: string;
  nameEn: string;
  role?: string;
  department: string;
  designation: string;
  qualification?: string;
  experienceYears?: number;
  phone?: string;
  email?: string;
  baseSalary: number;
  dob?: string;
  joiningDate?: string;
  assignedClasses?: string[];
  performanceScore?: number;
  photoUrl?: string;
  status: 'Active' | 'On Leave' | 'Resigned';
  biometricPin?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicSubject {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  className: string;
  section?: string;
  group?: string;
  subjectCode?: string;
  subjectName: string;
  teacherName: string;
  fullMarks: number;
  passMarks: number;
  syllabusProgress: number;
  nctbAligned?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoutineSlot {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  day: string;
  period: string;
  className: string;
  section?: string;
  subjectName: string;
  teacherName: string;
  roomNo: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  date: string;
  targetType: 'student' | 'staff';
  targetId: string;
  targetCode?: string;
  targetName: string;
  className?: string;
  section?: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave';
  method: 'Manual' | 'QR' | 'RFID' | 'Fingerprint' | 'Biometric';
  checkInTime?: string;
  checkOutTime?: string;
  deviceId?: string;
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BiometricDevice {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  serialNumber: string;
  deviceName: string;
  model?: string;
  location?: string;
  connectionMode: 'ADMS_PUSH' | 'LAN_BRIDGE' | 'USB_CSV';
  localIp?: string;
  port?: number;
  lateCutoffTime: string;
  status: 'Active' | 'Inactive';
  lastSyncAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Examination {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  title: string;
  term: string;
  className: string;
  startDate: string;
  endDate: string;
  status: 'Upcoming' | 'Ongoing' | 'Published';
  fullMarks?: number;
  passPercent?: number;
  weightagePercent?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarkRecord {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string;
  studentCode?: string;
  className: string;
  section?: string;
  roll?: number;
  subjectName: string;
  theoryMarks: number;
  mcqMarks?: number;
  practicalMarks: number;
  sbaMarks?: number;
  graceMarks?: number;
  totalMarks: number;
  fullMarks: number;
  grade: string;
  gpa: number;
  passed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FeeInvoice {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  invoiceNo: string;
  studentId: string;
  studentName: string;
  studentCode?: string;
  className: string;
  category: 'Tuition' | 'Admission' | 'Examination' | 'Transport' | 'Library Fine' | 'Other';
  month?: string;
  grossAmount?: number;
  waiverAmount?: number;
  waiverType?: 'None' | 'Merit Scholarship' | 'Sibling Discount' | 'Financial Aid' | 'Staff Child' | 'Full Free';
  waiverReason?: string;
  lateFine?: number;
  amount: number;
  paidAmount: number;
  dueDate: string;
  paidDate?: string;
  paymentMethod?:
    | 'Cash'
    | 'Bank'
    | 'bKash'
    | 'Nagad'
    | 'Rocket'
    | 'bKash (Pending Gateway)'
    | 'Nagad (Pending Gateway)'
    | 'SSLCommerz (Pending Gateway)'
    | 'Unpaid';
  trxId?: string;
  senderPhone?: string;
  submittedAmount?: number;
  verificationStatus?: 'None' | 'Pending Verification' | 'Verified' | 'Rejected';
  verifiedBy?: string;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Overdue';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  type: 'Income' | 'Expense';
  category: string;
  title: string;
  amount: number;
  date: string;
  referenceNo?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Notice {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  title: string;
  content: string;
  category: 'General' | 'Exam' | 'Attendance' | 'Fee' | 'Emergency' | 'Event';
  audience: string;
  authorName: string;
  date: string;
  isRead?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Message {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  senderName: string;
  senderRole: string;
  recipientName: string;
  studentName?: string;
  body: string;
  sentDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

export interface LmsResource {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  title: string;
  resourceType: 'Video' | 'Note' | 'Assignment' | 'Quiz';
  className: string;
  subjectName: string;
  teacherName: string;
  description: string;
  dueDate?: string;
  submissionStatus?: 'Open' | 'Submitted' | 'Graded';
  feedback?: string;
  quizQuestions?: QuizQuestion[];
  durationMinutes?: number;
  passPercent?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LibraryBook {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  isbn: string;
  title: string;
  author: string;
  category: string;
  totalCopies: number;
  availableCopies: number;
  shelfLocation?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookTransaction {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  bookId: string;
  bookTitle: string;
  borrowerName: string;
  borrowerType: 'Student' | 'Teacher';
  issueDate: string;
  dueDate: string;
  returnDate?: string;
  fineAmount: number;
  status: 'Issued' | 'Returned' | 'Overdue';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransportRoute {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  busNumber: string;
  routeName: string;
  driverName: string;
  driverPhone: string;
  assistantName?: string;
  pickupPoints?: string;
  monthlyFee: number;
  allocatedStudents: number;
  capacity: number;
  gpsStatus: 'Hardware Not Connected' | 'API Ready';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryItem {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  assetCode: string;
  name: string;
  category: 'Laboratory' | 'Furniture' | 'IT & Computer' | 'Sports' | 'Office';
  quantity: number;
  minStock: number;
  unitCost: number;
  supplier?: string;
  condition: 'Good' | 'Maintenance Needed' | 'Retired';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRecord {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  staffId: string;
  staffName: string;
  designation: string;
  month: string;
  baseSalary: number;
  allowances: number;
  deductions: number;
  netSalary: number;
  status: 'Pending' | 'Paid';
  paidDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaveRequest {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  staffName: string;
  leaveType: 'Casual' | 'Medical' | 'Earned' | 'Maternity';
  fromDate: string;
  toDate: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  details: string;
  createdAt?: unknown;
}

export interface SectionTeacher {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  className: string;
  section: string;
  teacherId: string;
  teacherCode?: string;
  teacherNameBn: string;
  teacherNameEn: string;
  roomNo?: string;
  academicYear?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VisitorLog {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  passCode: string;
  visitorName: string;
  phone: string;
  purpose: string;
  personToMeet: string;
  idNumber?: string;
  organization?: string;
  studentRef?: string;
  photoUrl?: string;
  badgeNumber?: string;
  entryDate: string;
  checkInTime: string;
  checkOutTime?: string;
  status: 'Inside' | 'Checked Out';
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GatePass {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  passCode: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  className: string;
  section: string;
  guardianName: string;
  guardianPhone: string;
  relation: string;
  reason: string;
  issueDate: string;
  exitTime: string;
  expectedReturnTime?: string;
  actualReturnTime?: string;
  authorizedBy: string;
  status: 'Approved' | 'Exited' | 'Returned' | 'Cancelled';
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IssuedCertificate {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  certificateNo: string;
  serialNo: string;
  certificateType: 'Testimonial' | 'Transfer Certificate' | 'Studentship' | 'Character Certificate';
  studentId: string;
  studentCode: string;
  studentNameBn: string;
  studentNameEn: string;
  guardianName: string;
  className: string;
  section?: string;
  roll: number;
  group?: string;
  session: string;
  gpa?: string;
  conduct?: string;
  reason?: string;
  duesCleared?: boolean;
  issueDate: string;
  languageMode: 'bn' | 'en';
  issuedBy: string;
  status: 'Valid' | 'Revoked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdmissionApplication {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  applicationNo: string;
  academicYear: string;
  applicantNameBn: string;
  applicantNameEn: string;
  targetClass: string;
  group: 'General' | 'Science' | 'Humanities' | 'Business Studies';
  gender: 'Male' | 'Female' | 'Other';
  dob?: string;
  bloodGroup?: string;
  birthRegNo?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation?: string;
  address?: string;
  previousSchool?: string;
  previousGpa?: string;
  photoUrl?: string;
  applicationFee: number;
  paymentMethod: 'Cash' | 'bKash' | 'Nagad' | 'Bank' | 'Unpaid';
  paymentTrxId?: string;
  paymentStatus: 'Unpaid' | 'Pending Verification' | 'Verified';
  examScore?: number;
  examFullMarks?: number;
  meritRank?: number;
  status: 'Submitted' | 'Under Review' | 'Admit Issued' | 'Selected' | 'Waiting' | 'Enrolled' | 'Rejected';
  assignedSection?: string;
  assignedRoll?: number;
  enrolledStudentId?: string;
  appliedDate: string;
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubstituteAssignment {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  date: string;
  day: string;
  period: string;
  className: string;
  section?: string;
  subjectName: string;
  roomNo?: string;
  absentTeacherId?: string;
  absentTeacherName: string;
  substituteTeacherId?: string;
  substituteTeacherName: string;
  reason: 'Sick Leave' | 'Casual Leave' | 'Training' | 'Exam Duty' | 'Other';
  status: 'Assigned' | 'Completed' | 'Cancelled';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentDiaryEntry {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  date: string;
  entryType: 'Homework' | 'Classwork' | 'Behavior' | 'Achievement' | 'Parent Note';
  className: string;
  section?: string;
  studentId?: string;
  studentName?: string;
  subjectName?: string;
  title: string;
  description: string;
  teacherName: string;
  behaviorCategory?:
    | 'General'
    | 'Discipline'
    | 'Punctuality'
    | 'Leadership'
    | 'Uniform'
    | 'Academic Effort'
    | 'Attendance';
  meritPoints: number;
  guardianAcknowledged: boolean;
  acknowledgedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuizAttempt {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  quizId: string;
  quizTitle: string;
  className: string;
  subjectName: string;
  studentId?: string;
  studentName: string;
  studentCode?: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  timeSpentSeconds: number;
  submittedDate: string;
  answersSummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AcademicEventCategory =
  | 'Holiday'
  | 'Exam'
  | 'Academic'
  | 'Cultural'
  | 'Sports'
  | 'Meeting'
  | 'National'
  | 'Custom';

export type AcademicEventColor =
  | 'orange'
  | 'emerald'
  | 'blue'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'teal'
  | 'slate';

export type AcademicEventVisualPreset =
  | 'auto'
  | 'sports'
  | 'cultural'
  | 'science'
  | 'academic'
  | 'campus'
  | 'none';

export interface AcademicEvent {
  id: string;
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  titleBn: string;
  titleEn: string;
  description?: string;
  startDate: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  category: AcademicEventCategory;
  customCategoryLabel?: string;
  colorTheme: AcademicEventColor;
  visualPreset?: AcademicEventVisualPreset;
  bannerImageUrl?: string;
  location?: string;
  audience: string;
  isHoliday: boolean;
  showOnTv: boolean;
  tvSpotlight?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicPortalEvent {
  id: string;
  titleBn: string;
  titleEn: string;
  description?: string;
  startDate: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  category: AcademicEventCategory;
  customCategoryLabel?: string;
  colorTheme: AcademicEventColor;
  visualPreset?: AcademicEventVisualPreset;
  bannerImageUrl?: string;
  location?: string;
  audience: string;
  isHoliday: boolean;
  tvSpotlight?: boolean;
}

export interface PublicPortalNotice {
  id: string;
  title: string;
  content: string;
  category: Notice['category'];
  date: string;
  authorName: string;
}

export interface PublicPortalStats {
  totalStudents: number;
  totalTeachers: number;
  passRatePercent: number;
  activeClasses: number;
}

export interface PublicCampusDirectoryItem {
  schoolId: string;
  nameBn: string;
  nameEn: string;
  campusCode?: string;
  campusCity?: string;
  isMainCampus?: boolean;
}

export interface PublicPortalSnapshot {
  schoolId: string;
  ownerUid: string;
  linkedUserUids: string[];
  nameBn: string;
  nameEn: string;
  eiin: string;
  boardName?: string;
  establishedYear?: string;
  address?: string;
  phone?: string;
  email?: string;
  academicYear: string;
  principalNameBn?: string;
  principalNameEn?: string;
  principalMessageBn?: string;
  principalMessageEn?: string;
  admissionOpen: boolean;
  admissionDeadline?: string;
  admissionFeeDefault?: number;
  admissionClasses?: string[];
  stats?: PublicPortalStats;
  publicNotices?: PublicPortalNotice[];
  publicEvents?: PublicPortalEvent[];
  sampleVerificationCodes?: string[];
  campusDirectory?: PublicCampusDirectoryItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicVerificationDoc {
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
  schoolNameBn: string;
  schoolNameEn: string;
  eiin: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolDataState {
  school: School | null;
  members: SchoolMember[];
  roleInvites: RoleInvite[];
  students: Student[];
  staff: StaffMember[];
  academics: AcademicSubject[];
  routines: RoutineSlot[];
  academicEvents: AcademicEvent[];
  sectionTeachers: SectionTeacher[];
  substitutions: SubstituteAssignment[];
  studentDiary: StudentDiaryEntry[];
  attendance: AttendanceRecord[];
  biometricDevices: BiometricDevice[];
  visitors: VisitorLog[];
  gatePasses: GatePass[];
  certificates: IssuedCertificate[];
  admissions: AdmissionApplication[];
  exams: Examination[];
  marks: MarkRecord[];
  fees: FeeInvoice[];
  expenses: ExpenseRecord[];
  notices: Notice[];
  messages: Message[];
  lmsResources: LmsResource[];
  quizAttempts: QuizAttempt[];
  libraryBooks: LibraryBook[];
  bookTransactions: BookTransaction[];
  transport: TransportRoute[];
  inventory: InventoryItem[];
  payroll: PayrollRecord[];
  leaves: LeaveRequest[];
  auditLogs: AuditLog[];
  loading: boolean;
  fromCache: boolean;
  hasPendingWrites: boolean;
}
