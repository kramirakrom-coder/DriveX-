import { useState, type FormEvent } from 'react';
import { Bookmark, Briefcase, Fuel, Home, Loader2, ParkingCircle, Star, X } from 'lucide-react';
import type { FavoriteCategory, PlaceResult } from '../types/navigation';

interface FavoriteModalProps {
  place: PlaceResult;
  onClose: () => void;
  onSave: (payload: {
    label: string;
    category: FavoriteCategory;
    address: string;
    lat: number;
    lng: number;
  }) => Promise<void>;
}

const CATEGORIES: { id: FavoriteCategory; label: string; icon: typeof Star }[] = [
  { id: 'home', label: 'Дом', icon: Home },
  { id: 'work', label: 'Работа', icon: Briefcase },
  { id: 'parking', label: 'Парковка', icon: ParkingCircle },
  { id: 'fuel', label: 'АЗС', icon: Fuel },
  { id: 'favorite', label: 'Место', icon: Star },
];

export function FavoriteModal({ place, onClose, onSave }: FavoriteModalProps) {
  const [label, setLabel] = useState(place.name);
  const [category, setCategory] = useState<FavoriteCategory>('favorite');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setError('Введите название места.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({
        label: label.trim(),
        category,
        address: place.displayName,
        lat: place.lat,
        lng: place.lng,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить место.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[700] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111723] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Bookmark className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white">Сохранить в избранное</h3>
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
          <div>
            <label htmlFor="fav-label" className="block text-xs font-medium text-slate-400 mb-1.5">
              Название
            </label>
            <input
              id="fav-label"
              type="text"
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#080B12] border border-slate-800 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              Категория
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategory(cat.id);
                      if (cat.id === 'home' || cat.id === 'work') {
                        setLabel(cat.label);
                      }
                    }}
                    className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-[#080B12] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="text-xs text-slate-400 bg-[#080B12] border border-slate-800 rounded-xl p-3">
            {place.displayName}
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
              className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Сохранить</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
