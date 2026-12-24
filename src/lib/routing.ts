import type {
  GraphEdge,
  RideSegment,
  RouteOption,
  RouteSegment,
  RoutesData,
  StopNode,
  Stop,
  Transfer,
  TransitGraph,
} from '../types/transit';
import { getRideDistanceMeters, getTransferWalkMinutes } from './routeDistances';
import { estimateTripDuration } from './duration';

function getTransferWeight(transfer: Transfer): number {
  return (transfer.type === 'opposing' ? 5 : 10) + transfer.walkMinutes;
}

export function buildGraph(routes: RoutesData): TransitGraph {
  const nodes = new Map<string, StopNode>();
  const adjacency = new Map<string, GraphEdge[]>();

  for (const corridor of routes.corridors) {
    for (const direction of corridor.directions) {
      let prevStop: Stop | undefined;
      direction.stops.forEach((stop, index) => {
        if (stop.inactive) return;
        nodes.set(stop.id, { stop, corridor, direction, index });
        if (!adjacency.has(stop.id)) {
          adjacency.set(stop.id, []);
        }

        if (prevStop) {
          adjacency.get(prevStop.id)!.push({
            kind: 'ride',
            from: prevStop.id,
            to: stop.id,
            weight: Math.max(2, getRideDistanceMeters(direction, prevStop, stop) / 375),
            requiresReboarding: prevStop.requiresReboarding,
          });
        }
        prevStop = stop;
      });
    }
  }

  for (const transfer of routes.transfers) {
    if (!nodes.has(transfer.fromStopId) || !nodes.has(transfer.toStopId)) {
      continue;
    }
    const from = nodes.get(transfer.fromStopId)!.stop;
    const to = nodes.get(transfer.toStopId)!.stop;
    const correctedTransfer = { ...transfer, walkMinutes: getTransferWalkMinutes(transfer, from, to) };
    adjacency.get(transfer.fromStopId)!.push({
      kind: 'transfer',
      from: transfer.fromStopId,
      to: transfer.toStopId,
      weight: getTransferWeight(correctedTransfer),
      transfer: correctedTransfer,
    });
  }

  return { nodes, adjacency };
}

interface DijkstraConfig {
  transferMultiplier: number;
  prioritizeBoardings?: boolean;
  preferFewerStops?: boolean;
  penalizedEdges?: Set<string>;
}

type TravelState = 'start' | 'walk-before-ride' | 'ride' | 'walk-after-ride';

interface PathCost {
  boardings: number;
  stops: number;
  walkMinutes: number;
  weight: number;
}

interface QueueState {
  id: string;
  key: string;
  state: TravelState;
  cost: PathCost;
}

interface DijkstraResult {
  edges: GraphEdge[];
  totalWeight: number;
}

function edgeKey(edge: GraphEdge): string {
  return `${edge.kind}:${edge.from}->${edge.to}`;
}

function comparePathCosts(a: PathCost, b: PathCost, config: DijkstraConfig): number {
  if (config.prioritizeBoardings) {
    return a.boardings - b.boardings
      || a.weight - b.weight
      || a.walkMinutes - b.walkMinutes
      || a.stops - b.stops;
  }
  return a.weight - b.weight
    || a.boardings - b.boardings
    || a.stops - b.stops
    || a.walkMinutes - b.walkMinutes;
}

