import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Footprints, Loader2, X } from 'lucide-react';
import { BANDUNG_CENTER, formatDistance, haversineMeters } from '../lib/geo';
import { applyWalkingRoutes, buildRouteMapGeometry } from '../lib/routeMap';
import { getWalkingRoute, walkingRouteKey, type WalkingRoute } from '../lib/walkingRoute';
import type { Corridor, MileInfo, RideSegment, RouteOption } from '../types/transit';

interface RouteMapModalProps {
  option: RouteOption;
  title: string;
  originMile?: MileInfo | null;
  destinationMile?: MileInfo | null;
  onClose: () => void;
}

export default function RouteMapModal({
  option,
  title,
  originMile,
  destinationMile,
  onClose,
}: RouteMapModalProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const walkLayerRef = useRef<L.LayerGroup | null>(null);
  const interactedRef = useRef(false);
  const [walkingRoutes, setWalkingRoutes] = useState<WalkingRoute[]>([]);
  const [walkingLoading, setWalkingLoading] = useState(false);
  const [retry, setRetry] = useState(0);

  const baseGeometry = useMemo(
    () => buildRouteMapGeometry(option, originMile, destinationMile),
    [option, originMile, destinationMile],
  );
  const accessWalks = useMemo(
    () => baseGeometry.walkLines.filter((line) => line.kind !== 'transfer' && !line.followsRoad),
    [baseGeometry],
  );
  const geometry = useMemo(
    () => applyWalkingRoutes(baseGeometry, walkingRoutes),
    [baseGeometry, walkingRoutes],
  );
  const hasApproximateRide = geometry.rideLines.some((line) => !line.followsRoad);
  const hasApproximateWalk = geometry.walkLines.some((line) => !line.followsRoad);
  const unresolvedAccess = geometry.walkLines.some((line) => line.kind !== 'transfer' && !line.followsRoad);
  const routedAccess = geometry.walkLines.filter((line) => line.walkingRoute);

  const uniqueCorridors = useMemo(() => {
    const result: Corridor[] = [];
    const seen = new Set<string>();
    for (const seg of option.segments) {
      if (seg.kind !== 'ride') continue;
      const ride = seg as RideSegment;
      if (!seen.has(ride.corridor.id)) {
        seen.add(ride.corridor.id);
        result.push(ride.corridor);
      }
    }
    return result;
  }, [option.segments]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (accessWalks.length === 0) {
      setWalkingLoading(false);
      return;
    }

    const controller = new AbortController();
    setWalkingLoading(true);

    async function loadWalkingRoutes() {
      for (const line of accessWalks) {
        const route = await getWalkingRoute(line.from, line.to, controller.signal);
        if (controller.signal.aborted) return;
        if (route) {
          const key = walkingRouteKey(route.from, route.to);
          setWalkingRoutes((previous) => [
            ...previous.filter((item) => walkingRouteKey(item.from, item.to) !== key),
            route,
          ]);
        }
      }
      setWalkingLoading(false);
    }

    void loadWalkingRoutes();
    return () => controller.abort();
  }, [accessWalks, retry]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: baseGeometry.boundsPoints[0] ?? BANDUNG_CENTER,
      zoom: 13,
      zoomControl: true,
    });
    mapRef.current = map;
    walkLayerRef.current = L.layerGroup().addTo(map);
    interactedRef.current = false;
    const markInteracted = () => { interactedRef.current = true; };
    container.addEventListener('pointerdown', markInteracted);
    container.addEventListener('wheel', markInteracted, { passive: true });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · <a href="https://project-osrm.org/">OSRM</a>',
      maxZoom: 19,
    }).addTo(map);

    for (const line of baseGeometry.rideLines) {
      L.polyline(line.points, {
        color: line.color,
        weight: 5,
        opacity: 0.92,
        dashArray: line.followsRoad ? undefined : '8 6',
      }).addTo(map);
    }

    const pinIcon = L.divIcon({
      className: 'naekmjt-route-pin',
      html: '<div style="width:18px;height:18px;border-radius:9999px;background:#382536;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });

    for (const marker of baseGeometry.markers) {
      const tooltipText = marker.sublabel
        ? `${marker.label} (${marker.sublabel})`
        : marker.label;

      if (marker.kind === 'origin-pin' || marker.kind === 'destination-pin') {
        L.marker([marker.lat, marker.lng], { icon: pinIcon })
          .bindTooltip(tooltipText, { direction: 'top' })
          .addTo(map);
      } else if (marker.kind === 'board' || marker.kind === 'alight') {
        const isBoarding = marker.kind === 'board';
        L.circleMarker([marker.lat, marker.lng], {
          radius: 7,
          color: isBoarding ? '#FFFFFF' : marker.color,
          weight: 2.5,
          fillColor: isBoarding ? marker.color : '#FFFFFF',
          fillOpacity: 1,
        })
          .bindTooltip(tooltipText, { direction: 'top' })
          .addTo(map);
      } else {
        L.circleMarker([marker.lat, marker.lng], {
          radius: 4,
          color: '#FFFFFF',
          weight: 1.5,
          fillColor: marker.color,
          fillOpacity: 0.95,
        })
          .bindTooltip(tooltipText, { direction: 'top' })
          .addTo(map);
      }
    }

    if (baseGeometry.boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(baseGeometry.boundsPoints), {
        padding: [32, 32],
        maxZoom: 16,
      });
    } else {
      map.setView(baseGeometry.boundsPoints[0] ?? BANDUNG_CENTER, 14);
    }

    return () => {
      container.removeEventListener('pointerdown', markInteracted);
      container.removeEventListener('wheel', markInteracted);
      map.remove();
      mapRef.current = null;
      walkLayerRef.current = null;
    };
  }, [baseGeometry]);

  useEffect(() => {
    const layer = walkLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    for (const line of geometry.walkLines) {
      L.polyline(line.points, {
        color: '#644d60',
        weight: 3,
        dashArray: line.followsRoad ? '6 6' : '2 7',
        opacity: 0.9,
        smoothFactor: 0,
      }).addTo(layer);

      if (line.followsRoad) {
        const connections = [[line.from, line.points[0]], [line.points[line.points.length - 1], line.to]];
        for (const [from, to] of connections) {
          if (haversineMeters(...from, ...to) > 2) {
            L.polyline([from, to], { color: '#644d60', weight: 2, dashArray: '2 7' }).addTo(layer);
          }
        }
      }
    }

    if (geometry.boundsPoints.length >= 2 && !interactedRef.current) {
      const bounds = L.latLngBounds(geometry.boundsPoints);
      if (!map.getBounds().contains(bounds)) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 16, animate: false });
      }
    }
  }, [geometry]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Peta rute ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="max-h-[100dvh] w-full max-w-[540px] overflow-y-auto rounded-t-3xl border border-line bg-white sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2 bg-blush px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-rounded text-lg leading-tight font-extrabold">Peta Rute</h2>
            <p className="mt-1 truncate text-sm text-muted">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta rute"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-plum hover:bg-lilac cursor-pointer"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div ref={mapContainerRef} className="h-[clamp(220px,46dvh,420px)] w-full bg-paper" />

        <div className="space-y-2.5 border-t border-line p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {uniqueCorridors.map((corridor) => (
              <span
                key={corridor.id}
                className="inline-flex items-center rounded-lg px-2 py-0.5 font-bold tabular-nums"
                style={{ backgroundColor: corridor.color, color: corridor.textColor }}
              >
                Koridor {corridor.shortLabel}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span aria-hidden="true" className="size-3 rounded-full bg-plum" />
              Halte naik
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span aria-hidden="true" className="size-3 rounded-full border-2 border-plum bg-white" />
              Halte turun
            </span>
            {geometry.walkLines.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-muted">
                <span
                  aria-hidden="true"
                  className="inline-block w-5 border-t-2 border-dashed border-muted"
                />
                Jalan kaki / transit
              </span>
            )}
          </div>

          {routedAccess.length > 0 && (
            <div className="space-y-2 rounded-2xl bg-mint p-3 text-sm text-leaf">
              {routedAccess.map((line) => (
                <div key={line.kind} className="flex items-start gap-2">
                  <Footprints className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p>
                    <span className="font-bold">{line.kind === 'first-mile' ? 'Jalan ke halte' : 'Jalan dari halte'}</span>
                    {' · '}{formatDistance(line.walkingRoute!.distanceMeters)}
                    {' · ~'}{line.walkingRoute!.walkMinutes} menit
                  </p>
                </div>
              ))}
            </div>
          )}

          {walkingLoading && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-paper p-3 text-sm text-muted">
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
              Menghitung jalur jalan kaki...
            </p>
          )}

          {!walkingLoading && unresolvedAccess && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <p>Jalur jalan kaki belum tersedia. Peta menampilkan perkiraan garis lurus.</p>
              <button
                type="button"
                onClick={() => setRetry((previous) => previous + 1)}
                className="min-h-11 rounded-lg px-1 font-bold underline cursor-pointer"
              >
                Coba hitung lagi
              </button>
            </div>
          )}

          <div className="space-y-1 rounded-xl bg-lilac px-3 py-2 text-sm text-muted">
            <p>Jalur bus mengikuti jaringan jalan OpenStreetMap berdasarkan urutan halte, sebagai perkiraan lintasan operasional.</p>
            {hasApproximateRide && <p>Ruas bus yang bergaris putus-putus merupakan perkiraan garis lurus.</p>}
            {hasApproximateWalk && <p>Titik-titik jalan kaki menunjukkan perkiraan garis lurus ketika lintasan pejalan kaki belum tersedia.</p>}
            {routedAccess.length > 0 && <p>Sambungan pendek ke pin atau halte merupakan perkiraan dari jaringan jalan terdekat.</p>}
            <a
              href="https://www.openstreetmap.org/fixthemap"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-semibold text-plum underline"
            >
              Perbaiki peta
            </a>
          </div>

          {geometry.missingStopsCount > 0 && (
            <p className="text-sm text-muted">
              Catatan: {geometry.missingStopsCount} halte pada rute ini belum memiliki koordinat peta.
            </p>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 w-full rounded-2xl bg-plum px-4 text-sm font-bold text-white hover:bg-plum-dark cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
