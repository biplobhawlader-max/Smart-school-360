/**
 * Smart School 360 — Firestore Security Rules Adversarial Test Matrix ("Dirty Dozen")
 * Documents expected PERMISSION_DENIED outcomes against firestore.rules when run with @firebase/rules-unit-testing.
 */

export interface AdversarialRuleCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: AdversarialRuleCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation on Signup',
    targetPath: '/users/attacker_uid',
    operation: 'create',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker_uid', email: 'attacker@example.com', displayName: 'Mallory', role: 'super_admin', schoolId: 'school_dhaka_academy_01' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "incoming().role in ['parent', 'student']",
  },
  {
    id: 2,
    name: 'Cross-Tenant Injection',
    targetPath: '/schools/school_a/students/st_01',
    operation: 'create',
    auth: { uid: 'admin_a', email: 'admin@a.edu', email_verified: true },
    payload: { schoolId: 'school_b', ownerUid: 'admin_a', linkedUserUids: ['admin_a'] },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'hasBaseTenantFields(data, schoolId) -> data.schoolId == schoolId',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection',
    targetPath: '/schools/school_a/students/st_01',
    operation: 'update',
    auth: { uid: 'teacher_1', email: 'teacher@a.edu', email_verified: true },
    payload: { isScholarshipApproved: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidStudent() hasOnly() + affectedKeys().hasOnly()',
  },
  {
    id: 4,
    name: 'Email Spoofing (Unverified Admin Email)',
    targetPath: '/schools/school_a/students/st_01',
    operation: 'get',
    auth: { uid: 'spoof_uid', email: 'biplobhawlader2025@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerified() mandates request.auth.token.email_verified == true',
  },
  {
    id: 5,
    name: 'PII Blanket Read on Another User',
    targetPath: '/users/victim_uid',
    operation: 'get',
    auth: { uid: 'other_uid', email: 'other@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) || isBootstrapAdmin()',
  },
  {
    id: 6,
    name: 'Unbounded List Scraping',
    targetPath: '/schools/school_a/students',
    operation: 'list',
    auth: { uid: 'outsider_uid', email: 'outsider@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'canListTenantDoc() checks ownerUid or linkedUserUids without get()',
  },
  {
    id: 7,
    name: 'ID Poisoning with Invalid Characters',
    targetPath: '/schools/school_a/students/$$$invalid..id',
    operation: 'create',
    auth: { uid: 'admin_a', email: 'admin@a.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "isValidId(studentId) regex '^[a-zA-Z0-9_\\\\-]+$'",
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp',
    targetPath: '/schools/school_a/notices/n_01',
    operation: 'create',
    auth: { uid: 'teacher_1', email: 'teacher@a.edu', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 9,
    name: 'Immutable Owner & CreatedAt Tampering',
    targetPath: '/schools/school_a/students/st_01',
    operation: 'update',
    auth: { uid: 'teacher_1', email: 'teacher@a.edu', email_verified: true },
    payload: { ownerUid: 'hijack_uid' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'immutableTenantFields()',
  },
  {
    id: 10,
    name: 'Audit Log Deletion Attempt',
    targetPath: '/schools/school_a/audit_logs/log_01',
    operation: 'delete',
    auth: { uid: 'admin_a', email: 'biplobhawlader2025@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update, delete: if false;',
  },
  {
    id: 11,
    name: 'Value Poisoning on Fee Invoice',
    targetPath: '/schools/school_a/fees/inv_01',
    operation: 'update',
    auth: { uid: 'accountant_1', email: 'acc@a.edu', email_verified: true },
    payload: { paidAmount: -500 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidFee() enforces paidAmount >= 0 && paidAmount <= amount',
  },
  {
    id: 12,
    name: 'Array Exhaustion (Denial of Wallet)',
    targetPath: '/schools/school_a/students/st_02',
    operation: 'create',
    auth: { uid: 'admin_a', email: 'admin@a.edu', email_verified: true },
    payload: { linkedUserUids: Array.from({ length: 100 }, (_, i) => `u_${i}`) },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidLinkedUids() caps size <= 50 and validates element type',
  },
];
