import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bookmark,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Fuel,
  History,
  Home,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  ParkingCircle,
  Play,
  Route as RouteIcon,
  Search,
  Star,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  FavoritePlace,
  GeoPositionState,
  IncidentType,
  PlaceResult,
  RoadIncident,
  RouteHistoryItem,
  RouteOption,
  RoutePreference,
  UnitSystem,
} from '../types/navigation';
import {
  formatArrivalTime,
  formatDistance,
  formatDuration,
  formatRelativeTime,
  getIncidentMeta,
} from '../utils/format';
import { searchPlaces } from '../services/api';
import { isSpeechRecognitionSupported, startVoiceSearch } from '../services/voice';
import { DriveXLogo } from './DriveXLogo';
import { ManeuverIcon } from './ManeuverIcon';
import type { MapPickMode } from './MapCanvas';

export type PanelTab = 'route' | 'incidents' | 'favorites' | 'history';

interface NavigationPanelProps {
  activeTab: PanelTab;
  onChangeTab: (tab: PanelTab) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  userPosition: GeoPositionState | null;
  onRequestGeolocation: () => void;
  isLocating: boolean;
  fromPlace: PlaceResult | null;
  toPlace: PlaceResult | null;
  onSelectFromPlace: (place: PlaceResult | null) => void;
  onSelectToPlace: (place: PlaceResult | null) => void;
  onUseMyLocationAsFrom: () => void;
  onSwapPlaces: () => void;
  pickMode: MapPickMode;
  onSetPickMode: (mode: MapPickMode) => void;
  routes: RouteOption[];
  selectedRouteKind: RoutePreference;
  onSelectRouteKind: (kind: RoutePreference) => void;
  routeLoading: boolean;
  routeError: string | null;
  onRetryRoute: () => void;
  isNavigating: boolean;
  onStartNavigation: (simulate?: boolean) => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  unitSystem: UnitSystem;
  onToggleUnitSystem: () => void;
  incidents: RoadIncident[];
  onOpenReportModal: () => void;
  onFocusLocation: (lat: number, lng: number, zoom?: number) => void;
  onConfirmIncident: (incident: RoadIncident) => void;
  onResolveIncident: (incident: RoadIncident) => void;
  favorites: FavoritePlace[];
  onOpenSaveFavorite: (place: PlaceResult) => void;
  onNavigateToFavorite: (fav: FavoritePlace) => void;
  onDeleteFavorite: (id: string) => void;
  history: RouteHistoryItem[];
  onReplayHistory: (item: RouteHistoryItem) => void;
  onDeleteHistory: (id: string) => void;
  onNotify: (kind: 'info' | 'success' | 'warning' | 'error', text: string) => void;
}

function FavoriteCategoryIcon({ category }: { category: FavoritePlace['category'] }) {
  switch (category) {
    case 'home':
      return <Home className="w-4 h-4 text-blue-400" />;
    case 'work':
      return <Briefcase className="w-4 h-4 text-sky-400" />;
    case 'parking':
      return <ParkingCircle className="w-4 h-4 text-emerald-400" />;
    case 'fuel':
      return <Fuel className="w-4 h-4 text-amber-400" />;
    default:
      return <Star className="w-4 h-4 text-amber-400" />;
  }
}

