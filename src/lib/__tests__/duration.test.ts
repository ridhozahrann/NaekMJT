import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RideSegment, RoutesData, Stop } from '../../types/transit';
import { estimateTripDuration, formatDurationRange } from '../duration';
import { buildGraph, findRoutes } from '../routing';
import { resolveQuery } from '../search';
import { getRideDistanceMeters } from '../routeDistances';

const routes = routesJson as RoutesData;
const corridor = routes.corridors[0];
const direction = corridor.directions[0];

function makeRide(stops: Stop[]): RideSegment {
  return {
    kind: 'ride',
    corridor,
    direction,
    fromStop: stops[0],
    toStop: stops[stops.length - 1],
    intermediateStops: stops.slice(1, -1),
    stopCount: stops.length - 1,
  };
}

describe('trip duration estimation', () => {
  const stopA = { id: 'a', name: 'A', lat: null, lng: null };
  const stopB = { id: 'b', name: 'B', lat: null, lng: null };
  const stopC = { id: 'c', name: 'C', lat: null, lng: null };

  it('includes riding and initial waiting for a direct bus', () => {
    const duration = estimateTripDuration({
      segments: [makeRide([stopA, stopB, stopC])],
      walkMinutes: 0,
    });

    expect(duration).toEqual({
      ride: { min: 4, max: 8 },
      wait: { min: 5, max: 15 },
      walkMinutes: 0,
      total: { min: 9, max: 23 },
    });
  });

  it('includes another wait when changing buses and adds all walking', () => {
    const transferStop = { ...stopB, id: 'b-other', name: 'B seberang' };
    const duration = estimateTripDuration({
      segments: [
        makeRide([stopA, stopB]),
        {
          kind: 'transfer',
          fromStop: stopB,
          toStop: transferStop,
          transfer: {
            fromStopId: stopB.id,
            toStopId: transferStop.id,
            type: 'opposing',
            walkMinutes: 4,
            walkHint: 'Seberang jalan',
          },
        },
        makeRide([transferStop, stopC]),
      ],
      walkMinutes: 4,
    }, 6);

    expect(duration.wait).toEqual({ min: 10, max: 30 });
    expect(duration.walkMinutes).toBe(10);
    expect(duration.total).toEqual({ min: 24, max: 48 });
  });

  it('raises the estimate for distant consecutive stops', () => {
    const first = { ...stopA, lat: 0, lng: 0 };
    const second = { ...stopB, lat: 0, lng: 0.05 };
    const duration = estimateTripDuration({ segments: [makeRide([first, second])], walkMinutes: 0 });

    expect(duration.ride.min).toBe(12);
    expect(duration.ride.max).toBe(23);
  });

  it('uses real route segments and estimates every option', () => {
    const graph = buildGraph(routes);
    const origin = resolveQuery('KBP')!;
    const destination = resolveQuery('Jatinangor')!;
    const options = findRoutes(graph, origin.stopIds, destination.stopIds);
    expect(options.length).toBeGreaterThan(0);

    for (const option of options) {
      const estimate = estimateTripDuration(option);
      expect(estimate.ride.min).toBeGreaterThanOrEqual(option.totalStops * 2);
      expect(estimate.wait.min).toBe((option.transferCount + 1) * 5);
      expect(estimate.total.max).toBeGreaterThan(estimate.total.min);
    }
  });

  it('uses the toll road distance for the return from Cileunyi', () => {
    const returnDirection = routes.corridors[4].directions[1];
    const from = returnDirection.stops.find((stop) => stop.name === 'Cileunyi B')!;
    const to = returnDirection.stops.find((stop) => stop.name === 'Tatang Sumantri')!;
    expect(getRideDistanceMeters(returnDirection, from, to)).toBeGreaterThan(19000);
  });

  it('does not estimate a kilometer-long transfer as a three-minute walk', () => {
    const graph = buildGraph(routes);
    const edges = graph.adjacency.get('baleendah-3-to-bec')!;
    const transfer = edges.find((edge) => edge.kind === 'transfer' && edge.to === 'pasar-baleendah-a-6-to-majalaya');
    expect(transfer?.kind).toBe('transfer');
    if (transfer?.kind === 'transfer') expect(transfer.transfer.walkMinutes).toBeGreaterThanOrEqual(14);
  });

  it('formats short, long, and equal duration estimates in Indonesian', () => {
    expect(formatDurationRange({ min: 9, max: 23 })).toBe('9–23 menit');
    expect(formatDurationRange({ min: 45, max: 80 })).toBe('45 menit – 1 jam 20 menit');
    expect(formatDurationRange({ min: 60, max: 60 })).toBe('1 jam');
  });
});
