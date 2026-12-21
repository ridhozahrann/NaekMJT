import roadShapesJson from '../data/route-shapes.json';
import type { Direction, MileInfo, RouteOption, Stop } from '../types/transit';
import { haversineMeters } from './geo';
import type { MapPoint, WalkingRoute } from './walkingRoute';

interface DirectionShape {
  stops: [string, number | null, number | null][];
  legs: (string | null)[];
}

const roadShapes = roadShapesJson as unknown as {
  directions: Record<string, DirectionShape>;
  transfers: Record<string, string>;
};

export interface RidePolyline {
  corridorId: string;
  shortLabel: string;
  color: string;
  textColor: string;
  points: MapPoint[];
  followsRoad: boolean;
}

export interface WalkPolyline {
  kind: 'first-mile' | 'transfer' | 'last-mile';
  from: MapPoint;
  to: MapPoint;
  points: MapPoint[];
  followsRoad: boolean;
  walkingRoute?: WalkingRoute;
}

export interface RouteMapMarker {
  kind: 'origin-pin' | 'destination-pin' | 'board' | 'alight' | 'transfer' | 'intermediate';
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
  color: string;
}

export interface RouteMapGeometry {
  rideLines: RidePolyline[];
  walkLines: WalkPolyline[];
  markers: RouteMapMarker[];
  boundsPoints: [number, number][];
  missingStopsCount: number;
}

function samePoint(a: MapPoint, b: MapPoint): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function decodePolyline(encoded: string): MapPoint[] | null {
  const points: MapPoint[] = [];
  const previous = [0, 0];
  let index = 0;

  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis++) {
      let value = 0;
      let shift = 0;
      let byte: number;
      do {
        if (index === encoded.length || shift > 30) return null;
        byte = encoded.charCodeAt(index++) - 63;
        if (byte < 0 || byte > 63) return null;
        value |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      previous[axis] += (value & 1) ? ~(value >> 1) : value >> 1;
    }
    points.push([previous[0] / 1_000_000, previous[1] / 1_000_000]);
  }

  return points.length >= 2 ? points : null;
}

function findRideLeg(direction: Direction, from: Stop, to: Stop): MapPoint[] | null {
  const shape = roadShapes.directions[direction.id];
  if (!shape) return null;

  const start = direction.stops.findIndex((stop) => stop.id === from.id);
  const end = direction.stops.findIndex((stop) => stop.id === to.id);
  const index = shape.stops.findIndex(([id]) => id === from.id);
  if (start < 0 || index < 0 || end <= start) return null;
  const stops = direction.stops.slice(start, end + 1);
  if (stops.slice(1, -1).some((stop) => !stop.inactive)) return null;
  // Keep the path through inactive stops but verify every waypoint against the cached shape.
  const points: MapPoint[] = [];
  for (const [offset, stop] of stops.entries()) {
    const cached = shape.stops[index + offset];
    if (!cached || cached[0] !== stop.id || cached[1] !== stop.lat || cached[2] !== stop.lng) return null;
    if (offset === stops.length - 1) break;
    const encoded = shape.legs[index + offset];
    const leg = encoded ? decodePolyline(encoded) : null;
    if (!leg) return null;
    points.push(...leg);
  }
  return points;
}

function makeWalkLine(kind: WalkPolyline['kind'], from: MapPoint, to: MapPoint): WalkPolyline {
  const encoded = roadShapes.transfers[`${from.join(',')}>${to.join(',')}`];
  const shape = encoded ? decodePolyline(encoded) : null;
  return {
    kind,
    from,
    to,
    points: shape ?? [from, to],
    followsRoad: Boolean(shape) || samePoint(from, to),
  };
}

export function applyWalkingRoutes(
  geometry: RouteMapGeometry,
  routes: WalkingRoute[],
): RouteMapGeometry {
  if (routes.length === 0) return geometry;

  const walkLines = geometry.walkLines.map((line) => {
    if (line.kind === 'transfer' || line.followsRoad) return line;
    const route = routes.find((candidate) => samePoint(candidate.from, line.from) && samePoint(candidate.to, line.to));
    if (!route) return line;
    return { ...line, points: route.points, followsRoad: true, walkingRoute: route };
  });

  return {
    ...geometry,
    walkLines,
    boundsPoints: [...geometry.boundsPoints, ...walkLines.flatMap((line) => line.points)],
  };
}

