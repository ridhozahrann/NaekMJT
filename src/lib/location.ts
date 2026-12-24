import type { MileInfo, RoutesData, SearchItem } from '../types/transit';
import { findNearestStops, formatDistance } from './geo';

export interface CurrentLocation {
  lat: number;
  lng: number;
  accuracyMeters: number;
}

export function requestCurrentLocation(
  geolocation: Geolocation | undefined = globalThis.navigator?.geolocation,
): Promise<CurrentLocation> {
  if (!geolocation) {
    return Promise.reject(new Error('GPS tidak tersedia. Gunakan browser dengan HTTPS atau pilih titik di peta.'));
  }

  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!Number.isFinite(coords.latitude) || Math.abs(coords.latitude) > 90 ||
            !Number.isFinite(coords.longitude) || Math.abs(coords.longitude) > 180 ||
            !Number.isFinite(coords.accuracy) || coords.accuracy < 0) {
          reject(new Error('Posisi GPS belum akurat. Coba lagi atau pilih titik di peta.'));
          return;
        }
        resolve({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracyMeters: Math.ceil(coords.accuracy),
        });
      },
      (error) => {
        const message = error.code === 1
          ? 'Izin lokasi ditolak. Aktifkan izin lokasi di browser atau pilih titik di peta.'
          : error.code === 3
            ? 'GPS terlalu lama merespons. Coba lagi atau pilih titik di peta.'
            : 'Posisi GPS belum tersedia. Aktifkan lokasi perangkat atau pilih titik di peta.';
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

export function createAddressSearchItem(
  routes: RoutesData,
  role: MileInfo['role'],
  label: string,
  lat: number,
  lng: number,
  accuracyMeters?: number,
): SearchItem | null {
  const nearest = findNearestStops(routes, lat, lng, 1)[0];
  if (!nearest) return null;
  return {
    id: `addr-${role}-${lat}-${lng}`,
    kind: 'address',
    title: label,
    subtitle: `Halte terdekat: ${nearest.name} (${formatDistance(nearest.distanceMeters)})`,
    keywords: [label],
    stopIds: nearest.stopIds,
    corridors: nearest.corridors,
    mileInfo: { role, addressLabel: label, nearestStop: nearest, lat, lng, accuracyMeters },
  };
}
