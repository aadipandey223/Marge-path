import React from 'react';
import {
  AdjustedRouteMetrics,
  FuelCostConfig,
  RouteOption,
} from '../types/map';
import {
  calculateFuelEstimate,
  formatDistance,
  formatDuration,
} from '../utils/physics';

interface RouteCompareGridProps {
  routes: RouteOption[];
  routeMetricsList: (AdjustedRouteMetrics | null)[];
  selectedRouteIndex: number;
  fuelConfig: FuelCostConfig;
  onSelectRoute: (idx: number) => void;
}

export const RouteCompareGrid: React.FC<RouteCompareGridProps> = ({
  routes,
  routeMetricsList,
  selectedRouteIndex,
  fuelConfig,
  onSelectRoute,
}) => {
  if (routes.length < 2) return null;

  const rows = routes.map((rt, idx) => {
    const metrics = routeMetricsList[idx];
    const durationSec = metrics?.adjustedDurationSec ?? rt.defaultDurationSec;
    const delayMin = Math.round((rt.trafficDelaySec ?? 0) / 60);
    const fuel = calculateFuelEstimate(rt.distanceMeters, fuelConfig, null, false);
    return {
      idx,
      rt,
      durationSec,
      delayMin,
      fuelInr: fuel.totalCostInr,
    };
  });

  const minDur = Math.min(...rows.map((r) => r.durationSec));
  const minFuel = Math.min(...rows.map((r) => r.fuelInr));
  const minDelay = Math.min(...rows.map((r) => r.delayMin));

  return (
    <div className="rounded-2xl border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 overflow-hidden bg-[#FFFFFF] dark:bg-[#161926]">
      <div className="px-3.5 py-2.5 bg-[#FAF8F4] dark:bg-[#121520] border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 flex items-center justify-between">
        <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
          Side-by-Side Route Comparison
        </span>
        <span className="text-[11px] text-[#78716C] dark:text-[#9CA3AF]">
          Tap a column to select
        </span>
      </div>

      <div className="overflow-x-auto no-scrollbar">
        <div
          className="grid divide-x divide-[#1C1917]/8 dark:divide-[#F5F3EE]/8 min-w-full"
          style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(112px, 1fr))` }}
        >
          {rows.map(({ idx, rt, durationSec, delayMin, fuelInr }) => {
            const isSelected = idx === selectedRouteIndex;
            const isFastest = durationSec === minDur;
            const isCheapest = fuelInr === minFuel;
            const isLeastTraffic = delayMin === minDelay;

            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => onSelectRoute(idx)}
                className={`p-3 text-left transition-colors cursor-pointer space-y-2 ${
                  isSelected
                    ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/25'
                    : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                }`}
              >
                <div>
                  <div className="text-[11px] font-semibold text-[#3730A3] dark:text-[#818CF8]">
                    Route {idx + 1}
                    {isSelected ? ' · Active' : ''}
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F3EE] mt-0.5">
                    {formatDuration(durationSec)}
                  </div>
                  <div className="text-[11px] font-medium text-[#15803D] dark:text-[#4ADE80] min-h-[16px]">
                    {isFastest ? 'Fastest' : isCheapest ? 'Lowest fuel' : isLeastTraffic ? 'Least traffic' : ''}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 text-[11px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#78716C] dark:text-[#9CA3AF]">Distance</span>
                    <span className="font-mono tabular-nums font-medium text-[#1C1917] dark:text-[#F5F3EE]">
                      {formatDistance(rt.distanceMeters)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#78716C] dark:text-[#9CA3AF]">Traffic</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        delayMin >= 8
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : delayMin > 0
                          ? 'text-[#D97706]'
                          : 'text-[#15803D] dark:text-[#4ADE80]'
                      }`}
                    >
                      {delayMin > 0 ? `+${delayMin}m` : 'Clear'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#78716C] dark:text-[#9CA3AF]">Est. cost</span>
                    <span className="font-mono tabular-nums font-medium text-[#1C1917] dark:text-[#F5F3EE]">
                      ₹{Math.round(fuelInr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#78716C] dark:text-[#9CA3AF]">Tolls</span>
                    <span className="font-medium text-[#1C1917] dark:text-[#F5F3EE]">
                      {rt.hasTollRoad ? 'Tolls' : 'Free'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