export function buildRouteMapGeometry(
  option: RouteOption,
  originMile?: MileInfo | null,
  destinationMile?: MileInfo | null,
): RouteMapGeometry {
  const rideLines: RidePolyline[] = [];
  const walkLines: WalkPolyline[] = [];
  const markers: RouteMapMarker[] = [];
  const boundsPoints: [number, number][] = [];
  const missingStopIds = new Set<string>();

  for (const segment of option.segments) {
    if (segment.kind === 'ride') {
      const stops = [segment.fromStop, ...segment.intermediateStops, segment.toStop];
      let previous: { stop: Stop; point: MapPoint } | null = null;
      let line: RidePolyline | null = null;

      for (const stop of stops) {
        if (stop.lat === null || stop.lng === null) {
          missingStopIds.add(stop.id);
          continue;
        }

        const point: MapPoint = [stop.lat, stop.lng];
        boundsPoints.push(point);

        if (previous && !samePoint(previous.point, point)) {
          const roadLeg = findRideLeg(segment.direction, previous.stop, stop);
          const points = roadLeg ?? [previous.point, point];
          const followsRoad = Boolean(roadLeg);
          boundsPoints.push(...points);

          const previousLineEnd = line?.points.at(-1);
          if (line && previousLineEnd && line.followsRoad === followsRoad &&
              haversineMeters(...previousLineEnd, ...points[0]) <= 2) {
            line.points.push(...(samePoint(previousLineEnd, points[0]) ? points.slice(1) : points));
          } else {
            line = {
              corridorId: segment.corridor.id,
              shortLabel: segment.corridor.shortLabel,
              color: segment.corridor.color,
              textColor: segment.corridor.textColor,
              points: [...points],
              followsRoad,
            };
            rideLines.push(line);
          }
        }

        previous = { stop, point };
      }

      for (const stop of segment.intermediateStops) {
        if (stop.lat === null || stop.lng === null) continue;
        markers.push({
          kind: 'intermediate',
          label: stop.name,
          lat: stop.lat,
          lng: stop.lng,
          color: segment.corridor.color,
        });
      }

      if (segment.fromStop.lat !== null && segment.fromStop.lng !== null) {
        markers.push({
          kind: 'board',
          label: segment.fromStop.name,
          sublabel: `Naik · Koridor ${segment.corridor.shortLabel}${segment.fromStop.approximateLocation ? ' · Lokasi perkiraan' : ''}`,
          lat: segment.fromStop.lat,
          lng: segment.fromStop.lng,
          color: segment.corridor.color,
        });
      }

      if (segment.toStop.lat !== null && segment.toStop.lng !== null) {
        markers.push({
          kind: 'alight',
          label: segment.toStop.name,
          sublabel: `Turun · Koridor ${segment.corridor.shortLabel}${segment.toStop.approximateLocation ? ' · Lokasi perkiraan' : ''}`,
          lat: segment.toStop.lat,
          lng: segment.toStop.lng,
          color: segment.corridor.color,
        });
      }
    } else {
      if (segment.transfer.type === 'reboard') continue;
      if (segment.fromStop.lat === null || segment.fromStop.lng === null) {
        missingStopIds.add(segment.fromStop.id);
      }
      if (segment.toStop.lat === null || segment.toStop.lng === null) {
        missingStopIds.add(segment.toStop.id);
      }

      if (
        segment.fromStop.lat !== null &&
        segment.fromStop.lng !== null &&
        segment.toStop.lat !== null &&
        segment.toStop.lng !== null
      ) {
        const fromPt: [number, number] = [segment.fromStop.lat, segment.fromStop.lng];
        const toPt: [number, number] = [segment.toStop.lat, segment.toStop.lng];
        const line = makeWalkLine('transfer', fromPt, toPt);
        walkLines.push(line);
        boundsPoints.push(fromPt, toPt, ...line.points);
      }
    }
  }

  if (originMile) {
    const pinPt: [number, number] = [originMile.lat, originMile.lng];
    const stopPt: [number, number] = [originMile.nearestStop.lat, originMile.nearestStop.lng];
    markers.push({
      kind: 'origin-pin',
      label: originMile.addressLabel,
      sublabel: 'Titik asal',
      lat: originMile.lat,
      lng: originMile.lng,
      color: '#382536',
    });
    const line = makeWalkLine('first-mile', pinPt, stopPt);
    walkLines.push(line);
    boundsPoints.push(pinPt, stopPt, ...line.points);
  }

  if (destinationMile) {
    const pinPt: [number, number] = [destinationMile.lat, destinationMile.lng];
    const stopPt: [number, number] = [
      destinationMile.nearestStop.lat,
      destinationMile.nearestStop.lng,
    ];
    markers.push({
      kind: 'destination-pin',
      label: destinationMile.addressLabel,
      sublabel: 'Titik tujuan',
      lat: destinationMile.lat,
      lng: destinationMile.lng,
      color: '#382536',
    });
    const line = makeWalkLine('last-mile', stopPt, pinPt);
    walkLines.push(line);
    boundsPoints.push(pinPt, stopPt, ...line.points);
  }

  return {
    rideLines,
    walkLines,
    markers,
    boundsPoints,
    missingStopsCount: missingStopIds.size,
  };
}
