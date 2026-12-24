import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RoutesData } from '../../types/transit';
import {
  buildGoogleMapsWalkUrl,
  estimateWalkMinutes,
  findNearestStops,
  formatDistance,
  haversineMeters,
} from '../geo';

const routesData = routesJson as RoutesData;

describe('geo helpers', () => {
  it('computes haversine distance accurately', () => {
    expect(haversineMeters(-6.9175, 107.6191, -6.9175, 107.6191)).toBe(0);
    // Bojongsoang to Alun-Alun Bandung is roughly 6-8 km straight line
    const dist = haversineMeters(-6.9733, 107.6305, -6.9218, 107.6071);
    expect(dist).toBeGreaterThan(5500);
    expect(dist).toBeLessThan(9000);
  });

  it('estimates walking minutes from meters', () => {
    expect(estimateWalkMinutes(0)).toBe(0);
    expect(estimateWalkMinutes(50)).toBe(1);
    expect(estimateWalkMinutes(750)).toBe(10);
  });

  it('formats distance with Indonesian decimal comma for km', () => {
    expect(formatDistance(450)).toBe('450 m');
    expect(formatDistance(1250)).toBe('1,3 km');
  });

  it('builds Google Maps walking directions URL', () => {
    const url = buildGoogleMapsWalkUrl(-6.9733, 107.6305, -6.97, 107.631);
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=-6.9733,107.6305&destination=-6.97,107.631&travelmode=walking',
    );
  });

  it('returns nearest stops sorted by ascending distance', () => {
    const nearest = findNearestStops(routesData, -6.9175, 107.6191, 5);
    expect(nearest.length).toBe(5);
    for (let i = 1; i < nearest.length; i++) {
      expect(nearest[i].distanceMeters).toBeGreaterThanOrEqual(nearest[i - 1].distanceMeters);
    }
  });

  it('keeps different platforms with the same name and their real coordinates', () => {
    const stops = findNearestStops(routesData, -6.8923042, 107.6178302, 8)
      .filter((stop) => stop.name === 'UNPAD Dipatiukur');
    expect(stops).toHaveLength(2);
    expect(stops[0]).toMatchObject({
      lat: -6.8923042, lng: 107.6178302, distanceMeters: 0,
      stopIds: ['unpad-dipatiukur-4-to-dago', 'unpad-dipatiukur-4-to-leuwipanjang'],
    });
    expect(stops[1].stopIds).toContain('unpad-dipatiukur-5-to-jatinangor');
    expect(stops[1].distanceMeters).toBeGreaterThan(50);
  });
});
