import type { PlaceResult, RouteOption, TrafficSignal } from '../types/navigation';

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Отсутствует подключение к интернету. Проверьте сеть.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Ошибка сервера (${res.status})`);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Превышено время ожидания ответа от сервера.');
    }
    throw err instanceof Error ? err : new Error('Сетевая ошибка при выполнении запроса.');
  } finally {
    clearTimeout(timer);
  }
}

export async function searchPlaces(
  query: string,
  near?: { lat: number; lng: number }
): Promise<{ results: PlaceResult[]; provider: string }> {
  const params = new URLSearchParams({ q: query });
  if (near) {
    params.set('lat', String(near.lat));
    params.set('lng', String(near.lng));
  }
  return fetchJsonWithTimeout<{ results: PlaceResult[]; provider: string }>(
    `/api/geocode?${params.toString()}`,
    10000
  );
}

export async function reverseGeocode(lat: number, lng: number): Promise<PlaceResult> {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  const data = await fetchJsonWithTimeout<{ place: PlaceResult }>(
    `/api/reverse?${params.toString()}`,
    9000
  );
  return data.place;
}

export async function calculateRoutes(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<{ routes: RouteOption[]; source: string }> {
  const params = new URLSearchParams({
    fromLat: String(from.lat),
    fromLng: String(from.lng),
    toLat: String(to.lat),
    toLng: String(to.lng),
  });
  return fetchJsonWithTimeout<{ routes: RouteOption[]; source: string }>(
    `/api/route?${params.toString()}`,
    14000
  );
}

export async function fetchTrafficSignals(bounds: {
  south: number;
  west: number;
  north: number;
  east: number;
}): Promise<{
  signals: TrafficSignal[];
  available: boolean;
  zoomRequired?: boolean;
  reason?: string;
  source: string;
}> {
  const params = new URLSearchParams({
    south: String(bounds.south),
    west: String(bounds.west),
    north: String(bounds.north),
    east: String(bounds.east),
  });
  const serverResult = await fetchJsonWithTimeout<{
    signals: TrafficSignal[];
    available: boolean;
    zoomRequired?: boolean;
    reason?: string;
    source: string;
  }>(`/api/traffic-signals?${params.toString()}`, 10000);

  if (serverResult.available || serverResult.zoomRequired) {
    return serverResult;
  }

  // Fallback: query Overpass directly from user's browser (CORS-enabled) if server IP is rate-limited
  try {
    const query = `[out:json][timeout:8];node["highway"="traffic_signals"](${bounds.south},${bounds.west},${bounds.north},${bounds.east});out body 120;`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    const resp = await fetch(
      `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json().catch(() => null)) as any;
      if (json && !json.error && Array.isArray(json.elements)) {
        const signals: TrafficSignal[] = json.elements
          .filter((el: any) => typeof el.lat === 'number' && typeof el.lon === 'number')
          .map((el: any) => ({
            id: `osm-sig-${el.id}`,
            lat: el.lat,
            lng: el.lon,
            crossing: el.tags?.crossing || undefined,
          }));
        return {
          signals,
          available: true,
          zoomRequired: false,
          source: 'OpenStreetMap Overpass',
        };
      }
    }
  } catch {
    // Return server unavailable message below
  }

  return serverResult;
}
