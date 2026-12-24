import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import { BANDUNG_CENTER, findNearestStops, formatDistance } from '../lib/geo';
import { requestCurrentLocation } from '../lib/location';
import type { RoutesData } from '../types/transit';

interface MapPickerModalProps {
  role: 'origin' | 'destination';
  routesData: RoutesData;
  initialLat?: number;
  initialLng?: number;
  initialAccuracyMeters?: number;
  onConfirm: (lat: number, lng: number, accuracyMeters?: number) => void;
  onClose: () => void;
}

export default function MapPickerModal({
  role,
  routesData,
  initialLat,
  initialLng,
  initialAccuracyMeters,
  onConfirm,
  onClose,
}: MapPickerModalProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const geoRequestRef = useRef<symbol | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracyMeters?: number }>({
    lat: initialLat ?? BANDUNG_CENTER[0],
    lng: initialLng ?? BANDUNG_CENTER[1],
    accuracyMeters: initialAccuracyMeters,
  });
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);

  const nearestStop = useMemo(
    () => findNearestStops(routesData, coords.lat, coords.lng, 1)[0] ?? null,
    [routesData, coords.lat, coords.lng],
  );

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: [coords.lat, coords.lng],
      zoom: 13,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    // Tampilkan titik halte MJT yang sudah memiliki koordinat
    for (const corridor of routesData.corridors) {
      for (const direction of corridor.directions) {
        for (const stop of direction.stops) {
          if (stop.inactive || stop.lat === null || stop.lng === null) continue;
          L.circleMarker([stop.lat, stop.lng], {
            radius: 4,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: corridor.color,
            fillOpacity: 0.9,
          })
            .bindTooltip(`${stop.name} (K${corridor.shortLabel})`, { direction: 'top' })
            .addTo(map);
        }
      }
    }

    const pinIcon = L.divIcon({
      className: 'naekmjt-map-pin',
      html: '<div style="width:18px;height:18px;border-radius:9999px;background:#111827;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    const marker = L.marker([coords.lat, coords.lng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);
    markerRef.current = marker;

    marker.on('dragend', () => {
      geoRequestRef.current = null;
      setGeoLoading(false);
      const pos = marker.getLatLng();
      setCoords({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      geoRequestRef.current = null;
      setGeoLoading(false);
      const next = { lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) };
      marker.setLatLng([next.lat, next.lng]);
      setCoords(next);
    });

    return () => {
      geoRequestRef.current = null;
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [routesData]);

  async function handleUseMyLocation() {
    if (geoRequestRef.current) return;
    const request = Symbol();
    geoRequestRef.current = request;
    setGeoLoading(true);
    setGeoError(null);
    try {
      const next = await requestCurrentLocation();
      if (geoRequestRef.current !== request) return;
      setCoords(next);
      markerRef.current?.setLatLng([next.lat, next.lng]);
      mapRef.current?.setView([next.lat, next.lng], 16);
    } catch (error) {
      if (geoRequestRef.current === request) {
        setGeoError(error instanceof Error ? error.message : 'GPS gagal membaca lokasi.');
      }
    } finally {
      if (geoRequestRef.current === request) {
        geoRequestRef.current = null;
        setGeoLoading(false);
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pilih lokasi ${role === 'origin' ? 'asal' : 'tujuan'} di peta`}
    >
      <div className="max-h-[100dvh] w-full max-w-[540px] overflow-y-auto rounded-t-3xl border border-line bg-white sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl">
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-2 bg-blush px-4 py-3">
          <div>
            <h2 className="font-rounded text-lg leading-tight font-extrabold">
              Pilih Lokasi {role === 'origin' ? 'Asal' : 'Tujuan'} di Peta
            </h2>
            <p className="mt-1 text-sm text-muted">Ketuk peta atau geser pin ke titik lokasi.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-plum hover:bg-lilac cursor-pointer"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Area Peta */}
        <div className="relative">
          <div ref={mapContainerRef} className="h-[clamp(170px,38dvh,340px)] w-full bg-paper" />
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={geoLoading}
            aria-busy={geoLoading}
            className="absolute top-3 right-3 z-[400] inline-flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-white px-3 text-sm font-bold text-plum hover:bg-blush cursor-pointer disabled:opacity-60"
          >
            {geoLoading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="size-4" aria-hidden="true" />}
            {geoLoading ? 'Mencari lokasi…' : 'Lokasi Saya'}
          </button>
        </div>

        {/* Info Halte Terdekat & Aksi */}
        <div className="space-y-3 border-t border-line p-4">
          {geoError && <p role="status" className="text-sm text-red-800">{geoError}</p>}
          {coords.accuracyMeters !== undefined && (
            <p className="text-sm font-semibold text-leaf" role="status">
              Akurasi GPS ±{formatDistance(coords.accuracyMeters)}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm text-muted tabular-nums">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-4 text-plum" aria-hidden="true" />
              Koordinat terpilih
            </span>
            <span>
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </span>
          </div>

          {nearestStop ? (
            <div className="space-y-1.5 rounded-2xl bg-mint p-3 text-leaf">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="text-sm font-bold">
                  Halte MJT Terdekat
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatDistance(nearestStop.distanceMeters)} · ~{nearestStop.walkMinutes} menit jalan
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-bold">{nearestStop.name}</p>
                <div className="flex flex-wrap items-center gap-1">
                  {nearestStop.corridors.map((c) => (
                    <span
                      key={c.id}
                      className="grid min-w-6 place-items-center rounded-md px-1.5 text-sm font-bold tabular-nums"
                      style={{ backgroundColor: c.color, color: c.textColor }}
                    >
                      {c.shortLabel}
                    </span>
                  ))}
                </div>
              </div>

              {nearestStop.distanceMeters > 3000 && (
                <p className="text-sm text-amber-900">
                  Lokasi cukup jauh dari halte MJT terdekat.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">
              Belum ada halte berkoordinat yang dapat dihitung jaraknya.
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-2xl bg-lilac px-2 py-1.5 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!nearestStop || geoLoading}
              onClick={() => onConfirm(coords.lat, coords.lng, coords.accuracyMeters)}
              className="min-h-11 flex-[2] rounded-2xl bg-plum px-3 py-1.5 text-sm font-bold text-white hover:bg-plum-dark disabled:opacity-50 cursor-pointer"
            >
              Gunakan Lokasi Ini
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
