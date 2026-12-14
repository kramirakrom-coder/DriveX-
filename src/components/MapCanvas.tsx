import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Compass,
  Layers,
  LocateFixed,
  Maximize2,
  Minus,
  Plus,
  TrafficCone,
  MapPin,
  Navigation,
  Star,
  AlertTriangle,
  X,
  ThumbsUp,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import type {
  GeoPositionState,
  MapStyleMode,
  PlaceResult,
  RoadIncident,
  RouteOption,
  TrafficSignal,
} from '../types/navigation';
import { formatRelativeTime, getIncidentMeta } from '../utils/format';

export type MapPickMode = 'none' | 'from' | 'to' | 'incident';

interface MapCanvasProps {
  mapStyle: MapStyleMode;
  onChangeMapStyle: (style: MapStyleMode) => void;
  userPosition: GeoPositionState | null;
  followUser: boolean;
  onToggleFollowUser: (follow: boolean) => void;
  onRequestGeolocation: () => void;
  isLocating: boolean;
  fromPlace: PlaceResult | null;
  toPlace: PlaceResult | null;
  routes: RouteOption[];
  selectedRouteKind: 'fastest' | 'shortest';
  incidents: RoadIncident[];
  trafficSignals: TrafficSignal[];
  showSignals: boolean;
  onToggleSignals: () => void;
  signalsLoading: boolean;
  signalsStatusMessage: string | null;
  onViewportBoundsChange: (bounds: {
    south: number;
    west: number;
    north: number;
    east: number;
    zoom: number;
  }) => void;
  pickMode: MapPickMode;
  onCancelPickMode: () => void;
  onMapClickCoordinates: (lat: number, lng: number) => void;
  inspectedPlace: PlaceResult | null;
  inspectedLoading: boolean;
  onCloseInspected: () => void;
  onSetInspectedAsFrom: (place: PlaceResult) => void;
  onSetInspectedAsTo: (place: PlaceResult) => void;
  onSaveInspectedFavorite: (place: PlaceResult) => void;
  onReportAtCoords: (lat: number, lng: number) => void;
  selectedIncident: RoadIncident | null;
  onSelectIncident: (incident: RoadIncident | null) => void;
  onConfirmIncident: (incident: RoadIncident) => void;
  onResolveIncident: (incident: RoadIncident) => void;
  currentUserId: string | null;
  simulatedPosition: { lat: number; lng: number; heading: number } | null;
  isNavigating: boolean;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
}

const TILE_CONFIGS: Record<MapStyleMode, { url: string; attribution: string; maxZoom: number }> = {
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
  street: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri &mdash; Maxar, Earthstar Geographics',
    maxZoom: 18,
  },
};

function createPinSvg(letter: string, bg: string, border: string): L.DivIcon {
  return L.divIcon({
    className: 'drivex-pin-icon',
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    html: `
      <div style="position:relative;width:34px;height:42px;display:flex;align-items:center;justify-content:center;">
        <svg width="34" height="42" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M17 1C8.716 1 2 7.716 2 16C2 26.8 17 40.5 17 40.5C17 40.5 32 26.8 32 16C32 7.716 25.284 1 17 1Z" fill="${bg}" stroke="${border}" stroke-width="2"/>
          <circle cx="17" cy="16" r="10" fill="#0B0F17" fill-opacity="0.35"/>
        </svg>
        <span style="position:absolute;top:7px;left:0;right:0;text-align:center;color:#ffffff;font-family:Outfit,sans-serif;font-weight:700;font-size:13px;line-height:18px;">${letter}</span>
      </div>
    `,
  });
}

function createIncidentIcon(incident: RoadIncident): L.DivIcon {
  const meta = getIncidentMeta(incident.type);
  const symbolMap: Record<RoadIncident['type'], string> = {
    accident: '!',
    hazard: '▲',
    roadwork: '⚒',
    traffic: '≡',
    camera: '◉',
  };
  return L.divIcon({
    className: 'drivex-incident-icon',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `
      <div style="width:32px;height:32px;border-radius:10px;background:#0F172A;border:2px solid ${meta.color};box-shadow:0 4px 14px rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;color:${meta.color};font-weight:700;font-size:14px;cursor:pointer;">
        ${symbolMap[incident.type]}
      </div>
    `,
  });
}

