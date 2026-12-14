import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { WifiOff, X } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { calculateRoutes, fetchTrafficSignals, reverseGeocode } from './services/api';
import {
  addFavoritePlace,
  addRouteHistoryEntry,
  confirmRoadIncident,
  ensureUserProfile,
  fetchFavorites,
  fetchRouteHistory,
  loadLocalIncidents,
  loadLocalSettings,
  removeFavoritePlace,
  removeRouteHistoryEntry,
  reportRoadIncident,
  resolveRoadIncident,
  saveLocalSettings,
  subscribeActiveIncidents,
  updateCloudSettings,
} from './services/storage';
import { speakInstruction, stopSpeaking } from './services/voice';
import type {
  FavoritePlace,
  GeoPositionState,
  MapStyleMode,
  PlaceResult,
  RoadIncident,
  RouteHistoryItem,
  RouteOption,
  RoutePreference,
  ToastMessage,
  TrafficSignal,
  UserSettings,
} from './types/navigation';
import { formatDistance, haversineMeters } from './utils/format';
import { ActiveTurnBanner } from './components/ActiveTurnBanner';
import { FavoriteModal } from './components/FavoriteModal';
import { IncidentModal } from './components/IncidentModal';
import { MapCanvas, type MapPickMode } from './components/MapCanvas';
import { NavigationPanel, type PanelTab } from './components/NavigationPanel';

function computeBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export default function App() {
  // Auth & Settings
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings>(() => loadLocalSettings());
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Navigation UI state
  const [activeTab, setActiveTab] = useState<PanelTab>('route');
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('dark');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Geolocation state
  const [userPosition, setUserPosition] = useState<GeoPositionState | null>(null);
  const [followUser, setFollowUser] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);

  // Route planning state
  const [fromPlace, setFromPlace] = useState<PlaceResult | null>(null);
  const [toPlace, setToPlace] = useState<PlaceResult | null>(null);
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteKind, setSelectedRouteKind] = useState<RoutePreference>('fastest');
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeTriggerNonce, setRouteTriggerNonce] = useState(0);

  // Turn-by-turn & Simulation state
  const [isNavigating, setIsNavigating] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [simCoordIdx, setSimCoordIdx] = useState(0);
  const [simulatedPosition, setSimulatedPosition] = useState<{
    lat: number;
    lng: number;
    heading: number;
  } | null>(null);
  const spokenStepRef = useRef<number>(-1);

  // Map pick & inspect state
  const [pickMode, setPickMode] = useState<MapPickMode>('none');
  const [inspectedPlace, setInspectedPlace] = useState<PlaceResult | null>(null);
  const [inspectedLoading, setInspectedLoading] = useState(false);

  // Road Incidents, Traffic Signals, Favorites, History
  const [cloudIncidents, setCloudIncidents] = useState<RoadIncident[]>([]);
  const [localIncidents, setLocalIncidents] = useState<RoadIncident[]>(() => loadLocalIncidents());
  const [selectedIncident, setSelectedIncident] = useState<RoadIncident | null>(null);
  const [reportModalCoords, setReportModalCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [favorites, setFavorites] = useState<FavoritePlace[]>([]);
  const [favoriteModalPlace, setFavoriteModalPlace] = useState<PlaceResult | null>(null);
  const [history, setHistory] = useState<RouteHistoryItem[]>([]);

  const [showSignals, setShowSignals] = useState(false);
  const [trafficSignals, setTrafficSignals] = useState<TrafficSignal[]>([]);
  const [signalsLoading, setSignalsLoading] = useState(false);
  const [signalsStatusMessage, setSignalsStatusMessage] = useState<string | null>(null);
  const [viewportBounds, setViewportBounds] = useState<{
    south: number;
    west: number;
    north: number;
    east: number;
    zoom: number;
  } | null>(null);

  const notify = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Online / Offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      notify('success', 'Подключение к интернету восстановлено.');
    };
    const onOffline = () => {
      setIsOnline(false);
      notify('warning', 'Нет подключения к интернету.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notify]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);

      if (nextUser) {
        try {
          const syncedSettings = await ensureUserProfile(nextUser, loadLocalSettings());
          setSettings(syncedSettings);
          saveLocalSettings(syncedSettings);
        } catch {
          // Non-fatal if profile sync fails
        }
      }

      try {
        const [favs, hist] = await Promise.all([
          fetchFavorites(nextUser),
          fetchRouteHistory(nextUser),
        ]);
        setFavorites(favs);
        setHistory(hist);
      } catch {
        // Fallback already handled inside storage service
      }
    });
    return unsub;
  }, []);

  // Subscribe to active Firestore road incidents
  useEffect(() => {
    const unsub = subscribeActiveIncidents(
      (items) => {
        setCloudIncidents(items);
      },
      () => {
        // Quietly keep local incidents if Firestore stream errors
      }
    );
    return unsub;
  }, []);

  const allIncidents = useMemo(() => {
    const combined = [...cloudIncidents, ...localIncidents];
    return combined.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [cloudIncidents, localIncidents]);

  // Geolocation helper
  const requestGeolocation = useCallback(
    (silent = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!silent) {
          notify('error', 'Геолокация не поддерживается вашим браузером.');
        }
        return;
      }
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const nextPos: GeoPositionState = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            speedMps: pos.coords.speed,
            heading: pos.coords.heading,
            timestamp: pos.timestamp,
          };
          setUserPosition(nextPos);
          setFollowUser(true);
          setFocusTarget({ lat: nextPos.lat, lng: nextPos.lng, zoom: 14, ts: Date.now() });
          setIsLocating(false);

          setFromPlace((prev) =>
            prev ?? {
              id: 'my-gps-location',
              name: 'Моё местоположение',
              displayName: `GPS (${nextPos.lat.toFixed(4)}, ${nextPos.lng.toFixed(4)})`,
              city: '',
              country: '',
              lat: nextPos.lat,
              lng: nextPos.lng,
              type: 'gps',
            }
          );
        },
        (err) => {
          setIsLocating(false);
          if (!silent) {
            if (err.code === err.PERMISSION_DENIED) {
              notify('warning', 'Доступ к геолокации запрещён. Вы можете выбрать точку на карте.');
            } else {
              notify('warning', 'Не удалось определить текущее местоположение.');
            }
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    },
    [notify]
  );

  // Soft geolocation on startup
  useEffect(() => {
    requestGeolocation(true);
  }, [requestGeolocation]);

  // Calculate routes whenever From & To are selected
  useEffect(() => {
    if (!fromPlace || !toPlace) {
      setRoutes([]);
      setRouteError(null);
      return;
    }

    let cancelled = false;
    setRouteLoading(true);
    setRouteError(null);

    calculateRoutes(
      { lat: fromPlace.lat, lng: fromPlace.lng },
      { lat: toPlace.lat, lng: toPlace.lng }
    )
      .then((res) => {
        if (cancelled) return;
        setRoutes(res.routes);
        setRouteLoading(false);
        if (!res.routes.some((r) => r.kind === selectedRouteKind) && res.routes[0]) {
          setSelectedRouteKind(res.routes[0].kind);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setRoutes([]);
        setRouteError(err instanceof Error ? err.message : 'Не удалось построить маршрут.');
        setRouteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fromPlace, toPlace, routeTriggerNonce, selectedRouteKind]);

  // Fetch OSM Traffic Signals when enabled and viewport changes
  useEffect(() => {
    if (!showSignals || !viewportBounds) {
      if (!showSignals) {
        setTrafficSignals([]);
        setSignalsStatusMessage(null);
      }
      return;
    }

    if (viewportBounds.zoom < 13) {
      setTrafficSignals([]);
      setSignalsStatusMessage('Приблизьте карту (масштаб 13+) для загрузки светофоров OSM');
      return;
    }

    let cancelled = false;
    setSignalsLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetchTrafficSignals(viewportBounds);
        if (cancelled) return;
        setSignalsLoading(false);
        if (!res.available) {
          setTrafficSignals([]);
          setSignalsStatusMessage(
            res.reason || 'Сервер светофоров OpenStreetMap временно недоступен'
          );
        } else if (res.zoomRequired) {
          setTrafficSignals([]);
          setSignalsStatusMessage('Приблизьте карту для загрузки светофоров OSM');
        } else {
          setTrafficSignals(res.signals);
          setSignalsStatusMessage(
            res.signals.length > 0
              ? `Светофоры OpenStreetMap: ${res.signals.length} в зоне карты`
              : 'Светофоры OpenStreetMap в данной зоне не найдены'
          );
        }
      } catch {
        if (!cancelled) {
          setSignalsLoading(false);
          setSignalsStatusMessage('Не удалось загрузить светофоры OpenStreetMap');
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showSignals, viewportBounds]);

  const activeRoute = useMemo(
    () => routes.find((r) => r.kind === selectedRouteKind) || routes[0] || null,
    [routes, selectedRouteKind]
  );

  // Stop navigation clean helper
  const handleStopNavigation = useCallback(() => {
    setIsNavigating(false);
    setIsSimulating(false);
    setSimulatedPosition(null);
    setCurrentStepIdx(0);
    setSimCoordIdx(0);
    spokenStepRef.current = -1;
    stopSpeaking();
  }, []);

  // Start Navigation (Live GPS or Route Demo Simulation)
  const handleStartNavigation = useCallback(
    async (simulate = false) => {
      if (!activeRoute || !fromPlace || !toPlace) return;

      setIsNavigating(true);
      setIsSimulating(simulate);
      setCurrentStepIdx(0);
      setSimCoordIdx(0);
      setFollowUser(true);
      spokenStepRef.current = 0;

      const firstStep = activeRoute.steps[0];
      if (firstStep) {
        const prefix = simulate ? 'Демо-режим. ' : '';
        speakInstruction(
          `${prefix}${firstStep.instruction}. Длина маршрута ${formatDistance(
            activeRoute.distanceMeters,
            settings.unitSystem
          )}.`,
          settings.voiceEnabled,
          settings.voiceLang
        );
      }

      if (simulate && activeRoute.coordinates.length >= 2) {
        const [lat, lng] = activeRoute.coordinates[0];
        const [lat2, lng2] = activeRoute.coordinates[1];
        setSimulatedPosition({
          lat,
          lng,
          heading: computeBearing(lat, lng, lat2, lng2),
        });
      }

      // Save to Route History
      try {
        const saved = await addRouteHistoryEntry(user, {
          fromName: fromPlace.name,
          fromLat: fromPlace.lat,
          fromLng: fromPlace.lng,
          toName: toPlace.name,
          toLat: toPlace.lat,
          toLng: toPlace.lng,
          distanceMeters: activeRoute.distanceMeters,
          durationSeconds: activeRoute.durationSeconds,
          routeType: activeRoute.kind,
        });
        setHistory((prev) => [saved, ...prev.filter((h) => h.id !== saved.id)].slice(0, 30));
      } catch {
        // Non-blocking history persistence
      }
    },
    [activeRoute, fromPlace, toPlace, settings.unitSystem, settings.voiceEnabled, settings.voiceLang, user]
  );

  // Live GPS watchPosition during non-simulated navigation
  useEffect(() => {
    if (!isNavigating || isSimulating || !activeRoute) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextPos: GeoPositionState = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speedMps: pos.coords.speed,
          heading: pos.coords.heading,
          timestamp: pos.timestamp,
        };
        setUserPosition(nextPos);

        // Check proximity to upcoming step
        const step = activeRoute.steps[currentStepIdx + 1];
        if (step) {
          const distToNext = haversineMeters(
            nextPos.lat,
            nextPos.lng,
            step.location[0],
            step.location[1]
          );
          if (distToNext < 40) {
            const nextIdx = currentStepIdx + 1;
            setCurrentStepIdx(nextIdx);
            if (spokenStepRef.current !== nextIdx) {
              spokenStepRef.current = nextIdx;
              speakInstruction(step.instruction, settings.voiceEnabled, settings.voiceLang);
            }
          }
        }
      },
      () => {
        // Ignore transient GPS watch gaps
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [
    isNavigating,
    isSimulating,
    activeRoute,
    currentStepIdx,
    settings.voiceEnabled,
    settings.voiceLang,
  ]);

  // Simulation loop along route polyline
  useEffect(() => {
    if (!isNavigating || !isSimulating || !activeRoute || activeRoute.coordinates.length < 2) {
      return;
    }

    const totalPoints = activeRoute.coordinates.length;
    const stride = Math.max(1, Math.floor(totalPoints / 180));

    const timer = setInterval(() => {
      setSimCoordIdx((prevIdx) => {
        const nextIdx = prevIdx + stride;
        if (nextIdx >= totalPoints - 1) {
          const lastPt = activeRoute.coordinates[totalPoints - 1];
          setSimulatedPosition({ lat: lastPt[0], lng: lastPt[1], heading: 0 });
          speakInstruction(
            'Вы прибыли в пункт назначения.',
            settings.voiceEnabled,
            settings.voiceLang
          );
          notify('success', 'Маршрут завершён: вы прибыли в пункт назначения.');
          setIsSimulating(false);
          return totalPoints - 1;
        }

        const curr = activeRoute.coordinates[nextIdx];
        const ahead = activeRoute.coordinates[Math.min(nextIdx + 1, totalPoints - 1)];
        const heading = computeBearing(curr[0], curr[1], ahead[0], ahead[1]);
        setSimulatedPosition({ lat: curr[0], lng: curr[1], heading });

        // Advance step if close to upcoming step coordinate
        setCurrentStepIdx((currStep) => {
          const upcoming = activeRoute.steps[currStep + 1];
          if (!upcoming) return currStep;
          const dist = haversineMeters(curr[0], curr[1], upcoming.location[0], upcoming.location[1]);
          if (dist < 65) {
            const newStep = currStep + 1;
            if (spokenStepRef.current !== newStep) {
              spokenStepRef.current = newStep;
              speakInstruction(upcoming.instruction, settings.voiceEnabled, settings.voiceLang);
            }
            return newStep;
          }
          return currStep;
        });

        return nextIdx;
      });
    }, 350);

    return () => clearInterval(timer);
  }, [
    isNavigating,
    isSimulating,
    activeRoute,
    settings.voiceEnabled,
    settings.voiceLang,
    notify,
  ]);

  // Compute remaining distance/time and distance to next maneuver
  const navTelemetry = useMemo(() => {
    if (!activeRoute || activeRoute.steps.length === 0) {
      return null;
    }
    const safeStepIdx = Math.min(currentStepIdx, activeRoute.steps.length - 1);
    const currentStep = activeRoute.steps[safeStepIdx];
    const nextStep = activeRoute.steps[safeStepIdx + 1] || null;

    const activeCoord = simulatedPosition
      ? { lat: simulatedPosition.lat, lng: simulatedPosition.lng }
      : userPosition
      ? { lat: userPosition.lat, lng: userPosition.lng }
      : null;

    let distToNext = currentStep.distanceMeters;
    if (activeCoord && nextStep) {
      distToNext = haversineMeters(
        activeCoord.lat,
        activeCoord.lng,
        nextStep.location[0],
        nextStep.location[1]
      );
    }

    let remDist = 0;
    let remDur = 0;
    for (let i = safeStepIdx; i < activeRoute.steps.length; i++) {
      remDist += activeRoute.steps[i].distanceMeters;
      remDur += activeRoute.steps[i].durationSeconds;
    }

    const speedKmh = isSimulating
      ? 54
      : userPosition?.speedMps != null
      ? userPosition.speedMps * 3.6
      : null;

    return {
      currentStep,
      nextStep,
      distanceToNextStepMeters: distToNext,
      remainingDistanceMeters: remDist,
      remainingDurationSeconds: remDur,
      currentSpeedKmh: speedKmh,
    };
  }, [activeRoute, currentStepIdx, simulatedPosition, userPosition, isSimulating]);

  // Map Click handler
  const handleMapClickCoordinates = useCallback(
    async (lat: number, lng: number) => {
      setSelectedIncident(null);

      if (pickMode === 'incident') {
        setPickMode('none');
        setReportModalCoords({ lat, lng });
        return;
      }

      if (pickMode === 'from' || pickMode === 'to') {
        const mode = pickMode;
        setPickMode('none');
        try {
          const place = await reverseGeocode(lat, lng);
          if (mode === 'from') {
            setFromPlace(place);
          } else {
            setToPlace(place);
          }
        } catch {
          const fallback: PlaceResult = {
            id: `pin-${lat}-${lng}`,
            name: `Точка (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            displayName: `Координаты: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            city: '',
            country: '',
            lat,
            lng,
            type: 'pin',
          };
          if (mode === 'from') setFromPlace(fallback);
          else setToPlace(fallback);
        }
        return;
      }

      // General map inspect click
      setInspectedLoading(true);
      setInspectedPlace(null);
      try {
        const place = await reverseGeocode(lat, lng);
        setInspectedPlace(place);
      } catch {
        setInspectedPlace({
          id: `pin-${lat}-${lng}`,
          name: `Точка (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          displayName: `Координаты: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          city: '',
          country: '',
          lat,
          lng,
          type: 'pin',
        });
      } finally {
        setInspectedLoading(false);
      }
    },
    [pickMode]
  );

  // Auth handlers
  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Вы вошли в аккаунт DriveX. Данные синхронизированы.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Окно входа было закрыто.'
          : 'Не удалось выполнить вход через Google.'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      notify('info', 'Вы вышли из аккаунта.');
    } catch {
      notify('error', 'Ошибка при выходе из аккаунта.');
    }
  };

  // Settings toggles
  const handleToggleVoice = () => {
    const next: UserSettings = { ...settings, voiceEnabled: !settings.voiceEnabled };
    if (!next.voiceEnabled) stopSpeaking();
    setSettings(next);
    if (user) {
      void updateCloudSettings(user, next).catch(() => {});
    } else {
      saveLocalSettings(next);
    }
  };

  const handleToggleUnitSystem = () => {
    const next: UserSettings = {
      ...settings,
      unitSystem: settings.unitSystem === 'metric' ? 'imperial' : 'metric',
    };
    setSettings(next);
    if (user) {
      void updateCloudSettings(user, next).catch(() => {});
    } else {
      saveLocalSettings(next);
    }
  };

  // Incident handlers
  const handleOpenReportModal = () => {
    if (userPosition) {
      setReportModalCoords({ lat: userPosition.lat, lng: userPosition.lng });
    } else if (viewportBounds) {
      setReportModalCoords({
        lat: (viewportBounds.south + viewportBounds.north) / 2,
        lng: (viewportBounds.west + viewportBounds.east) / 2,
      });
    } else {
      setReportModalCoords({ lat: 55.7558, lng: 37.6173 });
    }
  };

  const handleSubmitIncident = async (payload: Parameters<typeof reportRoadIncident>[1]) => {
    const created = await reportRoadIncident(user, payload);
    if (created.isLocalOnly) {
      setLocalIncidents((prev) => [created, ...prev]);
    }
    notify('success', 'Дорожное событие добавлено на карту.');
    setFocusTarget({ lat: payload.lat, lng: payload.lng, zoom: 15, ts: Date.now() });
  };

  const handleConfirmIncident = async (incident: RoadIncident) => {
    try {
      await confirmRoadIncident(user, incident);
      if (incident.isLocalOnly) {
        setLocalIncidents((prev) =>
          prev.map((i) =>
            i.id === incident.id ? { ...i, confirmations: i.confirmations + 1 } : i
          )
        );
      }
      setSelectedIncident((prev) =>
        prev && prev.id === incident.id
          ? { ...prev, confirmations: prev.confirmations + 1 }
          : prev
      );
      notify('success', 'Подтверждение учтено.');
    } catch {
      notify('error', 'Для подтверждения общих событий выполните вход в аккаунт.');
    }
  };

  const handleResolveIncident = async (incident: RoadIncident) => {
    try {
      await resolveRoadIncident(user, incident);
      if (incident.isLocalOnly) {
        setLocalIncidents((prev) => prev.filter((i) => i.id !== incident.id));
      }
      setSelectedIncident(null);
      notify('success', 'Событие отмечено как устранённое.');
    } catch {
      notify('error', 'Не удалось обновить статус события.');
    }
  };

  // Favorites handlers
  const handleSaveFavorite = async (payload: Parameters<typeof addFavoritePlace>[1]) => {
    const saved = await addFavoritePlace(user, payload);
    setFavorites((prev) => [saved, ...prev]);
    notify('success', `Место «${saved.label}» сохранено в избранное.`);
  };

  const handleDeleteFavorite = async (id: string) => {
    try {
      await removeFavoritePlace(user, id);
      setFavorites((prev) => prev.filter((f) => f.id !== id));
      notify('info', 'Место удалено из избранного.');
    } catch {
      notify('error', 'Не удалось удалить место.');
    }
  };

  const handleNavigateToFavorite = (fav: FavoritePlace) => {
    if (!fromPlace && userPosition) {
      setFromPlace({
        id: 'my-gps-location',
        name: 'Моё местоположение',
        displayName: `GPS (${userPosition.lat.toFixed(4)}, ${userPosition.lng.toFixed(4)})`,
        city: '',
        country: '',
        lat: userPosition.lat,
        lng: userPosition.lng,
        type: 'gps',
      });
    }
    setToPlace({
      id: `fav-${fav.id}`,
      name: fav.label,
      displayName: fav.address,
      city: '',
      country: '',
      lat: fav.lat,
      lng: fav.lng,
      type: 'favorite',
    });
    setActiveTab('route');
    setFocusTarget({ lat: fav.lat, lng: fav.lng, zoom: 14, ts: Date.now() });
  };

  const handleReplayHistory = (item: RouteHistoryItem) => {
    setFromPlace({
      id: `hist-from-${item.id}`,
      name: item.fromName,
      displayName: item.fromName,
      city: '',
      country: '',
      lat: item.fromLat,
      lng: item.fromLng,
      type: 'history',
    });
    setToPlace({
      id: `hist-to-${item.id}`,
      name: item.toName,
      displayName: item.toName,
      city: '',
      country: '',
      lat: item.toLat,
      lng: item.toLng,
      type: 'history',
    });
    setSelectedRouteKind(item.routeType);
    setActiveTab('route');
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await removeRouteHistoryEntry(user, id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch {
      notify('error', 'Не удалось удалить запись из истории.');
    }
  };

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#080B12]">
      {/* Full-viewport Interactive Map */}
      <div className="w-full h-full md:pl-[400px]">
        <MapCanvas
          mapStyle={mapStyle}
          onChangeMapStyle={setMapStyle}
          userPosition={userPosition}
          followUser={followUser}
          onToggleFollowUser={setFollowUser}
          onRequestGeolocation={() => requestGeolocation(false)}
          isLocating={isLocating}
          fromPlace={fromPlace}
          toPlace={toPlace}
          routes={routes}
          selectedRouteKind={selectedRouteKind}
          incidents={allIncidents}
          trafficSignals={trafficSignals}
          showSignals={showSignals}
          onToggleSignals={() => setShowSignals((v) => !v)}
          signalsLoading={signalsLoading}
          signalsStatusMessage={signalsStatusMessage}
          onViewportBoundsChange={setViewportBounds}
          pickMode={pickMode}
          onCancelPickMode={() => setPickMode('none')}
          onMapClickCoordinates={handleMapClickCoordinates}
          inspectedPlace={inspectedPlace}
          inspectedLoading={inspectedLoading}
          onCloseInspected={() => setInspectedPlace(null)}
          onSetInspectedAsFrom={(place) => {
            setFromPlace(place);
            setInspectedPlace(null);
            setActiveTab('route');
          }}
          onSetInspectedAsTo={(place) => {
            if (!fromPlace && userPosition) {
              setFromPlace({
                id: 'my-gps-location',
                name: 'Моё местоположение',
                displayName: `GPS (${userPosition.lat.toFixed(4)}, ${userPosition.lng.toFixed(4)})`,
                city: '',
                country: '',
                lat: userPosition.lat,
                lng: userPosition.lng,
                type: 'gps',
              });
            }
            setToPlace(place);
            setInspectedPlace(null);
            setActiveTab('route');
          }}
          onSaveInspectedFavorite={(place) => {
            setFavoriteModalPlace(place);
            setInspectedPlace(null);
          }}
          onReportAtCoords={(lat, lng) => {
            setInspectedPlace(null);
            setReportModalCoords({ lat, lng });
          }}
          selectedIncident={selectedIncident}
          onSelectIncident={setSelectedIncident}
          onConfirmIncident={handleConfirmIncident}
          onResolveIncident={handleResolveIncident}
          currentUserId={user?.uid ?? null}
          simulatedPosition={simulatedPosition}
          isNavigating={isNavigating}
          focusTarget={focusTarget}
        />
      </div>

      {/* Turn-by-Turn Navigation HUD */}
      {isNavigating && navTelemetry && (
        <ActiveTurnBanner
          currentStep={navTelemetry.currentStep}
          nextStep={navTelemetry.nextStep}
          distanceToNextStepMeters={navTelemetry.distanceToNextStepMeters}
          remainingDistanceMeters={navTelemetry.remainingDistanceMeters}
          remainingDurationSeconds={navTelemetry.remainingDurationSeconds}
          currentSpeedKmh={navTelemetry.currentSpeedKmh}
          voiceEnabled={settings.voiceEnabled}
          onToggleVoice={handleToggleVoice}
          onRepeatVoice={() =>
            speakInstruction(
              navTelemetry.currentStep.instruction,
              true,
              settings.voiceLang
            )
          }
          isSimulating={isSimulating}
          onToggleSimulation={() => {
            if (isSimulating) {
              setIsSimulating(false);
            } else {
              if (!simulatedPosition && activeRoute && activeRoute.coordinates.length >= 2) {
                const pt = activeRoute.coordinates[simCoordIdx] || activeRoute.coordinates[0];
                setSimulatedPosition({ lat: pt[0], lng: pt[1], heading: 0 });
              }
              setIsSimulating(true);
            }
          }}
          onStopNavigation={handleStopNavigation}
          unitSystem={settings.unitSystem}
        />
      )}

      {/* Left Sidebar / Mobile Drawer */}
      <NavigationPanel
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        user={user}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        userPosition={userPosition}
        onRequestGeolocation={() => requestGeolocation(false)}
        isLocating={isLocating}
        fromPlace={fromPlace}
        toPlace={toPlace}
        onSelectFromPlace={(p) => {
          setFromPlace(p);
          if (!p) handleStopNavigation();
        }}
        onSelectToPlace={(p) => {
          setToPlace(p);
          if (!p) handleStopNavigation();
        }}
        onUseMyLocationAsFrom={() => {
          if (!userPosition) return;
          setFromPlace({
            id: 'my-gps-location',
            name: 'Моё местоположение',
            displayName: `GPS (${userPosition.lat.toFixed(4)}, ${userPosition.lng.toFixed(4)})`,
            city: '',
            country: '',
            lat: userPosition.lat,
            lng: userPosition.lng,
            type: 'gps',
          });
        }}
        onSwapPlaces={() => {
          const prevFrom = fromPlace;
          setFromPlace(toPlace);
          setToPlace(prevFrom);
        }}
        pickMode={pickMode}
        onSetPickMode={setPickMode}
        routes={routes}
        selectedRouteKind={selectedRouteKind}
        onSelectRouteKind={setSelectedRouteKind}
        routeLoading={routeLoading}
        routeError={routeError}
        onRetryRoute={() => setRouteTriggerNonce((n) => n + 1)}
        isNavigating={isNavigating}
        onStartNavigation={handleStartNavigation}
        voiceEnabled={settings.voiceEnabled}
        onToggleVoice={handleToggleVoice}
        unitSystem={settings.unitSystem}
        onToggleUnitSystem={handleToggleUnitSystem}
        incidents={allIncidents}
        onOpenReportModal={handleOpenReportModal}
        onFocusLocation={(lat, lng, zoom) => setFocusTarget({ lat, lng, zoom, ts: Date.now() })}
        onConfirmIncident={handleConfirmIncident}
        onResolveIncident={handleResolveIncident}
        favorites={favorites}
        onOpenSaveFavorite={(place) => setFavoriteModalPlace(place)}
        onNavigateToFavorite={handleNavigateToFavorite}
        onDeleteFavorite={handleDeleteFavorite}
        history={history}
        onReplayHistory={handleReplayHistory}
        onDeleteHistory={handleDeleteHistory}
        onNotify={notify}
      />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed top-3 right-3 z-[650] flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-200 text-xs font-medium backdrop-blur-md shadow-xl">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Нет подключения к интернету</span>
        </div>
      )}

      {/* Floating Toasts */}
      {toasts.length > 0 && (
        <div className="fixed top-4 right-4 z-[680] flex flex-col gap-2 max-w-sm pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-2xl text-xs font-medium ${
                t.kind === 'error'
                  ? 'bg-red-950/90 border-red-500/50 text-red-200'
                  : t.kind === 'warning'
                  ? 'bg-amber-950/90 border-amber-500/50 text-amber-200'
                  : t.kind === 'success'
                  ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
                  : 'bg-[#111723]/95 border-slate-700 text-slate-200'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Закрыть уведомление"
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Report Road Incident Modal */}
      {reportModalCoords && (
        <IncidentModal
          initialLat={reportModalCoords.lat}
          initialLng={reportModalCoords.lng}
          onClose={() => setReportModalCoords(null)}
          onPickFromMap={() => {
            setReportModalCoords(null);
            setPickMode('incident');
          }}
          onSubmit={handleSubmitIncident}
          isGuest={!user}
          onSignIn={handleSignIn}
        />
      )}

      {/* Save Favorite Modal */}
      {favoriteModalPlace && (
        <FavoriteModal
          place={favoriteModalPlace}
          onClose={() => setFavoriteModalPlace(null)}
          onSave={handleSaveFavorite}
        />
      )}
    </div>
  );
}
