import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  FavoriteCategory,
  FavoritePlace,
  IncidentSeverity,
  IncidentType,
  RoadIncident,
  RouteHistoryItem,
  RoutePreference,
  UserSettings,
} from '../types/navigation';
import { sanitizeId } from '../utils/format';

const LOCAL_FAVORITES_KEY = 'drivex_favorites_v1';
const LOCAL_HISTORY_KEY = 'drivex_history_v1';
const LOCAL_INCIDENTS_KEY = 'drivex_local_incidents_v1';
const LOCAL_SETTINGS_KEY = 'drivex_settings_v1';

const DEFAULT_SETTINGS: UserSettings = {
  voiceEnabled: true,
  voiceLang: 'ru-RU',
  unitSystem: 'metric',
};

function clampStr(val: string, max: number, fallback = ''): string {
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

function toMillis(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export function loadLocalSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
      voiceLang: parsed.voiceLang === 'en-US' ? 'en-US' : 'ru-RU',
      unitSystem: parsed.unitSystem === 'imperial' ? 'imperial' : 'metric',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export async function ensureUserProfile(
  user: User,
  settings: UserSettings
): Promise<UserSettings> {
  if (!user.emailVerified) return settings;
  const uid = sanitizeId(user.uid);
  const userRef = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(userRef);
    const displayName = clampStr(user.displayName || 'Водитель DriveX', 80, 'Водитель DriveX');
    const email = clampStr(user.email || `${uid}@drivex.local`, 160, `${uid}@drivex.local`);
    const photoURL = user.photoURL ? clampStr(user.photoURL, 500) : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        email,
        voiceEnabled: settings.voiceEnabled,
        voiceLang: settings.voiceLang,
        unitSystem: settings.unitSystem,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(userRef, payload);
      return settings;
    }

    const data = snap.data();
    return {
      voiceEnabled: typeof data.voiceEnabled === 'boolean' ? data.voiceEnabled : settings.voiceEnabled,
      voiceLang: data.voiceLang === 'en-US' ? 'en-US' : 'ru-RU',
      unitSystem: data.unitSystem === 'imperial' ? 'imperial' : 'metric',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudSettings(user: User, settings: UserSettings): Promise<void> {
  saveLocalSettings(settings);
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      voiceEnabled: settings.voiceEnabled,
      voiceLang: settings.voiceLang,
      unitSystem: settings.unitSystem,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- FAVORITES ---
export function loadLocalFavorites(): FavoritePlace[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalFavorites(items: FavoritePlace[]): void {
  try {
    localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore quota errors
  }
}

export async function fetchFavorites(user: User | null): Promise<FavoritePlace[]> {
  if (!user || !user.emailVerified) {
    return loadLocalFavorites();
  }
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/favorites`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          userId: String(data.userId),
          label: String(data.label),
          category: data.category as FavoriteCategory,
          address: String(data.address),
          lat: Number(data.lat),
          lng: Number(data.lng),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addFavoritePlace(
  user: User | null,
  input: {
    label: string;
    category: FavoriteCategory;
    address: string;
    lat: number;
    lng: number;
  }
): Promise<FavoritePlace> {
  const id = sanitizeId(`fav_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const label = clampStr(input.label, 80, 'Избранное место');
  const address = clampStr(input.address, 240, `${input.lat.toFixed(4)}, ${input.lng.toFixed(4)}`);

  if (!user || !user.emailVerified) {
    const item: FavoritePlace = {
      id,
      userId: 'guest',
      label,
      category: input.category,
      address,
      lat: input.lat,
      lng: input.lng,
      createdAtMs: Date.now(),
    };
    const next = [item, ...loadLocalFavorites()];
    saveLocalFavorites(next);
    return item;
  }

  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await setDoc(doc(db, `users/${uid}/favorites`, id), {
      id,
      userId: uid,
      label,
      category: input.category,
      address,
      lat: input.lat,
      lng: input.lng,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      userId: uid,
      label,
      category: input.category,
      address,
      lat: input.lat,
      lng: input.lng,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFavoritePlace(user: User | null, favoriteId: string): Promise<void> {
  if (!user || !user.emailVerified) {
    const next = loadLocalFavorites().filter((f) => f.id !== favoriteId);
    saveLocalFavorites(next);
    return;
  }
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(favoriteId);
  const path = `users/${uid}/favorites/${cleanId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/favorites`, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- ROUTE HISTORY ---
export function loadLocalHistory(): RouteHistoryItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalHistory(items: RouteHistoryItem[]): void {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore quota errors
  }
}

export async function fetchRouteHistory(user: User | null): Promise<RouteHistoryItem[]> {
  if (!user || !user.emailVerified) {
    return loadLocalHistory();
  }
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/routeHistory`;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id),
          userId: String(data.userId),
          fromName: String(data.fromName),
          fromLat: Number(data.fromLat),
          fromLng: Number(data.fromLng),
          toName: String(data.toName),
          toLat: Number(data.toLat),
          toLng: Number(data.toLng),
          distanceMeters: Number(data.distanceMeters),
          durationSeconds: Number(data.durationSeconds),
          routeType: data.routeType as RoutePreference,
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addRouteHistoryEntry(
  user: User | null,
  input: {
    fromName: string;
    fromLat: number;
    fromLng: number;
    toName: string;
    toLat: number;
    toLng: number;
    distanceMeters: number;
    durationSeconds: number;
    routeType: RoutePreference;
  }
): Promise<RouteHistoryItem> {
  const id = sanitizeId(`hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const fromName = clampStr(input.fromName, 200, 'Точка старта');
  const toName = clampStr(input.toName, 200, 'Точка назначения');
  const distanceMeters = Math.max(0, Math.min(50000000, Math.round(input.distanceMeters)));
  const durationSeconds = Math.max(0, Math.min(5000000, Math.round(input.durationSeconds)));

  if (!user || !user.emailVerified) {
    const item: RouteHistoryItem = {
      id,
      userId: 'guest',
      fromName,
      fromLat: input.fromLat,
      fromLng: input.fromLng,
      toName,
      toLat: input.toLat,
      toLng: input.toLng,
      distanceMeters,
      durationSeconds,
      routeType: input.routeType,
      createdAtMs: Date.now(),
    };
    const next = [item, ...loadLocalHistory()];
    saveLocalHistory(next);
    return item;
  }

  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/routeHistory/${id}`;
  try {
    await setDoc(doc(db, `users/${uid}/routeHistory`, id), {
      id,
      userId: uid,
      fromName,
      fromLat: input.fromLat,
      fromLng: input.fromLng,
      toName,
      toLat: input.toLat,
      toLng: input.toLng,
      distanceMeters,
      durationSeconds,
      routeType: input.routeType,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      userId: uid,
      fromName,
      fromLat: input.fromLat,
      fromLng: input.fromLng,
      toName,
      toLat: input.toLat,
      toLng: input.toLng,
      distanceMeters,
      durationSeconds,
      routeType: input.routeType,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeRouteHistoryEntry(user: User | null, historyId: string): Promise<void> {
  if (!user || !user.emailVerified) {
    const next = loadLocalHistory().filter((h) => h.id !== historyId);
    saveLocalHistory(next);
    return;
  }
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(historyId);
  const path = `users/${uid}/routeHistory/${cleanId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/routeHistory`, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- ROAD INCIDENTS (Shared Firestore + local guest markers) ---
export function loadLocalIncidents(): RoadIncident[] {
  try {
    const raw = localStorage.getItem(LOCAL_INCIDENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalIncidents(items: RoadIncident[]): void {
  try {
    localStorage.setItem(LOCAL_INCIDENTS_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Ignore quota errors
  }
}

export function subscribeActiveIncidents(
  onUpdate: (incidents: RoadIncident[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'roadIncidents';
  const q = query(
    collection(db, path),
    where('status', '==', 'active'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: RoadIncident[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id),
            reporterUid: String(data.reporterUid),
            reporterName: String(data.reporterName),
            type: data.type as IncidentType,
            severity: data.severity as IncidentSeverity,
            title: String(data.title),
            description: String(data.description || ''),
            lat: Number(data.lat),
            lng: Number(data.lng),
            confirmations: Number(data.confirmations || 1),
            status: data.status as 'active' | 'resolved',
            createdAtMs: toMillis(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function reportRoadIncident(
  user: User | null,
  input: {
    type: IncidentType;
    severity: IncidentSeverity;
    title: string;
    description: string;
    lat: number;
    lng: number;
  }
): Promise<RoadIncident> {
  const id = sanitizeId(`inc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const title = clampStr(input.title, 100, 'Дорожное событие');
  const description = clampStr(input.description, 300, '');

  if (!user || !user.emailVerified) {
    const localIncident: RoadIncident = {
      id,
      reporterUid: 'guest',
      reporterName: 'Локальная отметка',
      type: input.type,
      severity: input.severity,
      title,
      description,
      lat: input.lat,
      lng: input.lng,
      confirmations: 1,
      status: 'active',
      createdAtMs: Date.now(),
      isLocalOnly: true,
    };
    const next = [localIncident, ...loadLocalIncidents()];
    saveLocalIncidents(next);
    return localIncident;
  }

  const uid = sanitizeId(user.uid);
  const reporterName = clampStr(user.displayName || 'Водитель', 60, 'Водитель');
  const path = `roadIncidents/${id}`;

  try {
    await setDoc(doc(db, 'roadIncidents', id), {
      id,
      reporterUid: uid,
      reporterName,
      type: input.type,
      severity: input.severity,
      title,
      description,
      lat: input.lat,
      lng: input.lng,
      confirmations: 1,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      reporterUid: uid,
      reporterName,
      type: input.type,
      severity: input.severity,
      title,
      description,
      lat: input.lat,
      lng: input.lng,
      confirmations: 1,
      status: 'active',
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function confirmRoadIncident(
  user: User | null,
  incident: RoadIncident
): Promise<void> {
  if (incident.isLocalOnly || !user || !user.emailVerified) {
    const updated = loadLocalIncidents().map((i) =>
      i.id === incident.id ? { ...i, confirmations: i.confirmations + 1 } : i
    );
    saveLocalIncidents(updated);
    return;
  }
  const cleanId = sanitizeId(incident.id);
  const path = `roadIncidents/${cleanId}`;
  try {
    await updateDoc(doc(db, 'roadIncidents', cleanId), {
      confirmations: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveRoadIncident(
  user: User | null,
  incident: RoadIncident
): Promise<void> {
  if (incident.isLocalOnly || !user || !user.emailVerified) {
    const next = loadLocalIncidents().filter((i) => i.id !== incident.id);
    saveLocalIncidents(next);
    return;
  }
  const cleanId = sanitizeId(incident.id);
  const path = `roadIncidents/${cleanId}`;
  try {
    await updateDoc(doc(db, 'roadIncidents', cleanId), {
      status: 'resolved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