export function NavigationPanel({
  activeTab,
  onChangeTab,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  userPosition,
  onRequestGeolocation,
  isLocating,
  fromPlace,
  toPlace,
  onSelectFromPlace,
  onSelectToPlace,
  onUseMyLocationAsFrom,
  onSwapPlaces,
  pickMode,
  onSetPickMode,
  routes,
  selectedRouteKind,
  onSelectRouteKind,
  routeLoading,
  routeError,
  onRetryRoute,
  isNavigating,
  onStartNavigation,
  voiceEnabled,
  onToggleVoice,
  unitSystem,
  onToggleUnitSystem,
  incidents,
  onOpenReportModal,
  onFocusLocation,
  onConfirmIncident,
  onResolveIncident,
  favorites,
  onOpenSaveFavorite,
  onNavigateToFavorite,
  onDeleteFavorite,
  history,
  onReplayHistory,
  onDeleteHistory,
  onNotify,
}: NavigationPanelProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const [fromQuery, setFromQuery] = useState(fromPlace?.name || '');
  const [toQuery, setToQuery] = useState(toPlace?.name || '');
  const [activeField, setActiveField] = useState<'from' | 'to' | null>(null);
  const [suggestions, setSuggestions] = useState<PlaceResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [incidentFilter, setIncidentFilter] = useState<IncidentType | 'all'>('all');
  const [isListening, setIsListening] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);

  // Sync external place selections into input fields
  useEffect(() => {
    setFromQuery(fromPlace?.name || '');
  }, [fromPlace]);

  useEffect(() => {
    setToQuery(toPlace?.name || '');
  }, [toPlace]);

  // Debounced geocoding search
  useEffect(() => {
    if (!activeField) return;
    const raw = activeField === 'from' ? fromQuery : toQuery;
    const selectedName = activeField === 'from' ? fromPlace?.name : toPlace?.name;
    const trimmed = raw.trim();

    if (trimmed.length < 2 || trimmed === selectedName) {
      setSuggestions([]);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await searchPlaces(
          trimmed,
          userPosition ? { lat: userPosition.lat, lng: userPosition.lng } : undefined
        );
        if (!cancelled) {
          setSuggestions(res.results);
          setSearchLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setSuggestions([]);
          setSearchError(err instanceof Error ? err.message : 'Ошибка поиска адреса.');
          setSearchLoading(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeField, fromQuery, toQuery, fromPlace?.name, toPlace?.name, userPosition]);

  const handleSelectSuggestion = (place: PlaceResult) => {
    if (activeField === 'from') {
      onSelectFromPlace(place);
      setFromQuery(place.name);
    } else {
      onSelectToPlace(place);
      setToQuery(place.name);
    }
    setActiveField(null);
    setSuggestions([]);
    onFocusLocation(place.lat, place.lng, 13);
  };

  const handleVoiceDestination = () => {
    if (isListening && stopVoiceRef.current) {
      stopVoiceRef.current();
      stopVoiceRef.current = null;
      setIsListening(false);
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      onNotify('warning', 'Голосовой поиск не поддерживается вашим браузером.');
      return;
    }
    setIsListening(true);
    setActiveField('to');
    setMobileExpanded(true);
    stopVoiceRef.current = startVoiceSearch(
      (transcript) => {
        setToQuery(transcript);
        setActiveField('to');
      },
      (msg) => {
        onNotify('error', msg);
      },
      () => {
        setIsListening(false);
        stopVoiceRef.current = null;
      },
      'ru-RU'
    );
  };

  const activeRoute =
    routes.find((r) => r.kind === selectedRouteKind) || routes[0] || null;

  const filteredIncidents =
    incidentFilter === 'all'
      ? incidents
      : incidents.filter((i) => i.type === incidentFilter);

  return (
    <aside
      className={`
        fixed z-[550] bg-[#0B0F17]/96 backdrop-blur-xl border-slate-800/90 shadow-2xl flex flex-col
        md:top-0 md:left-0 md:bottom-0 md:w-[400px] md:border-r md:rounded-none
        bottom-0 left-0 right-0 border-t rounded-t-3xl md:rounded-t-none
        transition-[max-height] duration-200 ease-out
        ${mobileExpanded ? 'max-h-[82dvh] h-[82dvh] md:h-full md:max-h-none' : 'max-h-[76px] md:max-h-none md:h-full'}
      `}
    >
      {/* Mobile collapsed grabber / quick header */}
      <div className="md:hidden px-4 pt-2 pb-2.5 flex items-center justify-between gap-2 shrink-0 border-b border-slate-800/70">
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          className="flex-1 min-h-[44px] flex items-center gap-3 text-left cursor-pointer min-w-0"
        >
          <DriveXLogo compact />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">
              {toPlace
                ? toPlace.name
                : isNavigating
                ? 'Навигация активна'
                : 'Куда поедем?'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {activeRoute
                ? `${formatDistance(activeRoute.distanceMeters, unitSystem)} · ${formatDuration(activeRoute.durationSeconds)}`
                : 'Нажмите для поиска адреса и маршрута'}
            </p>
          </div>
          {mobileExpanded ? (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          ) : (
            <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenReportModal}
          aria-label="Сообщить о дорожном событии"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <AlertTriangle className="w-4 h-4" />
        </button>
      </div>

      {/* Desktop Top Header */}
      <div className="hidden md:flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/90 shrink-0">
        <DriveXLogo />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleUnitSystem}
            title="Единицы измерения"
            className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-mono-tabular text-slate-300 cursor-pointer transition-colors whitespace-nowrap"
          >
            {unitSystem === 'metric' ? 'КМ' : 'MI'}
          </button>

          <button
            type="button"
            onClick={onToggleVoice}
            title={voiceEnabled ? 'Голосовой помощник включён' : 'Голосовой помощник выключен'}
            aria-label="Переключить голос"
            className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
              voiceEnabled
                ? 'bg-blue-600/15 border-blue-500/40 text-blue-400'
                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {authLoading ? (
            <div className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Выйти (${user.displayName || user.email || 'Аккаунт'})`}
              className="min-h-[36px] pl-1.5 pr-2.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 flex items-center gap-2 cursor-pointer transition-colors"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Профиль'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-md object-cover"
                />
              ) : (
                <div className="w-6 h-6 rounded-md bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                  {(user.displayName || 'D')[0].toUpperCase()}
                </div>
              )}
              <LogOut className="w-3.5 h-3.5 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[36px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        className={`${
          mobileExpanded ? 'flex' : 'hidden md:flex'
        } items-center gap-1 px-3 py-2 border-b border-slate-800/80 bg-[#080B12]/60 shrink-0`}
      >
        {(
          [
            { id: 'route', label: 'Маршрут', icon: RouteIcon },
            { id: 'incidents', label: 'События', icon: AlertTriangle, count: incidents.length },
            { id: 'favorites', label: 'Места', icon: Star },
            { id: 'history', label: 'История', icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex-1 min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {'count' in tab && tab.count > 0 && (
                <span
                  className={`font-mono-tabular text-[10px] ${
                    isActive ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Panel Scrollable Body */}
      <div
        className={`${
          mobileExpanded ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col overflow-y-auto drivex-scroll p-4 space-y-4`}
      >
        {/* Mobile utility row (Auth / Voice / Units) */}
        <div className="flex md:hidden items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleVoice}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                voiceEnabled
                  ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{voiceEnabled ? 'Голос вкл.' : 'Голос выкл.'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleUnitSystem}
              className="min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-tabular text-slate-300 cursor-pointer"
            >
              {unitSystem === 'metric' ? 'КМ / Ч' : 'МИЛИ / Ч'}
            </button>
          </div>
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Выйти</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[38px] px-3 rounded-xl bg-blue-600 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти</span>
            </button>
          )}
        </div>

        {/* TAB 1: ROUTE & SEARCH */}
        {activeTab === 'route' && (
          <div className="space-y-4">
            {/* Search Inputs Card */}
            <div className="relative bg-[#111723] border border-slate-800 rounded-2xl p-3 space-y-2.5">
              {/* Origin Input */}
              <div className="relative flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-blue-600/20 border border-blue-500/60 text-blue-400 text-[11px] font-bold flex items-center justify-center shrink-0">
                  A
                </div>
                <input
                  type="text"
                  value={fromQuery}
                  onFocus={() => setActiveField('from')}
                  onChange={(e) => {
                    setFromQuery(e.target.value);
                    setActiveField('from');
                  }}
                  placeholder="Откуда: улица, город или GPS"
                  className="flex-1 min-h-[42px] bg-[#080B12] border border-slate-800 focus:border-blue-500 focus:outline-none rounded-xl px-3 pr-20 text-sm text-white placeholder:text-slate-500"
                />
                <div className="absolute right-1.5 flex items-center gap-1">
                  {fromQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromQuery('');
                        onSelectFromPlace(null);
                      }}
                      aria-label="Очистить точку старта"
                      className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (userPosition) {
                        onUseMyLocationAsFrom();
                      } else {
                        onRequestGeolocation();
                      }
                    }}
                    title="Использовать моё местоположение"
                    aria-label="Моё местоположение как старт"
                    className="min-h-[34px] min-w-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-400 flex items-center justify-center cursor-pointer"
                  >
                    {isLocating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetPickMode(pickMode === 'from' ? 'none' : 'from')}
                    title="Выбрать точку старта на карте"
                    aria-label="Выбрать старт на карте"
                    className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                      pickMode === 'from'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Swap divider */}
              <div className="flex items-center gap-2 pl-8">
                <div className="h-px flex-1 bg-slate-800/80" />
                <button
                  type="button"
                  onClick={onSwapPlaces}
                  title="Поменять точки местами"
                  aria-label="Поменять Откуда и Куда местами"
                  className="min-h-[30px] min-w-[30px] rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Destination Input */}
              <div className="relative flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-600 text-slate-200 text-[11px] font-bold flex items-center justify-center shrink-0">
                  B
                </div>
                <input
                  type="text"
                  value={toQuery}
                  onFocus={() => setActiveField('to')}
                  onChange={(e) => {
                    setToQuery(e.target.value);
                    setActiveField('to');
                  }}
                  placeholder="Куда: введите адрес в любой стране мира"
                  className="flex-1 min-h-[42px] bg-[#080B12] border border-slate-800 focus:border-blue-500 focus:outline-none rounded-xl px-3 pr-20 text-sm text-white placeholder:text-slate-500"
                />
                <div className="absolute right-1.5 flex items-center gap-1">
                  {toQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setToQuery('');
                        onSelectToPlace(null);
                      }}
                      aria-label="Очистить пункт назначения"
                      className="min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleVoiceDestination}
                    title="Голосовой поиск адреса"
                    aria-label="Голосовой поиск адреса"
                    className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                      isListening
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetPickMode(pickMode === 'to' ? 'none' : 'to')}
                    title="Выбрать пункт назначения на карте"
                    aria-label="Выбрать назначение на карте"
                    className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                      pickMode === 'to'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Autocomplete Suggestions Dropdown */}
              {activeField && (searchLoading || searchError || suggestions.length > 0) && (
                <div className="mt-2 bg-[#080B12] border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/80 max-h-64 overflow-y-auto drivex-scroll">
                  {searchLoading && (
                    <div className="px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                      <span>Поиск адресов по карте мира...</span>
                    </div>
                  )}

                  {!searchLoading && searchError && (
                    <div className="px-3.5 py-3 text-xs text-red-400">
                      {searchError}
                    </div>
                  )}

                  {!searchLoading &&
                    !searchError &&
                    suggestions.map((place) => (
                      <button
                        key={place.id}
                        type="button"
                        onClick={() => handleSelectSuggestion(place)}
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-left hover:bg-slate-800/70 flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-white truncate">
                            {place.name}
                          </p>
                          <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                            {place.displayName}
                          </p>
                        </div>
                      </button>
                    ))}
                </div>
              )}

              {/* Quick actions for selected destination */}
              {toPlace && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-400 truncate max-w-[210px]">
                    Точка B: {toPlace.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSaveFavorite(toPlace)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-amber-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>В избранное</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quick Favorites Shortcut Strip */}
            {favorites.length > 0 && !activeRoute && !routeLoading && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-400">Быстрый выезд в избранное</p>
                <div className="flex flex-wrap gap-2">
                  {favorites.slice(0, 4).map((fav) => (
                    <button
                      key={fav.id}
                      type="button"
                      onClick={() => onNavigateToFavorite(fav)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111723] border border-slate-800 hover:border-blue-500/50 text-xs font-medium text-slate-200 flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <FavoriteCategoryIcon category={fav.category} />
                      <span className="truncate max-w-[130px]">{fav.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Route Loading / Error / Options */}
            {routeLoading && (
              <div className="bg-[#111723] border border-slate-800 rounded-2xl p-4 flex items-center gap-3">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-white">Расчёт оптимальных маршрутов</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Сравниваем самый быстрый и самый короткий пути...
                  </p>
                </div>
              </div>
            )}

            {!routeLoading && routeError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 space-y-2.5">
                <p className="text-xs text-red-300 leading-relaxed">{routeError}</p>
                <button
                  type="button"
                  onClick={onRetryRoute}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-xs font-medium text-red-200 cursor-pointer"
                >
                  Повторить расчёт
                </button>
              </div>
            )}

            {!routeLoading && routes.length > 0 && (
              <div className="space-y-3">
                {/* Fastest vs Shortest Selector */}
                <div className="grid grid-cols-1 gap-2">
                  {routes.map((route) => {
                    const isSelected = activeRoute?.id === route.id;
                    return (
                      <button
                        key={route.id}
                        type="button"
                        onClick={() => onSelectRouteKind(route.kind)}
                        className={`w-full p-3.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/15 border-blue-500 shadow-lg shadow-blue-900/10'
                            : 'bg-[#111723] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-semibold text-white block truncate">
                              {route.label}
                            </span>
                            {route.subtitle && (
                              <span className="text-[11px] text-slate-400 block truncate">
                                {route.subtitle}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-tabular text-base font-bold text-blue-400 shrink-0">
                            {formatDuration(route.durationSeconds)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1 text-xs text-slate-400 font-mono-tabular">
                          <span>
                            {formatDistance(route.distanceMeters, unitSystem)} · Прибытие в{' '}
                            {formatArrivalTime(route.durationSeconds)}
                          </span>
                          <span>{route.steps.length} маневр.</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Road flow legend */}
                <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
                  <span>Профиль скорости дороги:</span>
                  <div className="flex items-center gap-2.5">
                    <span className="text-blue-400">Свободно</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400">Плотно</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-red-400">Замедление</span>
                  </div>
                </div>

                {/* Primary Navigation Actions */}
                {!isNavigating && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartNavigation(false)}
                      className="flex-1 min-h-[48px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 cursor-pointer transition-colors"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>Начать навигацию</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartNavigation(true)}
                      title="Запустить демонстрационную поездку по маршруту"
                      className="min-h-[48px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 text-blue-400" />
                      <span>Демо</span>
                    </button>
                  </div>
                )}

                {/* Turn-by-Turn Steps Accordion */}
                {activeRoute && activeRoute.steps.length > 0 && (
                  <div className="bg-[#111723] border border-slate-800 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setStepsExpanded((v) => !v)}
                      className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-slate-800/50 cursor-pointer"
                    >
                      <span>Пошаговый список манёвров ({activeRoute.steps.length})</span>
                      {stepsExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {stepsExpanded && (
                      <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto drivex-scroll border-t border-slate-800/80">
                        {activeRoute.steps.map((step, idx) => (
                          <button
                            key={`${idx}-${step.maneuverType}`}
                            type="button"
                            onClick={() => onFocusLocation(step.location[0], step.location[1], 16)}
                            className="w-full px-3.5 py-2.5 flex items-start gap-3 text-left hover:bg-slate-800/40 cursor-pointer transition-colors"
                          >
                            <div className="w-7 h-7 rounded-lg bg-slate-800 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                              <ManeuverIcon
                                type={step.maneuverType}
                                modifier={step.maneuverModifier}
                                className="w-4 h-4"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-slate-100 leading-snug">
                                {step.instruction}
                              </p>
                              <p className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                                {formatDistance(step.distanceMeters, unitSystem)} ·{' '}
                                {formatDuration(step.durationSeconds)}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Empty / Initial state helper */}
            {!routeLoading && !routeError && routes.length === 0 && (
              <div className="bg-[#111723]/70 border border-slate-800/80 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Search className="w-4 h-4 text-blue-400" />
                  <span>Международный поиск и маршруты</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Введите адрес в любой стране мира или нажмите прямо на карту, чтобы построить самый быстрый или короткий маршрут.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ROAD INCIDENTS */}
        {activeTab === 'incidents' && (
          <div className="space-y-3.5">
            <button
              type="button"
              onClick={onOpenReportModal}
              className="w-full min-h-[46px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg shadow-red-600/20"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Сообщить о ДТП или опасности</span>
            </button>

            {/* Filter controls */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 drivex-scroll">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'accident', label: 'ДТП' },
                  { id: 'hazard', label: 'Опасность' },
                  { id: 'roadwork', label: 'Работы' },
                  { id: 'traffic', label: 'Пробка' },
                  { id: 'camera', label: 'Камеры' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setIncidentFilter(f.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    incidentFilter === f.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#111723] border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredIncidents.length === 0 ? (
              <div className="bg-[#111723] border border-slate-800 rounded-2xl p-5 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">Активных событий нет</p>
                <p className="text-xs text-slate-400">
                  Если заметили ДТП, ремонт или затор на дороге, отметьте его на карте.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredIncidents.map((inc) => {
                  const meta = getIncidentMeta(inc.type);
                  return (
                    <div
                      key={inc.id}
                      className="bg-[#111723] border border-slate-800 rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span className={`${meta.textClass} font-semibold`}>
                              {meta.shortLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(inc.createdAtMs)}</span>
                            {inc.isLocalOnly && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Локально</span>
                              </>
                            )}
                          </div>
                          <h4 className="text-sm font-semibold text-white mt-0.5 truncate">
                            {inc.title}
                          </h4>
                          {inc.description && (
                            <p className="text-xs text-slate-400 line-clamp-2 mt-1">
                              {inc.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onFocusLocation(inc.lat, inc.lng, 15)}
                          className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-blue-400" />
                          <span>На карте</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onConfirmIncident(inc)}
                          className="min-h-[36px] px-3 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-xs font-medium text-blue-300 flex items-center gap-1.5 cursor-pointer"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{inc.confirmations}</span>
                        </button>

                        {(inc.isLocalOnly || (user && inc.reporterUid === user.uid)) && (
                          <button
                            type="button"
                            onClick={() => onResolveIncident(inc)}
                            className="ml-auto min-h-[36px] px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-medium text-emerald-300 cursor-pointer"
                          >
                            Устранено
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: FAVORITES */}
        {activeTab === 'favorites' && (
          <div className="space-y-3">
            {toPlace && (
              <button
                type="button"
                onClick={() => onOpenSaveFavorite(toPlace)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/40 text-blue-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bookmark className="w-4 h-4" />
                <span>Сохранить точку «{toPlace.name}»</span>
              </button>
            )}

            {favorites.length === 0 ? (
              <div className="bg-[#111723] border border-slate-800 rounded-2xl p-5 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">Избранных мест пока нет</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Найдите адрес или нажмите на любую точку на карте, чтобы сохранить Дом, Работу или любимое место.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {favorites.map((fav) => (
                  <div
                    key={fav.id}
                    className="bg-[#111723] border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigateToFavorite(fav)}
                      className="flex-1 min-w-0 flex items-start gap-3 text-left cursor-pointer group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-slate-800/90 flex items-center justify-center shrink-0 mt-0.5">
                        <FavoriteCategoryIcon category={fav.category} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white group-hover:text-blue-400 transition-colors truncate">
                          {fav.label}
                        </p>
                        <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                          {fav.address}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onNavigateToFavorite(fav)}
                        title="Построить маршрут"
                        aria-label={`Построить маршрут к ${fav.label}`}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Navigation className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFavorite(fav.id)}
                        title="Удалить"
                        aria-label={`Удалить ${fav.label}`}
                        className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-800 text-slate-500 hover:text-red-400 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: ROUTE HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-2.5">
            {history.length === 0 ? (
              <div className="bg-[#111723] border border-slate-800 rounded-2xl p-5 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">История маршрутов пуста</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Запущенные поездки автоматически сохраняются здесь для быстрого повторного запуска.
                </p>
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#111723] border border-slate-800 rounded-2xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>{formatRelativeTime(item.createdAtMs)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.routeType === 'shortest' ? 'Короткий' : 'Быстрый'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 truncate">
                        От: <span className="text-slate-200">{item.fromName}</span>
                      </p>
                      <p className="text-sm font-semibold text-white truncate">
                        До: {item.toName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteHistory(item.id)}
                      aria-label="Удалить запись из истории"
                      className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-slate-800 text-slate-500 hover:text-red-400 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                    <span className="font-mono-tabular text-xs text-slate-300">
                      {formatDistance(item.distanceMeters, unitSystem)} ·{' '}
                      {formatDuration(item.durationSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReplayHistory(item)}
                      className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Повторить</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