function runDijkstra(
  graph: TransitGraph,
  startIds: string[],
  endIds: string[],
  config: DijkstraConfig,
): DijkstraResult | null {
  const validStarts = startIds.filter((id) => graph.nodes.has(id));
  const endSet = new Set(endIds.filter((id) => graph.nodes.has(id)));
  if (validStarts.length === 0 || endSet.size === 0) {
    return null;
  }

  // Arriving at a stop by walking and arriving on a bus permit different next steps.
  const dist = new Map<string, PathCost>();
  const prevEdge = new Map<string, { previousKey: string; edge: GraphEdge }>();
  const visited = new Set<string>();
  const queue: QueueState[] = [];

  for (const startId of validStarts) {
    const key = `${startId}:start`;
    const cost = { boardings: 0, stops: 0, walkMinutes: 0, weight: 0 };
    dist.set(key, cost);
    queue.push({ id: startId, key, state: 'start', cost });
  }

  let reachedEnd: string | null = null;

  while (queue.length > 0) {
    let minIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (comparePathCosts(queue[i].cost, queue[minIdx].cost, config) < 0) {
        minIdx = i;
      }
    }
    const current = queue.splice(minIdx, 1)[0];

    if (visited.has(current.key)) continue;
    visited.add(current.key);

    if (endSet.has(current.id)) {
      if (current.cost.boardings > 0) {
        reachedEnd = current.key;
        break;
      }
      // A destination already reached on foot does not need a subsequent ride.
      continue;
    }

    const edges = graph.adjacency.get(current.id) ?? [];
    const cameFromTransfer = current.state === 'walk-before-ride' || current.state === 'walk-after-ride';
    for (const edge of edges) {
      if (cameFromTransfer && edge.kind === 'transfer') continue;

      const isRide = edge.kind === 'ride';
      const state: TravelState = isRide ? 'ride'
        : current.cost.boardings === 0 ? 'walk-before-ride' : 'walk-after-ride';
      const key = `${edge.to}:${state}`;
      if (visited.has(key)) continue;

      const reboarding = isRide && edge.requiresReboarding && current.state === 'ride';
      let stepCost = isRide
        ? (config.preferFewerStops ? 1 : edge.weight) + (reboarding ? 10 * config.transferMultiplier : 0)
        : edge.weight * config.transferMultiplier;
      if (config.penalizedEdges?.has(edgeKey(edge))) {
        stepCost += 25;
      }

      const nextCost: PathCost = {
        boardings: current.cost.boardings + (isRide && (current.state !== 'ride' || reboarding) ? 1 : 0),
        stops: current.cost.stops + (isRide ? 1 : 0),
        walkMinutes: current.cost.walkMinutes + (edge.kind === 'transfer' ? edge.transfer.walkMinutes : 0),
        weight: current.cost.weight + stepCost,
      };
      const prevBest = dist.get(key);
      if (prevBest === undefined || comparePathCosts(nextCost, prevBest, config) < 0) {
        dist.set(key, nextCost);
        prevEdge.set(key, { previousKey: current.key, edge });
        queue.push({ id: edge.to, key, state, cost: nextCost });
      }
    }
  }

  if (!reachedEnd) {
    return null;
  }

  const edges: GraphEdge[] = [];
  let cursor = reachedEnd;
  while (prevEdge.has(cursor)) {
    const previous = prevEdge.get(cursor)!;
    edges.push(previous.edge);
    cursor = previous.previousKey;
  }
  edges.reverse();

  return {
    edges,
    totalWeight: dist.get(reachedEnd)?.weight ?? 0,
  };
}

