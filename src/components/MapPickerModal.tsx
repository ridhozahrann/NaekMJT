import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, X } from 'lucide-react';
import { BANDUNG_CENTER, findNearestStops, formatDistance } from '../lib/geo';
import type { RoutesData } from '../types/transit';

interface MapPickerModalProps {
  role: 'origin' | 'destination';
  routesData: RoutesData;
  initialLat?: number;
  initialLng?: number;
  onConfirm: (lat: number, lng: number) => void;
  onClose: () => void;
}

export default function MapPickerModal({
  role,
  routesData,
  initialLat,
  initialLng,
  onConfirm,
  onClose,
}: MapPickerModalProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: initialLat ?? BANDUNG_CENTER[0],
    lng: initialLng ?? BANDUNG_CENTER[1],
  });
  const [geoError, setGeoError] = useState<string | null>(null);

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
          if (stop.lat === null || stop.lng === null) continue;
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
      const pos = marker.getLatLng();
      setCoords({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const next = { lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) };
      marker.setLatLng([next.lat, next.lng]);
      setCoords(next);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [routesData]);

  function handleUseMyLocation() {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser tidak mendukung geolokasi.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCoords(next);
        markerRef.current?.setLatLng([next.lat, next.lng]);
        mapRef.current?.setView([next.lat, next.lng], 15);
      },
      () => {
        setGeoError('Izin lokasi ditolak atau gagal mendapatkan posisi GPS.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pilih lokasi ${role === 'origin' ? 'asal' : 'tujuan'} di peta`}
    >
      <div className="w-full max-w-[540px] bg-white border border-[#E5E7EB] rounded-t-[12px] sm:rounded-[12px] overflow-hidden">
        {/* Header Modal */}
        <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111827]">
              Pilih Lokasi {role === 'origin' ? 'Asal' : 'Tujuan'} di Peta
            </h2>
            <p className="text-xs text-[#4B5563]">Ketuk peta atau geser pin ke titik lokasi.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta"
            className="w-8 h-8 rounded-[6px] flex items-center justify-center text-[#4B5563] hover:bg-[#F7F7F5] hover:text-[#111827] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Area Peta */}
        <div className="relative">
          <div ref={mapContainerRef} className="w-full h-[300px] sm:h-[340px] bg-[#F7F7F5]" />
          <button
            type="button"
            onClick={handleUseMyLocation}
            className="absolute top-3 right-3 z-[400] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[7px] bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:bg-[#F7F7F5] cursor-pointer"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            Lokasi Saya
          </button>
        </div>

        {/* Info Halte Terdekat & Aksi */}
        <div className="p-4 border-t border-[#E5E7EB] space-y-3 bg-white">
          {geoError && <p className="text-xs text-[#B91C1C]">{geoError}</p>}

          <div className="flex items-center justify-between text-xs text-[#4B5563] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#111827]" />
              Koordinat terpilih
            </span>
            <span>
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </span>
          </div>

          {nearestStop ? (
            <div className="bg-[#F7F7F5] border border-[#E5E7EB] rounded-[8px] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                  Halte MJT Terdekat
                </span>
                <span className="text-xs font-semibold text-[#111827] tabular-nums">
                  {formatDistance(nearestStop.distanceMeters)} · ~{nearestStop.walkMinutes} mnt jalan
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-sm font-semibold text-[#111827]">{nearestStop.name}</p>
                <div className="flex items-center gap-1">
                  {nearestStop.corridors.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded text-[11px] font-bold tabular-nums"
                      style={{ backgroundColor: c.color, color: c.textColor }}
                    >
                      {c.shortLabel}
                    </span>
                  ))}
                </div>
              </div>

              {nearestStop.distanceMeters > 3000 && (
                <p className="text-xs text-[#92400E]">
                  Lokasi cukup jauh dari halte MJT terdekat.
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#4B5563]">
              Belum ada halte berkoordinat yang dapat dihitung jaraknya.
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-[8px] border border-[#E5E7EB] bg-white text-xs font-semibold text-[#4B5563] hover:text-[#111827] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!nearestStop}
              onClick={() => onConfirm(coords.lat, coords.lng)}
              className="flex-[2] h-10 rounded-[8px] bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
            >
              Gunakan Lokasi Ini
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
