import type { Corridor, MileInfo, RouteOption, RoutesData, SearchItem, TransitGraph } from '../types/transit';
import { findNearestStops } from './geo';
import { findRoutes, hasSameStopOverlap } from './routing';

const bandungClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function getBandungDeparture(now = new Date()): string {
  return bandungClock.format(now).replace(' ', 'T');
}

export function getServiceWindow(corridor: Corridor, departure: string) {
  const dayOfWeek = new Date(`${departure.slice(0, 10)}T00:00:00Z`).getUTCDay();
  const { saturday, sunday, weekday } = corridor.schedule;
  if (dayOfWeek === 6 && saturday) return saturday;
  if (dayOfWeek === 0 && sunday) return sunday;
  return weekday;
}

export function isOperating(corridor: Corridor, departure: string): boolean {
  const { start, end } = getServiceWindow(corridor, departure);
  const time = departure.slice(11, 16);
  return start <= end
    ? time >= start && time <= end
    : time >= start || time <= end;
}

function filterOperatingRoutes(graph: TransitGraph, routes: RoutesData, departure: string): TransitGraph {
  const operating = new Set(routes.corridors
    .filter((corridor) => isOperating(corridor, departure))
    .map((corridor) => corridor.id));
  if (operating.size === routes.corridors.length) return graph;

  return {
    nodes: graph.nodes,
    adjacency: new Map(Array.from(graph.adjacency, ([id, edges]) => [
      id,
      operating.has(graph.nodes.get(id)!.corridor.id)
        ? edges
        : edges.filter((edge) => edge.kind === 'transfer'),
    ])),
  };
}

interface Endpoint {
  stopIds: string[];
  mileInfo?: MileInfo;
}

interface TripCandidate {
  from: Endpoint;
  to: Endpoint;
  distance: number;
  walkMinutes: number;
  options: RouteOption[];
}

function compareTripCandidates(a: TripCandidate, b: TripCandidate): number {
  return a.options[0].transferCount - b.options[0].transferCount
    || a.walkMinutes - b.walkMinutes
    || a.distance - b.distance
    || a.options[0].totalStops - b.options[0].totalStops;
}

function getEndpoints(routes: RoutesData, item: SearchItem): Endpoint[] {
  const mileInfo = item.mileInfo;
  if (!mileInfo) return [{ stopIds: item.stopIds }];

  return findNearestStops(routes, mileInfo.lat, mileInfo.lng, 5).map((nearestStop) => ({
    stopIds: nearestStop.stopIds,
    mileInfo: { ...mileInfo, nearestStop },
  }));
}

export function findTrip(
  graph: TransitGraph,
  routes: RoutesData,
  origin: SearchItem,
  destination: SearchItem,
  departure: string,
) {
  if (hasSameStopOverlap(origin.stopIds, destination.stopIds)) {
    return { kind: 'same-stop' } as const;
  }

  const origins = getEndpoints(routes, origin);
  const destinations = getEndpoints(routes, destination);
  const pairs = origins.flatMap((from) => destinations.map((to) => ({
    from,
    to,
    distance: (from.mileInfo?.nearestStop.distanceMeters ?? 0)
      + (to.mileInfo?.nearestStop.distanceMeters ?? 0),
  })));

  const operatingGraph = filterOperatingRoutes(graph, routes, departure);
  const candidateGraphs = operatingGraph === graph ? [graph] : [operatingGraph, graph];
  // Compare only the optimal route for each candidate pair, then generate alternatives for the winner.
  const candidateOptionLimit = pairs.length === 1 ? 3 : 1;
  for (const candidateGraph of candidateGraphs) {
    let best: TripCandidate | null = null;

    for (const { from, to, distance } of pairs) {
      const options = findRoutes(candidateGraph, from.stopIds, to.stopIds, candidateOptionLimit);
      if (options.length === 0) continue;

      const candidate: TripCandidate = {
        from,
        to,
        distance,
        options,
        walkMinutes: options[0].walkMinutes
          + (from.mileInfo?.nearestStop.walkMinutes ?? 0)
          + (to.mileInfo?.nearestStop.walkMinutes ?? 0),
      };
      if (!best || compareTripCandidates(candidate, best) < 0) best = candidate;
    }

    if (best) {
      return {
        kind: 'found',
        options: pairs.length === 1
          ? best.options
          : findRoutes(candidateGraph, best.from.stopIds, best.to.stopIds),
        outsideHours: candidateGraph !== operatingGraph,
        originMile: best.from.mileInfo ?? null,
        destinationMile: best.to.mileInfo ?? null,
      } as const;
    }
  }

  return { kind: 'not-found' } as const;
}
