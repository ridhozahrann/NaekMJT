import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RideSegment, RouteSegment, RoutesData, Stop, TransferSegment } from '../../types/transit';
import { estimateTripFare, formatFareRange } from '../fare';
import { buildGraph, findRoutes } from '../routing';

const routes = routesJson as RoutesData;
const corridor = routes.corridors[0];
const direction = corridor.directions[0];
const stop = (id: string): Stop => ({ id, name: id, lat: null, lng: null });

function ride(count: number): RideSegment {
  return {
    kind: 'ride', corridor, direction,
    fromStop: stop('start'), toStop: stop('end'),
    intermediateStops: Array.from({ length: count - 1 }, (_, index) => stop(`mid-${index}`)),
    stopCount: count,
  };
}

function walk(minutes: number, type: TransferSegment['transfer']['type'] = 'nearby'): TransferSegment {
  return {
    kind: 'transfer', fromStop: stop('end'), toStop: stop('start'),
    transfer: { fromStopId: 'end', toStopId: 'start', type, walkMinutes: minutes, walkHint: '' },
  };
}

function fare(...segments: RouteSegment[]) {
  return estimateTripFare({ segments });
}

describe('MJT integrated fare', () => {
  it('charges one fare for a direct trip even if the ride is longer than two hours', () => {
    expect(fare(walk(90), ride(80), walk(90))).toMatchObject({
      boardings: 1, general: { min: 4900, max: 4900 },
      special: { min: 2000, max: 2000 },
    });
  });

  it('integrates short transfers and a required bus change', () => {
    expect(fare(ride(3), walk(2), ride(2), walk(0, 'reboard'), ride(5))).toMatchObject({
      boardings: 3, payments: { min: 1, max: 1 }, generalWithoutIntegration: 14700,
    });
  });

  it('counts a new paid tap when the window expires', () => {
    expect(fare(ride(60), walk(2), ride(3))).toMatchObject({
      payments: { min: 2, max: 2 }, general: { min: 9800, max: 9800 },
      special: { min: 4000, max: 4000 },
    });
  });

  it('charges again when the earliest next tap is exactly 120 minutes later', () => {
    expect(fare(ride(1), walk(113), ride(1)).payments).toEqual({ min: 2, max: 2 });
  });

  it('shows a price range when the transfer may exceed 120 minutes', () => {
    const result = fare(ride(30), walk(2), ride(2));
    expect(result.payments).toEqual({ min: 1, max: 2 });
    expect(formatFareRange(result.general)).toBe('Rp4.900–Rp9.800');
  });

  it('does not restart the window at a free transfer', () => {
    expect(fare(ride(1), walk(70), ride(1), walk(70), ride(1)).payments).toEqual({ min: 2, max: 2 });
  });

  it('restarts the window after a new paid tap', () => {
    expect(fare(ride(60), walk(2), ride(1), walk(2), ride(1)).payments).toEqual({ min: 2, max: 2 });
  });

  it('estimates the same fare policy for all eight corridors and sixteen directions', () => {
    const graph = buildGraph(routes);
    for (const item of routes.corridors) {
      for (const dir of item.directions) {
        const [option] = findRoutes(graph, [dir.stops[0].id], [dir.stops.at(-1)!.id], 1);
        const result = estimateTripFare(option);
        expect(result.boardings, dir.id).toBe(option.transferCount + 1);
        expect(result.general.min, dir.id).toBeGreaterThanOrEqual(4900);
        expect(result.special.min, dir.id).toBeGreaterThanOrEqual(2000);
        expect(result.general.max, dir.id).toBeLessThanOrEqual(result.generalWithoutIntegration);
      }
    }
  });
});
