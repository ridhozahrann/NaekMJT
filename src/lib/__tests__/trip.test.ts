import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RoutesData, SearchItem } from '../../types/transit';
import { findNearestStops } from '../geo';
import { buildGraph } from '../routing';
import { resolveQuery } from '../search';
import { findTrip, isOperating, isStopOperating } from '../trip';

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
  it('enforces the published daily windows for all six main corridors', () => {
    const windows = [
      ['04:40', '20:30'], ['04:30', '20:00'], ['04:30', '20:00'],
      ['04:30', '20:30'], ['04:30', '19:30'], ['06:00', '13:00'],
    ];
    for (const [index, [start, end]] of windows.entries()) {
      const corridor = routesData.corridors[index];
      for (const day of ['2026-05-03', '2026-05-04', '2026-05-09']) {
        expect(isOperating(corridor, `${day}T${start}`)).toBe(true);
        expect(isOperating(corridor, `${day}T${end}`)).toBe(true);
        const outside = (time: string, delta: number) => {
          const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + delta;
          return `${day}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        };
        expect(isOperating(corridor, outside(start, -1))).toBe(false);
        expect(isOperating(corridor, outside(end, 1))).toBe(false);
      }
    }
  });

  it('checks Corridor 6 weekday afternoon cutoff correctly', () => {
    const corridor6 = routesData.corridors.find((c) => c.id === '6')!;
    expect(isOperating(corridor6, '2026-05-04T12:30')).toBe(true);
    expect(isOperating(corridor6, '2026-05-04T14:00')).toBe(false);
  });

  it('checks Corridor 3 Sunday start time correctly', () => {
    const corridor3 = routesData.corridors.find((c) => c.id === '3')!;
    expect(isOperating(corridor3, '2026-05-03T04:29')).toBe(false);
    expect(isOperating(corridor3, '2026-05-03T10:00')).toBe(true);
    expect(isOperating(corridor3, '2026-05-03T16:30')).toBe(true);
  });

  it('uses the shorter Sunday service in both directions before 16:00', () => {
    const corridor = routesData.corridors.find((c) => c.id === '3')!;
    for (const stop of corridor.directions.flatMap((direction) => direction.stops)) {
      expect(isStopOperating(stop, '2026-05-03T15:59')).toBe(!stop.sundayAvailableFrom);
      expect(isStopOperating(stop, '2026-05-03T16:00')).toBe(true);
      expect(isStopOperating(stop, '2026-05-04T09:00')).toBe(true);
    }
    const huda = resolveQuery('Masjid Jami Baitul Huda A')!;
    const square = resolveQuery('Alun-alun Bandung')!;
    const trip = findTrip(graph, routesData, huda, square, '2026-05-03T10:00');
    expect(trip).toMatchObject({ kind: 'found', outsideHours: false });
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

  it('prefers the closest direct bus toward Alun-alun over a nearer stop toward Baleendah', () => {
    const origin = makeAddressItem('origin', 'Area Telkom University', -6.971781, 107.634559);
    expect(origin.mileInfo?.nearestStop.name).toBe('Permata Buah Batu');

    const trip = findTrip(graph, routesData, origin, resolveQuery('Alun-Alun Bandung')!, '2026-05-04T09:00');
    expect(trip.kind).toBe('found');
    if (trip.kind !== 'found') return;

    expect(trip.originMile?.nearestStop.name).toBe('SD Negeri Lengkong');
    expect(trip.options[0].transferCount).toBe(0);
    expect(trip.options[0].segments).toHaveLength(1);
    expect(trip.options[0].segments[0]).toMatchObject({
      kind: 'ride',
      direction: { id: '3-to-bec' },
      fromStop: { id: 'sd-negeri-lengkong-3-to-bec' },
      toStop: { id: 'alun-alun-bandung-3-to-bec' },
    });
  });

  it('keeps Permata Buah Batu for the return direction when it is closest to the destination', () => {
    const destination = makeAddressItem('destination', 'Area Telkom University', -6.971781, 107.634559);
    const trip = findTrip(graph, routesData, resolveQuery('Alun-Alun Bandung')!, destination, '2026-05-04T09:00');
    expect(trip.kind).toBe('found');
    if (trip.kind !== 'found') return;

    expect(trip.destinationMile?.nearestStop.name).toBe('Permata Buah Batu');
    expect(trip.options[0].transferCount).toBe(0);
    expect(trip.options[0].segments[0]).toMatchObject({
      direction: { id: '3-to-baleendah' },
      toStop: { id: 'permata-buah-batu-3-to-baleendah' },
    });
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

  for (const corridor of routesData.corridors) {
    for (const direction of corridor.directions) {
      it(`prioritizes a direct journey between nearby pins in ${direction.id}`, () => {
        const active = direction.stops.filter((stop) => !stop.inactive);
        // Test direct portions; the mandatory change is verified independently.
        const depotIndex = active.findIndex((stop) => stop.requiresReboarding);
        const direct = depotIndex === -1 ? active : active.slice(depotIndex);
        const from = direct[Math.floor(direct.length / 4)];
        const to = direct[Math.floor(direct.length * 3 / 4)];
        const origin = makeAddressItem('origin', from.name, from.lat!, from.lng!);
        const destination = makeAddressItem('destination', to.name, to.lat!, to.lng!);
        const trip = findTrip(graph, routesData, origin, destination, '2026-05-04T09:00');

        expect(trip.kind).toBe('found');
        if (trip.kind !== 'found') return;
        expect(trip.outsideHours).toBe(false);
        expect(trip.options[0].transferCount).toBe(0);
        expect(trip.originMile?.nearestStop.stopIds).toContain(trip.options[0].segments[0].fromStop.id);
        expect(trip.destinationMile?.nearestStop.stopIds).toContain(trip.options[0].segments.at(-1)!.toStop.id);
        const boarding = trip.options[0].segments[0].fromStop;
        const alighting = trip.options[0].segments.at(-1)!.toStop;
        expect(trip.originMile?.nearestStop).toMatchObject({ lat: boarding.lat, lng: boarding.lng });
        expect(trip.destinationMile?.nearestStop).toMatchObject({ lat: alighting.lat, lng: alighting.lng });
      });
    }
  }
});
