import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  GitBranch,
  Layers,
  LocateFixed,
  Minus,
  Moon,
  Plus,
  Ruler,
  Satellite,
  Sun,
  Mountain,
  Trash2,
  Undo2,
  X,
  Clock,
} from 'lucide-react';
import {
  LiveHazardType,
  MapLayerId,
  ReachableRangeResult,
} from '../types/map';
import { HAZARD_META } from '../data/presets';
import { formatDistance } from '../utils/physics';

interface MapControlsProps {
  mapLayer: MapLayerId;
  trafficOverlayEnabled: boolean;
  trafficConfigured: boolean;
  incidentsEnabled: boolean;
  incidentCount: number;
  measureMode: boolean;
  measureTotalMeters: number;
  measurePointCount: number;
  reportHazardMode: boolean;
  reportHazardType: LiveHazardType;
  reportHazardNote: string;
  reachableRange: ReachableRangeResult | null;
  reachableLoading: boolean;
  mobileSheetOpen: boolean;
  hidden?: boolean;
  onChangeLayer: (layer: MapLayerId) => void;
  onToggleTrafficOverlay: () => void;
  onToggleIncidents: () => void;
  onToggleMeasureMode: () => void;
  onUndoMeasurePoint: () => void;
  onClearMeasure: () => void;
  onToggleReportHazardMode: () => void;
  onChangeReportHazardType: (type: LiveHazardType) => void;
  onChangeReportHazardNote: (note: string) => void;
  onTriggerReachableRange: (mins: 15 | 30 | 60) => void;
  onClearReachableRange: () => void;
  onOpenAlgoLab: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocateMe: () => void;
}

const LAYER_TILES: { id: MapLayerId; label: string; icon: React.ReactNode }[] = [
  { id: 'daylight', label: 'Ivory', icon: <Sun className="w-4 h-4" /> },
  { id: 'terrain', label: 'Terrain', icon: <Mountain className="w-4 h-4" /> },
  { id: 'satellite', label: 'Satellite', icon: <Satellite className="w-4 h-4" /> },
  { id: 'night', label: 'Night', icon: <Moon className="w-4 h-4" /> },
];

const HAZARD_TYPES: LiveHazardType[] = [
  'jam',
  'closure',
  'accident',
  'construction',
  'waterlogging',
];

