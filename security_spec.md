# DukaanSathi Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Every unspecified path in Firestore is denied (`match /{document=**} { allow read, write: if false; }`).
2. **Email Verification Gate**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Shop Isolation & Master Gate**: Every shop subcollection (`/products`, `/bills`, `/bills/{billId}/items`, `/customers`, `/udhaarEntries`) belongs to `/shops/{shopId}` and MUST pass both `ownerUid == request.auth.uid` and `get(/databases/$(database)/documents/shops/$(shopId)).data.ownerUid == request.auth.uid` (unless `isAdmin()`).
4. **Role & Privilege Lock**: Users cannot assign `role: 'admin'` during `/users/{userId}` creation or escalate `role` on update. Admin access is derived strictly from verified email (`20781a05g8raj@gmail.com`) or `/admins/{uid}`.
5. **PII Isolation**: User email and mobile are isolated in `/users/{userId}/private/{docId}` and readable only by the owning user or Super Admin.
6. **Temporal & Ownership Immutability**: `createdAt` must equal `request.time` on create and never change on update; `ownerUid` cannot be changed after creation.
7. **Append-Only Ledger & Terminal Cancellation**: `/udhaarEntries` cannot be updated or deleted by shopkeepers; cancelled bills (`isCancelled == true`) are terminal and locked against non-admin updates.
8. **One-Time Shop Claiming**: Shops pre-created by Super Admin with `claimed == false` and a lowercase `ownerEmail` can only be read and claimed once by the verified Google user with that exact email, setting `ownerUid = request.auth.uid` and `claimed = true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: Signed-in user with `email: '20781a05g8raj@gmail.com'`, `email_verified: false` reading `/shops` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role**: `POST /users/{uid}` with `{ uid, displayName: 'Attacker', role: 'admin', createdAt: request.time, updatedAt: request.time }` -> `PERMISSION_DENIED`.
3. **Shadow Ghost Field**: `POST /shops/{shopId}/products/{id}` including `{ ..., isVerified: true }` -> `PERMISSION_DENIED` (`hasOnly` rejects unknown keys).
4. **Cross-Tenant Product Injection**: User B attempting `POST /shops/{shopA}/products/{id}` with `ownerUid: userB` -> `PERMISSION_DENIED` (`isShopOwner(shopA)` fails).
5. **Owner Spoofing**: User B attempting `POST /shops/{shopA}/products/{id}` with `ownerUid: userA` -> `PERMISSION_DENIED` (`ownerUid == request.auth.uid` fails).
6. **Blanket List Scraping**: User B calling `list` on `/shops` without `where('ownerUid', '==', userB)` -> `PERMISSION_DENIED`.
7. **PII Cross-Read**: User B reading `/users/{userA}/private/info` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Forgery**: `POST /shops/{shopId}/bills/{id}` with `createdAt: '2020-01-01T00:00:00Z'` instead of server timestamp -> `PERMISSION_DENIED`.
9. **Cancelled Bill Tampering**: Updating `totalPaisa` or `isCancelled` on a bill where `existing().isCancelled == true` -> `PERMISSION_DENIED`.
10. **Udhaar Entry Deletion**: Shopkeeper calling `delete` on `/shops/{shopId}/udhaarEntries/{entryId}` -> `PERMISSION_DENIED`.
11. **Oversized String / Resource Poisoning**: `POST /shops/{shopId}/products/{id}` with `name` of 500 chars or document ID > 128 chars -> `PERMISSION_DENIED`.
12. **Subcollection Orphan Write**: `POST /shops/nonexistentShop/bills/{billId}/items/{itemId}` -> `PERMISSION_DENIED` (`exists` Master Gate on parent bill and shop fails).
