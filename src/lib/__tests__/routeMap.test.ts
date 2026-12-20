import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { MileInfo, RouteOption, RoutesData } from '../../types/transit';
import { buildRouteMapGeometry } from '../routeMap';
import { buildGraph, findRoutes } from '../routing';
import { resolveQuery } from '../search';

const routesData = routesJson as RoutesData;
const graph = buildGraph(routesData);

describe('buildRouteMapGeometry', () => {
  it('builds polylines and board/alight markers for a real Bojongsoang to BIP route', () => {
    const origin = resolveQuery('Bojongsoang')!;
    const dest = resolveQuery('BIP')!;
    const option = findRoutes(graph, origin.stopIds, dest.stopIds)[0];

    const geom = buildRouteMapGeometry(option);
    expect(geom.rideLines.length).toBeGreaterThanOrEqual(1);
    expect(geom.rideLines[0].points.length).toBeGreaterThanOrEqual(2);
    expect(geom.markers.some((m) => m.kind === 'board')).toBe(true);
    expect(geom.markers.some((m) => m.kind === 'alight')).toBe(true);
    expect(geom.boundsPoints.length).toBeGreaterThan(0);
  });

  it('includes first-mile and last-mile walk lines and pin markers when mileInfo is present', () => {
    const origin = resolveQuery('Bojongsoang')!;
    const dest = resolveQuery('BIP')!;
    const option = findRoutes(graph, origin.stopIds, dest.stopIds)[0];

    const originMile: MileInfo = {
      role: 'origin',
      addressLabel: 'Lokasi Asal',
      lat: -6.9733,
      lng: 107.6305,
      nearestStop: {
        name: 'Borma Bojongsoang',
        stopIds: origin.stopIds,
        lat: -6.972,
        lng: 107.631,
        distanceMeters: 160,
        walkMinutes: 2,
        corridors: [],
      },
    };
    const destinationMile: MileInfo = {
      role: 'destination',
      addressLabel: 'Lokasi Tujuan',
      lat: -6.9086,
      lng: 107.6108,
      nearestStop: {
        name: 'Bandung Indah Plaza',
        stopIds: dest.stopIds,
        lat: -6.9089,
        lng: 107.6107,
        distanceMeters: 40,
        walkMinutes: 1,
        corridors: [],
      },
    };

    const geom = buildRouteMapGeometry(option, originMile, destinationMile);
    expect(geom.walkLines.some((l) => l.kind === 'first-mile')).toBe(true);
    expect(geom.walkLines.some((l) => l.kind === 'last-mile')).toBe(true);
    expect(geom.markers.some((m) => m.kind === 'origin-pin')).toBe(true);
    expect(geom.markers.some((m) => m.kind === 'destination-pin')).toBe(true);
  });

  it('omits stops with null coordinates and reports missingStopsCount', () => {
    const corridor = routesData.corridors[0];
    const direction = corridor.directions[0];
    const synthetic: RouteOption = {
      id: 'synthetic',
      label: 'Rekomendasi Utama',
      transferCount: 0,
      totalStops: 2,
      walkMinutes: 0,
      totalWeight: 2,
      segments: [
        {
          kind: 'ride',
          corridor,
          direction,
          fromStop: { id: 's-1', name: 'Halte A', lat: -6.92, lng: 107.61 },
          intermediateStops: [{ id: 's-null', name: 'Halte Null', lat: null, lng: null }],
          toStop: { id: 's-2', name: 'Halte B', lat: -6.93, lng: 107.62 },
          stopCount: 2,
        },
      ],
    };

    const geom = buildRouteMapGeometry(synthetic);
    expect(geom.missingStopsCount).toBe(1);
    expect(geom.rideLines).toHaveLength(1);
    expect(geom.rideLines[0].points).toHaveLength(2);
    expect(geom.markers.some((m) => m.label === 'Halte Null')).toBe(false);
  });
});
