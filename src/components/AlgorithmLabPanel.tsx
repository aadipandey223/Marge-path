import React from 'react';
import {
  Ban,
  Download,
  Footprints,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Target,
  TrafficCone,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AlgoPaintMode,
  AlgorithmRunResult,
  AlgorithmType,
  RoadGraph,
} from '../types/map';
import { BUILTIN_ROAD_GRAPHS } from '../data/presets';
import { ALGORITHM_META } from '../utils/algorithms';
import { formatDistance } from '../utils/physics';

interface AlgorithmLabPanelProps {
  activeGraph: RoadGraph;
  selectedAlgo: AlgorithmType;
  startNodeId: string;
  endNodeId: string;
  paintMode: AlgoPaintMode;
  blockedEdgeCount: number;
  slowEdgeCount: number;
  activeResult: AlgorithmRunResult | null;
  benchmarks: AlgorithmRunResult[];
  animPlaying: boolean;
  animSpeed: number;
  visibleEdges: number;
  loadingLiveGraph: boolean;
  liveGraphError: string | null;
  onSelectGraph: (graph: RoadGraph) => void;
  onExtractLiveGraph: (includeFootways?: boolean) => void;
  onExtractMarketGraph: (lat: number, lng: number, label: string) => void;
  onSelectAlgo: (algo: AlgorithmType) => void;
  onSetPaintMode: (mode: AlgoPaintMode) => void;
  onDropRandomRoadblock: () => void;
  onClearObstacles: () => void;
  onRandomizeNodes: () => void;
  onRunSingle: (algo: AlgorithmType) => void;
  onRunBenchmarkRace: () => void;
  onToggleAnimPlay: () => void;
  onResetAnim: () => void;
  onChangeAnimSpeed: (speed: number) => void;
}

const ALGO_LIST: AlgorithmType[] = ['dijkstra', 'astar', 'bi_astar', 'greedy'];

