import type {
  GraphEdge,
  RideSegment,
  RouteOption,
  RouteSegment,
  RoutesData,
  StopNode,
  Transfer,
  TransitGraph,
} from '../types/transit';

function getTransferWeight(transfer: Transfer): number {
  return transfer.type === 'opposing' ? 6 : 10 + transfer.walkMinutes;
}

export function buildGraph(routes: RoutesData): TransitGraph {
  const nodes = new Map<string, StopNode>();
  const adjacency = new Map<string, GraphEdge[]>();

  for (const corridor of routes.corridors) {
    for (const direction of corridor.directions) {
      direction.stops.forEach((stop, index) => {
        nodes.set(stop.id, { stop, corridor, direction, index });
        if (!adjacency.has(stop.id)) {
          adjacency.set(stop.id, []);
        }

        if (index > 0) {
          const prevStop = direction.stops[index - 1];
          adjacency.get(prevStop.id)!.push({
            kind: 'ride',
            from: prevStop.id,
            to: stop.id,
            weight: 1,
          });
        }
      });
    }
  }

  for (const transfer of routes.transfers) {
    if (!nodes.has(transfer.fromStopId) || !nodes.has(transfer.toStopId)) {
      continue;
    }
    adjacency.get(transfer.fromStopId)!.push({
      kind: 'transfer',
      from: transfer.fromStopId,
      to: transfer.toStopId,
      weight: getTransferWeight(transfer),
      transfer,
    });
  }

  return { nodes, adjacency };
}

interface DijkstraConfig {
  transferMultiplier: number;
  transferBasePenalty?: number;
  penalizedEdges?: Set<string>;
}

interface DijkstraResult {
  edges: GraphEdge[];
  totalWeight: number;
}

function edgeKey(edge: GraphEdge): string {
  return `${edge.kind}:${edge.from}->${edge.to}`;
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

  const dist = new Map<string, number>();
  const prevEdge = new Map<string, GraphEdge>();
  const visited = new Set<string>();
  const queue: Array<{ id: string; cost: number }> = [];

  for (const startId of validStarts) {
    dist.set(startId, 0);
    queue.push({ id: startId, cost: 0 });
  }

  let reachedEnd: string | null = null;

  while (queue.length > 0) {
    let minIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].cost < queue[minIdx].cost) {
        minIdx = i;
      }
    }
    const current = queue.splice(minIdx, 1)[0];

    if (visited.has(current.id)) continue;
    visited.add(current.id);

    if (endSet.has(current.id)) {
      reachedEnd = current.id;
      break;
    }

    const edges = graph.adjacency.get(current.id) ?? [];
    const cameFromTransfer = prevEdge.get(current.id)?.kind === 'transfer';
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      if (cameFromTransfer && edge.kind === 'transfer') continue;

      let stepCost =
        edge.kind === 'transfer'
          ? (config.transferBasePenalty ?? 0) + edge.weight * config.transferMultiplier
          : edge.weight;
      if (config.penalizedEdges?.has(edgeKey(edge))) {
        stepCost += 25;
      }

      const nextCost = current.cost + stepCost;
      const prevBest = dist.get(edge.to);
      if (prevBest === undefined || nextCost < prevBest) {
        dist.set(edge.to, nextCost);
        prevEdge.set(edge.to, edge);
        queue.push({ id: edge.to, cost: nextCost });
      }
    }
  }

  if (!reachedEnd) {
    return null;
  }

  const edges: GraphEdge[] = [];
  let cursor = reachedEnd;
  while (prevEdge.has(cursor)) {
    const edge = prevEdge.get(cursor)!;
    edges.push(edge);
    cursor = edge.from;
  }
  edges.reverse();

  return {
    edges,
    totalWeight: dist.get(reachedEnd) ?? 0,
  };
}

function buildSegments(graph: TransitGraph, edges: GraphEdge[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let currentRide: RideSegment | null = null;

  for (const edge of edges) {
    if (edge.kind === 'ride') {
      const fromNode = graph.nodes.get(edge.from)!;
      const toNode = graph.nodes.get(edge.to)!;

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
    transferBasePenalty: 50,
  });
  if (!fewestTransfersResult) {
    return [];
  }
  collect(fewestTransfersResult);

  const balancedResult = runDijkstra(graph, startIds, endIds, {
    transferMultiplier: 1,
  });
  collect(balancedResult);

  const fewestStopsResult = runDijkstra(graph, startIds, endIds, {
    transferMultiplier: 0.25,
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

  candidates.sort((a, b) => {
    if (a.transferCount !== b.transferCount) return a.transferCount - b.transferCount;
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
