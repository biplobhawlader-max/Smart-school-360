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
  | 'students'
  | 'staff'
  | 'attendance'
  | 'academics'
  | 'exams'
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
  ownerUid: string;
  linkedUserUids: string[];
  gradingScale?: GradeRule[];
  examResultConfig?: ExamResultConfig;
  integrations?: SchoolIntegrations;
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
  role: UserRole;
  status: 'active' | 'inactive';
  linkedStudentIds?: string[];
  inviteId?: string;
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
  joiningDate?: string;
  assignedClasses?: string[];
  performanceScore?: number;
  status: 'Active' | 'On Leave' | 'Resigned';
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
  method: 'Manual' | 'QR' | 'RFID';
  remarks?: string;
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
  amount: number;
  paidAmount: number;
  dueDate: string;
  paidDate?: string;
  paymentMethod?: 'Cash' | 'Bank' | 'bKash (Pending Gateway)' | 'Nagad (Pending Gateway)' | 'SSLCommerz (Pending Gateway)' | 'Unpaid';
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

export interface SchoolDataState {
  school: School | null;
  members: SchoolMember[];
  roleInvites: RoleInvite[];
  students: Student[];
  staff: StaffMember[];
  academics: AcademicSubject[];
  routines: RoutineSlot[];
  sectionTeachers: SectionTeacher[];
  attendance: AttendanceRecord[];
  exams: Examination[];
  marks: MarkRecord[];
  fees: FeeInvoice[];
  expenses: ExpenseRecord[];
  notices: Notice[];
  messages: Message[];
  lmsResources: LmsResource[];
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
