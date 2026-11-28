import React from 'react';
import {
  Cross,
  Fuel,
  Loader2,
  LocateFixed,
  Navigation,
  Phone,
  Pill,
  RefreshCw,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { PointOfInterest, SosCategory } from '../types/map';
import { formatDistance } from '../utils/physics';

interface EmergencySosViewProps {
  activeCategory: SosCategory;
  results: PointOfInterest[];
  loading: boolean;
  usingGps: boolean;
  onSelectCategory: (cat: SosCategory) => void;
  onRefreshGps: () => void;
  onNavigateNow: (poi: PointOfInterest) => void;
  onSelectPoi: (poi: PointOfInterest) => void;
}

const HELPLINES = [
  { num: '112', label: 'All Emergency' },
  { num: '108', label: 'Ambulance' },
  { num: '100', label: 'Police' },
  { num: '102', label: 'Medical' },
];

const SOS_TABS: { id: SosCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'hospital', label: 'Hospitals', icon: <Cross className="w-3.5 h-3.5" /> },
  { id: 'pharmacy', label: 'Pharmacy', icon: <Pill className="w-3.5 h-3.5" /> },
  { id: 'police', label: 'Police', icon: <Shield className="w-3.5 h-3.5" /> },
  { id: 'fuel', label: 'Petrol', icon: <Fuel className="w-3.5 h-3.5" /> },
];

export const EmergencySosView: React.FC<EmergencySosViewProps> = ({
  activeCategory,
  results,
  loading,
  usingGps,
  onSelectCategory,
  onRefreshGps,
  onNavigateNow,
  onSelectPoi,
}) => {
  return (
    <div className="p-4 space-y-4">
      {/* Calm, High-Contrast Emergency Header */}
      <div className="rounded-2xl bg-[#FEF2F2] dark:bg-[#450A0A]/45 border border-[#DC2626]/20 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#DC2626] dark:text-[#F87171] shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                Emergency SOS &amp; Essentials
              </h3>
              <p className="text-[11px] text-[#7F1D1D]/80 dark:text-[#FCA5A5]/80">
                {usingGps ? 'Searching around your live GPS' : 'Searching around current map view'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefreshGps}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#161926] border border-[#DC2626]/20 text-[11px] font-semibold text-[#991B1B] dark:text-[#FCA5A5] flex items-center gap-1.5 hover:bg-[#FEE2E2] dark:hover:bg-[#7F1D1D]/30 cursor-pointer shrink-0"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>Use GPS</span>
          </button>
        </div>

        {/* India National Helplines */}
        <div className="grid grid-cols-4 gap-1.5">
          {HELPLINES.map((h) => (
            <a
              key={h.num}
              href={`tel:${h.num}`}
              className="rounded-xl bg-[#FFFFFF] dark:bg-[#161926] border border-[#DC2626]/18 px-2 py-2 text-center hover:bg-[#FEE2E2] dark:hover:bg-[#7F1D1D]/30 transition-colors"
            >
              <div className="font-mono tabular-nums text-sm font-bold text-[#DC2626] dark:text-[#F87171]">
                {h.num}
              </div>
              <div className="text-[10px] text-[#57534E] dark:text-[#A1A1AA] truncate">
                {h.label}
              </div>
            </a>
          ))}
        </div>
      </div>

      {/* Category Switcher */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#1C2032]">
        {SOS_TABS.map((tab) => {
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectCategory(tab.id)}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-semibold flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#DC2626] text-white shadow-xs'
                  : 'text-[#57534E] dark:text-[#A1A1AA] hover:text-[#1C1917] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Nearest Results */}
      {loading ? (
        <div className="space-y-2.5 py-2">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-20 rounded-xl bg-[#EFECE6] dark:bg-[#1C2032] animate-pulse"
            />
          ))}
          <div className="flex items-center justify-center gap-2 text-xs text-[#78716C] dark:text-[#9CA3AF] pt-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DC2626]" />
            <span>Locating nearest {activeCategory} services…</span>
          </div>
        </div>
      ) : results.length === 0 ? (
        <div className="rounded-xl border border-[#1C1917]/10 dark:border-[#F5F3EE]/10 p-5 text-center space-y-2">
          <p className="text-xs text-[#57534E] dark:text-[#A1A1AA]">
            No {activeCategory} entries found in this immediate radius.
          </p>
          <button
            type="button"
            onClick={() => onSelectCategory(activeCategory)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3730A3] dark:text-[#818CF8] hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry search</span>
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#1C1917]/8 dark:divide-[#F5F3EE]/8 border-t border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8">
          {results.slice(0, 12).map((poi) => (
            <div key={poi.id} className="py-3 flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectPoi(poi)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                  {poi.name}
                </div>
                <div className="text-xs text-[#57534E] dark:text-[#9CA3AF] truncate mt-0.5">
                  {poi.tags.address || `${poi.lat.toFixed(4)}, ${poi.lng.toFixed(4)}`}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#78716C] dark:text-[#9CA3AF] mt-1">
                  {poi.distanceMeters !== undefined && (
                    <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                      {formatDistance(poi.distanceMeters)}
                    </span>
                  )}
                  {poi.tags.openingHours && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          poi.tags.openNow ? 'text-[#15803D] dark:text-[#4ADE80] font-medium' : ''
                        }
                      >
                        {poi.tags.openingHours}
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {poi.tags.phone && (
                  <a
                    href={`tel:${poi.tags.phone}`}
                    title={`Call ${poi.name}`}
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-[#1C1917]/12 dark:border-[#F5F3EE]/14 flex items-center justify-center text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateNow(poi)}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Route</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
