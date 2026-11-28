import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  LocateFixed,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DriveSimState, RouteOption } from '../types/map';
import { formatDistance, formatDuration } from '../utils/physics';

interface DriveHudProps {
  driveSim: DriveSimState;
  route: RouteOption;
  remainingDurationSec: number;
  remainingDistanceM: number;
  onTogglePause: () => void;
  onChangeMultiplier: (m: number) => void;
  onToggleVoice: () => void;
  onToggleFollow: () => void;
  onStop: () => void;
}

function renderManeuverIcon(type?: string, modifier?: string) {
  if (type === 'arrive') return <Flag className="w-6 h-6" />;
  if (type === 'roundabout' || type === 'rotary') return <RotateCw className="w-6 h-6" />;
  if (modifier?.includes('left')) return <CornerUpLeft className="w-6 h-6" />;
  if (modifier?.includes('right')) return <CornerUpRight className="w-6 h-6" />;
  return <ArrowUp className="w-6 h-6" />;
}

export const DriveHud: React.FC<DriveHudProps> = ({
  driveSim,
  route,
  remainingDurationSec,
  remainingDistanceM,
  onTogglePause,
  onChangeMultiplier,
  onToggleVoice,
  onToggleFollow,
  onStop,
}) => {
  if (!driveSim.active) return null;

  const isLiveGps = driveSim.mode === 'live_gps';
  const currentStep = route.steps[driveSim.activeStepIndex] || route.steps[0];
  const nextStep = route.steps[driveSim.activeStepIndex + 1];
  const etaDate = new Date(Date.now() + remainingDurationSec * 1000);
  const etaClock = etaDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const isOverSpeed =
    driveSim.speedLimitKmh !== null &&
    driveSim.currentSpeedKmh > driveSim.speedLimitKmh + 5;

  return (
    <>
      {/* Top Distraction-Free Deep Indigo Turn Banner */}
      <div className="fixed top-3 left-3 right-3 md:left-1/2 md:right-auto md:-translate-x-1/2 z-40 md:w-[460px] bg-[#312E81] dark:bg-[#1E1B4B] text-white rounded-2xl shadow-[0_12px_34px_rgba(28,25,23,0.32)] overflow-hidden border border-white/15">
        <div className="px-4 py-3.5 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
            {driveSim.isRerouting ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              renderManeuverIcon(currentStep?.maneuver.type, currentStep?.maneuver.modifier)
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-indigo-200 font-mono tabular-nums">
              <span className="font-bold text-white text-sm">
                {driveSim.isRerouting
                  ? 'Rerouting…'
                  : formatDistance(Math.max(10, driveSim.distanceToNextTurnM))}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">
                {isLiveGps ? 'Live GPS' : 'Route preview'}
              </span>
              {isLiveGps && driveSim.gpsAccuracyM !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>±{Math.round(driveSim.gpsAccuracyM)}m</span>
                </>
              )}
            </div>
            <div className="font-display text-base font-semibold leading-snug truncate mt-0.5">
              {currentStep?.instruction || 'Proceed along route'}
            </div>
            {driveSim.snappedRoadName && (
              <div className="text-xs text-indigo-200/90 truncate mt-0.5">
                On {driveSim.snappedRoadName}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={driveSim.voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {driveSim.voiceEnabled ? (
              <Volume2 className="w-5 h-5" />
            ) : (
              <VolumeX className="w-5 h-5 text-indigo-200" />
            )}
          </button>
        </div>

        {nextStep && !driveSim.isRerouting && (
          <div className="px-4 py-1.5 bg-black/20 text-xs text-indigo-100/90 flex items-center justify-between gap-2">
            <span className="truncate">Then: {nextStep.instruction}</span>
            {driveSim.currentAltitudeM !== null && (
              <span className="font-mono tabular-nums text-[11px] text-indigo-200 shrink-0">
                {Math.round(driveSim.currentAltitudeM)}m
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Compact Live Navigation Bar + Indian Speed-Limit Sign */}
      <div className="fixed bottom-4 left-3 right-3 md:left-1/2 md:right-auto md:-translate-x-1/2 z-40 md:w-[460px] flex items-end gap-2.5">
        {/* Live Speed & TomTom Posted Speed-Limit Sign */}
        <div className="bg-[#FFFFFF]/96 dark:bg-[#161926]/96 backdrop-blur-md border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 rounded-2xl shadow-[0_10px_28px_rgba(28,25,23,0.2)] px-3 py-2 flex items-center gap-2.5 shrink-0">
          {driveSim.speedLimitKmh !== null && (
            <div
              title="Posted road speed limit"
              className="w-11 h-11 rounded-full bg-white border-[3.5px] border-[#DC2626] flex items-center justify-center shrink-0 shadow-xs"
            >
              <span className="font-mono tabular-nums text-sm font-bold text-[#1C1917]">
                {driveSim.speedLimitKmh}
              </span>
            </div>
          )}
          <div className="text-center min-w-[44px]">
            <div
              className={`font-mono tabular-nums text-xl font-bold leading-none ${
                isOverSpeed
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : 'text-[#1C1917] dark:text-[#F5F3EE]'
              }`}
            >
              {Math.round(driveSim.currentSpeedKmh)}
            </div>
            <div className="text-[10px] text-[#78716C] dark:text-[#9CA3AF] mt-0.5">km/h</div>
          </div>
        </div>

        {/* Remaining ETA & Controls Card */}
        <div className="flex-1 min-w-0 bg-[#FFFFFF]/96 dark:bg-[#161926]/96 backdrop-blur-md border border-[#1C1917]/12 dark:border-[#F5F3EE]/12 rounded-2xl shadow-[0_10px_28px_rgba(28,25,23,0.2)] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-mono tabular-nums text-lg font-bold text-[#15803D] dark:text-[#4ADE80] leading-tight">
              {formatDuration(remainingDurationSec)}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#9CA3AF] truncate">
              {formatDistance(remainingDistanceM)} · {etaClock}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isLiveGps && (
              <>
                <button
                  type="button"
                  onClick={onTogglePause}
                  aria-label={driveSim.paused ? 'Resume preview' : 'Pause preview'}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F2EFE9] dark:bg-[#222638] text-[#1C1917] dark:text-[#F5F3EE] flex items-center justify-center cursor-pointer"
                >
                  {driveSim.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const order = [1, 2, 5, 10];
                    const next = order[(order.indexOf(driveSim.playbackMultiplier) + 1) % order.length];
                    onChangeMultiplier(next);
                  }}
                  className="min-w-[40px] min-h-[40px] px-2 rounded-xl bg-[#F2EFE9] dark:bg-[#222638] text-xs font-mono font-semibold text-[#1C1917] dark:text-[#F5F3EE] cursor-pointer"
                  title="Preview playback speed"
                >
                  {driveSim.playbackMultiplier}x
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleFollow}
              aria-label="Re-center camera"
              title="Re-center on vehicle"
              className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                driveSim.autoFollow
                  ? 'bg-[#EEF2FF] dark:bg-[#3730A3]/35 text-[#3730A3] dark:text-[#A5B4FC]'
                  : 'bg-[#F2EFE9] dark:bg-[#222638] text-[#57534E] dark:text-[#9CA3AF]'
              }`}
            >
              <LocateFixed className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onStop}
              aria-label="Exit navigation"
              className="min-w-[44px] min-h-[40px] px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
