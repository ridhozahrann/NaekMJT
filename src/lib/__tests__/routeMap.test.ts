import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { MileInfo, RouteOption, RoutesData } from '../../types/transit';
import { haversineMeters } from '../geo';
import { applyWalkingRoutes, buildRouteMapGeometry } from '../routeMap';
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

  it('draws the direct Telkom University trip from Puskesmas to Alun-alun', () => {
    const origin = resolveQuery('Tel-U')!;
    const destination = resolveQuery('Alun-Alun Bandung')!;
    const option = findRoutes(graph, origin.stopIds, destination.stopIds)[0];
    const geometry = buildRouteMapGeometry(option);

    expect(geometry.rideLines).toHaveLength(1);
    expect(geometry.rideLines[0].corridorId).toBe('3');
    const line = geometry.rideLines[0];
    expect(line.followsRoad).toBe(true);
    expect(line.points.length).toBeGreaterThan(option.totalStops + 1);
    expect(haversineMeters(...line.points[0], -6.967603, 107.637407)).toBeLessThan(100);
    expect(haversineMeters(...line.points.at(-1)!, -6.921285, 107.607149)).toBeLessThan(100);
    expect(geometry.markers).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'board', label: 'Puskesmas Bojongsoang', lat: -6.967603, lng: 107.637407 }),
      expect.objectContaining({ kind: 'alight', label: 'Alun-alun Bandung', lat: -6.921285, lng: 107.607149 }),
    ]));
    expect(geometry.walkLines).toHaveLength(0);
    expect(geometry.missingStopsCount).toBe(0);
  });

  it('provides road geometry for every direction with distinct, located stops', () => {
    for (const corridor of routesData.corridors) {
      for (const direction of corridor.directions) {
        const option: RouteOption = {
          id: direction.id,
          label: 'Test route',
          transferCount: 0,
          totalStops: direction.stops.length - 1,
          walkMinutes: 0,
          totalWeight: 0,
          segments: [{
            kind: 'ride',
            corridor,
            direction,
            fromStop: direction.stops[0],
            toStop: direction.stops.at(-1)!,
            intermediateStops: direction.stops.slice(1, -1),
            stopCount: direction.stops.length - 1,
          }],
        };
        const geometry = buildRouteMapGeometry(option);
        expect(geometry.rideLines.length, direction.id).toBeGreaterThan(0);
        expect(geometry.rideLines.every((line) => line.followsRoad), direction.id).toBe(true);
        expect(geometry.missingStopsCount, direction.id).toBe(0);
      }
    }
  });

  it('maps both Borromeus platforms in Dago rather than far east of Bandung', () => {
    const a = graph.nodes.get('rs-santo-borromeus-a-4-to-dago')!.stop;
    const b = graph.nodes.get('rs-santo-borromeus-b-4-to-leuwipanjang')!.stop;
    expect(a.osmNodeId).toBe(1663274764);
    expect(b.osmNodeId).toBe(25448775);
    expect(haversineMeters(a.lat!, a.lng!, -6.8946, 107.6132)).toBeLessThan(100);
    expect(haversineMeters(b.lat!, b.lng!, -6.8946, 107.6132)).toBeLessThan(100);
    expect(haversineMeters(a.lat!, a.lng!, b.lat!, b.lng!)).toBeGreaterThan(30);
  });

  it('keeps the Cileunyi-to-Dipatiukur route on the westbound Padaleunyi motorway', () => {
    const [option] = findRoutes(graph,
      ['cileunyi-b-5-to-dipatiukur'], ['tatang-sumantri-5-to-dipatiukur'], 1);
    const geometry = buildRouteMapGeometry(option);
    expect(geometry.rideLines.every((line) => line.followsRoad)).toBe(true);
    expect(geometry.rideLines.flatMap((line) => line.points).some((point) =>
      haversineMeters(...point, -6.968428, 107.679107) < 10)).toBe(true);
  });

  it('draws a pedestrian path for a mapped transfer', () => {
    const from = graph.nodes.get('stasiun-timur-3-to-bec')!.stop;
    const to = graph.nodes.get('sma-pasundan-2-to-alun-alun')!.stop;
    const transfer = routesData.transfers.find((edge) => edge.fromStopId === from.id && edge.toStopId === to.id)!;
    const option: RouteOption = {
      id: 'walking-transfer',
      label: 'Test transfer',
      transferCount: 1,
      totalStops: 0,
      walkMinutes: transfer.walkMinutes,
      totalWeight: 0,
      segments: [{ kind: 'transfer', fromStop: from, toStop: to, transfer }],
    };
    const geometry = buildRouteMapGeometry(option);
    expect(geometry.walkLines[0].followsRoad).toBe(true);
    expect(geometry.walkLines[0].points.length).toBeGreaterThan(2);
  });

  it('draws the road through inactive stops without advertising them as passenger stops', () => {
    const direction = routesData.corridors.find((corridor) => corridor.id === '6')!.directions[1];
    const [option] = findRoutes(graph, [direction.stops[0].id], [direction.stops.at(-1)!.id], 1);
    const geometry = buildRouteMapGeometry(option);
    expect(geometry.rideLines.every((line) => line.followsRoad)).toBe(true);
    for (const stop of direction.stops.filter((stop) => stop.inactive)) {
      expect(geometry.markers.some((marker) => marker.label === stop.name)).toBe(false);
    }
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
    expect(geom.walkLines.filter((l) => l.kind !== 'transfer').every((l) => !l.followsRoad)).toBe(true);
    expect(geom.markers.some((m) => m.kind === 'origin-pin')).toBe(true);
    expect(geom.markers.some((m) => m.kind === 'destination-pin')).toBe(true);

    const first = geom.walkLines.find((line) => line.kind === 'first-mile')!;
    const last = geom.walkLines.find((line) => line.kind === 'last-mile')!;
    const firstPath = { from: first.from, to: first.to, points: [first.from, first.to], distanceMeters: 260, walkMinutes: 4 };
    const lastPath = { from: last.from, to: last.to, points: [last.from, last.to], distanceMeters: 95, walkMinutes: 2 };
    const updated = applyWalkingRoutes(geom, [firstPath, lastPath]);
    expect(updated.walkLines.find((line) => line.kind === 'first-mile')).toMatchObject({
      followsRoad: true,
      walkingRoute: firstPath,
    });
    expect(updated.walkLines.find((line) => line.kind === 'last-mile')).toMatchObject({
      followsRoad: true,
      walkingRoute: lastPath,
    });
    expect(geom.walkLines.find((line) => line.kind === 'first-mile')?.followsRoad).toBe(false);
    expect(updated.rideLines).toBe(geom.rideLines);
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
    expect(geom.rideLines[0].followsRoad).toBe(false);
    expect(geom.markers.some((m) => m.label === 'Halte Null')).toBe(false);
  });
});
