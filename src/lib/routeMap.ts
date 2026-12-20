import type { MileInfo, RouteOption } from '../types/transit';

export interface RidePolyline {
  corridorId: string;
  shortLabel: string;
  color: string;
  textColor: string;
  points: [number, number][];
}

export interface WalkPolyline {
  kind: 'first-mile' | 'transfer' | 'last-mile';
  points: [[number, number], [number, number]];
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
      const points: [number, number][] = [];

      for (const stop of stops) {
        if (stop.lat === null || stop.lng === null) {
          missingStopIds.add(stop.id);
        } else {
          const point: [number, number] = [stop.lat, stop.lng];
          points.push(point);
          boundsPoints.push(point);
        }
      }

      if (points.length >= 2) {
        rideLines.push({
          corridorId: segment.corridor.id,
          shortLabel: segment.corridor.shortLabel,
          color: segment.corridor.color,
          textColor: segment.corridor.textColor,
          points,
        });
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
          sublabel: `Naik · Koridor ${segment.corridor.shortLabel}`,
          lat: segment.fromStop.lat,
          lng: segment.fromStop.lng,
          color: segment.corridor.color,
        });
      }

      if (segment.toStop.lat !== null && segment.toStop.lng !== null) {
        markers.push({
          kind: 'alight',
          label: segment.toStop.name,
          sublabel: `Turun · Koridor ${segment.corridor.shortLabel}`,
          lat: segment.toStop.lat,
          lng: segment.toStop.lng,
          color: segment.corridor.color,
        });
      }
    } else {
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
        walkLines.push({
          kind: 'transfer',
          points: [fromPt, toPt],
        });
        boundsPoints.push(fromPt, toPt);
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
    walkLines.push({
      kind: 'first-mile',
      points: [pinPt, stopPt],
    });
    boundsPoints.push(pinPt, stopPt);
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
    walkLines.push({
      kind: 'last-mile',
      points: [stopPt, pinPt],
    });
    boundsPoints.push(stopPt, pinPt);
  }

  return {
    rideLines,
    walkLines,
    markers,
    boundsPoints,
    missingStopsCount: missingStopIds.size,
  };
}
