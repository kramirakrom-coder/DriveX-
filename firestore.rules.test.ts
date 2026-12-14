/**
 * Firestore Security Rules Verification Specification (Dirty Dozen Vectors)
 * Documents the 12 adversarial payloads blocked by firestore.rules.
 */
export const DIRTY_DOZEN_TEST_VECTORS = [
  { name: 'Identity Spoofing on Profile', path: '/users/userB', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow Field Injection on Profile', path: '/users/userA', op: 'create', payloadExtra: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-User PII Read', path: '/users/userB', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-User Favorite Write', path: '/users/userB/favorites/fav1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning', path: '/users/userA/favorites/bad$id', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Out-of-Range Coordinates', path: '/users/userA/favorites/fav2', op: 'create', payload: { lat: 120, lng: 250 }, expected: 'PERMISSION_DENIED' },
  { name: 'Timestamp Forgery', path: '/roadIncidents/inc1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Unverified Email Incident Report', path: '/roadIncidents/inc1', op: 'create', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: 'Reporter Impersonation', path: '/roadIncidents/inc1', op: 'create', payload: { reporterUid: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: 'Confirmation Jump Attack', path: '/roadIncidents/inc1', op: 'update', payload: { confirmations: 999 }, expected: 'PERMISSION_DENIED' },
  { name: 'Unauthorized Incident Resolution', path: '/roadIncidents/inc1', op: 'update', actor: 'userB', payload: { status: 'resolved' }, expected: 'PERMISSION_DENIED' },
  { name: 'Terminal State Mutation', path: '/roadIncidents/inc_resolved', op: 'update', payload: { status: 'active' }, expected: 'PERMISSION_DENIED' },
] as const;
