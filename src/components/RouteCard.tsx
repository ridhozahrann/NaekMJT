import { Fragment, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
} from 'lucide-react';
import type { Corridor, RideSegment, RouteOption } from '../types/transit';

interface RouteCardProps {
  option: RouteOption;
  isPrimary: boolean;
}

export default function RouteCard({ option, isPrimary }: RouteCardProps) {
  const [expandedSegments, setExpandedSegments] = useState<Record<number, boolean>>({});

  const rideSegments = option.segments.filter((seg): seg is RideSegment => seg.kind === 'ride');

  const uniqueCorridors: Corridor[] = [];
  const seenCorridorIds = new Set<string>();
  for (const seg of rideSegments) {
    if (!seenCorridorIds.has(seg.corridor.id)) {
      seenCorridorIds.add(seg.corridor.id);
      uniqueCorridors.push(seg.corridor);
    }
  }

  function toggleIntermediate(index: number) {
    setExpandedSegments((prev) => ({ ...prev, [index]: !prev[index] }));
  }

  return (
    <article
      className={`bg-white rounded-[10px] border p-4 space-y-4 ${
        isPrimary ? 'border-[#111827]' : 'border-[#E5E7EB]'
      }`}
    >
      {/* Header Kartu */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-[6px] ${
              isPrimary
                ? 'bg-[#111827] text-white'
                : 'bg-[#F7F7F5] text-[#4B5563] border border-[#E5E7EB]'
            }`}
          >
            {option.label}
          </span>

          <div className="flex items-center gap-1">
            {rideSegments.map((seg, idx) => (
              <Fragment key={`${seg.direction.id}-${idx}`}>
                {idx > 0 && <ArrowRight className="w-3.5 h-3.5 text-[#6B7280]" />}
                <span
                  className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-[5px] text-xs font-bold tabular-nums"
                  style={{
                    backgroundColor: seg.corridor.color,
                    color: seg.corridor.textColor,
                  }}
                >
                  {seg.corridor.shortLabel}
                </span>
              </Fragment>
            ))}
          </div>
        </div>

        <div className="text-xs font-medium text-[#4B5563] tabular-nums">
          {option.transferCount === 0 ? 'Langsung' : `${option.transferCount} transit`}
          {' · '}
          {option.totalStops} halte
          {option.walkMinutes > 0 && ` · ~${option.walkMinutes} mnt jalan`}
        </div>
      </div>

      {/* Timeline Vertikal */}
      <div className="space-y-3">
        {option.segments.map((segment, index) => {
          if (segment.kind === 'ride') {
            const isExpanded = Boolean(expandedSegments[index]);
            const intermediateCount = segment.intermediateStops.length;

            return (
              <div key={`ride-${index}`} className="relative pl-5">
                <span
                  className="absolute left-[6px] top-2 bottom-2 w-[3px] rounded-full"
                  style={{ backgroundColor: segment.corridor.color }}
                  aria-hidden="true"
                />

                {/* Titik Naik */}
                <div className="relative flex items-start justify-between gap-2">
                  <span
                    className="absolute -left-[19px] top-1.5 w-3 h-3 rounded-full border-2 border-white"
                    style={{ backgroundColor: segment.corridor.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <span
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums"
                        style={{
                          backgroundColor: segment.corridor.color,
                          color: segment.corridor.textColor,
                        }}
                      >
                        Koridor {segment.corridor.shortLabel}
                      </span>
                      <span className="text-xs font-medium text-[#4B5563]">
                        {segment.direction.label}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#111827]">{segment.fromStop.name}</p>
                    <p className="text-xs text-[#6B7280]">Naik di halte ini</p>
                  </div>
                </div>

                {/* Halte Antara */}
                <div className="my-2">
                  {intermediateCount > 0 ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => toggleIntermediate(index)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#4B5563] hover:text-[#111827] py-0.5"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span className="tabular-nums">
                          Lewati {segment.stopCount} halte ({intermediateCount} halte antara)
                        </span>
                      </button>

                      {isExpanded && (
                        <ul className="mt-1.5 ml-1 pl-3 border-l border-[#E5E7EB] space-y-1">
                          {segment.intermediateStops.map((stop) => (
                            <li key={stop.id} className="text-xs text-[#4B5563]">
                              {stop.name}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6B7280] tabular-nums">1 halte berikutnya</p>
                  )}
                </div>

                {/* Titik Turun */}
                <div className="relative">
                  <span
                    className="absolute -left-[19px] top-1.5 w-3 h-3 rounded-full bg-white border-2"
                    style={{ borderColor: segment.corridor.color }}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-semibold text-[#111827]">{segment.toStop.name}</p>
                  <p className="text-xs text-[#6B7280]">Turun di halte ini</p>
                </div>
              </div>
            );
          }

          const isOpposing = segment.transfer.type === 'opposing';
          return (
            <div key={`transfer-${index}`} className="relative pl-5 py-1">
              <span
                className="absolute left-[7px] top-0 bottom-0 border-l-2 border-dashed border-[#9CA3AF]"
                aria-hidden="true"
              />
              <div className="bg-[#F7F7F5] border border-[#E5E7EB] rounded-[8px] px-3 py-2 flex items-start gap-2.5">
                <Footprints className="w-4 h-4 text-[#4B5563] shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-white border border-[#E5E7EB] text-[#111827]">
                      {isOpposing ? 'Seberang jalan' : 'Jalan kaki'}
                    </span>
                    <span className="text-xs font-medium text-[#4B5563] tabular-nums">
                      ~{segment.transfer.walkMinutes} mnt
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    {segment.transfer.walkHint}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Jam Operasional & Catatan */}
      <div className="pt-3 border-t border-[#E5E7EB] space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {uniqueCorridors.map((corridor) => (
            <span
              key={corridor.id}
              className="inline-flex items-center gap-1.5 text-[11px] text-[#4B5563] px-2 py-1 rounded-[6px] border border-[#E5E7EB] bg-[#F7F7F5] tabular-nums"
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span className="font-semibold text-[#111827]">K{corridor.shortLabel}:</span>
              <span>
                {corridor.schedule.weekday.start}–{corridor.schedule.weekday.end}
              </span>
              {corridor.schedule.sunday &&
                corridor.schedule.sunday.start !== corridor.schedule.weekday.start && (
                  <span>
                    (Minggu {corridor.schedule.sunday.start}–{corridor.schedule.sunday.end})
                  </span>
                )}
            </span>
          ))}
        </div>

        {uniqueCorridors.some((c) => Boolean(c.schedule.note)) && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-[8px] px-3 py-2 flex items-start gap-2 text-xs text-[#92400E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {uniqueCorridors
                .filter((c) => Boolean(c.schedule.note))
                .map((c) => (
                  <p key={c.id}>
                    <span className="font-semibold">Koridor {c.shortLabel}:</span> {c.schedule.note}
                  </p>
                ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