function createSignalIcon(): L.DivIcon {
  return L.divIcon({
    className: 'drivex-signal-icon',
    iconSize: [18, 26],
    iconAnchor: [9, 13],
    html: `
      <div style="width:14px;height:24px;margin:1px auto;border-radius:5px;background:#0B0F17;border:1.5px solid #475569;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;padding:2px 0;box-shadow:0 2px 6px rgba(0,0,0,0.6);">
        <span style="width:4px;height:4px;border-radius:50%;background:#EF4444;display:block;"></span>
        <span style="width:4px;height:4px;border-radius:50%;background:#F59E0B;display:block;"></span>
        <span style="width:4px;height:4px;border-radius:50%;background:#22C55E;display:block;"></span>
      </div>
    `,
  });
}

export function MapCanvas({
  mapStyle,
  onChangeMapStyle,
  userPosition,
  followUser,
  onToggleFollowUser,
  onRequestGeolocation,
  isLocating,
  fromPlace,
  toPlace,
  routes,
  selectedRouteKind,
  incidents,
  trafficSignals,
  showSignals,
  onToggleSignals,
  signalsLoading,
  signalsStatusMessage,
  onViewportBoundsChange,
  pickMode,
  onCancelPickMode,
  onMapClickCoordinates,
  inspectedPlace,
  inspectedLoading,
  onCloseInspected,
  onSetInspectedAsFrom,
  onSetInspectedAsTo,
  onSaveInspectedFavorite,
  onReportAtCoords,
  selectedIncident,
  onSelectIncident,
  onConfirmIncident,
  onResolveIncident,
  currentUserId,
  simulatedPosition,
  isNavigating,
  focusTarget,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const signalsLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentsLayerRef = useRef<L.LayerGroup | null>(null);
  const inspectLayerRef = useRef<L.LayerGroup | null>(null);

  const [layerMenuOpen, setLayerMenuOpen] = useState(false);

  const onMapClickRef = useRef(onMapClickCoordinates);
  onMapClickRef.current = onMapClickCoordinates;

  const onViewportChangeRef = useRef(onViewportBoundsChange);
  onViewportChangeRef.current = onViewportBoundsChange;

  const onToggleFollowRef = useRef(onToggleFollowUser);
  onToggleFollowRef.current = onToggleFollowUser;

  const onSelectIncidentRef = useRef(onSelectIncident);
  onSelectIncidentRef.current = onSelectIncident;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [55.7558, 37.6173], // Default world/Moscow center until geolocation resolves
      zoom: 11,
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: true,
    });

    const cfg = TILE_CONFIGS[mapStyle];
    const tileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);

    tileLayerRef.current = tileLayer;
    routeLayerRef.current = L.layerGroup().addTo(map);
    signalsLayerRef.current = L.layerGroup().addTo(map);
    incidentsLayerRef.current = L.layerGroup().addTo(map);
    inspectLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const emitBounds = () => {
      const b = map.getBounds();
      onViewportChangeRef.current({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
        zoom: map.getZoom(),
      });
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current(e.latlng.lat, e.latlng.lng);
    });

    map.on('dragstart', () => {
      onToggleFollowRef.current(false);
    });

    map.on('moveend', emitBounds);
    emitBounds();

    // Handle container resize cleanly
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch map tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIGS[mapStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
  }, [mapStyle]);

  // Update cursor when pickMode active
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = pickMode !== 'none' ? 'crosshair' : '';
  }, [pickMode]);

  // Render user GPS position + simulation vehicle
  useEffect(() => {
    const map = mapRef.current;
    const layer = userLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (userPosition) {
      if (userPosition.accuracy && userPosition.accuracy < 2500) {
        L.circle([userPosition.lat, userPosition.lng], {
          radius: userPosition.accuracy,
          color: '#3B82F6',
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
          weight: 1,
          interactive: false,
        }).addTo(layer);
      }

      const heading = userPosition.heading ?? 0;
      const gpsIcon = L.divIcon({
        className: 'drivex-user-gps',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `
          <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            <div class="gps-pulse-ring" style="position:absolute;width:28px;height:28px;border-radius:50%;background:rgba(59,130,246,0.35);"></div>
            <div style="width:20px;height:20px;border-radius:50%;background:#2563EB;border:3px solid #ffffff;box-shadow:0 2px 10px rgba(37,99,235,0.65);transform:rotate(${heading}deg);"></div>
          </div>
        `,
      });

      L.marker([userPosition.lat, userPosition.lng], {
        icon: gpsIcon,
        zIndexOffset: 900,
        interactive: false,
      }).addTo(layer);

      if (followUser && !simulatedPosition) {
        map.panTo([userPosition.lat, userPosition.lng], { animate: true, duration: 0.45 });
      }
    }

    if (simulatedPosition) {
      const carIcon = L.divIcon({
        className: 'drivex-sim-car',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        html: `
          <div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;transform:rotate(${simulatedPosition.heading}deg);">
            <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
              <circle cx="18" cy="18" r="16" fill="#0B0F17" fill-opacity="0.75" stroke="#3B82F6" stroke-width="2"/>
              <path d="M18 7L26 26L18 22L10 26L18 7Z" fill="#60A5FA"/>
            </svg>
          </div>
        `,
      });
      L.marker([simulatedPosition.lat, simulatedPosition.lng], {
        icon: carIcon,
        zIndexOffset: 1000,
        interactive: false,
      }).addTo(layer);

      if (followUser || isNavigating) {
        map.panTo([simulatedPosition.lat, simulatedPosition.lng], {
          animate: true,
          duration: 0.3,
        });
      }
    }
  }, [userPosition, simulatedPosition, followUser, isNavigating]);

  // Focus map on explicit target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? Math.max(map.getZoom(), 14), {
      duration: 0.7,
    });
  }, [focusTarget]);

  // Render routes & origin/destination pins
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const activeRoute =
      routes.find((r) => r.kind === selectedRouteKind) || routes[0] || null;
    const altRoutes = routes.filter((r) => activeRoute && r.id !== activeRoute.id);

    // Draw alternative route first (underneath)
    for (const alt of altRoutes) {
      if (alt.coordinates.length >= 2) {
        L.polyline(alt.coordinates, {
          color: '#64748B',
          weight: 5,
          opacity: 0.55,
          dashArray: '8 8',
        }).addTo(layer);
      }
    }

    // Draw active route casing + speed-colored segments
    if (activeRoute && activeRoute.coordinates.length >= 2) {
      L.polyline(activeRoute.coordinates, {
        color: '#0B1220',
        weight: 10,
        opacity: 0.85,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer);

      if (activeRoute.segments.length > 0) {
        for (const seg of activeRoute.segments) {
          const color =
            seg.congestion === 'heavy'
              ? '#EF4444'
              : seg.congestion === 'moderate'
              ? '#F59E0B'
              : '#3B82F6';
          L.polyline(seg.coordinates, {
            color,
            weight: 6,
            opacity: 0.96,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(layer);
        }
      } else {
        L.polyline(activeRoute.coordinates, {
          color: '#3B82F6',
          weight: 6,
          opacity: 0.96,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
      }
    }

    if (fromPlace) {
      L.marker([fromPlace.lat, fromPlace.lng], {
        icon: createPinSvg('A', '#1D4ED8', '#93C5FD'),
        zIndexOffset: 650,
      }).addTo(layer);
    }

    if (toPlace) {
      L.marker([toPlace.lat, toPlace.lng], {
        icon: createPinSvg('B', '#0F172A', '#3B82F6'),
        zIndexOffset: 700,
      }).addTo(layer);
    }
  }, [routes, selectedRouteKind, fromPlace, toPlace]);

  // Fit bounds when a new route arrives
  const lastFittedRouteIdRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const activeRoute =
      routes.find((r) => r.kind === selectedRouteKind) || routes[0] || null;
    if (!map || !activeRoute || activeRoute.coordinates.length < 2) {
      lastFittedRouteIdRef.current = null;
      return;
    }
    if (lastFittedRouteIdRef.current === activeRoute.id || isNavigating) return;
    lastFittedRouteIdRef.current = activeRoute.id;

    const bounds = L.latLngBounds(activeRoute.coordinates);
    map.fitBounds(bounds, { padding: [70, 70], maxZoom: 15, animate: true });
  }, [routes, selectedRouteKind, isNavigating]);

  // Render OpenStreetMap traffic signals
  useEffect(() => {
    const layer = signalsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showSignals) return;

    const icon = createSignalIcon();
    for (const sig of trafficSignals) {
      L.marker([sig.lat, sig.lng], {
        icon,
        zIndexOffset: 300,
        title: 'Светофор (OpenStreetMap)',
      }).addTo(layer);
    }
  }, [trafficSignals, showSignals]);

  // Render road incidents
  useEffect(() => {
    const layer = incidentsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const inc of incidents) {
      const marker = L.marker([inc.lat, inc.lng], {
        icon: createIncidentIcon(inc),
        zIndexOffset: 600,
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectIncidentRef.current(inc);
      });
      marker.addTo(layer);
    }
  }, [incidents]);

  // Render inspected map point
  useEffect(() => {
    const layer = inspectLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!inspectedPlace) return;

    L.marker([inspectedPlace.lat, inspectedPlace.lng], {
      icon: createPinSvg('•', '#1E293B', '#60A5FA'),
      zIndexOffset: 750,
    }).addTo(layer);
  }, [inspectedPlace]);

  const handleFitRoute = () => {
    const map = mapRef.current;
    const activeRoute =
      routes.find((r) => r.kind === selectedRouteKind) || routes[0] || null;
    if (!map || !activeRoute || activeRoute.coordinates.length < 2) return;
    onToggleFollowUser(false);
    map.fitBounds(L.latLngBounds(activeRoute.coordinates), {
      padding: [70, 70],
      maxZoom: 16,
      animate: true,
    });
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080B12]">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Pick-on-map instructional banner */}
      {pickMode !== 'none' && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[500] flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#0F172A]/95 border border-blue-500/60 shadow-2xl backdrop-blur-md">
          <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="text-sm font-medium text-white whitespace-nowrap">
            {pickMode === 'from'
              ? 'Нажмите на карту для выбора точки старта'
              : pickMode === 'to'
              ? 'Нажмите на карту для выбора пункта назначения'
              : 'Нажмите на карту, чтобы указать место события'}
          </span>
          <button
            type="button"
            onClick={onCancelPickMode}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            Отмена
          </button>
        </div>
      )}

      {/* Right-side Map Floating Controls */}
      <div className="absolute right-3 md:right-4 top-1/2 -translate-y-1/2 z-[450] flex flex-col gap-2">
        <div className="bg-[#0F172A]/92 backdrop-blur-md border border-slate-800 rounded-xl overflow-hidden shadow-xl flex flex-col">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            title="Приблизить"
            aria-label="Приблизить карту"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer border-b border-slate-800"
          >
            <Plus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            title="Отдалить"
            aria-label="Отдалить карту"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <Minus className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (userPosition) {
              onToggleFollowUser(true);
              mapRef.current?.flyTo([userPosition.lat, userPosition.lng], 15, {
                duration: 0.6,
              });
            } else {
              onRequestGeolocation();
            }
          }}
          title="Моё местоположение"
          aria-label="Моё местоположение"
          className={`min-h-[44px] min-w-[44px] rounded-xl border shadow-xl backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
            followUser && userPosition
              ? 'bg-blue-600 border-blue-500 text-white'
              : 'bg-[#0F172A]/92 border-slate-800 text-slate-200 hover:bg-slate-800'
          }`}
        >
          {isLocating ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <LocateFixed className="w-5 h-5" />
          )}
        </button>

        {routes.length > 0 && (
          <button
            type="button"
            onClick={handleFitRoute}
            title="Показать весь маршрут"
            aria-label="Показать весь маршрут"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0F172A]/92 border border-slate-800 text-slate-200 hover:bg-slate-800 shadow-xl backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleSignals}
          title="Слой светофоров (OpenStreetMap)"
          aria-label="Переключить слой светофоров"
          className={`min-h-[44px] min-w-[44px] rounded-xl border shadow-xl backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
            showSignals
              ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-400'
              : 'bg-[#0F172A]/92 border-slate-800 text-slate-200 hover:bg-slate-800'
          }`}
        >
          {signalsLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <TrafficCone className="w-5 h-5" />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setLayerMenuOpen((v) => !v)}
            title="Слои карты"
            aria-label="Выбрать стиль карты"
            className={`min-h-[44px] min-w-[44px] rounded-xl border shadow-xl backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer ${
              layerMenuOpen
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-[#0F172A]/92 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-5 h-5" />
          </button>

          {layerMenuOpen && (
            <div className="absolute right-14 top-0 w-44 bg-[#0F172A]/95 border border-slate-800 rounded-xl shadow-2xl p-1.5 backdrop-blur-md flex flex-col gap-1">
              {(
                [
                  { id: 'dark', label: 'Тёмная DriveX' },
                  { id: 'street', label: 'Карта улиц' },
                  { id: 'satellite', label: 'Спутник' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChangeMapStyle(item.id);
                    setLayerMenuOpen(false);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    mapStyle === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span>{item.label}</span>
                  {mapStyle === item.id && <Compass className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Traffic Signals status note when toggled on */}
      {showSignals && signalsStatusMessage && (
        <div className="hidden md:flex absolute bottom-6 right-4 z-[440] items-center gap-2 px-3 py-2 rounded-xl bg-[#0F172A]/90 border border-slate-800 text-xs text-slate-300 backdrop-blur-md shadow-lg">
          <TrafficCone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{signalsStatusMessage}</span>
        </div>
      )}

      {/* Inspected Map Point Card */}
      {(inspectedPlace || inspectedLoading) && (
        <div className="absolute bottom-24 md:bottom-6 right-3 md:right-4 left-3 md:left-auto md:w-88 z-[460] bg-[#111723]/96 border border-slate-700/80 rounded-2xl p-4 shadow-2xl backdrop-blur-md">
          {inspectedLoading ? (
            <div className="flex items-center gap-3 text-sm text-slate-300 py-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
              <span>Определяем адрес выбранной точки...</span>
            </div>
          ) : (
            inspectedPlace && (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-white truncate">
                      {inspectedPlace.name}
                    </h4>
                    <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                      {inspectedPlace.displayName}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-slate-500 mt-1">
                      {inspectedPlace.lat.toFixed(5)}, {inspectedPlace.lng.toFixed(5)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onCloseInspected}
                    aria-label="Закрыть карточку точки"
                    className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSetInspectedAsFrom(inspectedPlace)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-blue-400" />
                    <span>Отсюда</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetInspectedAsTo(inspectedPlace)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Сюда</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveInspectedFavorite(inspectedPlace)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-400" />
                    <span>В избранное</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReportAtCoords(inspectedPlace.lat, inspectedPlace.lng)}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                    <span>Событие</span>
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Selected Incident Detail Card */}
      {selectedIncident && (
        <div className="absolute bottom-24 md:bottom-6 right-3 md:right-4 left-3 md:left-auto md:w-88 z-[465] bg-[#111723]/96 border border-slate-700/80 rounded-2xl p-4 shadow-2xl backdrop-blur-md space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className={getIncidentMeta(selectedIncident.type).textClass + ' font-semibold'}>
                  {getIncidentMeta(selectedIncident.type).label}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(selectedIncident.createdAtMs)}</span>
              </div>
              <h4 className="text-sm font-semibold text-white mt-1">
                {selectedIncident.title}
              </h4>
              {selectedIncident.description && (
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {selectedIncident.description}
                </p>
              )}
              <p className="text-[11px] text-slate-500 mt-1.5">
                Автор: {selectedIncident.reporterName} · Подтверждений: {selectedIncident.confirmations}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectIncident(null)}
              aria-label="Закрыть событие"
              className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onConfirmIncident(selectedIncident)}
              className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-xs font-medium text-blue-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>Актуально ({selectedIncident.confirmations})</span>
            </button>
            {(selectedIncident.isLocalOnly ||
              (currentUserId && selectedIncident.reporterUid === currentUserId)) && (
              <button
                type="button"
                onClick={() => onResolveIncident(selectedIncident)}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-medium text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Устранено</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
