import {
  AlgorithmRunResult,
  AlgorithmType,
  RoadGraph,
  VisitedEdgeStep,
} from '../types/map';
import { canonicalEdgeKey, haversineMeters, pointToSegmentMeters } from './physics';

class MinHeap<T> {
  private heap: { key: number; value: T }[] = [];

  get size(): number {
    return this.heap.length;
  }

  push(key: number, value: T): void {
    this.heap.push({ key, value });
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): { key: number; value: T } | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent].key <= this.heap[i].key) break;
      [this.heap[parent], this.heap[i]] = [this.heap[i], this.heap[parent]];
      i = parent;
    }
  }

  private sinkDown(i: number): void {
    const n = this.heap.length;
    while (true) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < n && this.heap[left].key < this.heap[smallest].key) smallest = left;
      if (right < n && this.heap[right].key < this.heap[smallest].key) smallest = right;
      if (smallest === i) break;
      [this.heap[smallest], this.heap[i]] = [this.heap[i], this.heap[smallest]];
      i = smallest;
    }
  }
}

export interface GraphEdgeModifiers {
  blockedEdges?: Set<string>;
  slowEdges?: Set<string>;
}

function getEffectiveEdgeWeight(
  u: string,
  v: string,
  baseWeightM: number,
  modifiers?: GraphEdgeModifiers
): number | null {
  if (!modifiers) return baseWeightM;
  const key = canonicalEdgeKey(u, v);
  if (modifiers.blockedEdges?.has(key)) return null;
  if (modifiers.slowEdges?.has(key)) return baseWeightM * 3;
  return baseWeightM;
}

function reconstructPath(prev: Map<string, string>, endId: string): string[] {
  const path: string[] = [];
  let cur: string | undefined = endId;
  while (cur !== undefined) {
    path.push(cur);
    cur = prev.get(cur);
  }
  path.reverse();
  return path;
}