export const MapControls: React.FC<MapControlsProps> = ({
  mapLayer,
  trafficOverlayEnabled,
  trafficConfigured,
  incidentsEnabled,
  incidentCount,
  measureMode,
  measureTotalMeters,
  measurePointCount,
  reportHazardMode,
  reportHazardType,
  reportHazardNote,
  reachableRange,
  reachableLoading,
  mobileSheetOpen,
  hidden = false,
  onChangeLayer,
  onToggleTrafficOverlay,
  onToggleIncidents,
  onToggleMeasureMode,
  onUndoMeasurePoint,
  onClearMeasure,
  onToggleReportHazardMode,
  onChangeReportHazardType,
  onChangeReportHazardNote,
  onTriggerReachableRange,
  onClearReachableRange,
  onOpenAlgoLab,
  onZoomIn,
  onZoomOut,
  onLocateMe,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [popoverOpen]);

  if (hidden) return null;

  const hasActiveTool = measureMode || reportHazardMode || Boolean(reachableRange);

  return (
    <>
      {/* Active Tool Floating Bar — appears cleanly only when a map tool is active */}
      {measureMode && (
        <div className="fixed bottom-4 left-3 right-16 md:left-1/2 md:right-auto md:-translate-x-1/2 z-30 bg-[#FFFFFF]/96 dark:bg-[#161926]/96 backdrop-blur-md border border-[#1C1917]/12 dark:border-[#F5F3EE]/14 rounded-2xl shadow-[0_8px_24px_rgba(28,25,23,0.16)] px-4 py-2.5 flex items-center gap-3">
          <Ruler className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
              {measurePointCount < 2
                ? 'Tap map points to measure'
                : formatDistance(measureTotalMeters)}
            </div>
            <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF]">
              {measurePointCount} point{measurePointCount === 1 ? '' : 's'}
            </div>
          </div>
          {measurePointCount > 0 && (
            <button
              type="button"
              onClick={onUndoMeasurePoint}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#D6D3D1] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] cursor-pointer"
              title="Undo point"
              aria-label="Undo last point"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          )}
          {measurePointCount > 0 && (
            <button
              type="button"
              onClick={onClearMeasure}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              title="Clear ruler"
              aria-label="Clear measurement"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMeasureMode}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#9CA3AF] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] cursor-pointer"
            aria-label="Close ruler"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Reachable Range Isochrone Bar */}
      {reachableRange && !measureMode && !reportHazardMode && (
        <div className="fixed bottom-4 left-3 right-16 md:left-1/2 md:right-auto md:-translate-x-1/2 z-30 bg-[#FFFFFF]/96 dark:bg-[#161926]/96 backdrop-blur-md border border-[#3730A3]/25 dark:border-[#6366F1]/35 rounded-2xl shadow-[0_8px_24px_rgba(28,25,23,0.16)] px-3.5 py-2 flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
              {reachableRange.timeBudgetMinutes} min reach · {reachableRange.label}
            </div>
            <div className="text-[11px] text-[#57534E] dark:text-[#9CA3AF]">
              Live traffic area
            </div>
          </div>
          <div className="flex items-center gap-1 bg-[#F2EFE9] dark:bg-[#222638] p-0.5 rounded-lg shrink-0">
            {([15, 30, 60] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={reachableLoading}
                onClick={() => onTriggerReachableRange(m)}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums font-semibold rounded-md cursor-pointer transition-colors ${
                  reachableRange.timeBudgetMinutes === m
                    ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white'
                    : 'text-[#57534E] dark:text-[#9CA3AF] hover:text-[#1C1917] dark:hover:text-white'
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClearReachableRange}
            aria-label="Clear reachable area"
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-xl text-[#57534E] dark:text-[#9CA3AF] hover:bg-[#F2EFE9] dark:hover:bg-[#222638] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Hazard Report Composer Bar */}
      {reportHazardMode && (
        <div className="fixed bottom-4 left-3 right-16 md:left-1/2 md:right-auto md:-translate-x-1/2 z-30 w-auto md:w-[380px] bg-[#FFFFFF]/98 dark:bg-[#161926]/98 backdrop-blur-md border border-[#D97706]/35 rounded-2xl shadow-[0_10px_28px_rgba(28,25,23,0.2)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706]" />
              Tap any road on the map to report
            </span>
            <button
              type="button"
              onClick={onToggleReportHazardMode}
              className="p-1 rounded-lg text-[#57534E] hover:text-[#1C1917] dark:text-[#9CA3AF] cursor-pointer"
              aria-label="Cancel hazard report"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HAZARD_TYPES.map((t) => {
              const active = reportHazardType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => onChangeReportHazardType(t)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D97706] text-white'
                      : 'bg-[#F2EFE9] dark:bg-[#222638] text-[#57534E] dark:text-[#D6D3D1]'
                  }`}
                >
                  {HAZARD_META[t].short}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={reportHazardNote}
            onChange={(e) => onChangeReportHazardNote(e.target.value)}
            maxLength={90}
            placeholder="Optional note (e.g. landslide near bend, waterlogging)"
            className="w-full px-3 py-2 text-xs rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-[#1C1917] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#3730A3]/30"
          />
        </div>
      )}

      {/* Clean Bottom-Right Corner Control Stack (Google-Maps-style minimalism) */}
      <div
        ref={popoverRef}
        className={`fixed right-3 z-28 flex flex-col items-end gap-2.5 transition-all duration-150 ${
          mobileSheetOpen ? 'bottom-[176px] md:bottom-6' : 'bottom-6'
        }`}
      >
        {/* Layers & Tools Popover */}
        {popoverOpen && (
          <div className="w-[292px] bg-[#FFFFFF]/98 dark:bg-[#161926]/98 backdrop-blur-md border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 rounded-2xl shadow-[0_14px_38px_rgba(28,25,23,0.18)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] p-3.5 space-y-3.5">
            {/* Map Type Grid */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE]">
                  Map type
                </span>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  className="p-1 text-[#78716C] hover:text-[#1C1917] dark:hover:text-white cursor-pointer"
                  aria-label="Close layers menu"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {LAYER_TILES.map((item) => {
                  const active = mapLayer === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeLayer(item.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/35 border-[#3730A3] dark:border-[#6366F1] text-[#3730A3] dark:text-[#C7D2FE]'
                          : 'bg-[#FAF8F4] dark:bg-[#1F2336] border-transparent text-[#57534E] dark:text-[#D6D3D1] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42]'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Map Overlays */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-1.5">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] mb-1">
                Live map details
              </div>

              <button
                type="button"
                onClick={onToggleTrafficOverlay}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                  trafficOverlayEnabled
                    ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/30 text-[#3730A3] dark:text-[#C7D2FE]'
                    : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] text-[#1C1917] dark:text-[#F5F3EE]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />
                  <span>Live traffic flow</span>
                </span>
                <span className="text-[11px] font-mono">
                  {trafficOverlayEnabled
                    ? trafficConfigured
                      ? 'On'
                      : 'No key'
                    : 'Off'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleIncidents}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-xs font-medium transition-colors cursor-pointer ${
                  incidentsEnabled
                    ? 'bg-[#FEF3C7]/70 dark:bg-[#D97706]/20 text-[#92400E] dark:text-[#FCD34D]'
                    : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] text-[#1C1917] dark:text-[#F5F3EE]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                  <span>Traffic incidents & closures</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums">
                  {incidentsEnabled ? (incidentCount > 0 ? `${incidentCount}` : 'On') : 'Off'}
                </span>
              </button>
            </div>

            {/* Map Tools (Progressive Disclosure) */}
            <div className="pt-3 border-t border-[#1C1917]/8 dark:border-[#F5F3EE]/8 space-y-1.5">
              <div className="text-xs font-display font-semibold text-[#1C1917] dark:text-[#F5F3EE] mb-1">
                Map tools
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onTriggerReachableRange(15);
                    setPopoverOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                  <span className="truncate">Reachable area</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleMeasureMode();
                    setPopoverOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                  <span className="truncate">Measure (M)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleReportHazardMode();
                    setPopoverOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                  <span className="truncate">Report hazard</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenAlgoLab();
                    setPopoverOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#1F2336] hover:bg-[#F2EFE9] dark:hover:bg-[#262B42] text-left text-xs font-medium text-[#1C1917] dark:text-[#F5F3EE] flex items-center gap-2 cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5 text-[#3730A3] dark:text-[#818CF8] shrink-0" />
                  <span className="truncate">Pathfinding lab</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Primary Floating Layers & Tools Trigger (44x44px) */}
        <button
          type="button"
          onClick={() => setPopoverOpen((v) => !v)}
          title="Map layers, traffic & tools (L to toggle night)"
          aria-label="Open map layers and tools"
          className={`w-11 h-11 rounded-2xl flex items-center justify-center border shadow-[0_4px_16px_rgba(28,25,23,0.14)] transition-colors cursor-pointer ${
            popoverOpen || trafficOverlayEnabled || hasActiveTool
              ? 'bg-[#3730A3] dark:bg-[#6366F1] text-white border-[#3730A3] dark:border-[#6366F1]'
              : 'bg-[#FFFFFF]/96 dark:bg-[#161926]/96 text-[#1C1917] dark:text-[#F5F3EE] border-[#1C1917]/10 dark:border-[#F5F3EE]/12 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
          }`}
        >
          <Layers className="w-5 h-5" />
        </button>

        {/* My Location (GPS) Trigger (44x44px) */}
        <button
          type="button"
          onClick={onLocateMe}
          title="Center on my location"
          aria-label="Center on my current location"
          className="w-11 h-11 rounded-2xl bg-[#FFFFFF]/96 dark:bg-[#161926]/96 text-[#3730A3] dark:text-[#A5B4FC] border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 shadow-[0_4px_16px_rgba(28,25,23,0.14)] flex items-center justify-center hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] transition-colors cursor-pointer"
        >
          <LocateFixed className="w-5 h-5" />
        </button>

        {/* Zoom Controls (Tablet & Desktop only — mobile uses pinch zoom cleanly) */}
        <div className="hidden md:flex flex-col bg-[#FFFFFF]/96 dark:bg-[#161926]/96 border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 rounded-2xl shadow-[0_4px_16px_rgba(28,25,23,0.14)] overflow-hidden">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            className="w-11 h-10 flex items-center justify-center text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] border-b border-[#1C1917]/8 dark:border-[#F5F3EE]/8 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            className="w-11 h-10 flex items-center justify-center text-[#1C1917] dark:text-[#F5F3EE] hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      </div>
    </>
  );
};
