import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RoutesData, SearchItem } from '../../types/transit';
import { findNearestStops } from '../geo';
import { buildGraph } from '../routing';
import { resolveQuery } from '../search';
import { findTrip, isOperating } from '../trip';

const routesData = routesJson as RoutesData;
const graph = buildGraph(routesData);

function makeAddressItem(
  role: 'origin' | 'destination',
  label: string,
  lat: number,
  lng: number,
): SearchItem {
  const nearest = findNearestStops(routesData, lat, lng, 1)[0];
  return {
    id: `addr-${role}`,
    kind: 'address',
    title: label,
    subtitle: '',
    keywords: [label],
    stopIds: nearest.stopIds,
    corridors: nearest.corridors,
    mileInfo: {
      role,
      addressLabel: label,
      nearestStop: nearest,
      lat,
      lng,
    },
  };
}

describe('trip planning and schedules', () => {
  it('checks Corridor 6 weekday afternoon cutoff correctly', () => {
    const corridor6 = routesData.corridors.find((c) => c.id === '6')!;
    expect(isOperating(corridor6, '2026-05-04T12:30')).toBe(true);
    expect(isOperating(corridor6, '2026-05-04T14:00')).toBe(false);
  });

  it('checks Corridor 3 Sunday start time correctly', () => {
    const corridor3 = routesData.corridors.find((c) => c.id === '3')!;
    expect(isOperating(corridor3, '2026-05-03T10:00')).toBe(false);
    expect(isOperating(corridor3, '2026-05-03T16:30')).toBe(true);
  });

  it('returns same-stop when origin and destination match', () => {
    const bip = resolveQuery('BIP')!;
    expect(findTrip(graph, routesData, bip, bip, '2026-05-04T09:00')).toEqual({
      kind: 'same-stop',
    });
  });

  it('finds operating daytime trip for Bojongsoang to BIP', () => {
    const origin = resolveQuery('Bojongsoang')!;
    const dest = resolveQuery('BIP')!;
    const trip = findTrip(graph, routesData, origin, dest, '2026-05-04T09:00');
    expect(trip.kind).toBe('found');
    if (trip.kind === 'found') {
      expect(trip.outsideHours).toBe(false);
      expect(trip.options.length).toBeGreaterThan(0);
    }
  });

  it('routes Telkom University directly to Alun-alun Bandung via Puskesmas Bojongsoang', () => {
    for (const destination of ['Alun-Alun Bandung', 'Alun-alun']) {
      const from = resolveQuery('Telkom University')!;
      const to = resolveQuery(destination)!;
      const trip = findTrip(graph, routesData, from, to, '2026-05-04T09:00');
      expect(trip.kind).toBe('found');
      if (trip.kind !== 'found') continue;

      expect(trip.options[0].transferCount).toBe(0);
      expect(trip.options[0].segments).toHaveLength(1);
      expect(trip.options[0].segments[0]).toMatchObject({
        kind: 'ride',
        corridor: { id: '3' },
        direction: { id: '3-to-bec' },
        fromStop: { id: 'puskesmas-bojongsoang-3-to-bec' },
        toStop: { id: 'alun-alun-bandung-3-to-bec' },
      });
    }
  });

  it('uses the opposite campus stop on the return trip from Alun-alun', () => {
    const trip = findTrip(
      graph,
      routesData,
      resolveQuery('Alun-Alun Bandung')!,
      resolveQuery('Tel-U')!,
      '2026-05-04T09:00',
    );
    expect(trip.kind).toBe('found');
    if (trip.kind !== 'found') return;

    expect(trip.options[0].transferCount).toBe(0);
    expect(trip.options[0].segments[0]).toMatchObject({
      kind: 'ride',
      direction: { id: '3-to-baleendah' },
      toStop: { id: 'transmart-buah-batu-3-to-baleendah' },
    });
  });

  it('chooses different campus boarding stops when precise pins are used', () => {
    const destination = resolveQuery('Alun-Alun Bandung')!;
    for (const stopId of ['puskesmas-bojongsoang-3-to-bec', 'sd-negeri-lengkong-3-to-bec']) {
      const stop = graph.nodes.get(stopId)!.stop;
      const origin = makeAddressItem('origin', 'Lokasi kampus', stop.lat!, stop.lng!);
      const trip = findTrip(graph, routesData, origin, destination, '2026-05-04T09:00');
      expect(trip.kind).toBe('found');
      if (trip.kind !== 'found') continue;

      expect(trip.options[0].segments[0]).toMatchObject({ kind: 'ride', fromStop: { id: stopId } });
      expect(trip.originMile?.nearestStop.distanceMeters).toBe(0);
    }
  });

  it('falls back to reference route outside operating hours', () => {
    const origin = resolveQuery('Bojongsoang')!;
    const dest = resolveQuery('BIP')!;
    const trip = findTrip(graph, routesData, origin, dest, '2026-05-04T02:00');
    expect(trip.kind).toBe('found');
    if (trip.kind === 'found') {
      expect(trip.outsideHours).toBe(true);
      expect(trip.options.length).toBeGreaterThan(0);
    }
  });

  it('returns mileInfo for coordinate-based address searches', () => {
    const origin = makeAddressItem('origin', 'Bojongsoang', -6.9733, 107.6305);
    const dest = makeAddressItem('destination', 'BIP', -6.9086, 107.6108);
    const trip = findTrip(graph, routesData, origin, dest, '2026-05-04T09:00');
    expect(trip.kind).toBe('found');
    if (trip.kind === 'found') {
      expect(trip.originMile).not.toBeNull();
      expect(trip.destinationMile).not.toBeNull();
    }
  });
});
