# Smart School 360 — Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Multi-Tenant Isolation**: Every institutional record lives under `/schools/{schoolId}/...` and carries an immutable `schoolId` matching the path parameter. A user belonging to School A can never read or mutate School B's documents.
2. **PII Protection**: `/users/{userId}` contains personal email and phone data and is strictly readable only by the document owner (`request.auth.uid == userId`) or the verified bootstrap Super Admin.
3. **No Self-Assigned Privileges**: Users registering their own `/users/{userId}` profile cannot assign themselves elevated staff/admin roles (`super_admin`, `principal`, `admin`, `accountant`, etc.) unless they are the verified bootstrap Super Admin.
4. **Master Gate Relational Sync**: Single-document writes to subcollections verify parent school existence via `exists(/databases/$(database)/documents/schools/$(schoolId))` and member authorization via `/schools/$(schoolId)/members/$(request.auth.uid)`.
5. **Immutable Audit Trail**: `/schools/{schoolId}/audit_logs/{logId}` is append-only; `update` and `delete` are permanently denied (`allow update, delete: if false;`).
6. **Temporal Integrity**: All `createdAt` fields must strictly equal `request.time` on create and remain immutable on update; `updatedAt` must strictly equal `request.time` on every write.
7. **Zero Client Query Delegation**: Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid` (or verified bootstrap admin) with zero `get()`/`exists()` calls.
8. **Terminal State Locking**: Once a `LeaveRequest` is `Approved` or `Rejected`, or a `FeeInvoice` is `Paid`, non-admin users cannot alter the terminal status.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: Non-admin user creating `/users/{uid}` with `role: "super_admin"`.
2. **Cross-Tenant Injection**: Writing a student to `/schools/school_a/students/st1` with `schoolId: "school_b"`.
3. **Shadow / Ghost Field Injection**: Updating a student record with an undeclared field `isScholarshipApproved: true`.
4. **Email Spoofing (Unverified Email)**: Request with `email: "biplobhawlader2025@gmail.com"` and `email_verified: false`.
5. **PII Blanket Read**: Authenticated non-owner attempting `get` on `/users/other_user_uid`.
6. **Unbounded List Scraping**: Authenticated user running `list` on `/schools/school_a/students` without matching `ownerUid` or `linkedUserUids`.
7. **ID Poisoning**: Creating a document at `/schools/school_a/students/$$$invalid..id` or a 200-char ID.
8. **Timestamp Forgery**: Creating a notice with client-forged `createdAt` instead of `request.time`.
9. **Immutable Field Tampering**: Updating a student record to change `ownerUid` or `createdAt`.
10. **Audit Log Tampering**: Attempting to update or delete a record in `/schools/school_a/audit_logs/log1`.
11. **Value Poisoning on Update**: Updating a fee invoice's `amount` to a negative number or string `"free"`.
12. **Array Exhaustion (Denial of Wallet)**: Writing `linkedUserUids` with 100 entries (exceeding `<= 50` cap) or non-string items.
