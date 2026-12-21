import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import type { Corridor, RoutesData, SearchCorridorBadge, Stop } from '../types/transit';

interface CorridorExplorerProps {
  routesData: RoutesData;
  onPickStop: (role: 'origin' | 'destination', stop: Stop, corridor: Corridor) => void;
}

type FilterType = 'all' | 'main' | 'feeder';

export default function CorridorExplorer({ routesData, onPickStop }: CorridorExplorerProps) {
  const [filter, setFilter] = useState<FilterType>('all');
  const [expandedId, setExpandedId] = useState<string | null>('1');
  const [directionIndexByCorridor, setDirectionIndexByCorridor] = useState<Record<string, number>>(
    {},
  );

  const stopTransfersMap = useMemo(() => {
    const stopToCorridor = new Map<string, SearchCorridorBadge>();
    for (const c of routesData.corridors) {
      const badge: SearchCorridorBadge = {
        id: c.id,
        shortLabel: c.shortLabel,
        color: c.color,
        textColor: c.textColor,
      };
      for (const d of c.directions) {
        for (const s of d.stops) {
          stopToCorridor.set(s.id, badge);
        }
      }
    }

    const result = new Map<string, SearchCorridorBadge[]>();
    for (const t of routesData.transfers) {
      const fromBadge = stopToCorridor.get(t.fromStopId);
      const toBadge = stopToCorridor.get(t.toStopId);
      if (!fromBadge || !toBadge || fromBadge.id === toBadge.id) continue;

      const list = result.get(t.fromStopId) ?? [];
      if (!list.some((item) => item.id === toBadge.id)) {
        list.push(toBadge);
        result.set(t.fromStopId, list);
      }
    }
    return result;
  }, [routesData]);

  const filteredCorridors = routesData.corridors.filter((c) =>
    filter === 'all' ? true : c.type === filter,
  );

  const mainCount = routesData.corridors.filter((c) => c.type === 'main').length;
  const feederCount = routesData.corridors.filter((c) => c.type === 'feeder').length;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-1 rounded-[20px] border border-line bg-white p-1.5">
        {(
          [
            { key: 'all', label: `Semua (${routesData.corridors.length})` },
            { key: 'main', label: `Utama (${mainCount})` },
            { key: 'feeder', label: `Feeder (${feederCount})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(tab.key)}
              className={`min-h-11 flex-1 rounded-2xl px-1 py-1.5 text-sm font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-plum text-white'
                  : 'text-muted hover:bg-blush'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Daftar Koridor */}
      <div className="space-y-2.5">
        {filteredCorridors.map((corridor) => {
          const isOpen = expandedId === corridor.id;
          const activeDirIdx = directionIndexByCorridor[corridor.id] ?? 0;
          const activeDir = corridor.directions[activeDirIdx] ?? corridor.directions[0];

          return (
            <article
              key={corridor.id}
              className="rounded-3xl border border-line bg-white"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setExpandedId(isOpen ? null : corridor.id)}
                className="flex w-full items-start justify-between gap-3 rounded-3xl p-3.5 text-left hover:bg-blush cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="grid h-10 min-w-10 shrink-0 place-items-center rounded-2xl px-2 text-base font-bold tabular-nums"
                    style={{ backgroundColor: corridor.color, color: corridor.textColor }}
                  >
                    {corridor.shortLabel}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <p className="font-bold leading-snug">
                      {corridor.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {corridor.schedule.weekday.start}–{corridor.schedule.weekday.end}
                      </span>
                      {corridor.schedule.sunday &&
                        corridor.schedule.sunday.start !== corridor.schedule.weekday.start && (
                          <span className="text-[#92400E] font-medium">
                            · Minggu {corridor.schedule.sunday.start}–{corridor.schedule.sunday.end}
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                <span aria-hidden="true" className="mt-1 shrink-0 text-plum">
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isOpen && activeDir && (
                <div className="space-y-3 rounded-b-3xl border-t border-line bg-paper p-3.5">
                  {corridor.schedule.note && (
                    <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p>{corridor.schedule.note}</p>
                    </div>
                  )}

                  {/* Switcher Arah */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {corridor.directions.map((dir, dIdx) => {
                      const active = dIdx === activeDirIdx;
                      return (
                        <button
                          key={dir.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setDirectionIndexByCorridor((prev) => ({
                              ...prev,
                              [corridor.id]: dIdx,
                            }))
                          }
                          className={`min-w-0 rounded-2xl px-2.5 py-2 text-left text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-plum text-white'
                              : 'bg-lilac text-plum hover:bg-blush'
                          }`}
                        >
                          <span className="block wrap-anywhere">{dir.label}</span>
                          <span className="text-sm tabular-nums">
                            {dir.stops.length} halte
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Daftar Halte */}
                  <ol className="relative pl-5 space-y-2 pt-1">
                    <span
                      className="absolute left-[7px] top-3 bottom-3 w-[2px] rounded-full"
                      style={{ backgroundColor: corridor.color }}
                      aria-hidden="true"
                    />
                    {activeDir.stops.map((stop, sIdx) => {
                      const transferBadges = stopTransfersMap.get(stop.id) ?? [];
                      return (
                        <li
                          key={stop.id}
                          className="relative flex items-center justify-between gap-2 py-0.5"
                        >
                          <span
                            className="absolute -left-[18px] w-2.5 h-2.5 rounded-full bg-white border-2"
                            style={{ borderColor: corridor.color }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                            <span className="w-5 shrink-0 text-sm text-muted tabular-nums">
                              {sIdx + 1}.
                            </span>
                            <span className="text-sm font-semibold wrap-anywhere">{stop.name}</span>
                            {stop.inactive && <span className="rounded-md bg-amber-100 px-1.5 text-xs font-bold text-amber-900">Nonaktif</span>}
                            {stop.requiresReboarding && <span className="rounded-md bg-amber-100 px-1.5 text-xs font-bold text-amber-900">Wajib ganti bus</span>}
                            {stop.sundayAvailableFrom && <span className="rounded-md bg-paper px-1.5 text-xs text-muted">Minggu mulai {stop.sundayAvailableFrom}</span>}
                            {stop.approximateLocation && <span className="text-xs text-muted">Lokasi perkiraan</span>}
                            {stop.connections?.includes('rail') && <span className="rounded-md bg-paper px-1.5 text-xs text-muted">Kereta api</span>}
                            {stop.connections?.includes('terminal') && <span className="rounded-md bg-paper px-1.5 text-xs text-muted">Terminal</span>}
                            {transferBadges.map((b) => (
                              <span
                                key={b.id}
                                className="grid min-w-6 place-items-center rounded-md px-1 text-sm font-bold tabular-nums"
                                style={{ backgroundColor: b.color, color: b.textColor }}
                                title={`Transit ke Koridor ${b.shortLabel}`}
                              >
                                {b.shortLabel}
                              </span>
                            ))}
                          </div>

                          {!stop.inactive && <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Pilih ${stop.name} sebagai asal`}
                              onClick={() => onPickStop('origin', stop, corridor)}
                              className="min-h-11 min-w-11 rounded-xl bg-white px-1.5 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
                            >
                              Asal
                            </button>
                            <button
                              type="button"
                              aria-label={`Pilih ${stop.name} sebagai tujuan`}
                              onClick={() => onPickStop('destination', stop, corridor)}
                              className="min-h-11 rounded-xl bg-white px-1.5 text-sm font-bold text-plum hover:bg-blush cursor-pointer"
                            >
                              Tujuan
                            </button>
                          </div>}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
