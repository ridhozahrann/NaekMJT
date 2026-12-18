import { useEffect, useId, useRef, useState } from 'react';
import { Bus, Globe, Loader2, Map as MapIcon, MapPin, X } from 'lucide-react';
import { geocodeAddress } from '../lib/geo';
import { searchLocations } from '../lib/search';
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
}: LocationInputProps) {
  const inputId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoResults, setGeoResults] = useState<GeocodedPlace[] | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  const suggestions = searchLocations(value, 7);

  useEffect(() => {
    setActiveIndex(0);
    setGeoResults(null);
    setGeoError(null);
  }, [value]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function handleSelect(item: SearchItem) {
    onSelect(item);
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
    } else if (event.key === 'Escape') {
      setIsOpen(false);
    }
  }

  const canGeocode = Boolean(onSelectGeocoded) && value.trim().length >= 3;

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={inputId}
        className="block text-[11px] font-semibold uppercase tracking-wider text-[#4B5563] mb-1"
      >
        {label}
      </label>

      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 flex items-center">
          <span className="absolute left-3 text-[#4B5563] pointer-events-none">
            {selectedItem?.kind === 'stop' ? (
              <Bus className="w-4 h-4" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
          </span>

          <input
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
            aria-expanded={isOpen}
            aria-autocomplete="list"
            className="w-full h-11 pl-9 pr-9 rounded-[8px] border border-[#E5E7EB] bg-white text-sm font-medium text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#111827]"
          />

          {value && (
            <button
              type="button"
              onClick={() => {
                onClear();
                setIsOpen(true);
              }}
              aria-label={`Hapus ${label}`}
              className="absolute right-2 w-7 h-7 rounded-[6px] flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <X className="w-4 h-4" />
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
            className="h-11 w-11 rounded-[8px] border border-[#E5E7EB] bg-[#F7F7F5] text-[#111827] hover:bg-[#EFEFEA] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {isOpen && (suggestions.length > 0 || canGeocode) && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1.5 w-full max-h-72 overflow-y-auto bg-white border border-[#E5E7EB] rounded-[8px] divide-y divide-[#F3F4F6]"
        >
          {!value.trim() && (
            <li className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] bg-[#F7F7F5]">
              Lokasi Populer
            </li>
          )}

          {suggestions.map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(item);
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`w-full text-left px-3 py-2.5 flex items-start justify-between gap-2.5 transition-colors cursor-pointer ${
                    isActive ? 'bg-[#F7F7F5]' : 'bg-white hover:bg-[#F7F7F5]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 text-[#4B5563] shrink-0">
                      {item.kind === 'alias' ? (
                        <MapPin className="w-4 h-4" />
                      ) : (
                        <Bus className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">{item.title}</p>
                      <p className="text-xs text-[#4B5563] line-clamp-1">{item.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 mt-0.5">
                    {item.kind === 'alias' && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border border-[#E5E7EB] bg-[#F7F7F5] text-[#4B5563]">
                        Landmark
                      </span>
                    )}
                    {item.corridors.map((corridor) => (
                      <span
                        key={corridor.id}
                        className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded text-[11px] font-bold tabular-nums"
                        style={{
                          backgroundColor: corridor.color,
                          color: corridor.textColor,
                        }}
                      >
                        {corridor.shortLabel}
                      </span>
                    ))}
                  </div>
                </button>
              </li>
            );
          })}

          {canGeocode && (
            <li className="bg-[#FCFCFA] p-2 space-y-1.5">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handleGeocodeSearch();
                }}
                disabled={geoLoading}
                className="w-full px-2.5 py-2 rounded-[6px] border border-[#E5E7EB] bg-white hover:bg-[#F7F7F5] text-xs font-semibold text-[#111827] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {geoLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>Cari alamat &ldquo;{value.trim()}&rdquo; via OpenStreetMap</span>
              </button>

              {geoError && <p className="text-[11px] text-[#6B7280] px-1">{geoError}</p>}

              {geoResults && geoResults.length > 0 && (
                <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-[6px] bg-white">
                  {geoResults.map((place, pIdx) => (
                    <button
                      key={`${place.lat}-${place.lng}-${pIdx}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectGeocoded?.(place);
                        setIsOpen(false);
                      }}
                      className="w-full text-left px-2.5 py-2 hover:bg-[#F7F7F5] flex items-start gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#4B5563] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111827] truncate">
                          {place.shortName}
                        </p>
                        <p className="text-[11px] text-[#4B5563] line-clamp-1">
                          {place.displayName}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
