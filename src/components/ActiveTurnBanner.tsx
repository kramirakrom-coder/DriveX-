import {
  Play,
  Pause,
  Square,
  Volume2,
  VolumeX,
  Repeat,
  ChevronRight,
} from 'lucide-react';
import type { RouteStep, UnitSystem } from '../types/navigation';
import { formatArrivalTime, formatDistance, formatDuration } from '../utils/format';
import { ManeuverIcon } from './ManeuverIcon';

interface ActiveTurnBannerProps {
  currentStep: RouteStep;
  nextStep: RouteStep | null;
  distanceToNextStepMeters: number;
  remainingDistanceMeters: number;
  remainingDurationSeconds: number;
  currentSpeedKmh: number | null;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onRepeatVoice: () => void;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  onStopNavigation: () => void;
  unitSystem: UnitSystem;
}

export function ActiveTurnBanner({
  currentStep,
  nextStep,
  distanceToNextStepMeters,
  remainingDistanceMeters,
  remainingDurationSeconds,
  currentSpeedKmh,
  voiceEnabled,
  onToggleVoice,
  onRepeatVoice,
  isSimulating,
  onToggleSimulation,
  onStopNavigation,
  unitSystem,
}: ActiveTurnBannerProps) {
  return (
    <div className="absolute top-3 left-3 right-3 md:left-[420px] md:right-16 z-[520] pointer-events-none flex flex-col gap-2 max-w-2xl">
      {/* Primary Turn-by-Turn HUD Card */}
      <div className="pointer-events-auto bg-[#0D1320]/96 border border-blue-500/40 rounded-2xl shadow-2xl backdrop-blur-md overflow-hidden">
        <div className="p-3.5 md:p-4 flex items-center gap-3.5">
          <div className="w-12 h-12 md:w-14 md:h-14 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-blue-600/30">
            <ManeuverIcon
              type={currentStep.maneuverType}
              modifier={currentStep.maneuverModifier}
              className="w-7 h-7"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="font-mono-tabular text-lg md:text-xl font-bold text-blue-400">
                {formatDistance(distanceToNextStepMeters, unitSystem)}
              </span>
              {currentStep.streetName && (
                <span className="text-xs text-slate-400 truncate">
                  {currentStep.streetName}
                </span>
              )}
            </div>
            <p className="text-sm md:text-base font-semibold text-white leading-snug line-clamp-2 mt-0.5">
              {currentStep.instruction}
            </p>
          </div>

          {/* Speedometer & Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex flex-col items-center justify-center px-3 py-1.5 rounded-xl bg-[#080B12] border border-slate-800 min-w-[64px]">
              <span className="font-mono-tabular text-base font-bold text-white leading-none">
                {currentSpeedKmh !== null ? Math.round(currentSpeedKmh) : 0}
              </span>
              <span className="text-[10px] text-slate-400 mt-0.5">
                {unitSystem === 'imperial' ? 'миль/ч' : 'км/ч'}
              </span>
            </div>

            <button
              type="button"
              onClick={onRepeatVoice}
              title="Повторить голосовую подсказку"
              aria-label="Повторить голосовую подсказку"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Repeat className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? 'Выключить голос' : 'Включить голос'}
              aria-label={voiceEnabled ? 'Выключить голос' : 'Включить голос'}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30'
                  : 'bg-slate-800/80 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Next maneuver & Telemetry Strip */}
        <div className="px-3.5 md:px-4 py-2 bg-[#080B12]/90 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 text-slate-300 font-mono-tabular">
            <span>
              Осталось: <strong className="text-white">{formatDistance(remainingDistanceMeters, unitSystem)}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              <strong className="text-white">{formatDuration(remainingDurationSeconds)}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              Прибытие <strong className="text-blue-400">{formatArrivalTime(remainingDurationSeconds)}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onToggleSimulation}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isSimulating
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              {isSimulating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isSimulating ? 'Пауза демо' : 'Демо-поездка'}</span>
            </button>

            <button
              type="button"
              onClick={onStopNavigation}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Завершить</span>
            </button>
          </div>
        </div>
      </div>

      {/* Upcoming Next Step Preview */}
      {nextStep && (
        <div className="pointer-events-auto self-start inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0D1320]/90 border border-slate-800 text-xs text-slate-300 backdrop-blur-md shadow-lg">
          <span className="text-slate-400">Далее</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          <ManeuverIcon
            type={nextStep.maneuverType}
            modifier={nextStep.maneuverModifier}
            className="w-3.5 h-3.5 text-blue-400 shrink-0"
          />
          <span className="truncate max-w-[240px] sm:max-w-[360px]">{nextStep.instruction}</span>
        </div>
      )}
    </div>
  );
}
