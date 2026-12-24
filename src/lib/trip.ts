import type { Corridor, MileInfo, RideSegment, RouteOption, RoutesData, SearchItem, Stop, TransitGraph } from '../types/transit';
import { findNearestStops, haversineMeters } from './geo';
import { estimateTripDuration } from './duration';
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

export function isStopOperating(stop: Stop, departure: string): boolean {
  if (stop.inactive) return false;
  const sunday = new Date(`${departure.slice(0, 10)}T00:00:00Z`).getUTCDay() === 0;
  return !sunday || !stop.sundayAvailableFrom || departure.slice(11, 16) >= stop.sundayAvailableFrom;
}

export function isRideOperating(ride: RideSegment, departure: string): boolean {
  return isOperating(ride.corridor, departure)
    && [ride.fromStop, ...ride.intermediateStops, ride.toStop].every((stop) => isStopOperating(stop, departure));
}

function filterOperatingRoutes(graph: TransitGraph, routes: RoutesData, departure: string): TransitGraph {
  const operating = new Set(routes.corridors
    .filter((corridor) => isOperating(corridor, departure))
    .map((corridor) => corridor.id));
  const unavailable = new Set([...graph.nodes].filter(([, node]) => !isStopOperating(node.stop, departure)).map(([id]) => id));
  if (operating.size === routes.corridors.length && unavailable.size === 0) return graph;

  return {
    nodes: graph.nodes,
    adjacency: new Map(Array.from(graph.adjacency, ([id, edges]) => [
      id,
      edges.filter((edge) => edge.kind === 'transfer' ||
        (operating.has(graph.nodes.get(id)!.corridor.id) && !unavailable.has(id) && !unavailable.has(edge.to))),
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
  // A transfer carries an extra inconvenience cost, but a long walk can outweigh it.
  const score = (candidate: TripCandidate) => {
    const option = candidate.options[0];
    return option.transferCount * 12 + candidate.walkMinutes * 2;
  };
  const duration = (candidate: TripCandidate) => {
    const option = candidate.options[0];
    const estimate = estimateTripDuration(option, candidate.walkMinutes - option.walkMinutes).total;
    return estimate.min + estimate.max;
  };
  return score(a) - score(b)
    || a.distance - b.distance
    || duration(a) - duration(b)
    || a.options[0].totalStops - b.options[0].totalStops;
}

function getEndpoints(routes: RoutesData, item: SearchItem): Endpoint[] {
  const mileInfo = item.mileInfo;
  if (!mileInfo) return [{ stopIds: item.stopIds }];

  return findNearestStops(routes, mileInfo.lat, mileInfo.lng, 8).map((nearestStop) => ({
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
  const sharedStop = hasSameStopOverlap(origin.stopIds.filter((id) => graph.nodes.has(id)), destination.stopIds);
  const distinctPins = origin.mileInfo && destination.mileInfo && haversineMeters(
    origin.mileInfo.lat, origin.mileInfo.lng, destination.mileInfo.lat, destination.mileInfo.lng,
  ) > 250;
  if (sharedStop && !distinctPins) {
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
