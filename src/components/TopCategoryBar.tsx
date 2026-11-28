import React from 'react';
import {
  Bed,
  Car,
  Coffee,
  Cross,
  Fuel,
  Landmark,
  Loader2,
  Pill,
  RefreshCw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Store,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';
import { PoiCategory } from '../types/map';
import { POI_CATEGORIES } from '../data/presets';

interface TopCategoryBarProps {
  activeCategory: PoiCategory | null;
  loading: boolean;
  areaStale: boolean;
  mapZoom: number;
  hidden?: boolean;
  onSelectCategory: (cat: PoiCategory) => void;
  onSearchThisArea: () => void;
}

const CATEGORY_ICONS: Record<PoiCategory, React.ReactNode> = {
  all_shops: <Store className="w-3.5 h-3.5" />,
  ev_charging: <Zap className="w-3.5 h-3.5" />,
  fuel: <Fuel className="w-3.5 h-3.5" />,
  general_store: <ShoppingCart className="w-3.5 h-3.5" />,
  restaurant: <Utensils className="w-3.5 h-3.5" />,
  pharmacy: <Pill className="w-3.5 h-3.5" />,
  mall: <ShoppingBag className="w-3.5 h-3.5" />,
  cafe: <Coffee className="w-3.5 h-3.5" />,
  hospital: <Cross className="w-3.5 h-3.5" />,
  police: <Shield className="w-3.5 h-3.5" />,
  atm: <Wallet className="w-3.5 h-3.5" />,
  hotel: <Bed className="w-3.5 h-3.5" />,
  parking: <Car className="w-3.5 h-3.5" />,
  landmark: <Landmark className="w-3.5 h-3.5" />,
};

export const TopCategoryBar: React.FC<TopCategoryBarProps> = ({
  activeCategory,
  loading,
  areaStale,
  mapZoom,
  hidden = false,
  onSelectCategory,
  onSearchThisArea,
}) => {
  if (hidden) return null;

  return (
    <div className="fixed top-[72px] left-3 right-3 xl:top-3 xl:left-[424px] xl:right-4 z-25 pointer-events-none flex flex-col items-start gap-2">
      {/* Single-row Google-Maps-style discovery strip */}
      <div className="pointer-events-auto max-w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {POI_CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                isActive
                  ? 'bg-[#3730A3] text-white border-[#3730A3] dark:bg-[#6366F1] dark:border-[#6366F1] shadow-[0_4px_14px_rgba(55,48,163,0.3)]'
                  : 'bg-[#FFFFFF]/95 dark:bg-[#161926]/95 text-[#1C1917] dark:text-[#F5F3EE] border-[#1C1917]/10 dark:border-[#F5F3EE]/12 shadow-[0_2px_10px_rgba(28,25,23,0.08)] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
              }`}
            >
              {loading && isActive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span style={{ color: isActive ? '#ffffff' : cat.color }}>
                  {CATEGORY_ICONS[cat.id]}
                </span>
              )}
              <span>{cat.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Contextual "Search this area" pan-refresh or street-zoom prompt */}
      <div className="w-full flex items-center justify-center xl:justify-start gap-2">
        {activeCategory && areaStale && (
          <button
            type="button"
            onClick={onSearchThisArea}
            disabled={loading}
            className="pointer-events-auto min-h-[38px] px-4 py-1.5 rounded-full bg-[#FFFFFF]/96 dark:bg-[#161926]/96 text-[#3730A3] dark:text-[#A5B4FC] border border-[#3730A3]/25 dark:border-[#6366F1]/35 shadow-[0_6px_20px_rgba(28,25,23,0.14)] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#EEF2FF] dark:hover:bg-[#222638] transition-colors cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Search this area</span>
          </button>
        )}

        {!activeCategory && mapZoom >= 16 && (
          <button
            type="button"
            onClick={() => onSelectCategory('all_shops')}
            className="pointer-events-auto min-h-[38px] px-4 py-1.5 rounded-full bg-[#FFFFFF]/96 dark:bg-[#161926]/96 text-[#1C1917] dark:text-[#F5F3EE] border border-[#1C1917]/12 dark:border-[#F5F3EE]/14 shadow-[0_6px_20px_rgba(28,25,23,0.12)] text-xs font-medium flex items-center gap-1.5 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] transition-colors cursor-pointer"
          >
            <Store className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8]" />
            <span>Show street shops here</span>
          </button>
        )}
      </div>
    </div>
  );
};
