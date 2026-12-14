import { useState, type FormEvent } from 'react';
import { AlertTriangle, Crosshair, Loader2, MapPin, X } from 'lucide-react';
import type { IncidentSeverity, IncidentType } from '../types/navigation';
import { getIncidentMeta } from '../utils/format';

interface IncidentModalProps {
  initialLat: number;
  initialLng: number;
  onClose: () => void;
  onPickFromMap: () => void;
  onSubmit: (payload: {
    type: IncidentType;
    severity: IncidentSeverity;
    title: string;
    description: string;
    lat: number;
    lng: number;
  }) => Promise<void>;
  isGuest: boolean;
  onSignIn: () => void;
}

const INCIDENT_TYPES: { id: IncidentType; defaultTitle: string }[] = [
  { id: 'accident', defaultTitle: 'ДТП на участке дороги' },
  { id: 'hazard', defaultTitle: 'Опасность на проезжей части' },
  { id: 'roadwork', defaultTitle: 'Дорожные работы и сужение' },
  { id: 'traffic', defaultTitle: 'Сильный затор / пробка' },
  { id: 'camera', defaultTitle: 'Камера контроля скорости' },
];

export function IncidentModal({
  initialLat,
  initialLng,
  onClose,
  onPickFromMap,
  onSubmit,
  isGuest,
  onSignIn,
}: IncidentModalProps) {
  const [type, setType] = useState<IncidentType>('accident');
  const [severity, setSeverity] = useState<IncidentSeverity>('medium');
  const [title, setTitle] = useState('ДТП на участке дороги');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectType = (nextType: IncidentType) => {
    const prevDefault = INCIDENT_TYPES.find((t) => t.id === type)?.defaultTitle;
    const nextDefault = INCIDENT_TYPES.find((t) => t.id === nextType)?.defaultTitle || '';
    setType(nextType);
    if (!title.trim() || title === prevDefault) {
      setTitle(nextDefault);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Укажите краткое название дорожного события.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        severity,
        title: title.trim(),
        description: description.trim(),
        lat: initialLat,
        lng: initialLng,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить событие.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[700] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111723] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white">Сообщить о событии</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isGuest && (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-slate-300 flex items-center justify-between gap-2">
              <span>
                Без входа событие сохранится локально. Войдите, чтобы оно стало видно всем водителям.
              </span>
              <button
                type="button"
                onClick={onSignIn}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium shrink-0 cursor-pointer"
              >
                Войти
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              Тип события
            </label>
            <div className="grid grid-cols-2 gap-2">
              {INCIDENT_TYPES.map((item) => {
                const meta = getIncidentMeta(item.id);
                const active = type === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectType(item.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors cursor-pointer ${
                      active
                        ? `${meta.bgClass} ${meta.textClass}`
                        : 'bg-[#080B12] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              Степень влияния на движение
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'low', label: 'Низкая' },
                  { id: 'medium', label: 'Средняя' },
                  { id: 'high', label: 'Критическая' },
                ] as const
              ).map((sev) => (
                <button
                  key={sev.id}
                  type="button"
                  onClick={() => setSeverity(sev.id)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    severity === sev.id
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#080B12] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {sev.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="incident-title" className="block text-xs font-medium text-slate-400 mb-1.5">
              Заголовок
            </label>
            <input
              id="incident-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: ДТП в правом ряду"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080B12] border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label htmlFor="incident-desc" className="block text-xs font-medium text-slate-400 mb-1.5">
              Комментарий для водителей (необязательно)
            </label>
            <textarea
              id="incident-desc"
              rows={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Какая полоса перекрыта, объезд и детали..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#080B12] border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="font-mono-tabular text-xs text-slate-300 truncate">
                {initialLat.toFixed(5)}, {initialLng.toFixed(5)}
              </span>
            </div>
            <button
              type="button"
              onClick={onPickFromMap}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-blue-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Указать на карте</span>
            </button>
          </div>

          {error && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer transition-colors"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Отправить</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
