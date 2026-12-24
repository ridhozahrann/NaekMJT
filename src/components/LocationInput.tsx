import { useEffect, useId, useRef, useState } from 'react';
import { Bus, ChevronDown, Globe, Loader2, LocateFixed, Map as MapIcon, MapPin, X } from 'lucide-react';
import { formatDistance, geocodeAddress } from '../lib/geo';
import { getLandmarkStopChoices, searchLocations } from '../lib/search';
import type { GeocodedPlace, SearchItem } from '../types/transit';

interface LocationInputProps {
  label: string;
  placeholder: string;
  value: string;
  selectedItem: SearchItem | null;
  onTextChange: (value: string) => void;
  onSelect: (item: SearchItem) => void;
  onClear: () => void;
  onOpenMap?: () => void;
  onSelectGeocoded?: (place: GeocodedPlace) => void;
  onUseCurrentLocation?: () => void;
  locationLoading?: boolean;
}

export default function LocationInput({
  label,
  placeholder,
  value,
  selectedItem,
  onTextChange,
  onSelect,
  onClear,
  onOpenMap,
  onSelectGeocoded,
  onUseCurrentLocation,
  locationLoading = false,
}: LocationInputProps) {
  const inputId = useId();
  const suggestionsId = `${inputId}-suggestions`;
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoResults, setGeoResults] = useState<GeocodedPlace[] | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const suggestions = searchLocations(value, 7);
  const nearbyChoices = selectedItem ? getLandmarkStopChoices(selectedItem) : [];

  useEffect(() => {
    setActiveIndex(0);
    setGeoResults(null);
    setGeoError(null);
  }, [value]);

  useEffect(() => {
    function handleOutsideClick(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, []);

  function handleSelect(item: SearchItem) {
    onSelect(item);
    inputRef.current?.focus();
    setIsOpen(false);
  }

  async function handleGeocodeSearch() {
    const query = value.trim();
    if (query.length < 3 || geoLoading) return;
    setGeoLoading(true);
    setGeoError(null);
    try {
      const places = await geocodeAddress(query);
      setGeoResults(places);
      if (places.length === 0) {
        setGeoError('Alamat tidak ditemukan di area Bandung Raya.');
      }
    } catch {
      setGeoError('Gagal mencari alamat di OpenStreetMap.');
    } finally {
      setGeoLoading(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setIsOpen(false);
      return;
    }

    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (!isOpen || suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter') {
      const picked = suggestions[activeIndex];
      if (picked) {
        event.preventDefault();
        handleSelect(picked);
      }
    }
  }

  const canGeocode = Boolean(onSelectGeocoded) && value.trim().length >= 3;
  const showSuggestions = isOpen && suggestions.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-bold text-ink">
          {label}
        </label>
        {onUseCurrentLocation && (
          <button
            type="button"
            disabled={locationLoading}
            onClick={() => {
              setIsOpen(false);
              onUseCurrentLocation();
            }}
            aria-label={`Gunakan lokasi saya sebagai ${label.toLowerCase()}`}
            aria-busy={locationLoading}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-lilac px-3 text-sm font-bold text-plum hover:bg-blush cursor-pointer disabled:opacity-60"
          >
            {locationLoading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-4" aria-hidden="true" />
            )}
            {locationLoading ? 'Mencari lokasi…' : 'Lokasi saya'}
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex min-w-0 flex-1 items-center">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 text-plum">
            {selectedItem?.kind === 'stop' ? (
              <Bus className="size-[18px]" />
            ) : (
              <MapPin className="size-[18px]" />
            )}
          </span>

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={value}
            placeholder={placeholder}
            autoComplete="off"
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              onTextChange(e.target.value);
              setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls={showSuggestions ? suggestionsId : undefined}
            aria-activedescendant={showSuggestions ? `${suggestionsId}-${activeIndex}` : undefined}
            aria-autocomplete="list"
            className={`h-[52px] w-full min-w-0 rounded-2xl border border-line bg-paper pl-10 text-base font-medium text-ink placeholder:text-muted focus:border-plum ${value ? 'pr-12' : 'pr-3'}`}
          />

          {value && (
            <button
              type="button"
              onClick={() => {
                onClear();
                inputRef.current?.focus();
                setIsOpen(true);
              }}
              aria-label={`Hapus ${label}`}
              title={`Hapus ${label}`}
              className="absolute right-1 grid size-11 place-items-center rounded-xl text-plum hover:bg-blush cursor-pointer"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {onOpenMap && (
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenMap();
            }}
            title={`Pilih ${label} di peta`}
            aria-label={`Pilih ${label} di peta`}
            className="grid size-[52px] shrink-0 place-items-center rounded-2xl bg-peach text-plum hover:bg-blush cursor-pointer"
          >
            <MapIcon className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {!isOpen && selectedItem?.mileInfo && (
        <div className="mt-2 rounded-xl bg-mint px-3 py-2 text-sm leading-relaxed text-leaf" role="status">
          <p>Halte terdekat <strong className="wrap-anywhere">{selectedItem.mileInfo.nearestStop.name}</strong> · ±{formatDistance(selectedItem.mileInfo.nearestStop.distanceMeters)}</p>
          {selectedItem.mileInfo.accuracyMeters !== undefined && (
            <p>Akurasi GPS ±{formatDistance(selectedItem.mileInfo.accuracyMeters)}
              {selectedItem.mileInfo.accuracyMeters > 500 && ' · Periksa posisi di peta'}
            </p>
          )}
          {selectedItem.mileInfo.nearestStop.distanceMeters > 3000 && <p className="font-semibold text-amber-900">Lokasi cukup jauh dari halte MJT.</p>}
        </div>
      )}

      {!isOpen && nearbyChoices.length > 1 && (
        <details key={selectedItem?.id} className="group mt-2 rounded-2xl border border-line bg-white">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-plum hover:bg-lilac [&::-webkit-details-marker]:hidden">
            Pilih halte sekitar ({nearbyChoices.length})
            <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-1 border-t border-line px-2 pb-2 pt-2">
            <p className="px-1 text-sm text-muted">Pilih halte yang mudah dijangkau, atau gunakan pin peta untuk menghitung jarak dari lokasi tepatmu.</p>
            {nearbyChoices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => handleSelect(choice)}
                className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-paper px-3 py-2 text-left hover:bg-blush cursor-pointer"
              >
                <Bus className="size-4 shrink-0 text-plum" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink wrap-anywhere">{choice.title}</span>
                  <span className="block text-sm text-muted">{choice.subtitle}</span>
                </span>
              </button>
            ))}
          </div>
        </details>
      )}

      {isOpen && (suggestions.length > 0 || canGeocode) && (
        <div
          className="absolute z-30 mt-1.5 max-h-[min(20rem,45dvh)] w-full overflow-y-auto rounded-2xl border border-line bg-white shadow-sm"
        >
          {!value.trim() && (
            <p className="bg-paper px-3 py-2 text-sm font-bold text-muted">Lokasi populer</p>
          )}

          {showSuggestions && (
            <ul id={suggestionsId} role="listbox" aria-label={`Saran lokasi ${label.toLowerCase()}`} className="divide-y divide-line">
              {suggestions.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={item.id} role="presentation">
                    <button
                      id={`${suggestionsId}-${idx}`}
                      type="button"
                      tabIndex={-1}
                      role="option"
                      aria-selected={isActive}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex min-h-11 w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive ? 'bg-blush' : 'bg-white hover:bg-paper'
                      }`}
                    >
                      <span aria-hidden="true" className="mt-0.5 text-plum shrink-0">
                        {item.kind === 'alias' ? (
                          <MapPin className="w-4 h-4" />
                        ) : (
                          <Bus className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-base font-bold text-ink wrap-anywhere">{item.title}</p>
                        <p className="text-sm text-muted wrap-anywhere">{item.subtitle}</p>
                        {item.corridors.length > 0 && (
                          <div aria-hidden="true" className="flex flex-wrap gap-1 pt-1">
                            {item.corridors.map((corridor) => (
                              <span
                                key={corridor.id}
                                className="grid min-w-6 place-items-center rounded-md px-1.5 text-sm font-bold tabular-nums"
                                style={{
                                  backgroundColor: corridor.color,
                                  color: corridor.textColor,
                                }}
                              >
                                {corridor.shortLabel}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {canGeocode && (
            <div className="space-y-1.5 border-t border-line bg-paper p-2">
              <button
                type="button"
                onClick={() => void handleGeocodeSearch()}
                disabled={geoLoading}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-lilac px-3 py-2 text-sm font-bold text-plum hover:bg-blush cursor-pointer disabled:opacity-60"
              >
                {geoLoading ? (
                  <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <Globe className="size-4 shrink-0" aria-hidden="true" />
                )}
                <span className="min-w-0 wrap-anywhere">Cari alamat &ldquo;{value.trim()}&rdquo; via OpenStreetMap</span>
              </button>

              {geoError && <p role="status" className="px-1 text-sm text-muted">{geoError}</p>}

              {geoResults && geoResults.length > 0 && (
                <div className="divide-y divide-line rounded-xl border border-line bg-white">
                  {geoResults.map((place, pIdx) => (
                    <button
                      key={`${place.lat}-${place.lng}-${pIdx}`}
                      type="button"
                      onClick={() => {
                        onSelectGeocoded?.(place);
                        setIsOpen(false);
                      }}
                      className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left hover:bg-blush cursor-pointer"
                    >
                      <MapPin className="size-4 text-plum shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-base font-bold wrap-anywhere">
                          {place.shortName}
                        </p>
                        <p className="text-sm text-muted wrap-anywhere">
                          {place.displayName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
