import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapPoint } from '../walkingRoute';

const from: MapPoint = [-6.971781, 107.634559];
const to: MapPoint = [-6.967603, 107.637407];
const via: MapPoint = [-6.9695, 107.635];

function routeResponse(points: MapPoint[] = [from, via, to]) {
  return Response.json({
    code: 'Ok',
    routes: [{
      distance: 780.6,
      duration: 625,
      geometry: { type: 'LineString', coordinates: points.map(([lat, lng]) => [lng, lat]) },
    }],
  });
}

describe('online pedestrian routing', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('requests pedestrian geometry, converts coordinates and reuses a successful route', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(routeResponse());
    vi.stubGlobal('fetch', fetch);
    const { getWalkingRoute } = await import('../walkingRoute');
    const signal = new AbortController().signal;

    const route = await getWalkingRoute(from, to, signal);
    expect(route).toEqual({
      from,
      to,
      points: [from, via, to],
      distanceMeters: 781,
      walkMinutes: 11,
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/routed-foot/route/v1/driving/107.634559,-6.971781;107.637407,-6.967603'),
      expect.objectContaining({ referrerPolicy: 'origin' }),
    );

    expect(await getWalkingRoute(from, to, signal)).toBe(route);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('spaces requests for two different walking segments by at least 1.2 seconds', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(routeResponse())
      .mockResolvedValueOnce(routeResponse([to, via, from]));
    vi.stubGlobal('fetch', fetch);
    const { getWalkingRoute } = await import('../walkingRoute');
    const signal = new AbortController().signal;
    await getWalkingRoute(from, to, signal);

    const reverse = getWalkingRoute(to, from, signal);
    await vi.advanceTimersByTimeAsync(1199);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await reverse).toMatchObject({ points: [to, via, from] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('returns a fallback when the road geometry is too far from the pin', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(routeResponse([[0, 0], via, to])));
    const { getWalkingRoute } = await import('../walkingRoute');
    expect(await getWalkingRoute(from, to, new AbortController().signal)).toBeNull();
  });

  it('skips a queued request when the map is closed', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(routeResponse());
    vi.stubGlobal('fetch', fetch);
    const { getWalkingRoute } = await import('../walkingRoute');
    await getWalkingRoute(from, to, new AbortController().signal);

    const controller = new AbortController();
    const reverse = getWalkingRoute(to, from, controller.signal);
    controller.abort();
    await vi.advanceTimersByTimeAsync(1200);
    expect(await reverse).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('backs off when the routing service returns HTTP 429', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    const { getWalkingRoute } = await import('../walkingRoute');
    const signal = new AbortController().signal;
    expect(await getWalkingRoute(from, to, signal)).toBeNull();
    expect(await getWalkingRoute(to, from, signal)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
