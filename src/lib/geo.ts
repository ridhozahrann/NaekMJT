import type {
  GeocodedPlace,
  NearestStop,
  RoutesData,
  SearchCorridorBadge,
} from '../types/transit';

export const BANDUNG_CENTER: [number, number] = [-6.9175, 107.6191];

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

export function estimateWalkMinutes(meters: number): number {
  return meters === 0 ? 0 : Math.max(1, Math.round(meters / 75));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${meters} m`;
  }
  const km = (meters / 1000).toFixed(1).replace('.', ',');
  return `${km} km`;
}

export function buildGoogleMapsWalkUrl(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${fromLat},${fromLng}&destination=${toLat},${toLng}&travelmode=walking`;
}

function normalizeStopName(name: string): string {
  return name.toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();
}

export function findNearestStops(
  routes: RoutesData,
  lat: number,
  lng: number,
  limit = 5,
): NearestStop[] {
  const grouped = new Map<
    string,
    {
      name: string;
      stopIds: string[];
      lat: number;
      lng: number;
      distanceMeters: number;
      corridors: Map<string, SearchCorridorBadge>;
    }
  >();

  for (const corridor of routes.corridors) {
    const badge: SearchCorridorBadge = {
      id: corridor.id,
      shortLabel: corridor.shortLabel,
      color: corridor.color,
      textColor: corridor.textColor,
    };

    for (const direction of corridor.directions) {
      for (const stop of direction.stops) {
        if (stop.inactive || stop.lat === null || stop.lng === null) continue;

        const dist = haversineMeters(lat, lng, stop.lat, stop.lng);
        // Identical names can refer to different boarding platforms.
        const key = `${normalizeStopName(stop.name)}:${stop.lat},${stop.lng}`;
        const existing = grouped.get(key);

        if (existing) {
          existing.stopIds.push(stop.id);
          existing.corridors.set(corridor.id, badge);
          if (dist < existing.distanceMeters) {
            existing.distanceMeters = dist;
            existing.lat = stop.lat;
            existing.lng = stop.lng;
          }
        } else {
          grouped.set(key, {
            name: stop.name,
            stopIds: [stop.id],
            lat: stop.lat,
            lng: stop.lng,
            distanceMeters: dist,
            corridors: new Map([[corridor.id, badge]]),
          });
        }
      }
    }
  }

  return Array.from(grouped.values())
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit)
    .map((item) => ({
      name: item.name,
      stopIds: item.stopIds,
      lat: item.lat,
      lng: item.lng,
      distanceMeters: item.distanceMeters,
      walkMinutes: estimateWalkMinutes(item.distanceMeters),
      corridors: Array.from(item.corridors.values()),
    }));
}

interface NominatimItem {
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
}

export async function geocodeAddress(query: string): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=id&viewbox=107.38,-7.15,107.85,-6.76&bounded=1&addressdetails=1&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'Accept-Language': 'id',
    },
  });

  if (!res.ok) {
    throw new Error('Gagal menghubungi layanan OpenStreetMap Nominatim.');
  }

  const data = (await res.json()) as NominatimItem[];
  if (!Array.isArray(data)) return [];

  return data.map((item) => {
    const parts = item.display_name.split(',').map((p) => p.trim());
    const shortName = item.name?.trim() || parts.slice(0, 2).join(', ') || item.display_name;
    return {
      displayName: item.display_name,
      shortName,
      lat: Number(item.lat),
      lng: Number(item.lon),
    };
  });
}
