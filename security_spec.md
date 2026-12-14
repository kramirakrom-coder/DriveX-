# DriveX Firestore Security Specification

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, or updated by the verified user whose `request.auth.uid == userId`. Email/PII is strictly isolated to the owner.
2. `FavoritePlace` documents at `/users/{userId}/favorites/{favoriteId}` belong strictly to `{userId}` and require verified ownership (`request.auth.uid == userId`) for all reads and writes.
3. `RouteHistoryItem` documents at `/users/{userId}/routeHistory/{historyId}` belong strictly to `{userId}` and cannot be created with out-of-bounds coordinates or negative durations/distances.
4. `RoadIncident` documents at `/roadIncidents/{incidentId}` contain no PII (no email, phone, or home address). List queries are restricted to `resource.data.status == 'active'`. Creating or mutating incidents requires verified authentication (`request.auth.token.email_verified == true`), valid coordinates (`-90 <= lat <= 90`, `-180 <= lng <= 180`), and server-time enforcement (`request.time`).
5. Terminal state locking: once a `RoadIncident` reaches `status == 'resolved'`, no further updates are permitted.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Identity Spoofing on Profile**: User A attempts to create `/users/userB` with `uid: "userA"`.
2. **Shadow Field Injection on Profile**: User A writes `{ ...validProfile, isAdmin: true }` to `/users/userA`.
3. **Cross-User PII Read**: User A attempts `get(/users/userB)`.
4. **Cross-User Favorite Write**: User A attempts to create `/users/userB/favorites/fav1` with `userId: "userA"`.
5. **ID Poisoning**: User A attempts to write `/users/userA/favorites/bad$id/..` or a 300-character ID.
6. **Out-of-Range Coordinates**: User A creates a favorite with `lat: 120, lng: 250`.
7. **Timestamp Forgery**: User A creates a `RoadIncident` with `createdAt` set to a past client timestamp instead of `request.time`.
8. **Unverified Email Incident Report**: Signed-in user with `email_verified: false` tries to create `/roadIncidents/inc1`.
9. **Reporter Impersonation**: User A tries to create a `RoadIncident` with `reporterUid: "userB"`.
10. **Confirmation Jump Attack**: User B updates `/roadIncidents/inc1` setting `confirmations: 999` instead of `existing.confirmations + 1`.
11. **Unauthorized Incident Resolution**: User B tries to mark User A's incident `status: "resolved"`.
12. **Terminal State Mutation**: User A tries to update an already `'resolved'` incident back to `'active'`.
