export type MapStyleMode = 'dark' | 'street' | 'satellite';

export type RoutePreference = 'fastest' | 'shortest';

export type FavoriteCategory = 'home' | 'work' | 'parking' | 'fuel' | 'favorite';

export type IncidentType = 'accident' | 'hazard' | 'roadwork' | 'traffic' | 'camera';

export type IncidentSeverity = 'low' | 'medium' | 'high';

export type UnitSystem = 'metric' | 'imperial';

export interface PlaceResult {
  id: string;
  name: string;
  displayName: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  type: string;
}

export interface RouteSegment {
  coordinates: [number, number][];
  congestion: 'free' | 'moderate' | 'heavy';
  speedKmh: number;
}

export interface RouteStep {
  instruction: string;
  maneuverType: string;
  maneuverModifier: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  location: [number, number];
}

export interface RouteOption {
  id: string;
  kind: RoutePreference;
  label: string;
  subtitle?: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][];
  segments: RouteSegment[];
  steps: RouteStep[];
  isSameAsFastest?: boolean;
}

export interface TrafficSignal {
  id: string;
  lat: number;
  lng: number;
  crossing?: string;
}

export interface RoadIncident {
  id: string;
  reporterUid: string;
  reporterName: string;
  type: IncidentType;
  severity: IncidentSeverity;
  title: string;
  description: string;
  lat: number;
  lng: number;
  confirmations: number;
  status: 'active' | 'resolved';
  createdAtMs: number;
  isLocalOnly?: boolean;
}

export interface FavoritePlace {
  id: string;
  userId: string;
  label: string;
  category: FavoriteCategory;
  address: string;
  lat: number;
  lng: number;
  createdAtMs: number;
}

export interface RouteHistoryItem {
  id: string;
  userId: string;
  fromName: string;
  fromLat: number;
  fromLng: number;
  toName: string;
  toLat: number;
  toLng: number;
  distanceMeters: number;
  durationSeconds: number;
  routeType: RoutePreference;
  createdAtMs: number;
}

export interface UserSettings {
  voiceEnabled: boolean;
  voiceLang: 'ru-RU' | 'en-US';
  unitSystem: UnitSystem;
}

export interface GeoPositionState {
  lat: number;
  lng: number;
  accuracy: number | null;
  speedMps: number | null;
  heading: number | null;
  timestamp: number;
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
}