export function runPathfindingAlgorithm(
  graph: RoadGraph,
  startId: string,
  endId: string,
  algorithm: AlgorithmType,
  modifiers?: GraphEdgeModifiers
): AlgorithmRunResult {
  const t0 = performance.now();

  if (!graph.nodes[startId] || !graph.nodes[endId]) {
    return {
      algorithm,
      found: false,
      pathNodeIds: [],
      pathCoords: [],
      visitedEdges: [],
      nodesVisited: 0,
      edgesRelaxed: 0,
      computeMs: 0,
      pathDistanceM: 0,
    };
  }

  if (algorithm === 'bi_astar') {
    return runBidirectionalAStar(graph, startId, endId, t0, modifiers);
  }

  const startNode = graph.nodes[startId];
  const endNode = graph.nodes[endId];

  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const closed = new Set<string>();
  const pq = new MinHeap<string>();
  const visitedEdges: VisitedEdgeStep[] = [];

  let nodesVisited = 0;
  let edgesRelaxed = 0;

  dist.set(startId, 0);
  const h0 =
    algorithm === 'dijkstra'
      ? 0
      : haversineMeters(
          { lat: startNode.lat, lng: startNode.lng },
          { lat: endNode.lat, lng: endNode.lng }
        );
  pq.push(h0, startId);

  let found = false;

  while (pq.size > 0) {
    const current = pq.pop()!;
    const u = current.value;
    if (closed.has(u)) continue;
    closed.add(u);
    nodesVisited++;

    if (u === endId) {
      found = true;
      break;
    }

    const uDist = dist.get(u) ?? Infinity;
    const uNode = graph.nodes[u];
    const neighbors = graph.adjacency[u] || [];

    for (const edge of neighbors) {
      const v = edge.to;
      if (closed.has(v)) continue;
      const vNode = graph.nodes[v];
      if (!vNode) continue;

      const weight = getEffectiveEdgeWeight(u, v, edge.weightM, modifiers);
      if (weight === null) continue; // Closed / blocked road

      const alt = uDist + weight;
      const existing = dist.get(v) ?? Infinity;

      if (alt < existing) {
        dist.set(v, alt);
        prev.set(v, u);
        edgesRelaxed++;
        visitedEdges.push({
          fromLat: uNode.lat,
          fromLng: uNode.lng,
          toLat: vNode.lat,
          toLng: vNode.lng,
          direction: 'forward',
        });

        let priority = alt;
        if (algorithm === 'astar') {
          const h = haversineMeters(
            { lat: vNode.lat, lng: vNode.lng },
            { lat: endNode.lat, lng: endNode.lng }
          );
          priority = alt + h;
        } else if (algorithm === 'greedy') {
          priority = haversineMeters(
            { lat: vNode.lat, lng: vNode.lng },
            { lat: endNode.lat, lng: endNode.lng }
          );
        }
        pq.push(priority, v);
      }
    }
  }

  const computeMs = Number((performance.now() - t0).toFixed(2));
  const pathNodeIds = found ? reconstructPath(prev, endId) : [];
  const pathCoords: [number, number][] = pathNodeIds.map((id) => [
    graph.nodes[id].lat,
    graph.nodes[id].lng,
  ]);
  // Report physical road distance along final path
  let physicalDist = 0;
  for (let i = 1; i < pathNodeIds.length; i++) {
    const a = graph.nodes[pathNodeIds[i - 1]];
    const b = graph.nodes[pathNodeIds[i]];
    physicalDist += haversineMeters({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
  }
  const pathDistanceM = found ? Math.round(physicalDist) : 0;

  return {
    algorithm,
    found,
    pathNodeIds,
    pathCoords,
    visitedEdges,
    nodesVisited,
    edgesRelaxed,
    computeMs,
    pathDistanceM,
  };
}

function runBidirectionalAStar(
  graph: RoadGraph,
  startId: string,
  endId: string,
  t0: number,
  modifiers?: GraphEdgeModifiers
): AlgorithmRunResult {
  const startNode = graph.nodes[startId];
  const endNode = graph.nodes[endId];

  const distF = new Map<string, number>([[startId, 0]]);
  const distB = new Map<string, number>([[endId, 0]]);
  const prevF = new Map<string, string>();
  const prevB = new Map<string, string>();
  const closedF = new Set<string>();
  const closedB = new Set<string>();
  const pqF = new MinHeap<string>();
  const pqB = new MinHeap<string>();

  const visitedEdges: VisitedEdgeStep[] = [];
  let nodesVisited = 0;
  let edgesRelaxed = 0;

  const hF = (id: string) => {
    const n = graph.nodes[id];
    return haversineMeters({ lat: n.lat, lng: n.lng }, { lat: endNode.lat, lng: endNode.lng });
  };
  const hB = (id: string) => {
    const n = graph.nodes[id];
    return haversineMeters({ lat: n.lat, lng: n.lng }, { lat: startNode.lat, lng: startNode.lng });
  };

  pqF.push(hF(startId), startId);
  pqB.push(hB(endId), endId);

  let bestMu = Infinity;
  let meetNode: string | null = null;

  while (pqF.size > 0 && pqB.size > 0) {
    const curF = pqF.pop();
    if (curF && !closedF.has(curF.value)) {
      const u = curF.value;
      closedF.add(u);
      nodesVisited++;
      const uDist = distF.get(u) ?? Infinity;
      const uNode = graph.nodes[u];

      if (closedB.has(u)) {
        const total = uDist + (distB.get(u) ?? Infinity);
        if (total < bestMu) {
          bestMu = total;
          meetNode = u;
        }
      }

      if (curF.key >= bestMu) break;

      for (const edge of graph.adjacency[u] || []) {
        const v = edge.to;
        const vNode = graph.nodes[v];
        if (!vNode || closedF.has(v)) continue;
        const weight = getEffectiveEdgeWeight(u, v, edge.weightM, modifiers);
        if (weight === null) continue;
        const alt = uDist + weight;
        if (alt < (distF.get(v) ?? Infinity)) {
          distF.set(v, alt);
          prevF.set(v, u);
          edgesRelaxed++;
          visitedEdges.push({
            fromLat: uNode.lat,
            fromLng: uNode.lng,
            toLat: vNode.lat,
            toLng: vNode.lng,
            direction: 'forward',
          });
          pqF.push(alt + hF(v), v);
          if (distB.has(v)) {
            const candidate = alt + distB.get(v)!;
            if (candidate < bestMu) {
              bestMu = candidate;
              meetNode = v;
            }
          }
        }
      }
    }

    const curB = pqB.pop();
    if (curB && !closedB.has(curB.value)) {
      const u = curB.value;
      closedB.add(u);
      nodesVisited++;
      const uDist = distB.get(u) ?? Infinity;
      const uNode = graph.nodes[u];

      if (closedF.has(u)) {
        const total = uDist + (distF.get(u) ?? Infinity);
        if (total < bestMu) {
          bestMu = total;
          meetNode = u;
        }
      }

      if (curB.key >= bestMu) break;

      for (const edge of graph.adjacency[u] || []) {
        const v = edge.to;
        const vNode = graph.nodes[v];
        if (!vNode || closedB.has(v)) continue;
        const weight = getEffectiveEdgeWeight(u, v, edge.weightM, modifiers);
        if (weight === null) continue;
        const alt = uDist + weight;
        if (alt < (distB.get(v) ?? Infinity)) {
          distB.set(v, alt);
          prevB.set(v, u);
          edgesRelaxed++;
          visitedEdges.push({
            fromLat: uNode.lat,
            fromLng: uNode.lng,
            toLat: vNode.lat,
            toLng: vNode.lng,
            direction: 'backward',
          });
          pqB.push(alt + hB(v), v);
          if (distF.has(v)) {
            const candidate = alt + distF.get(v)!;
            if (candidate < bestMu) {
              bestMu = candidate;
              meetNode = v;
            }
          }
        }
      }
    }
  }

  const computeMs = Number((performance.now() - t0).toFixed(2));
  if (!meetNode || !Number.isFinite(bestMu)) {
    return {
      algorithm: 'bi_astar',
      found: false,
      pathNodeIds: [],
      pathCoords: [],
      visitedEdges,
      nodesVisited,
      edgesRelaxed,
      computeMs,
      pathDistanceM: 0,
    };
  }

  const left = reconstructPath(prevF, meetNode);
  const right: string[] = [];
  let cur = prevB.get(meetNode);
  while (cur !== undefined) {
    right.push(cur);
    cur = prevB.get(cur);
  }
  const pathNodeIds = [...left, ...right];
  const pathCoords: [number, number][] = pathNodeIds.map((id) => [
    graph.nodes[id].lat,
    graph.nodes[id].lng,
  ]);
  let physicalDist = 0;
  for (let i = 1; i < pathNodeIds.length; i++) {
    const a = graph.nodes[pathNodeIds[i - 1]];
    const b = graph.nodes[pathNodeIds[i]];
    physicalDist += haversineMeters({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
  }

  return {
    algorithm: 'bi_astar',
    found: true,
    pathNodeIds,
    pathCoords,
    visitedEdges,
    nodesVisited,
    edgesRelaxed,
    computeMs,
    pathDistanceM: Math.round(physicalDist),
  };
}

export function findNearestGraphNode(graph: RoadGraph, lat: number, lng: number): string | null {
  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const node of Object.values(graph.nodes)) {
    const d = haversineMeters({ lat, lng }, { lat: node.lat, lng: node.lng });
    if (d < bestDist) {
      bestDist = d;
      bestId = node.id;
    }
  }
  return bestId;
}

export function findNearestGraphEdge(
  graph: RoadGraph,
  lat: number,
  lng: number,
  maxDistMeters = 260
): string | null {
  const checked = new Set<string>();
  let bestKey: string | null = null;
  let bestDist = maxDistMeters;

  for (const [uId, edges] of Object.entries(graph.adjacency)) {
    const u = graph.nodes[uId];
    if (!u) continue;
    for (const e of edges) {
      const key = canonicalEdgeKey(uId, e.to);
      if (checked.has(key)) continue;
      checked.add(key);
      const v = graph.nodes[e.to];
      if (!v) continue;
      const d = pointToSegmentMeters(
        { lat, lng },
        { lat: u.lat, lng: u.lng },
        { lat: v.lat, lng: v.lng }
      );
      if (d < bestDist) {
        bestDist = d;
        bestKey = key;
      }
    }
  }

  return bestKey;
}

export const ALGORITHM_META: Record<
  AlgorithmType,
  { name: string; shortName: string; complexity: string; description: string }
> = {
  dijkstra: {
    name: 'Dijkstra',
    shortName: 'Dijkstra',
    complexity: 'O((V + E) log V)',
    description: 'Uniform-cost radial expansion; guarantees shortest path.',
  },
  astar: {
    name: 'A* Search',
    shortName: 'A*',
    complexity: 'Heuristic-guided',
    description: 'Uses Haversine distance heuristic to focus toward destination.',
  },
  bi_astar: {
    name: 'Bidirectional A*',
    shortName: 'Bi-A*',
    complexity: 'Meet-in-middle',
    description: 'Searches simultaneously from origin & target to slash visited nodes.',
  },
  greedy: {
    name: 'Greedy Best-First',
    shortName: 'Greedy',
    complexity: 'Fastest / Suboptimal',
    description: 'Chases straight-line heuristic only; fast but can miss shorter paths.',
  },
};
