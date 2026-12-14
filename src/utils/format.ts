import type { IncidentType, UnitSystem } from '../types/navigation';

export function formatDistance(meters: number, units: UnitSystem = 'metric'): string {
  if (!Number.isFinite(meters) || meters < 0) return '0 м';
  if (units === 'imperial') {
    const feet = meters * 3.28084;
    if (feet < 1000) {
      return `${Math.round(feet / 10) * 10} фт`;
    }
    const miles = meters / 1609.344;
    return miles < 10 ? `${miles.toFixed(1)} миль` : `${Math.round(miles)} миль`;
  }
  if (meters < 950) {
    return `${Math.max(10, Math.round(meters / 10) * 10)} м`;
  }
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} км` : `${Math.round(km)} км`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '1 мин';
  const totalMins = Math.max(1, Math.round(seconds / 60));
  if (totalMins < 60) {
    return `${totalMins} мин`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`;
}

export function formatArrivalTime(durationSeconds: number): string {
  const arrival = new Date(Date.now() + Math.max(60, durationSeconds) * 1000);
  return arrival.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} дн назад`;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getIncidentMeta(type: IncidentType): {
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  textClass: string;
} {
  switch (type) {
    case 'accident':
      return {
        label: 'ДТП',
        shortLabel: 'ДТП',
        color: '#EF4444',
        bgClass: 'bg-red-500/15 border-red-500/30',
        textClass: 'text-red-400',
      };
    case 'hazard':
      return {
        label: 'Опасность на дороге',
        shortLabel: 'Опасность',
        color: '#F59E0B',
        bgClass: 'bg-amber-500/15 border-amber-500/30',
        textClass: 'text-amber-400',
      };
    case 'roadwork':
      return {
        label: 'Дорожные работы',
        shortLabel: 'Работы',
        color: '#F97316',
        bgClass: 'bg-orange-500/15 border-orange-500/30',
        textClass: 'text-orange-400',
      };
    case 'traffic':
      return {
        label: 'Затор / Пробка',
        shortLabel: 'Пробка',
        color: '#E11D48',
        bgClass: 'bg-rose-500/15 border-rose-500/30',
        textClass: 'text-rose-400',
      };
    case 'camera':
      return {
        label: 'Камера контроля',
        shortLabel: 'Камера',
        color: '#38BDF8',
        bgClass: 'bg-sky-500/15 border-sky-500/30',
        textClass: 'text-sky-400',
      };
  }
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}