function buildSegments(graph: TransitGraph, edges: GraphEdge[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let currentRide: RideSegment | null = null;

  for (const edge of edges) {
    if (edge.kind === 'ride') {
      const fromNode = graph.nodes.get(edge.from)!;
      const toNode = graph.nodes.get(edge.to)!;

      if (currentRide && edge.requiresReboarding) {
        segments.push(currentRide, {
          kind: 'transfer',
          fromStop: fromNode.stop,
          toStop: fromNode.stop,
          transfer: {
            fromStopId: edge.from,
            toStopId: edge.from,
            type: 'reboard',
            walkMinutes: 0,
            walkHint: 'Turun dan berganti bus Koridor 1 ke arah Leuwipanjang di titik pengendapan.',
          },
        });
        currentRide = null;
      }
      if (currentRide && currentRide.direction.id === fromNode.direction.id) {
        currentRide.intermediateStops.push(currentRide.toStop);
        currentRide.toStop = toNode.stop;
        currentRide.stopCount += 1;
      } else {
        if (currentRide) {
          segments.push(currentRide);
        }
        currentRide = {
          kind: 'ride',
          corridor: fromNode.corridor,
          direction: fromNode.direction,
          fromStop: fromNode.stop,
          toStop: toNode.stop,
          intermediateStops: [],
          stopCount: 1,
        };
      }
    } else {
      if (currentRide) {
        segments.push(currentRide);
        currentRide = null;
      }
      const fromNode = graph.nodes.get(edge.from)!;
      const toNode = graph.nodes.get(edge.to)!;
      segments.push({
        kind: 'transfer',
        fromStop: fromNode.stop,
        toStop: toNode.stop,
        transfer: edge.transfer,
      });
    }
  }

  if (currentRide) {
    segments.push(currentRide);
  }

  return segments;
}

function buildSignature(segments: RouteSegment[]): string {
  return segments
    .map((seg) =>
      seg.kind === 'ride'
        ? `R:${seg.direction.id}:${seg.fromStop.id}->${seg.toStop.id}`
        : `T:${seg.fromStop.id}->${seg.toStop.id}`,
    )
    .join('|');
}

function toRouteOption(
  graph: TransitGraph,
  result: DijkstraResult,
  label: string,
): RouteOption | null {
  const segments = buildSegments(graph, result.edges);
  const rideSegments = segments.filter((s): s is RideSegment => s.kind === 'ride');
  if (rideSegments.length === 0) {
    return null;
  }

  const transferCount = Math.max(0, rideSegments.length - 1);
  const totalStops = rideSegments.reduce((sum, seg) => sum + seg.stopCount, 0);
  const walkMinutes = segments.reduce(
    (sum, seg) => (seg.kind === 'transfer' ? sum + seg.transfer.walkMinutes : sum),
    0,
  );

  return {
    id: buildSignature(segments),
    label,
    segments,
    transferCount,
    totalStops,
    walkMinutes,
    totalWeight: result.totalWeight,
  };
}

export function hasSameStopOverlap(startIds: string[], endIds: string[]): boolean {
  const endSet = new Set(endIds);
  return startIds.some((id) => endSet.has(id));
}

export function findRoutes(
  graph: TransitGraph,
  startIds: string[],
  endIds: string[],
  maxOptions = 3,
): RouteOption[] {
  if (hasSameStopOverlap(startIds, endIds)) {
    return [];
  }

  const candidates: RouteOption[] = [];
  const seen = new Set<string>();

  function collect(result: DijkstraResult | null) {
    if (!result) return;
    const opt = toRouteOption(graph, result, 'Alternatif');
    if (opt && !seen.has(opt.id)) {
      seen.add(opt.id);
      candidates.push(opt);
    }
  }

  const fewestTransfersResult = runDijkstra(graph, startIds, endIds, {
    transferMultiplier: 1,
    prioritizeBoardings: true,
  });
  if (!fewestTransfersResult) {
    return [];
  }
  collect(fewestTransfersResult);

  if (maxOptions > 1) {
    const balancedResult = runDijkstra(graph, startIds, endIds, {
      transferMultiplier: 1,
    });
    collect(balancedResult);

    const fewestStopsResult = runDijkstra(graph, startIds, endIds, {
      transferMultiplier: 0.25,
      preferFewerStops: true,
    });
    collect(fewestStopsResult);

    const primaryTransfers = new Set(
      fewestTransfersResult.edges.filter((e) => e.kind === 'transfer').map(edgeKey),
    );
    if (primaryTransfers.size > 0) {
      const altResult = runDijkstra(graph, startIds, endIds, {
        transferMultiplier: 1,
        penalizedEdges: primaryTransfers,
      });
      collect(altResult);
    }
  }

  candidates.sort((a, b) => {
    if (a.transferCount !== b.transferCount) return a.transferCount - b.transferCount;
    const aDuration = estimateTripDuration(a).total;
    const bDuration = estimateTripDuration(b).total;
    const durationDifference = aDuration.min + aDuration.max - bDuration.min - bDuration.max;
    if (durationDifference !== 0) return durationDifference;
    if (a.totalStops !== b.totalStops) return a.totalStops - b.totalStops;
    if (a.walkMinutes !== b.walkMinutes) return a.walkMinutes - b.walkMinutes;
    return a.totalWeight - b.totalWeight;
  });

  const sliced = candidates.slice(0, maxOptions);
  const topStops = sliced[0]?.totalStops ?? Infinity;

  return sliced.map((opt, idx) => ({
    ...opt,
    label:
      idx === 0
        ? 'Rekomendasi Utama'
        : opt.totalStops < topStops
          ? 'Paling Sedikit Halte'
          : 'Alternatif',
  }));
}