export const AlgorithmLabPanel: React.FC<AlgorithmLabPanelProps> = ({
  activeGraph,
  selectedAlgo,
  startNodeId,
  endNodeId,
  paintMode,
  blockedEdgeCount,
  slowEdgeCount,
  activeResult,
  benchmarks,
  animPlaying,
  animSpeed,
  visibleEdges,
  loadingLiveGraph,
  liveGraphError,
  onSelectGraph,
  onExtractLiveGraph,
  onExtractMarketGraph,
  onSelectAlgo,
  onSetPaintMode,
  onDropRandomRoadblock,
  onClearObstacles,
  onRandomizeNodes,
  onRunSingle,
  onRunBenchmarkRace,
  onToggleAnimPlay,
  onResetAnim,
  onChangeAnimSpeed,
}) => {
  const nodeCount = Object.keys(activeGraph.nodes).length;
  const edgeCount = Math.round(
    Object.values(activeGraph.adjacency).reduce((acc, list) => acc + list.length, 0) / 2
  );
  const startNode = activeGraph.nodes[startNodeId];
  const endNode = activeGraph.nodes[endNodeId];

  const progressPct =
    activeResult && activeResult.visitedEdges.length > 0
      ? Math.min(100, Math.round((visibleEdges / activeResult.visitedEdges.length) * 100))
      : 0;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Shortest-Path Algorithm Lab
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
          Extract real city or market street graphs, paint live roadblocks or traffic jams on any street, and watch all four algorithms reroute instantaneously.
        </p>
      </div>

      {/* Live Real-Street Extraction + Quick Market Street Networks */}
      <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Real Road / Bazaar Network
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {nodeCount} nodes · {edgeCount} edges
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onExtractLiveGraph(false)}
              disabled={loadingLiveGraph}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#3730A3] hover:bg-[#312E81] dark:bg-[#6366F1] dark:hover:bg-[#4F46E5] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {loadingLiveGraph ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Live Roads Here</span>
            </button>

            <button
              type="button"
              onClick={() => onExtractLiveGraph(true)}
              disabled={loadingLiveGraph}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#3730A3]/50 dark:border-[#6366F1]/60 text-[#3730A3] dark:text-[#A5B4FC] hover:bg-[#EEF2FF] dark:hover:bg-[#3730A3]/25 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Footprints className="w-3.5 h-3.5" />
              <span>Bazaar Alleys Here</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={loadingLiveGraph}
              onClick={() => onExtractMarketGraph(29.5971, 79.6591, 'Almora Lala Bazaar')}
              className="px-2.5 py-1.5 rounded-xl border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-left hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] transition-colors cursor-pointer disabled:opacity-50"
            >
              <div className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                Almora Bazaar Streets
              </div>
              <div className="text-[10px] text-[#57534E] dark:text-[#9CA3AF]">Real OSM hill lanes</div>
            </button>

            <button
              type="button"
              disabled={loadingLiveGraph}
              onClick={() => onExtractMarketGraph(28.6562, 77.2301, 'Delhi Chandni Chowk')}
              className="px-2.5 py-1.5 rounded-xl border border-[#1C1917]/10 dark:border-[#F5F3EE]/12 text-left hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336] transition-colors cursor-pointer disabled:opacity-50"
            >
              <div className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                Chandni Chowk Alleys
              </div>
              <div className="text-[10px] text-[#57534E] dark:text-[#9CA3AF]">Real Old Delhi galis</div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {BUILTIN_ROAD_GRAPHS.map((g) => {
              const isSelected = activeGraph.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGraph(g)}
                  className={`text-left px-2.5 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#3730A3] bg-[#EEF2FF]/80 dark:bg-[#3730A3]/30 dark:border-[#6366F1]'
                      : 'border-[#1C1917]/10 dark:border-[#F5F3EE]/12 hover:bg-[#FAF8F4] dark:hover:bg-[#1F2336]'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F5F3EE] truncate">
                    {g.name.replace(' (Offline Sandbox)', '')}
                  </div>
                  <div className="text-[10px] text-[#57534E] dark:text-[#9CA3AF]">Offline grid</div>
                </button>
              );
            })}
          </div>
        </div>

        {liveGraphError && (
          <p className="text-xs text-red-600 dark:text-red-400">{liveGraphError}</p>
        )}
      </div>

      {/* Road-Closure & Heavy-Traffic Painter */}
      <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Road-Closure & Traffic Painter
          </span>
          {(blockedEdgeCount > 0 || slowEdgeCount > 0) && (
            <span className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {blockedEdgeCount} closed · {slowEdgeCount} slow
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSetPaintMode(paintMode === 'block' ? 'none' : 'block')}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              paintMode === 'block'
                ? 'border-red-600 bg-red-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
            }`}
          >
            <Ban className="w-3.5 h-3.5" />
            <span>{paintMode === 'block' ? 'Click road to block' : 'Block Road'}</span>
          </button>

          <button
            type="button"
            onClick={() => onSetPaintMode(paintMode === 'slow' ? 'none' : 'slow')}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              paintMode === 'slow'
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
            }`}
          >
            <TrafficCone className="w-3.5 h-3.5" />
            <span>{paintMode === 'slow' ? 'Click road (3x)' : 'Heavy Jam (3x)'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onDropRandomRoadblock}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            + Block active path midpoint
          </button>
          {(blockedEdgeCount > 0 || slowEdgeCount > 0) && (
            <button
              type="button"
              onClick={onClearObstacles}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear Obstacles</span>
            </button>
          )}
        </div>
      </div>

      {/* Start / Target Node Picker */}
      <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Graph Endpoints
          </span>
          <button
            type="button"
            onClick={onRandomizeNodes}
            className="flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            <Shuffle className="w-3 h-3" />
            <span>Random Pair</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSetPaintMode(paintMode === 'start' ? 'none' : 'start')}
            className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
              paintMode === 'start'
                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              <Target className="w-3 h-3" />
              <span>{paintMode === 'start' ? 'Click on map…' : 'Start Node (S)'}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 truncate mt-0.5">
              {startNode?.label || (startNode ? `${startNode.lat.toFixed(4)}, ${startNode.lng.toFixed(4)}` : '—')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSetPaintMode(paintMode === 'end' ? 'none' : 'end')}
            className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
              paintMode === 'end'
                ? 'border-red-600 bg-red-50 dark:bg-red-950/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-red-700 dark:text-red-400">
              <Target className="w-3 h-3" />
              <span>{paintMode === 'end' ? 'Click on map…' : 'Target Node (T)'}</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 truncate mt-0.5">
              {endNode?.label || (endNode ? `${endNode.lat.toFixed(4)}, ${endNode.lng.toFixed(4)}` : '—')}
            </div>
          </button>
        </div>
      </div>

      {/* Algorithm Selector & Run Controls */}
      <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Select Algorithm
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {ALGO_LIST.map((algo) => {
            const meta = ALGORITHM_META[algo];
            const isActive = selectedAlgo === algo;
            return (
              <button
                key={algo}
                type="button"
                onClick={() => {
                  onSelectAlgo(algo);
                  onRunSingle(algo);
                }}
                className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {meta.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {meta.complexity}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onRunSingle(selectedAlgo)}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Visualize {ALGORITHM_META[selectedAlgo].shortName}</span>
          </button>

          <button
            type="button"
            onClick={onRunBenchmarkRace}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Race All 4</span>
          </button>
        </div>

        {activeResult && !activeResult.found && (
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">
            No open path remains — all routes between S and T are blocked. Clear an obstacle to restore connectivity.
          </p>
        )}

        {activeResult && (
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleAnimPlay}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label={animPlaying ? 'Pause animation' : 'Play animation'}
                >
                  {animPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onResetAnim}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Replay animation"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {progressPct}%
                </span>
              </div>

              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                {[
                  { label: 'Slow', val: 2 },
                  { label: 'Med', val: 6 },
                  { label: 'Fast', val: 18 },
                  { label: 'All', val: 9999 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onChangeAnimSpeed(opt.val)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                      animSpeed === opt.val
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-sky-600 inline-block" /> Forward
              </span>
              {selectedAlgo === 'bi_astar' && (
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-violet-600 inline-block" /> Backward
                </span>
              )}
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-amber-500 inline-block" /> Shortest
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-red-600 inline-block" /> Blocked
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Benchmark Comparison Table */}
      {benchmarks.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Real-Time Benchmark Results
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Click row to animate
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 px-2">Algo</th>
                  <th className="py-1.5 px-2 text-right">Visited</th>
                  <th className="py-1.5 px-2 text-right">Time</th>
                  <th className="py-1.5 px-2 text-right">Dist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono tabular-nums">
                {benchmarks.map((res) => {
                  const isCurrent = activeResult?.algorithm === res.algorithm;
                  const suboptimal =
                    res.optimalityRatio !== undefined && res.optimalityRatio > 1.005;
                  return (
                    <tr
                      key={res.algorithm}
                      onClick={() => {
                        onSelectAlgo(res.algorithm);
                        onRunSingle(res.algorithm);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-blue-50/80 dark:bg-blue-950/40 font-semibold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-1.5 px-2 font-sans text-slate-900 dark:text-slate-100">
                        {ALGORITHM_META[res.algorithm].shortName}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-200">
                        {res.nodesVisited}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-200">
                        {res.computeMs.toFixed(2)}ms
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right ${
                          !res.found
                            ? 'text-red-600 dark:text-red-400'
                            : suboptimal
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {res.found ? formatDistance(res.pathDistanceM) : 'Blocked'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
