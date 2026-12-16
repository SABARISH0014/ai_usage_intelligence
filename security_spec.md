# Security Specification & Payload-First TDD

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to the verified owner (`sabarish.0014@gmail.com`) matching `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. No plaintext API keys, OAuth tokens, or client secrets may be stored in any Firestore collection (`apiAccounts` contains only `maskedKey` and opaque `credentialId`).
3. All `createdAt` fields are immutable after creation (`incoming().createdAt == existing().createdAt`) and must equal `request.time` on creation.
4. All `updatedAt` fields must equal `request.time` on creation and every update.
5. All `ownerId` fields are immutable after creation (`incoming().ownerId == existing().ownerId`) and must equal `request.auth.uid`.
6. All document IDs (`userId`, `subscriptionId`, `accountId`, etc.) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
7. No shadow/ghost fields are accepted on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
8. Unverified emails or non-owner Google accounts are denied all read/write access.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated read**: `GET /users/ownerUid/subscriptions` with `auth == null` -> `PERMISSION_DENIED`.
2. **Non-owner read**: `GET /users/ownerUid/apiAccounts` signed in as `attacker@example.com` -> `PERMISSION_DENIED`.
3. **Unverified email spoof**: `GET /users/ownerUid/settings/default` with `email == 'sabarish.0014@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
4. **UID mismatch create**: `CREATE /users/ownerUid/subscriptions/sub1` with `ownerId: 'otherUid'` -> `PERMISSION_DENIED`.
5. **Shadow/ghost field injection**: `CREATE /users/ownerUid/subscriptions/sub1` with extra `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Secret leakage attempt**: `CREATE /users/ownerUid/apiAccounts/acc1` with extra `apiKey: 'sk-1234'` -> `PERMISSION_DENIED`.
7. **Timestamp forgery**: `CREATE /users/ownerUid/costRecords/c1` with client-supplied `createdAt: '2020-01-01'` instead of server timestamp -> `PERMISSION_DENIED`.
8. **Immutable field mutation**: `UPDATE /users/ownerUid/subscriptions/sub1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **ID poisoning**: `CREATE /users/ownerUid/subscriptions/../../admin` or > 128 chars ID -> `PERMISSION_DENIED`.
10. **String size overflow (Denial of Wallet)**: `CREATE /users/ownerUid/notifications/n1` with 100KB `message` -> `PERMISSION_DENIED`.
11. **Type poisoning on update**: `UPDATE /users/ownerUid/budgets/default` with `monthlyApiBudget: "unlimited"` -> `PERMISSION_DENIED`.
12. **Blanket collection group / wildcard access**: `LIST /users` by any user -> `PERMISSION_DENIED`.
