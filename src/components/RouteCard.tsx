import { Fragment, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BusFront,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Footprints,
  Map as MapIcon,
  Wallet,
} from 'lucide-react';
import { buildGoogleMapsWalkUrl } from '../lib/geo';
import { estimateTripDuration, formatDurationRange } from '../lib/duration';
import { estimateTripFare, formatFare, formatFareRange, INTEGRATION_MINUTES } from '../lib/fare';
import { getServiceWindow, isRideOperating } from '../lib/trip';
import type { Corridor, RideSegment, RouteOption } from '../types/transit';

interface RouteCardProps {
  option: RouteOption;
  isPrimary: boolean;
  departure: string;
  outsideHours: boolean;
  accessWalkMinutes: number;
  onOpenMap?: (option: RouteOption) => void;
}

export default function RouteCard({
  option,
  isPrimary,
  departure,
  outsideHours,
  accessWalkMinutes,
  onOpenMap,
}: RouteCardProps) {
  const [expandedSegments, setExpandedSegments] = useState<Record<number, boolean>>({});

  const rideSegments = option.segments.filter((seg): seg is RideSegment => seg.kind === 'ride');
  const firstRide = rideSegments[0];
  const lastRide = rideSegments[rideSegments.length - 1];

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

  if (!firstRide) return null;
  const duration = estimateTripDuration(option, accessWalkMinutes);
  const fare = estimateTripFare(option);

  return (
    <article
      className={`rounded-3xl border bg-white p-3 sm:p-4 ${isPrimary ? 'border-plum/45' : 'border-line'}`}
    >
      <div className={`space-y-3 rounded-[18px] p-3 sm:p-4 ${isPrimary ? 'bg-blush' : 'bg-paper'}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <span className={`text-sm font-bold ${outsideHours ? 'text-amber-900' : 'text-plum'}`}>
            {outsideHours ? 'Rute acuan' : isPrimary ? 'Rekomendasi utama' : option.label}
          </span>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-bold tabular-nums ${option.transferCount === 0 ? 'bg-mint text-leaf' : 'bg-lilac text-plum'}`}>
            {option.transferCount} transit
          </span>
        </div>

        <div className="flex items-start gap-2.5">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-plum">
            <BusFront className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">Halte naik</p>
            <h3 className="font-rounded text-xl leading-tight font-extrabold wrap-anywhere sm:text-2xl">
              {firstRide.fromStop.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className="rounded-lg px-2 py-0.5 text-sm font-bold"
                style={{ backgroundColor: firstRide.corridor.color, color: firstRide.corridor.textColor }}
              >
                Koridor {firstRide.corridor.shortLabel}
              </span>
              <p className="text-base leading-snug font-semibold wrap-anywhere">{firstRide.direction.label}</p>
            </div>
          </div>
        </div>

        {option.segments.some((segment) => segment.kind === 'transfer' && segment.transfer.type === 'reboard') && (
          <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            Wajib ganti bus di Pengendapan Bus Soreang
          </p>
        )}
        <div className="flex items-start gap-2 rounded-xl bg-white px-3 py-2.5 text-ink">
          <Clock className="mt-0.5 size-[18px] shrink-0 text-plum" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">
              {outsideHours ? 'Estimasi saat bus beroperasi' : 'Estimasi durasi perjalanan'}
            </p>
            <p className="text-lg leading-snug font-extrabold tabular-nums">{formatDurationRange(duration.total)}</p>
          </div>
        </div>

        <div className="rounded-xl bg-mint px-3 py-3 text-leaf">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <Wallet className="size-[18px] shrink-0" aria-hidden="true" />
            Estimasi tarif per orang
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-xl bg-white/85 p-2.5">
              <p className="text-sm font-semibold">Umum</p>
              <p className="text-base font-extrabold leading-snug tabular-nums wrap-anywhere sm:text-lg">{formatFareRange(fare.general)}</p>
            </div>
            <div className="min-w-0 rounded-xl bg-white/85 p-2.5">
              <p className="text-sm font-semibold">Khusus terdaftar</p>
              <p className="text-base font-extrabold leading-snug tabular-nums wrap-anywhere sm:text-lg">{formatFareRange(fare.special)}</p>
            </div>
          </div>
          <p className="mt-2 text-sm leading-relaxed">
            {fare.boardings > 1
              ? `${fare.boardings} kali naik · Integrasi ${INTEGRATION_MINUTES} menit. Tanpa integrasi: ${formatFare(fare.generalWithoutIntegration)} (umum).`
              : '1 kali naik · Tarif khusus dengan kartu teraktivasi.'}
          </p>
          <details className="group mt-1 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
              Ketentuan tarif
              <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="space-y-1.5 pb-1 leading-relaxed">
              <p>Perpindahan bus dan feeder dalam waktu kurang dari {INTEGRATION_MINUTES} menit sejak pembayaran pertama gratis jika memakai media pembayaran yang mendukung integrasi. Jika melewati batas waktu, tarif berikutnya berlaku saat naik.</p>
              <p>Tarif khusus untuk pelajar/mahasiswa, lansia, dan penyandang disabilitas dengan kartu uang elektronik yang sudah terdaftar dan diaktifkan.</p>
              <p>Rentang biaya mengikuti perkiraan waktu transit dan berlaku untuk perjalanan MJT ini. Gunakan media pembayaran yang sama untuk memperoleh tarif integrasi.</p>
              <div className="flex flex-wrap gap-x-3">
                <a className="inline-flex min-h-11 items-center gap-1 font-semibold underline" href="https://jabarprov.go.id/berita/naik-bus-metro-jabar-trans-lebih-asyik-dan-nyaman-ini-dia-caranya-17189" target="_blank" rel="noopener noreferrer">
                  Tarif resmi <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
                <a className="inline-flex min-h-11 items-center gap-1 font-semibold underline" href="https://dishub.jabarprov.go.id/postingan/feeder-metro-jabar-trans-resmi-beroperasi-wujud-transformasi-angkot-menuju-transportasi-publik-modern-dan-terintegrasi-68fedb38abe0a12dd9917c71" target="_blank" rel="noopener noreferrer">
                  Integrasi Dishub <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </details>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-line pt-2.5 text-sm text-muted">
          <div className="space-y-1">
            <p className="wrap-anywhere">
              Turun di <strong className="font-bold text-ink">{lastRide.toStop.name}</strong>
            </p>
            <p className="tabular-nums">
              {option.totalStops} halte{duration.walkMinutes > 0 && ` · ~${duration.walkMinutes} menit jalan kaki`}
            </p>
          </div>
          {onOpenMap && (
            <button
              type="button"
              onClick={() => onOpenMap(option)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-bold text-plum hover:bg-lilac cursor-pointer"
            >
              <MapIcon className="size-4 shrink-0" aria-hidden="true" />
              Lihat di peta
            </button>
          )}
        </div>
      </div>

      <details className="group mt-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-2 py-2 text-sm font-bold text-plum hover:bg-lilac [&::-webkit-details-marker]:hidden">
          <span className="shrink-0">Rincian perjalanan</span>
          {rideSegments.length > 1 && (
            <span aria-hidden="true" className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1">
              {rideSegments.map((segment, index) => (
                <Fragment key={`${segment.direction.id}-${index}`}>
                  {index > 0 && <ArrowRight className="size-3.5 shrink-0" />}
                  <span
                    className="grid min-w-6 place-items-center rounded-md px-1 py-0.5 text-sm font-bold"
                    style={{ backgroundColor: segment.corridor.color, color: segment.corridor.textColor }}
                  >
                    {segment.corridor.shortLabel}
                  </span>
                </Fragment>
              ))}
            </span>
          )}
          <ChevronDown aria-hidden="true" className="size-[18px] shrink-0 group-open:rotate-180" />
        </summary>

        <div className="mt-2 space-y-2 rounded-2xl bg-paper px-3 py-3 text-sm text-muted">
          <p className="font-bold text-ink">Rincian estimasi durasi</p>
          <dl className="space-y-1">
            <div className="flex items-start justify-between gap-3">
              <dt>Di bus</dt>
              <dd className="text-right font-semibold tabular-nums">{formatDurationRange(duration.ride)}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt>Menunggu bus</dt>
              <dd className="text-right font-semibold tabular-nums">{formatDurationRange(duration.wait)}</dd>
            </div>
            <div className="flex items-start justify-between gap-3">
              <dt>Jalan kaki</dt>
              <dd className="text-right font-semibold tabular-nums">{duration.walkMinutes} menit</dd>
            </div>
          </dl>
          <p className="leading-relaxed">
            Asumsi 2–4 menit antarhalte atau lebih lama berdasarkan panjang jalur bus
            (15–30 km/jam), serta 5–15 menit menunggu setiap kali naik bus.
            Durasi aktual bergantung pada lalu lintas dan jadwal bus.
          </p>
        </div>

        <div className="space-y-3 px-1 pt-3">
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
                          className="inline-flex items-center px-2 py-0.5 rounded-lg text-sm font-bold tabular-nums"
                          style={{
                            backgroundColor: segment.corridor.color,
                            color: segment.corridor.textColor,
                          }}
                        >
                          Koridor {segment.corridor.shortLabel}
                        </span>
                        <span className="text-sm font-semibold text-muted">
                          {segment.direction.label}
                        </span>
                      </div>
                      <p className="font-bold">Naik di {segment.fromStop.name}</p>
                    </div>
                  </div>

                  {/* Halte Antara */}
                  <div className="my-2">
                    {intermediateCount > 0 ? (
                      <div>
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => toggleIntermediate(index)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-left text-sm font-semibold text-plum hover:bg-lilac"
                        >
                          {isExpanded ? (
                            <ChevronUp className="size-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                          )}
                          <span className="tabular-nums">
                            {isExpanded ? 'Sembunyikan' : 'Lihat'} {intermediateCount} halte antara
                          </span>
                        </button>

                        {isExpanded && (
                          <ul className="mt-1.5 ml-1 pl-3 border-l border-line space-y-1.5">
                            {segment.intermediateStops.map((stop) => (
                              <li key={stop.id} className="text-sm text-muted">
                                {stop.name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-muted">1 halte berikutnya</p>
                    )}
                  </div>

                  {/* Titik Turun */}
                  <div className="relative">
                    <span
                      className="absolute -left-[19px] top-1.5 w-3 h-3 rounded-full bg-white border-2"
                      style={{ borderColor: segment.corridor.color }}
                      aria-hidden="true"
                    />
                    <p className="font-bold">Turun di {segment.toStop.name}</p>
                  </div>
                </div>
              );
            }

            const isOpposing = segment.transfer.type === 'opposing';
            const isReboard = segment.transfer.type === 'reboard';
            const canOpenWalkMap =
              !isReboard && segment.fromStop.lat !== null &&
              segment.fromStop.lng !== null &&
              segment.toStop.lat !== null &&
              segment.toStop.lng !== null;
            return (
              <div key={`transfer-${index}`} className="relative pl-5 py-1">
                <span
                  className="absolute left-[7px] top-0 bottom-0 border-l-2 border-dashed border-[#9CA3AF]"
                  aria-hidden="true"
                />
                <div className="rounded-2xl bg-mint px-3 py-2.5 flex items-start gap-2.5 text-leaf">
                  <Footprints className="size-[18px] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold">
                        {isReboard ? 'Wajib ganti bus' : isOpposing ? 'Seberang jalan' : 'Jalan kaki'}
                      </span>
                      {!isReboard && <span className="text-sm font-semibold tabular-nums">
                        · ~{segment.transfer.walkMinutes} menit
                      </span>}
                    </div>
                    <p className="text-sm leading-relaxed">
                      {segment.transfer.walkHint}
                    </p>
                    {canOpenWalkMap && (
                      <a
                        href={buildGoogleMapsWalkUrl(
                          segment.fromStop.lat!,
                          segment.fromStop.lng!,
                          segment.toStop.lat!,
                          segment.toStop.lng!,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-leaf underline"
                      >
                        Buka arah jalan di Google Maps
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 space-y-2 border-t border-line px-1 pt-3">
          <p className="text-sm font-bold">Jam operasional</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {uniqueCorridors.map((corridor) => {
              const { start, end } = getServiceWindow(corridor, departure);
              const operating = option.segments.every((segment) =>
                segment.kind !== 'ride' || segment.corridor.id !== corridor.id || isRideOperating(segment, departure));
              return (
                <span
                  key={corridor.id}
                  className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-paper px-2 py-1.5 text-sm text-muted tabular-nums"
                >
                  <Clock className="size-4 shrink-0" aria-hidden="true" />
                  <span className="font-bold text-ink">Koridor {corridor.shortLabel}</span>
                  <span>{start}–{end} WIB</span>
                  {!operating && <span className="font-semibold text-[#92400E]">Di luar jadwal layanan</span>}
                </span>
              );
            })}
          </div>

          {uniqueCorridors.some((c) => Boolean(c.schedule.note)) && (
            <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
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
      </details>
    </article>
  );
}
