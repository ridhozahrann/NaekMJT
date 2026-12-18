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
      {/* Filter Pill */}
      <div className="flex items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-[10px] p-2">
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
              onClick={() => setFilter(tab.key)}
              className={`flex-1 py-1.5 px-2.5 rounded-[7px] text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#F7F7F5] text-[#4B5563] hover:text-[#111827]'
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
              className="bg-white border border-[#E5E7EB] rounded-[10px] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : corridor.id)}
                className="w-full p-3.5 text-left flex items-start justify-between gap-3 hover:bg-[#FAFAF9] cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="inline-flex items-center justify-center min-w-9 h-9 px-2 rounded-[7px] text-sm font-bold tabular-nums shrink-0"
                    style={{ backgroundColor: corridor.color, color: corridor.textColor }}
                  >
                    {corridor.shortLabel}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-[#111827] leading-snug">
                      {corridor.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563] tabular-nums">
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

                <span className="text-[#4B5563] mt-1 shrink-0">
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isOpen && activeDir && (
                <div className="border-t border-[#E5E7EB] p-3.5 space-y-3 bg-[#FCFCFA]">
                  {corridor.schedule.note && (
                    <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-[8px] px-3 py-2 flex items-start gap-2 text-xs text-[#92400E]">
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
                          onClick={() =>
                            setDirectionIndexByCorridor((prev) => ({
                              ...prev,
                              [corridor.id]: dIdx,
                            }))
                          }
                          className={`px-2.5 py-2 rounded-[7px] border text-left text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#111827] border-[#111827] text-white'
                              : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#111827]'
                          }`}
                        >
                          <span className="block truncate">{dir.label}</span>
                          <span className="text-[11px] opacity-80 tabular-nums">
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
                            <span className="text-[11px] text-[#6B7280] tabular-nums w-5 shrink-0">
                              {sIdx + 1}.
                            </span>
                            <span className="text-xs font-medium text-[#111827]">{stop.name}</span>
                            {transferBadges.map((b) => (
                              <span
                                key={b.id}
                                className="inline-flex items-center justify-center min-w-5 h-4 px-1 rounded text-[10px] font-bold tabular-nums"
                                style={{ backgroundColor: b.color, color: b.textColor }}
                                title={`Transit ke Koridor ${b.shortLabel}`}
                              >
                                {b.shortLabel}
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPickStop('origin', stop, corridor)}
                              className="px-1.5 py-0.5 rounded border border-[#E5E7EB] bg-white text-[10px] font-semibold text-[#4B5563] hover:text-[#111827] hover:border-[#111827] cursor-pointer"
                            >
                              Asal
                            </button>
                            <button
                              type="button"
                              onClick={() => onPickStop('destination', stop, corridor)}
                              className="px-1.5 py-0.5 rounded border border-[#E5E7EB] bg-white text-[10px] font-semibold text-[#4B5563] hover:text-[#111827] hover:border-[#111827] cursor-pointer"
                            >
                              Tujuan
                            </button>
                          </div>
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
