import { haversineMeters } from './geo';

export type MapPoint = [number, number];

export interface WalkingRoute {
  from: MapPoint;
  to: MapPoint;
  points: MapPoint[];
  distanceMeters: number;
  walkMinutes: number;
}

const FOOT_ROUTER = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
const REQUEST_INTERVAL_MS = 1200;
const MAX_SNAP_METERS = 100;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_CACHED_ROUTES = 32;

const cache = new Map<string, WalkingRoute>();
let queue: Promise<unknown> = Promise.resolve();
let lastRequestStarted = Number.NEGATIVE_INFINITY;
let blockedUntil = 0;

export function walkingRouteKey(from: MapPoint, to: MapPoint): string {
  return `${from.join(',')}>${to.join(',')}`;
}

interface OsrmResponse {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { type?: string; coordinates?: unknown };
  }[];
}

function parseRoute(result: OsrmResponse, from: MapPoint, to: MapPoint): WalkingRoute | null {
  const route = result?.routes?.[0];
  if (result?.code !== 'Ok' || route?.geometry?.type !== 'LineString' ||
      !Array.isArray(route.geometry.coordinates) ||
      typeof route.distance !== 'number' || !Number.isFinite(route.distance) || route.distance < 0 ||
      typeof route.duration !== 'number' || !Number.isFinite(route.duration) || route.duration < 0) {
    return null;
  }

  const points: MapPoint[] = [];
  for (const coordinate of route.geometry.coordinates) {
    if (!Array.isArray(coordinate) || coordinate.length < 2 ||
        !Number.isFinite(coordinate[0]) || Math.abs(coordinate[0]) > 180 ||
        !Number.isFinite(coordinate[1]) || Math.abs(coordinate[1]) > 90) return null;
    points.push([coordinate[1], coordinate[0]]);
  }
  if (points.length < 2) return null;

  const startGap = haversineMeters(...from, ...points[0]);
  const endGap = haversineMeters(...to, ...points[points.length - 1]);
  if (startGap > MAX_SNAP_METERS || endGap > MAX_SNAP_METERS) return null;

  const accessMeters = startGap + endGap;
  return {
    from,
    to,
    points,
    distanceMeters: Math.round(route.distance + accessMeters),
    walkMinutes: Math.ceil(route.duration / 60 + accessMeters / 75),
  };
}

async function requestWalkingRoute(
  from: MapPoint,
  to: MapPoint,
  signal: AbortSignal,
): Promise<WalkingRoute | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);

  try {
    const coordinates = [from, to].map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
    const url = `${FOOT_ROUTER}${coordinates}?overview=full&geometries=geojson&steps=false&generate_hints=false&radiuses=${MAX_SNAP_METERS};${MAX_SNAP_METERS}`;
    const response = await fetch(url, { signal: controller.signal, referrerPolicy: 'origin' });
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      const delay = retryAfter > 0 ? retryAfter * 1000 : 30_000;
      blockedUntil = Date.now() + delay;
    }
    if (!response.ok) return null;

    return parseRoute(await response.json() as OsrmResponse, from, to);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}

export function getWalkingRoute(
  from: MapPoint,
  to: MapPoint,
  signal: AbortSignal,
): Promise<WalkingRoute | null> {
  const key = walkingRouteKey(from, to);
  const request = queue.then(async () => {
    if (signal.aborted) return null;

    const cached = cache.get(key);
    if (cached) {
      // Refresh the entry for bounded in-memory reuse within this browser tab.
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    if ((typeof navigator !== 'undefined' && navigator.onLine === false) || Date.now() < blockedUntil) return null;

    const delay = REQUEST_INTERVAL_MS - (Date.now() - lastRequestStarted);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    if (signal.aborted) return null;

    lastRequestStarted = Date.now();
    const route = await requestWalkingRoute(from, to, signal);
    if (route && !signal.aborted) {
      cache.set(key, route);
      if (cache.size > MAX_CACHED_ROUTES) cache.delete(cache.keys().next().value!);
    }
    return route;
  });

  queue = request.catch(() => null);
  return request;
}
