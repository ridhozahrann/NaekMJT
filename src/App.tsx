import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Bus,
  Check,
  ChevronDown,
  ExternalLink,
  Footprints,
  Globe,
  History,
  List,
  Loader2,
  Map as MapIcon,
  Search,
  Share2,
  Star,
  X,
} from 'lucide-react';
import BusTrackingLinks from './components/BusTrackingLinks';
import CorridorExplorer from './components/CorridorExplorer';
import LocationInput from './components/LocationInput';
import RouteCard from './components/RouteCard';
import routesJson from './data/routes.json';
import {
  getFavoriteRoutes,
  isFavoriteRoute,
  removeFavoriteRoute,
  toggleFavoriteRoute,
} from './lib/favorites';
import {
  buildGoogleMapsWalkUrl,
  findNearestStops,
  formatDistance,
  geocodeAddress,
} from './lib/geo';
import { buildGraph } from './lib/routing';
import {
  getRecentSearches,
  resolveQuery,
  saveRecentSearch,
} from './lib/search';
import { findTrip, getBandungDeparture } from './lib/trip';
import { buildTripShareUrl, parseTripUrlParams } from './lib/url';
import type {
  Corridor,
  FavoriteRoute,
  GeocodedPlace,
  RecentSearch,
  RouteOption,
  RoutesData,
  SearchItem,
  Stop,
} from './types/transit';

const MapPickerModal = lazy(() => import('./components/MapPickerModal'));
const RouteMapModal = lazy(() => import('./components/RouteMapModal'));

const routesData = routesJson as RoutesData;

const QUICK_EXAMPLES = [
  { label: 'Bojongsoang → BIP', origin: 'Bojongsoang', destination: 'BIP' },
  { label: 'KBP → Jatinangor', origin: 'KBP', destination: 'Jatinangor' },
  { label: 'Soreang → Gedung Sate', origin: 'Soreang', destination: 'Gedung Sate' },
  { label: 'TSM → Stasiun Bandung', origin: 'TSM', destination: 'Stasiun Bandung' },
];

const departureLabel = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

function formatDeparture(departure: string) {
  return `${departureLabel.format(new Date(`${departure}Z`))} WIB`;
}

type ActiveTab = 'search' | 'corridors';

function buildAddressSearchItem(
  role: 'origin' | 'destination',
  label: string,
  lat: number,
  lng: number,
): SearchItem | null {
  const nearest = findNearestStops(routesData, lat, lng, 1)[0];
  if (!nearest) return null;

  return {
    id: `addr-${role}-${lat}-${lng}`,
    kind: 'address',
    title: label,
    subtitle: `Halte terdekat: ${nearest.name} (${formatDistance(nearest.distanceMeters)})`,
    keywords: [label],
    stopIds: nearest.stopIds,
    corridors: nearest.corridors,
    mileInfo: {
      role,
      addressLabel: label,
      nearestStop: nearest,
      lat,
      lng,
    },
  };
}

