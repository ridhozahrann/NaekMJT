import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Bus,
  Footprints,
  Globe,
  History,
  List,
  Loader2,
  Map as MapIcon,
  Search,
} from 'lucide-react';
import CorridorExplorer from './components/CorridorExplorer';
import LocationInput from './components/LocationInput';
import MapPickerModal from './components/MapPickerModal';
import RouteCard from './components/RouteCard';
import routesJson from './data/routes.json';
import { findNearestStops, formatDistance, geocodeAddress } from './lib/geo';
import { buildGraph, findRoutes, hasSameStopOverlap } from './lib/routing';
import {
  getRecentSearches,
  resolveQuery,
  saveRecentSearch,
} from './lib/search';
import type {
  Corridor,
  GeocodedPlace,
  RecentSearch,
  RouteOption,
  RoutesData,
  SearchItem,
  Stop,
} from './types/transit';

const routesData = routesJson as RoutesData;

const QUICK_EXAMPLES = [
  { label: 'Bojongsoang → BIP', origin: 'Bojongsoang', destination: 'BIP' },
  { label: 'KBP → Jatinangor', origin: 'KBP', destination: 'Jatinangor' },
  { label: 'Soreang → Gedung Sate', origin: 'Soreang', destination: 'Gedung Sate' },
  { label: 'TSM → Stasiun Bandung', origin: 'TSM', destination: 'Stasiun Bandung' },
];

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

  const [results, setResults] = useState<RouteOption[] | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [fallbackTarget, setFallbackTarget] = useState<{
    role: 'origin' | 'destination';
    query: string;
  } | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  const [searchedPair, setSearchedPair] = useState<{ from: string; to: string } | null>(null);
  const [activeMiles, setActiveMiles] = useState<{
    origin: SearchItem['mileInfo'] | null;
    destination: SearchItem['mileInfo'] | null;
  }>({ origin: null, destination: null });

  const [mapPickerRole, setMapPickerRole] = useState<'origin' | 'destination' | null>(null);
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>(() => getRecentSearches());

  function executeSearch(
    resolvedOrigin: SearchItem | null,
    resolvedDest: SearchItem | null,
    rawOriginText: string,
    rawDestText: string,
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
    setActiveMiles({
      origin: from.mileInfo ?? null,
      destination: to.mileInfo ?? null,
    });

    if (hasSameStopOverlap(from.stopIds, to.stopIds)) {
      setResults([]);
      setSearchedPair({ from: from.title, to: to.title });
      setStatusMessage('Titik asal dan tujuan berada di halte yang sama.');
      return;
    }

    const found = findRoutes(graph, from.stopIds, to.stopIds, 3);
    setSearchedPair({ from: from.title, to: to.title });

    if (found.length === 0) {
      setResults([]);
      setStatusMessage('Belum ditemukan rute terhubung antara kedua lokasi tersebut.');
      return;
    }

    setStatusMessage(null);
    setResults(found);
    setRecentSearches(
      saveRecentSearch({
        originTitle: from.title,
        originStopIds: from.stopIds,
        destinationTitle: to.title,
        destinationStopIds: to.stopIds,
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

  function handleRecentClick(recent: RecentSearch) {
    const fromItem: SearchItem = {
      id: `recent-from-${recent.timestamp}`,
      kind: 'stop',
      title: recent.originTitle,
      subtitle: '',
      keywords: [recent.originTitle],
      stopIds: recent.originStopIds,
      corridors: [],
    };
    const toItem: SearchItem = {
      id: `recent-to-${recent.timestamp}`,
      kind: 'stop',
      title: recent.destinationTitle,
      subtitle: '',
      keywords: [recent.destinationTitle],
      stopIds: recent.destinationStopIds,
      corridors: [],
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

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111827] px-4 py-5">
      <main className="max-w-[540px] mx-auto space-y-4">
        {/* Header */}
        <header className="bg-white border border-[#E5E7EB] rounded-[10px] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[8px] bg-[#111827] text-white flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight leading-tight">NaekMJT</h1>
              <p className="text-xs text-[#4B5563]">Panduan Rute Metro Jabar Trans</p>
            </div>
          </div>

          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-[6px] border border-[#E5E7EB] bg-[#F7F7F5] text-[#4B5563] tabular-nums">
            {routesData.corridors.length} Rute
          </span>
        </header>

        {/* Tab Navigasi */}
        <nav
          aria-label="Navigasi utama"
          className="grid grid-cols-2 gap-1.5 bg-white border border-[#E5E7EB] rounded-[10px] p-1.5"
        >
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            className={`h-9 rounded-[7px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'search'
                ? 'bg-[#111827] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F7F5]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Cari Rute
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('corridors')}
            className={`h-9 rounded-[7px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'corridors'
                ? 'bg-[#111827] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F7F5]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Daftar Koridor
          </button>
        </nav>

        {activeTab === 'search' ? (
          <>
            {/* Form Pencarian */}
            <section className="bg-white border border-[#E5E7EB] rounded-[10px] p-4">
              <form onSubmit={handleSubmit} className="space-y-3">
                <LocationInput
                  label="Asal"
                  placeholder="Halte, landmark, atau alamat bebas..."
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
                />

                <div className="flex justify-end -my-1">
                  <button
                    type="button"
                    onClick={handleSwap}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-[#E5E7EB] bg-[#F7F7F5] text-xs font-medium text-[#111827] hover:bg-[#EFEFEA] cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    Tukar arah
                  </button>
                </div>

                <LocationInput
                  label="Tujuan"
                  placeholder="Halte, landmark, atau alamat bebas..."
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

                <button
                  type="submit"
                  className="w-full h-11 rounded-[8px] bg-[#111827] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#1F2937] active:bg-[#030712] cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  Cari Rute
                </button>
              </form>
            </section>

            {/* Contoh Cepat & Riwayat */}
            {results === null && !statusMessage && (
              <section className="space-y-3">
                <div className="bg-white border border-[#E5E7EB] rounded-[10px] p-4 space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    Coba Rute Populer
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_EXAMPLES.map((example) => (
                      <button
                        key={example.label}
                        type="button"
                        onClick={() => handleQuickExample(example.origin, example.destination)}
                        className="px-3 py-1.5 rounded-[6px] border border-[#E5E7EB] bg-[#F7F7F5] text-xs font-medium text-[#111827] hover:bg-[#EFEFEA] cursor-pointer"
                      >
                        {example.label}
                      </button>
                    ))}
                  </div>
                </div>

                {recentSearches.length > 0 && (
                  <div className="bg-white border border-[#E5E7EB] rounded-[10px] p-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                      <History className="w-3.5 h-3.5" />
                      Pencarian Terakhir
                    </div>
                    <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-[8px]">
                      {recentSearches.map((recent) => (
                        <button
                          key={`${recent.originTitle}-${recent.destinationTitle}-${recent.timestamp}`}
                          type="button"
                          onClick={() => handleRecentClick(recent)}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F7F5] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate">
                            {recent.originTitle}{' '}
                            <ArrowRight className="inline w-3 h-3 mx-1 text-[#6B7280]" />{' '}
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
              <div className="bg-white border border-[#E5E7EB] rounded-[10px] p-4 space-y-3">
                <p className="text-sm text-[#4B5563]">{statusMessage}</p>
                {fallbackTarget && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleFallbackGeocode()}
                      disabled={fallbackLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[7px] bg-[#111827] text-white text-xs font-semibold hover:bg-[#1F2937] cursor-pointer disabled:opacity-60"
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[7px] border border-[#E5E7EB] bg-[#F7F7F5] text-xs font-semibold text-[#111827] hover:bg-[#EFEFEA] cursor-pointer"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      Pilih di Peta
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Hasil Rute */}
            {results && results.length > 0 && (
              <section className="space-y-3">
                {searchedPair && (
                  <div className="flex items-center justify-between px-1">
                    <p className="text-xs font-medium text-[#4B5563]">
                      Rute dari{' '}
                      <span className="font-semibold text-[#111827]">{searchedPair.from}</span> ke{' '}
                      <span className="font-semibold text-[#111827]">{searchedPair.to}</span>
                    </p>
                    <span className="text-xs text-[#6B7280] tabular-nums">
                      {results.length} opsi
                    </span>
                  </div>
                )}

                {(activeMiles.origin || activeMiles.destination) && (
                  <div className="bg-white border border-[#E5E7EB] rounded-[10px] p-3.5 space-y-2">
                    {[activeMiles.origin, activeMiles.destination].map((mile) => {
                      if (!mile) return null;
                      return (
                        <div key={mile.role} className="flex items-start gap-2.5 text-xs">
                          <Footprints className="w-4 h-4 text-[#4B5563] shrink-0 mt-0.5" />
                          <p className="text-[#4B5563] leading-relaxed">
                            <span className="font-semibold text-[#111827]">
                              {mile.role === 'origin' ? 'First Mile' : 'Last Mile'}:
                            </span>{' '}
                            Alamat tidak dilewati langsung oleh MJT. Halte terdekat:{' '}
                            <span className="font-semibold text-[#111827]">
                              {mile.nearestStop.name}
                            </span>{' '}
                            <span className="tabular-nums">
                              (±{formatDistance(mile.nearestStop.distanceMeters)} / ~
                              {mile.nearestStop.walkMinutes} menit jalan kaki)
                            </span>
                            .
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {results.map((option, idx) => (
                  <RouteCard key={option.id} option={option} isPrimary={idx === 0} />
                ))}
              </section>
            )}
          </>
        ) : (
          <CorridorExplorer routesData={routesData} onPickStop={handlePickStopFromExplorer} />
        )}

        <footer className="text-center text-[11px] text-[#6B7280] py-2">
          Mencakup seluruh 8 rute resmi Metro Jabar Trans: Koridor 1–6 serta Feeder FD1 &amp; FD2.
        </footer>
      </main>

      {mapPickerRole && (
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
      )}
    </div>
  );
}
