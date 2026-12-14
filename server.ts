import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PlaceResult {
  id: string;
  name: string;
  displayName: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  type: string;
}

interface RouteSegment {
  coordinates: [number, number][];
  congestion: 'free' | 'moderate' | 'heavy';
  speedKmh: number;
}

interface RouteStepOut {
  instruction: string;
  maneuverType: string;
  maneuverModifier: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
  location: [number, number]; // [lat, lng]
}

interface RouteOptionOut {
  id: string;
  kind: 'fastest' | 'shortest';
  label: string;
  subtitle?: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][]; // [lat, lng]
  segments: RouteSegment[];
  steps: RouteStepOut[];
  isSameAsFastest?: boolean;
}

interface TrafficSignalOut {
  id: string;
  lat: number;
  lng: number;
  crossing?: string;
}

// Simple TTL cache to respect public OSM/OSRM rate limits
const cache = new Map<string, { expiresAt: number; value: unknown }>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached(key: string, value: unknown, ttlMs: number): void {
  if (cache.size > 300) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 9000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'DriveX-GPS-Navigator/1.0 (https://drivex.app)',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function buildRussianInstruction(
  type: string,
  modifier: string | undefined,
  streetName: string
): string {
  const street = streetName ? ` на ${streetName}` : '';
  const modMap: Record<string, string> = {
    'sharp right': 'резко поверните направо',
    right: 'поверните направо',
    'slight right': 'держитесь правее',
    straight: 'двигайтесь прямо',
    'slight left': 'держитесь левее',
    left: 'поверните налево',
    'sharp left': 'резко поверните налево',
    uturn: 'выполните разворот',
  };

  if (type === 'depart') {
    return streetName ? `Начните движение по ${streetName}` : 'Начните движение по маршруту';
  }
  if (type === 'arrive') {
    return 'Вы прибыли в пункт назначения';
  }
  if (type === 'roundabout' || type === 'rotary') {
    return `На круговом движении съезд${street}`;
  }
  if (type === 'exit roundabout' || type === 'exit rotary') {
    return `Съезжайте с кольца${street}`;
  }
  if (type === 'merge') {
    return `Перестройтесь на полосу${street}`;
  }
  if (type === 'fork') {
    const dir = modifier && modMap[modifier] ? modMap[modifier] : 'держитесь направления';
    return `На развилке ${dir}${street}`;
  }
  if (type === 'on ramp' || type === 'off ramp') {
    const dir = modifier && modMap[modifier] ? modMap[modifier] : 'съезд';
    return `Выполните ${dir}${street}`;
  }
  if (type === 'continue' || type === 'new name') {
    return streetName ? `Продолжайте движение по ${streetName}` : 'Продолжайте движение прямо';
  }
  if (modifier && modMap[modifier]) {
    const action = modMap[modifier];
    return `${action.charAt(0).toUpperCase() + action.slice(1)}${street}`;
  }
  return streetName ? `Двигайтесь по ${streetName}` : 'Продолжайте движение по маршруту';
}

function mapOsrmRoute(
  route: any,
  kind: 'fastest' | 'shortest',
  label: string,
  subtitle?: string,
  isSameAsFastest = false
): RouteOptionOut {
  const rawCoords: [number, number][] = Array.isArray(route?.geometry?.coordinates)
    ? route.geometry.coordinates.map((pt: [number, number]) => [pt[1], pt[0]])
    : [];

  // Build speed-based segments from OSRM annotations if available
  const segments: RouteSegment[] = [];
  const legSpeeds: number[] = [];
  if (Array.isArray(route?.legs)) {
    for (const leg of route.legs) {
      if (Array.isArray(leg?.annotation?.speed)) {
        for (const s of leg.annotation.speed) {
          legSpeeds.push(typeof s === 'number' ? s : 12);
        }
      }
    }
  }

  if (rawCoords.length >= 2 && legSpeeds.length > 0) {
    let currentCongestion: 'free' | 'moderate' | 'heavy' | null = null;
    let currentCoords: [number, number][] = [];
    let speedSum = 0;
    let speedCount = 0;

    const maxIdx = Math.min(rawCoords.length - 1, legSpeeds.length);
    for (let i = 0; i < maxIdx; i++) {
      const speedKmh = Math.round(legSpeeds[i] * 3.6);
      const congestion: 'free' | 'moderate' | 'heavy' =
        speedKmh < 20 ? 'heavy' : speedKmh < 40 ? 'moderate' : 'free';

      if (currentCongestion === null) {
        currentCongestion = congestion;
        currentCoords = [rawCoords[i], rawCoords[i + 1]];
        speedSum = speedKmh;
        speedCount = 1;
      } else if (congestion === currentCongestion) {
        currentCoords.push(rawCoords[i + 1]);
        speedSum += speedKmh;
        speedCount += 1;
      } else {
        segments.push({
          coordinates: currentCoords,
          congestion: currentCongestion,
          speedKmh: Math.round(speedSum / Math.max(1, speedCount)),
        });
        currentCongestion = congestion;
        currentCoords = [rawCoords[i], rawCoords[i + 1]];
        speedSum = speedKmh;
        speedCount = 1;
      }
    }

    if (currentCongestion !== null && currentCoords.length >= 2) {
      segments.push({
        coordinates: currentCoords,
        congestion: currentCongestion,
        speedKmh: Math.round(speedSum / Math.max(1, speedCount)),
      });
    }
  } else if (rawCoords.length >= 2) {
    segments.push({
      coordinates: rawCoords,
      congestion: 'free',
      speedKmh: 50,
    });
  }

  const steps: RouteStepOut[] = [];
  if (Array.isArray(route?.legs)) {
    for (const leg of route.legs) {
      if (Array.isArray(leg?.steps)) {
        for (const step of leg.steps) {
          const maneuverType = String(step?.maneuver?.type || 'continue');
          const maneuverModifier = String(step?.maneuver?.modifier || '');
          const streetName = String(step?.name || '').trim();
          const loc = Array.isArray(step?.maneuver?.location)
            ? ([step.maneuver.location[1], step.maneuver.location[0]] as [number, number])
            : rawCoords[0] || [0, 0];

          steps.push({
            instruction: buildRussianInstruction(maneuverType, maneuverModifier, streetName),
            maneuverType,
            maneuverModifier,
            streetName,
            distanceMeters: Math.round(Number(step?.distance || 0)),
            durationSeconds: Math.round(Number(step?.duration || 0)),
            location: loc,
          });
        }
      }
    }
  }

  return {
    id: `${kind}-${Math.round(Number(route?.distance || 0))}-${Math.round(Number(route?.duration || 0))}`,
    kind,
    label,
    subtitle,
    distanceMeters: Math.round(Number(route?.distance || 0)),
    durationSeconds: Math.round(Number(route?.duration || 0)),
    coordinates: rawCoords,
    segments,
    steps,
    isSameAsFastest,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'DriveX API' });
  });

  // 1. Geocoding (Nominatim primary, Photon fallback)
  app.get('/api/geocode', async (req, res) => {
    const queryText = String(req.query.q || '').trim();
    if (queryText.length < 2) {
      res.json({ results: [], provider: 'none' });
      return;
    }
    if (queryText.length > 160) {
      res.status(400).json({ error: 'Слишком длинный поисковый запрос.' });
      return;
    }

    const latParam = req.query.lat ? Number(req.query.lat) : null;
    const lngParam = req.query.lng ? Number(req.query.lng) : null;
    const cacheKey = `geo:${queryText.toLowerCase()}:${latParam?.toFixed(2) ?? ''}:${lngParam?.toFixed(2) ?? ''}`;
    const cached = getCached<{ results: PlaceResult[]; provider: string }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    // Try Nominatim first
    try {
      const params = new URLSearchParams({
        q: queryText,
        format: 'jsonv2',
        addressdetails: '1',
        limit: '7',
        'accept-language': 'ru,en',
      });
      if (latParam !== null && lngParam !== null && isValidCoord(latParam, lngParam)) {
        params.set(
          'viewbox',
          `${lngParam - 1.5},${latParam + 1.5},${lngParam + 1.5},${latParam - 1.5}`
        );
      }

      const nomRes = await fetchWithTimeout(
        `https://nominatim.openstreetmap.org/search?${params.toString()}`
      );
      if (nomRes.ok) {
        const nomData = (await nomRes.json()) as any[];
        if (Array.isArray(nomData) && nomData.length > 0) {
          const results: PlaceResult[] = nomData.map((item) => {
            const addr = item.address || {};
            const city =
              addr.city || addr.town || addr.village || addr.municipality || addr.state || '';
            const country = addr.country || '';
            const primaryName =
              item.name ||
              addr.road ||
              city ||
              String(item.display_name || '').split(',')[0] ||
              queryText;
            return {
              id: `nom-${item.place_id}`,
              name: String(primaryName),
              displayName: String(item.display_name || primaryName),
              city: String(city),
              country: String(country),
              lat: Number(item.lat),
              lng: Number(item.lon),
              type: String(item.type || item.class || 'place'),
            };
          });
          const payload = { results, provider: 'nominatim' };
          setCached(cacheKey, payload, 5 * 60 * 1000);
          res.json(payload);
          return;
        }
      }
    } catch {
      // Fallback to Photon below
    }

    // Fallback: Photon (OpenStreetMap based)
    try {
      const pParams = new URLSearchParams({
        q: queryText,
        limit: '7',
      });
      if (latParam !== null && lngParam !== null && isValidCoord(latParam, lngParam)) {
        pParams.set('lat', String(latParam));
        pParams.set('lon', String(lngParam));
      }
      const phoRes = await fetchWithTimeout(
        `https://photon.komoot.io/api/?${pParams.toString()}`
      );
      if (phoRes.ok) {
        const phoData = (await phoRes.json()) as any;
        const features = Array.isArray(phoData?.features) ? phoData.features : [];
        const results: PlaceResult[] = features.map((f: any, idx: number) => {
          const props = f.properties || {};
          const coords = f.geometry?.coordinates || [0, 0];
          const parts = [
            props.name,
            props.street ? `${props.street}${props.housenumber ? ` ${props.housenumber}` : ''}` : '',
            props.city || props.town || props.county,
            props.country,
          ].filter(Boolean);
          const uniqueParts = Array.from(new Set(parts));
          return {
            id: `pho-${props.osm_id || idx}-${coords[0]}-${coords[1]}`,
            name: String(props.name || props.street || props.city || queryText),
            displayName: uniqueParts.join(', ') || queryText,
            city: String(props.city || props.town || ''),
            country: String(props.country || ''),
            lat: Number(coords[1]),
            lng: Number(coords[0]),
            type: String(props.osm_value || 'place'),
          };
        });
        const payload = { results, provider: 'photon' };
        setCached(cacheKey, payload, 5 * 60 * 1000);
        res.json(payload);
        return;
      }
    } catch {
      // Both failed
    }

    res.status(503).json({
      error: 'Сервисы геокодирования временно недоступны. Проверьте подключение к сети.',
    });
  });

  // 2. Reverse geocoding
  app.get('/api/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!isValidCoord(lat, lng)) {
      res.status(400).json({ error: 'Некорректные координаты.' });
      return;
    }

    const cacheKey = `rev:${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const cached = getCached<{ place: PlaceResult }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const nomRes = await fetchWithTimeout(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ru,en`
      );
      if (nomRes.ok) {
        const data = (await nomRes.json()) as any;
        if (data && data.display_name) {
          const addr = data.address || {};
          const city = addr.city || addr.town || addr.village || addr.state || '';
          const road = addr.road
            ? `${addr.road}${addr.house_number ? `, ${addr.house_number}` : ''}`
            : '';
          const place: PlaceResult = {
            id: `rev-${data.place_id || `${lat}-${lng}`}`,
            name: String(data.name || road || city || `${lat.toFixed(4)}, ${lng.toFixed(4)}`),
            displayName: String(data.display_name),
            city: String(city),
            country: String(addr.country || ''),
            lat,
            lng,
            type: String(data.type || 'pin'),
          };
          setCached(cacheKey, { place }, 10 * 60 * 1000);
          res.json({ place });
          return;
        }
      }
    } catch {
      // Fallback below
    }

    res.json({
      place: {
        id: `pin-${lat.toFixed(5)}-${lng.toFixed(5)}`,
        name: `Точка (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        displayName: `Координаты: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        city: '',
        country: '',
        lat,
        lng,
        type: 'coordinates',
      } satisfies PlaceResult,
    });
  });

  // 3. Routing (OSRM Driving with fastest vs shortest analysis)
  app.get('/api/route', async (req, res) => {
    const fromLat = Number(req.query.fromLat);
    const fromLng = Number(req.query.fromLng);
    const toLat = Number(req.query.toLat);
    const toLng = Number(req.query.toLng);

    if (!isValidCoord(fromLat, fromLng) || !isValidCoord(toLat, toLng)) {
      res.status(400).json({ error: 'Некорректные координаты маршрута.' });
      return;
    }

    const cacheKey = `route:${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
    const cached = getCached<{ routes: RouteOptionOut[]; source: string }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?alternatives=3&steps=true&overview=full&geometries=geojson&annotations=speed,duration,distance`;
      const osrmRes = await fetchWithTimeout(osrmUrl, {}, 12000);
      if (!osrmRes.ok) {
        res.status(502).json({
          error: 'Сервер маршрутизации OSRM вернул ошибку. Попробуйте повторить запрос.',
        });
        return;
      }

      const data = (await osrmRes.json()) as any;
      if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) {
        res.status(404).json({
          error: 'Автомобильный маршрут между выбранными точками не найден.',
        });
        return;
      }

      const rawRoutes: any[] = data.routes;
      // Fastest = minimum duration
      let fastestIdx = 0;
      for (let i = 1; i < rawRoutes.length; i++) {
        if (Number(rawRoutes[i].duration) < Number(rawRoutes[fastestIdx].duration)) {
          fastestIdx = i;
        }
      }

      // Shortest = minimum distance (preferring an alternative if meaningfully shorter)
      let shortestIdx = 0;
      for (let i = 1; i < rawRoutes.length; i++) {
        if (Number(rawRoutes[i].distance) < Number(rawRoutes[shortestIdx].distance)) {
          shortestIdx = i;
        }
      }

      const isSame = shortestIdx === fastestIdx;
      const fastestRoute = mapOsrmRoute(
        rawRoutes[fastestIdx],
        'fastest',
        isSame ? 'Самый быстрый и короткий' : 'Самый быстрый',
        isSame ? 'Оптимальный по времени и расстоянию' : 'Минимальное время в пути'
      );

      let routes: RouteOptionOut[] = [fastestRoute];
      if (!isSame) {
        const shortestRoute = mapOsrmRoute(
          rawRoutes[shortestIdx],
          'shortest',
          'Самый короткий',
          'Минимальное расстояние'
        );
        routes = [fastestRoute, shortestRoute];
      } else if (rawRoutes.length > 1) {
        const altIdx = rawRoutes.findIndex((_, i) => i !== fastestIdx);
        if (altIdx >= 0) {
          routes = [
            fastestRoute,
            mapOsrmRoute(
              rawRoutes[altIdx],
              'shortest',
              'Альтернативный путь',
              'Запасной вариант объезда',
              true
            ),
          ];
        }
      }

      const payload = { routes, source: 'OSRM (OpenStreetMap)' };
      setCached(cacheKey, payload, 2 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(503).json({
        error: 'Не удалось связаться с сервером маршрутизации. Проверьте интернет-соединение.',
      });
    }
  });

  // 4. Real Traffic Signals via OpenStreetMap Overpass API
  app.get('/api/traffic-signals', async (req, res) => {
    const south = Number(req.query.south);
    const west = Number(req.query.west);
    const north = Number(req.query.north);
    const east = Number(req.query.east);

    if (!isValidCoord(south, west) || !isValidCoord(north, east) || south >= north) {
      res.status(400).json({ error: 'Некорректные границы области карты.' });
      return;
    }

    // Clamp overly large viewports so Overpass stays responsive
    const latSpan = north - south;
    const lngSpan = Math.abs(east - west);
    if (latSpan > 0.25 || lngSpan > 0.35) {
      res.json({
        signals: [],
        available: true,
        zoomRequired: true,
        source: 'OpenStreetMap Overpass',
      });
      return;
    }

    const cacheKey = `sig:${south.toFixed(3)},${west.toFixed(3)},${north.toFixed(3)},${east.toFixed(3)}`;
    const cached = getCached<{ signals: TrafficSignalOut[]; available: boolean; source: string }>(
      cacheKey
    );
    if (cached) {
      res.json(cached);
      return;
    }

    const overpassQuery = `[out:json][timeout:8];node["highway"="traffic_signals"](${south},${west},${north},${east});out body 120;`;
    const endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
    ];

    for (const endpoint of endpoints) {
      try {
        const resp = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(overpassQuery)}`,
          },
          8500
        );
        if (resp.ok) {
          const json = (await resp.json().catch(() => null)) as any;
          if (!json || json.error || !Array.isArray(json.elements)) {
            continue;
          }
          const elements = json.elements;
          const signals: TrafficSignalOut[] = elements
            .filter((el: any) => typeof el.lat === 'number' && typeof el.lon === 'number')
            .map((el: any) => ({
              id: `osm-sig-${el.id}`,
              lat: el.lat,
              lng: el.lon,
              crossing: el.tags?.crossing || undefined,
            }));

          const payload = {
            signals,
            available: true,
            zoomRequired: false,
            source: 'OpenStreetMap Overpass',
          };
          setCached(cacheKey, payload, 10 * 60 * 1000);
          res.json(payload);
          return;
        }
      } catch {
        // Try next mirror
      }
    }

    res.json({
      signals: [],
      available: false,
      zoomRequired: false,
      reason: 'Сервер данных о светофорах (OpenStreetMap Overpass) временно перегружен.',
      source: 'OpenStreetMap Overpass',
    });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DriveX server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