export default function App() {
  const graph = useMemo(() => buildGraph(routesData), []);

  const [activeTab, setActiveTab] = useState<ActiveTab>('search');
  const [originText, setOriginText] = useState('');
  const [originItem, setOriginItem] = useState<SearchItem | null>(null);
  const [destinationText, setDestinationText] = useState('');
  const [destinationItem, setDestinationItem] = useState<SearchItem | null>(null);
  const [departure, setDeparture] = useState('');

  const [results, setResults] = useState<RouteOption[] | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [fallbackTarget, setFallbackTarget] = useState<{
    role: 'origin' | 'destination';
    query: string;
  } | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  const [searchedPair, setSearchedPair] = useState<{
    from: string;
    to: string;
    departure: string;
    outsideHours: boolean;
  } | null>(null);
  const [activeMiles, setActiveMiles] = useState<{
    origin: SearchItem['mileInfo'] | null;
    destination: SearchItem['mileInfo'] | null;
  }>({ origin: null, destination: null });

  const [mapPickerRole, setMapPickerRole] = useState<'origin' | 'destination' | null>(null);
  const [mapRouteOption, setMapRouteOption] = useState<RouteOption | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>(() => getRecentSearches());
  const [favorites, setFavorites] = useState<FavoriteRoute[]>(() => getFavoriteRoutes());
  const didInitFromUrl = useRef(false);

  useEffect(() => {
    const heading = resultsHeading.current;
    if (!results?.length || !heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }, [results]);

  useEffect(() => {
    if (didInitFromUrl.current) return;
    didInitFromUrl.current = true;

    const parsed = parseTripUrlParams(window.location.search);
    if (!parsed) return;

    const from = parsed.fromCoord
      ? buildAddressSearchItem('origin', parsed.from, parsed.fromCoord.lat, parsed.fromCoord.lng)
      : resolveQuery(parsed.from);
    const to = parsed.toCoord
      ? buildAddressSearchItem('destination', parsed.to, parsed.toCoord.lat, parsed.toCoord.lng)
      : resolveQuery(parsed.to);

    if (parsed.at) {
      setDeparture(parsed.at);
    }
    executeSearch(from, to, parsed.from, parsed.to, parsed.at, false);
  }, []);

  function getShareUrl(
    from: SearchItem | null,
    to: SearchItem | null,
    fromTitle: string,
    toTitle: string,
    atOverride?: string,
  ): string {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    return buildTripShareUrl(baseUrl, {
      from: fromTitle,
      to: toTitle,
      fromCoord: from?.mileInfo ? { lat: from.mileInfo.lat, lng: from.mileInfo.lng } : undefined,
      toCoord: to?.mileInfo ? { lat: to.mileInfo.lat, lng: to.mileInfo.lng } : undefined,
      at: atOverride || departure || undefined,
    });
  }

  function executeSearch(
    resolvedOrigin: SearchItem | null,
    resolvedDest: SearchItem | null,
    rawOriginText: string,
    rawDestText: string,
    departureOverride?: string,
    syncUrl = true,
  ) {
    setFallbackTarget(null);

    if (!rawOriginText.trim() || !rawDestText.trim()) {
      setResults(null);
      setSearchedPair(null);
      setActiveMiles({ origin: null, destination: null });
      setStatusMessage('Isi titik asal dan tujuan terlebih dahulu.');
      return;
    }

    const from = resolvedOrigin ?? resolveQuery(rawOriginText);
    const to = resolvedDest ?? resolveQuery(rawDestText);

    if (!from || !to) {
      const missing: string[] = [];
      if (!from) missing.push(`"${rawOriginText}"`);
      if (!to) missing.push(`"${rawDestText}"`);
      setResults(null);
      setSearchedPair(null);
      setActiveMiles({ origin: null, destination: null });
      setStatusMessage(
        `Lokasi ${missing.join(' dan ')} belum ditemukan di daftar halte atau landmark MJT.`,
      );
      setFallbackTarget(
        !from
          ? { role: 'origin', query: rawOriginText.trim() }
          : { role: 'destination', query: rawDestText.trim() },
      );
      return;
    }

    setOriginItem(from);
    setOriginText(from.title);
    setDestinationItem(to);
    setDestinationText(to.title);
    const requestedDeparture = departureOverride || departure || getBandungDeparture();
    const trip = findTrip(graph, routesData, from, to, requestedDeparture);
    if (trip.kind !== 'found') {
      setResults([]);
      setSearchedPair(null);
      setActiveMiles({ origin: null, destination: null });
      setStatusMessage(trip.kind === 'same-stop'
        ? 'Titik asal dan tujuan berada di halte yang sama.'
        : 'Belum ditemukan rute terhubung antara kedua lokasi tersebut.');
      return;
    }

    setSearchedPair({
      from: from.title,
      to: to.title,
      departure: requestedDeparture,
      outsideHours: trip.outsideHours,
    });
    setActiveMiles({ origin: trip.originMile, destination: trip.destinationMile });
    setStatusMessage(null);
    setResults(trip.options);
    if (syncUrl) {
      const shareUrl = getShareUrl(from, to, from.title, to.title, departureOverride);
      window.history.replaceState(null, '', shareUrl);
    }
    setRecentSearches(
      saveRecentSearch({
        originTitle: from.title,
        originStopIds: from.stopIds,
        originMileInfo: from.mileInfo,
        destinationTitle: to.title,
        destinationStopIds: to.stopIds,
        destinationMileInfo: to.mileInfo,
      }),
    );
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    executeSearch(originItem, destinationItem, originText, destinationText);
  }

  function handleSwap() {
    const nextOriginText = destinationText;
    const nextOriginItem = destinationItem
      ? {
          ...destinationItem,
          mileInfo: destinationItem.mileInfo
            ? { ...destinationItem.mileInfo, role: 'origin' as const }
            : undefined,
        }
      : null;

    const nextDestText = originText;
    const nextDestItem = originItem
      ? {
          ...originItem,
          mileInfo: originItem.mileInfo
            ? { ...originItem.mileInfo, role: 'destination' as const }
            : undefined,
        }
      : null;

    setOriginText(nextOriginText);
    setOriginItem(nextOriginItem);
    setDestinationText(nextDestText);
    setDestinationItem(nextDestItem);

    if (nextOriginText.trim() && nextDestText.trim()) {
      executeSearch(nextOriginItem, nextDestItem, nextOriginText, nextDestText);
    }
  }

  function handleQuickExample(originQuery: string, destQuery: string) {
    const from = resolveQuery(originQuery);
    const to = resolveQuery(destQuery);
    executeSearch(from, to, originQuery, destQuery);
  }

  function handleFavoriteClick(fav: FavoriteRoute) {
    const fromItem: SearchItem = {
      id: `fav-from-${fav.id}`,
      kind: fav.originMileInfo ? 'address' : 'stop',
      title: fav.originTitle,
      subtitle: '',
      keywords: [fav.originTitle],
      stopIds: fav.originStopIds,
      corridors: [],
      mileInfo: fav.originMileInfo,
    };
    const toItem: SearchItem = {
      id: `fav-to-${fav.id}`,
      kind: fav.destinationMileInfo ? 'address' : 'stop',
      title: fav.destinationTitle,
      subtitle: '',
      keywords: [fav.destinationTitle],
      stopIds: fav.destinationStopIds,
      corridors: [],
      mileInfo: fav.destinationMileInfo,
    };
    executeSearch(fromItem, toItem, fav.originTitle, fav.destinationTitle);
  }

  function handleToggleFavorite() {
    if (!searchedPair || !originItem || !destinationItem) return;
    const { favorites: updated } = toggleFavoriteRoute({
      originTitle: searchedPair.from,
      originStopIds: originItem.stopIds,
      originMileInfo: originItem.mileInfo,
      destinationTitle: searchedPair.to,
      destinationStopIds: destinationItem.stopIds,
      destinationMileInfo: destinationItem.mileInfo,
    });
    setFavorites(updated);
  }

  function handleRemoveFavorite(id: string) {
    setFavorites(removeFavoriteRoute(id));
  }

  function handleRecentClick(recent: RecentSearch) {
    const fromItem: SearchItem = {
      id: `recent-from-${recent.timestamp}`,
      kind: recent.originMileInfo ? 'address' : 'stop',
      title: recent.originTitle,
      subtitle: '',
      keywords: [recent.originTitle],
      stopIds: recent.originStopIds,
      corridors: [],
      mileInfo: recent.originMileInfo,
    };
    const toItem: SearchItem = {
      id: `recent-to-${recent.timestamp}`,
      kind: recent.destinationMileInfo ? 'address' : 'stop',
      title: recent.destinationTitle,
      subtitle: '',
      keywords: [recent.destinationTitle],
      stopIds: recent.destinationStopIds,
      corridors: [],
      mileInfo: recent.destinationMileInfo,
    };
    executeSearch(fromItem, toItem, recent.originTitle, recent.destinationTitle);
  }

  function handlePickStopFromExplorer(
    role: 'origin' | 'destination',
    stop: Stop,
    corridor: Corridor,
  ) {
    const item: SearchItem = {
      id: `explorer-${stop.id}`,
      kind: 'stop',
      title: stop.name,
      subtitle: `Halte · Koridor ${corridor.shortLabel}`,
      keywords: [stop.name],
      stopIds: [stop.id],
      corridors: [
        {
          id: corridor.id,
          shortLabel: corridor.shortLabel,
          color: corridor.color,
          textColor: corridor.textColor,
        },
      ],
    };

    if (role === 'origin') {
      setOriginItem(item);
      setOriginText(item.title);
    } else {
      setDestinationItem(item);
      setDestinationText(item.title);
    }
    setActiveTab('search');
  }

  function handleSelectGeocoded(role: 'origin' | 'destination', place: GeocodedPlace) {
    const item = buildAddressSearchItem(role, place.shortName, place.lat, place.lng);
    if (!item) return;

    if (role === 'origin') {
      setOriginItem(item);
      setOriginText(item.title);
    } else {
      setDestinationItem(item);
      setDestinationText(item.title);
    }
    setFallbackTarget(null);
    setStatusMessage(null);
  }

  function handleUseCurrentLocation() {
    if (gpsLoading) return;
    if (!navigator.geolocation) {
      setStatusMessage('Browser tidak mendukung geolokasi.');
      return;
    }

    setGpsLoading(true);
    setStatusMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const item = buildAddressSearchItem('origin', 'Lokasi Saya', lat, lng);
        if (item) {
          setOriginItem(item);
          setOriginText(item.title);
          setFallbackTarget(null);
          setStatusMessage(null);
        } else {
          setStatusMessage('Halte terdekat belum ditemukan dari lokasi saat ini.');
        }
        setGpsLoading(false);
      },
      () => {
        setStatusMessage('Tidak bisa membaca lokasi GPS. Pastikan izin lokasi aktif atau pilih lewat peta.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handleShareTrip() {
    if (!searchedPair) return;
    const shareUrl = getShareUrl(
      originItem,
      destinationItem,
      searchedPair.from,
      searchedPair.to,
    );
    const title = `Rute MJT: ${searchedPair.from} ke ${searchedPair.to}`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setStatusMessage(`Salin tautan rute ini: ${shareUrl}`);
    }
  }

  function handleConfirmMap(lat: number, lng: number) {
    if (!mapPickerRole) return;
    const label = `Pin Peta (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    const item = buildAddressSearchItem(mapPickerRole, label, lat, lng);
    if (item) {
      if (mapPickerRole === 'origin') {
        setOriginItem(item);
        setOriginText(item.title);
      } else {
        setDestinationItem(item);
        setDestinationText(item.title);
      }
      setFallbackTarget(null);
      setStatusMessage(null);
    }
    setMapPickerRole(null);
  }

  async function handleFallbackGeocode() {
    if (!fallbackTarget || fallbackLoading) return;
    setFallbackLoading(true);
    try {
      const places = await geocodeAddress(fallbackTarget.query);
      if (places.length === 0) {
        setStatusMessage(
          `Alamat "${fallbackTarget.query}" tidak ditemukan di OpenStreetMap Bandung Raya. Coba pilih langsung lewat peta.`,
        );
        return;
      }
      const best = places[0];
      const item = buildAddressSearchItem(fallbackTarget.role, best.shortName, best.lat, best.lng);
      if (!item) return;

      const nextOrigin = fallbackTarget.role === 'origin' ? item : originItem;
      const nextDest = fallbackTarget.role === 'destination' ? item : destinationItem;
      const nextOriginText = fallbackTarget.role === 'origin' ? item.title : originText;
      const nextDestText = fallbackTarget.role === 'destination' ? item.title : destinationText;

      executeSearch(nextOrigin, nextDest, nextOriginText, nextDestText);
    } catch {
      setStatusMessage('Gagal menghubungi OpenStreetMap Nominatim. Coba pilih lokasi via peta.');
    } finally {
      setFallbackLoading(false);
    }
  }

  const accessWalkMinutes = (activeMiles.origin?.nearestStop.walkMinutes ?? 0)
    + (activeMiles.destination?.nearestStop.walkMinutes ?? 0);

  return (
    <div className="min-h-screen bg-paper px-3 py-4 sm:px-4 sm:py-6">
      <main className="max-w-[540px] mx-auto space-y-4">
        <header className="flex items-center gap-3 rounded-3xl border border-line bg-blush p-4 sm:gap-4 sm:p-5">
          <div aria-hidden="true" className="relative grid size-14 shrink-0 rotate-[-6deg] place-items-center rounded-[19px] border-2 border-white bg-peach text-plum sm:size-16">
            <Bus className="size-8" strokeWidth={2.2} />
            <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-white" />
          </div>
          <div>
            <h1 className="font-rounded text-[28px] leading-none font-extrabold tracking-tight sm:text-4xl">NaekMJT</h1>
            <p className="mt-1 text-sm font-medium text-muted">Panduan Metro Jabar Trans</p>
          </div>
        </header>

        <nav
          aria-label="Navigasi utama"
          className="grid grid-cols-2 gap-1 bg-white border border-line rounded-[20px] p-1.5"
        >
          <button
            type="button"
            aria-pressed={activeTab === 'search'}
            onClick={() => setActiveTab('search')}
            className={`min-h-11 rounded-2xl px-1 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'search'
                ? 'bg-plum text-white'
                : 'text-muted hover:bg-blush'
            }`}
          >
            <Search className="size-4 shrink-0" aria-hidden="true" />
            Cari Rute
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'corridors'}
            onClick={() => setActiveTab('corridors')}
            className={`min-h-11 rounded-2xl px-1 text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'corridors'
                ? 'bg-plum text-white'
                : 'text-muted hover:bg-blush'
            }`}
          >
            <List className="size-4 shrink-0" aria-hidden="true" />
            Daftar Koridor
          </button>
        </nav>

        {activeTab === 'search' ? (
          <>
            {/* Form Pencarian */}
            <section aria-label="Pencarian rute" className="bg-white border border-line rounded-3xl p-4">
              <form onSubmit={handleSubmit} className="space-y-3">
                <LocationInput
                  label="Asal"
                  placeholder="Halte, tempat, atau alamat"
                  value={originText}
                  selectedItem={originItem}
                  onTextChange={(val) => {
                    setOriginText(val);
                    setOriginItem(null);
                  }}
                  onSelect={(item) => {
                    setOriginItem(item);
                    setOriginText(item.title);
                  }}
                  onClear={() => {
                    setOriginText('');
                    setOriginItem(null);
                  }}
                  onOpenMap={() => setMapPickerRole('origin')}
                  onSelectGeocoded={(place) => handleSelectGeocoded('origin', place)}
                  onUseCurrentLocation={handleUseCurrentLocation}
                  locationLoading={gpsLoading}
                />

                <div className="flex items-center justify-end gap-3">
                  <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-line" />
                  <button
                    type="button"
                    onClick={handleSwap}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-lilac px-4 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
                  >
                    <ArrowUpDown className="size-[18px]" aria-hidden="true" />
                    Tukar arah
                  </button>
                </div>

                <LocationInput
                  label="Tujuan"
                  placeholder="Halte, tempat, atau alamat"
                  value={destinationText}
                  selectedItem={destinationItem}
                  onTextChange={(val) => {
                    setDestinationText(val);
                    setDestinationItem(null);
                  }}
                  onSelect={(item) => {
                    setDestinationItem(item);
                    setDestinationText(item.title);
                  }}
                  onClear={() => {
                    setDestinationText('');
                    setDestinationItem(null);
                  }}
                  onOpenMap={() => setMapPickerRole('destination')}
                  onSelectGeocoded={(place) => handleSelectGeocoded('destination', place)}
                />

                <details className="group rounded-2xl border border-line bg-paper text-sm">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3 py-2 font-semibold text-muted [&::-webkit-details-marker]:hidden">
                    Berangkat {departure ? formatDeparture(departure) : 'sekarang (WIB)'}
                    <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="min-w-0 space-y-2 px-3 pb-3">
                    <label htmlFor="departure" className="block text-sm font-semibold">
                      Tanggal dan jam berangkat (WIB)
                    </label>
                    <input
                      id="departure"
                      type="datetime-local"
                      value={departure || getBandungDeparture()}
                      onChange={(event) => setDeparture(event.currentTarget.value)}
                      className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-white px-2 text-base"
                    />
                    {departure && (
                      <button type="button" onClick={() => setDeparture('')} className="block min-h-11 rounded-lg text-sm font-semibold text-plum underline">
                        Berangkat sekarang
                      </button>
                    )}
                  </div>
                </details>

                <button
                  type="submit"
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-plum px-4 text-base font-bold text-white hover:bg-plum-dark"
                >
                  <Search className="size-[18px]" aria-hidden="true" />
                  Cari Rute
                </button>
              </form>
            </section>

            {!results?.length && <BusTrackingLinks />}

            {/* Contoh Cepat, Favorit & Riwayat */}
            {results === null && !statusMessage && (
              <section className="space-y-3">
                {favorites.length > 0 && (
                  <div className="rounded-3xl border border-line bg-white p-4 space-y-2.5">
                    <h2 className="flex items-center gap-2 font-rounded text-base font-bold">
                      <Star className="size-4 text-plum fill-current" aria-hidden="true" />
                      Rute favorit
                    </h2>
                    <div className="divide-y divide-line">
                      {favorites.map((fav) => (
                        <div key={fav.id} className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleFavoriteClick(fav)}
                            className="min-h-11 flex-1 rounded-xl px-2 py-2 text-left text-sm font-semibold text-ink hover:bg-blush cursor-pointer"
                          >
                            <span className="wrap-anywhere">
                              {fav.originTitle}{' '}
                              <ArrowRight className="inline size-4 mx-0.5 text-plum" aria-hidden="true" />{' '}
                              {fav.destinationTitle}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFavorite(fav.id)}
                            aria-label={`Hapus favorit ${fav.originTitle} ke ${fav.destinationTitle}`}
                            title="Hapus favorit"
                            className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-blush hover:text-plum cursor-pointer"
                          >
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-3xl border border-line bg-white p-4 space-y-2.5">
                  <h2 className="font-rounded text-base font-bold">Coba rute populer</h2>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_EXAMPLES.map((example) => (
                      <button
                        key={example.label}
                        type="button"
                        onClick={() => handleQuickExample(example.origin, example.destination)}
                        className="min-h-11 max-w-full rounded-2xl bg-peach px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-blush cursor-pointer"
                      >
                        {example.label}
                      </button>
                    ))}
                  </div>
                </div>

                {recentSearches.length > 0 && (
                  <div className="rounded-3xl border border-line bg-white p-4 space-y-2.5">
                    <h2 className="flex items-center gap-2 font-rounded text-base font-bold">
                      <History className="size-4 text-plum" aria-hidden="true" />
                      Pencarian terakhir
                    </h2>
                    <div className="divide-y divide-line">
                      {recentSearches.map((recent) => (
                        <button
                          key={`${recent.originTitle}-${recent.destinationTitle}-${recent.timestamp}`}
                          type="button"
                          onClick={() => handleRecentClick(recent)}
                          className="min-h-11 w-full rounded-xl px-2 py-2 text-left text-sm font-semibold text-ink hover:bg-blush cursor-pointer"
                        >
                          <span className="wrap-anywhere">
                            {recent.originTitle}{' '}
                            <ArrowRight className="inline size-4 mx-0.5 text-plum" aria-hidden="true" />{' '}
                            {recent.destinationTitle}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Pesan Status & Fallback */}
            {statusMessage && (
              <div role="status" className="rounded-3xl border border-line bg-white p-4 space-y-3">
                <p className="text-sm text-muted">{statusMessage}</p>
                {fallbackTarget && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleFallbackGeocode()}
                      disabled={fallbackLoading}
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-plum px-3 py-2 text-sm font-semibold text-white hover:bg-plum-dark cursor-pointer disabled:opacity-60"
                    >
                      {fallbackLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Globe className="w-3.5 h-3.5" />
                      )}
                      Cari alamat di OpenStreetMap
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapPickerRole(fallbackTarget.role)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-lilac px-3 py-2 text-sm font-semibold text-plum hover:bg-blush cursor-pointer"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      Pilih di Peta
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Hasil Rute */}
            {results && results.length > 0 && searchedPair && (
              <section className="space-y-3" aria-labelledby="route-results">
                <div className="px-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 id="route-results" ref={resultsHeading} tabIndex={-1} className="scroll-mt-4 font-rounded text-xl leading-snug font-extrabold wrap-anywhere">
                      {searchedPair.from} ke {searchedPair.to}
                    </h2>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-lilac px-2.5 py-1 text-sm font-bold text-plum">{results.length} opsi</span>
                      <button
                        type="button"
                        aria-pressed={isFavoriteRoute(favorites, searchedPair.from, searchedPair.to)}
                        onClick={handleToggleFavorite}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-lilac px-3 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
                      >
                        <Star
                          className={`size-4 shrink-0 ${
                            isFavoriteRoute(favorites, searchedPair.from, searchedPair.to)
                              ? 'fill-current'
                              : ''
                          }`}
                          aria-hidden="true"
                        />
                        {isFavoriteRoute(favorites, searchedPair.from, searchedPair.to)
                          ? 'Tersimpan'
                          : 'Simpan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareTrip()}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-lilac px-3 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
                      >
                        {copiedShare ? (
                          <>
                            <Check className="size-4 shrink-0" aria-hidden="true" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Share2 className="size-4 shrink-0" aria-hidden="true" />
                            Bagikan
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-muted">Berangkat {formatDeparture(searchedPair.departure)}</p>
                </div>

                {searchedPair.outsideHours ? (
                  <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    Ada koridor yang berada di luar jam operasional pada waktu pilihanmu. Rute di bawah ini hanya untuk acuan. Ubah waktu berangkat untuk mencari lagi.
                  </p>
                ) : null}

                <BusTrackingLinks />

                {(activeMiles.origin || activeMiles.destination) && (
                  <div className="space-y-2 rounded-2xl bg-mint p-3.5 text-leaf">
                    {[activeMiles.origin, activeMiles.destination].map((mile) => {
                      if (!mile) return null;
                      const walkUrl =
                        mile.role === 'origin'
                          ? buildGoogleMapsWalkUrl(
                              mile.lat,
                              mile.lng,
                              mile.nearestStop.lat,
                              mile.nearestStop.lng,
                            )
                          : buildGoogleMapsWalkUrl(
                              mile.nearestStop.lat,
                              mile.nearestStop.lng,
                              mile.lat,
                              mile.lng,
                            );
                      return (
                        <div key={mile.role} className="flex items-start gap-2.5 text-sm">
                          <Footprints className="size-[18px] shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="space-y-0.5">
                            <p className="leading-relaxed">
                              <span className="font-bold">
                                {mile.role === 'origin' ? 'Jalan ke halte' : 'Jalan dari halte'}
                              </span>{' '}
                              <span className="font-bold">
                                {mile.nearestStop.name}
                              </span>{' '}
                              <span className="tabular-nums">
                                (±{formatDistance(mile.nearestStop.distanceMeters)} / ~
                                {mile.nearestStop.walkMinutes} menit jalan kaki, perkiraan garis lurus)
                              </span>
                              .
                            </p>
                            <a
                              href={walkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-leaf underline"
                            >
                              Buka arah jalan di Google Maps
                              <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {results.map((option, idx) => (
                  <RouteCard
                    key={option.id}
                    option={option}
                    departure={searchedPair.departure}
                    outsideHours={searchedPair.outsideHours}
                    isPrimary={idx === 0 && !searchedPair.outsideHours}
                    accessWalkMinutes={accessWalkMinutes}
                    onOpenMap={setMapRouteOption}
                  />
                ))}
                {!searchedPair.outsideHours && (
                  <p className="px-1 text-sm text-muted">
                    Jam operasi berlaku dari terminal. Cek kembali waktu bus di halte dan saat transit.
                  </p>
                )}
              </section>
            )}
          </>
        ) : (
          <>
            <BusTrackingLinks />
            <CorridorExplorer routesData={routesData} onPickStop={handlePickStopFromExplorer} />
          </>
        )}

        <footer className="py-2 text-center text-sm text-muted">
          8 rute MJT · Koridor 1–6 dan Feeder FD1 &amp; FD2
        </footer>
      </main>

      {mapPickerRole && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="status">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-bold text-plum">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Memuat peta...
              </div>
            </div>
          }
        >
          <MapPickerModal
            role={mapPickerRole}
            routesData={routesData}
            initialLat={
              mapPickerRole === 'origin'
                ? originItem?.mileInfo?.lat
                : destinationItem?.mileInfo?.lat
            }
            initialLng={
              mapPickerRole === 'origin'
                ? originItem?.mileInfo?.lng
                : destinationItem?.mileInfo?.lng
            }
            onConfirm={handleConfirmMap}
            onClose={() => setMapPickerRole(null)}
          />
        </Suspense>
      )}

      {mapRouteOption && searchedPair && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="status">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-bold text-plum">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Memuat peta...
              </div>
            </div>
          }
        >
          <RouteMapModal
            option={mapRouteOption}
            title={`${searchedPair.from} ke ${searchedPair.to}`}
            originMile={activeMiles.origin}
            destinationMile={activeMiles.destination}
            onClose={() => setMapRouteOption(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
