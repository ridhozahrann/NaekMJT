import { describe, expect, it, vi } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RoutesData } from '../../types/transit';
import { createAddressSearchItem, requestCurrentLocation } from '../location';
import { buildGraph } from '../routing';
import { resolveQuery } from '../search';
import { findTrip } from '../trip';

const routes = routesJson as RoutesData;

function mockGeolocation(handler: (success: PositionCallback, error: PositionErrorCallback | null | undefined) => void): Geolocation {
  return {
    getCurrentPosition: vi.fn(handler),
    watchPosition: vi.fn(),
    clearWatch: vi.fn(),
  };
}

describe('current location GPS', () => {
  it('offers a map fallback if geolocation is unavailable', async () => {
    await expect(requestCurrentLocation()).rejects.toThrow('GPS tidak tersedia');
  });

  it('requests high-accuracy coordinates and retains device accuracy', async () => {
    const location = mockGeolocation((success) => success({
      coords: { latitude: -6.967603, longitude: 107.637407, accuracy: 12.4 },
      timestamp: 0,
    } as GeolocationPosition));
    await expect(requestCurrentLocation(location)).resolves.toEqual({
      lat: -6.967603, lng: 107.637407, accuracyMeters: 13,
    });
    expect(location.getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true, timeout: 15000, maximumAge: 0,
    });
  });

  it.each([
    [1, 'Izin lokasi ditolak'],
    [2, 'Posisi GPS belum tersedia'],
    [3, 'GPS terlalu lama merespons'],
  ])('handles GPS error %i', async (code, message) => {
    const location = mockGeolocation((_, error) => error?.({ code } as GeolocationPositionError));
    await expect(requestCurrentLocation(location)).rejects.toThrow(message);
  });

  it('rejects invalid coordinates from the device', async () => {
    const location = mockGeolocation((success) => success({
      coords: { latitude: NaN, longitude: 107.637407, accuracy: 20 },
    } as GeolocationPosition));
    await expect(requestCurrentLocation(location)).rejects.toThrow('Posisi GPS belum akurat');
  });

  it('creates GPS origin and destination selections for the same coordinates', () => {
    const origin = createAddressSearchItem(routes, 'origin', 'Lokasi Saya', -6.967603, 107.637407, 15)!;
    const destination = createAddressSearchItem(routes, 'destination', 'Lokasi Saya', -6.967603, 107.637407, 15)!;
    expect(origin.mileInfo).toMatchObject({ role: 'origin', accuracyMeters: 15, nearestStop: { name: 'Puskesmas Bojongsoang' } });
    expect(destination.mileInfo).toMatchObject({ role: 'destination', accuracyMeters: 15 });
    expect(origin.id).not.toBe(destination.id);
  });

  it('routes a campus GPS origin and the return destination in the proper direction', () => {
    const graph = buildGraph(routes);
    const square = resolveQuery('Alun-alun Bandung')!;
    const origin = createAddressSearchItem(routes, 'origin', 'Lokasi Saya', -6.967603, 107.637407, 15)!;
    const destination = createAddressSearchItem(routes, 'destination', 'Lokasi Saya', -6.9672094, 107.6376602, 15)!;
    const going = findTrip(graph, routes, origin, square, '2026-05-04T09:00');
    const returning = findTrip(graph, routes, square, destination, '2026-05-04T09:00');
    expect(going.kind).toBe('found');
    expect(returning.kind).toBe('found');
    if (going.kind === 'found') expect(going.options[0].segments[0]).toMatchObject({
      kind: 'ride', direction: { id: '3-to-bec' }, fromStop: { id: 'puskesmas-bojongsoang-3-to-bec' },
    });
    if (returning.kind === 'found') expect(returning.options[0].segments.at(-1)).toMatchObject({
      kind: 'ride', direction: { id: '3-to-baleendah' }, toStop: { id: 'transmart-buah-batu-3-to-baleendah' },
    });
  });
});
