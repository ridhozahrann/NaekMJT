export interface TripUrlParams {
  from: string;
  to: string;
  fromCoord?: { lat: number; lng: number };
  toCoord?: { lat: number; lng: number };
  fromStops?: string[];
  toStops?: string[];
  at?: string;
}

const DEPARTURE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function formatCoord(coord: { lat: number; lng: number }): string {
  return `${coord.lat.toFixed(6)},${coord.lng.toFixed(6)}`;
}

export function parseCoord(raw: string | null): { lat: number; lng: number } | undefined {
  if (!raw) return undefined;
  const parts = raw.split(',');
  if (parts.length !== 2) return undefined;
  const lat = Number(parts[0].trim());
  const lng = Number(parts[1].trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return undefined;
  return { lat, lng };
}

function parseStopIds(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  const ids = [...new Set(raw.split(',').filter((id) => /^[a-z0-9-]+$/.test(id)))];
  return ids.length ? ids : undefined;
}

export function buildTripShareUrl(baseUrl: string, params: TripUrlParams): string {
  const url = new URL(baseUrl);
  url.searchParams.delete('from');
  url.searchParams.delete('to');
  url.searchParams.delete('fromCoord');
  url.searchParams.delete('toCoord');
  url.searchParams.delete('fromStops');
  url.searchParams.delete('toStops');
  url.searchParams.delete('at');

  url.searchParams.set('from', params.from);
  url.searchParams.set('to', params.to);
  if (params.fromCoord) {
    url.searchParams.set('fromCoord', formatCoord(params.fromCoord));
  }
  if (params.toCoord) {
    url.searchParams.set('toCoord', formatCoord(params.toCoord));
  }
  if (params.fromStops?.length) url.searchParams.set('fromStops', params.fromStops.join(','));
  if (params.toStops?.length) url.searchParams.set('toStops', params.toStops.join(','));
  if (params.at && DEPARTURE_PATTERN.test(params.at)) {
    url.searchParams.set('at', params.at);
  }
  return url.toString();
}

export function parseTripUrlParams(search: string): TripUrlParams | null {
  const params = new URLSearchParams(search);
  const from = params.get('from')?.trim() ?? '';
  const to = params.get('to')?.trim() ?? '';
  if (!from || !to) return null;

  const fromCoord = parseCoord(params.get('fromCoord'));
  const toCoord = parseCoord(params.get('toCoord'));
  const fromStops = parseStopIds(params.get('fromStops'));
  const toStops = parseStopIds(params.get('toStops'));
  const rawAt = params.get('at')?.trim() ?? '';
  const at = DEPARTURE_PATTERN.test(rawAt) ? rawAt : undefined;

  return {
    from,
    to,
    ...(fromCoord ? { fromCoord } : {}),
    ...(toCoord ? { toCoord } : {}),
    ...(fromStops ? { fromStops } : {}),
    ...(toStops ? { toStops } : {}),
    ...(at ? { at } : {}),
  };
}
