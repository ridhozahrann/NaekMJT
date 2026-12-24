import type { RouteOption } from '../types/transit';
import { BOARDING_WAIT_MINUTES, estimateRideMinutes, type MinuteRange } from './duration';

export const GENERAL_FARE = 4_900;
export const SPECIAL_FARE = 2_000;
export const INTEGRATION_MINUTES = 120;

interface AmountRange {
  min: number;
  max: number;
}

// Keep the lowest and highest possible payment counts for each minute since the
// most recent paid tap. A free transfer does not restart the integration window.
function advancePayments(states: Map<number, AmountRange>, gap: MinuteRange): Map<number, AmountRange> {
  const next = new Map<number, AmountRange>();
  const earliest = Math.min(INTEGRATION_MINUTES, Math.floor(gap.min));
  const latest = Math.min(INTEGRATION_MINUTES, Math.ceil(gap.max));
  for (const [age, payments] of states) {
    for (let minutes = earliest; minutes <= latest; minutes++) {
      const charge = age + minutes >= INTEGRATION_MINUTES ? 1 : 0;
      const nextAge = charge ? 0 : age + minutes;
      const existing = next.get(nextAge);
      next.set(nextAge, {
        min: Math.min(existing?.min ?? Infinity, payments.min + charge),
        max: Math.max(existing?.max ?? 0, payments.max + charge),
      });
    }
  }
  return next;
}

export function estimateTripFare(option: Pick<RouteOption, 'segments'>) {
  let boardings = 0;
  let gap: MinuteRange = { min: 0, max: 0 };
  let states = new Map<number, AmountRange>([[0, { min: 1, max: 1 }]]);

  for (const segment of option.segments) {
    if (segment.kind === 'transfer') {
      if (boardings > 0) {
        gap.min += segment.transfer.walkMinutes;
        gap.max += segment.transfer.walkMinutes;
      }
      continue;
    }

    if (boardings > 0) states = advancePayments(states, gap);
    boardings++;
    const ride = estimateRideMinutes(segment);
    gap = {
      min: ride.min + BOARDING_WAIT_MINUTES.min,
      max: ride.max + BOARDING_WAIT_MINUTES.max,
    };
  }

  const possible = [...states.values()];
  const payments = boardings > 0
    ? { min: Math.min(...possible.map((state) => state.min)), max: Math.max(...possible.map((state) => state.max)) }
    : { min: 0, max: 0 };

  return {
    boardings,
    payments,
    general: { min: payments.min * GENERAL_FARE, max: payments.max * GENERAL_FARE },
    special: { min: payments.min * SPECIAL_FARE, max: payments.max * SPECIAL_FARE },
    generalWithoutIntegration: boardings * GENERAL_FARE,
  };
}

export function formatFare(amount: number): string {
  return `Rp${amount.toLocaleString('id-ID')}`;
}

export function formatFareRange(range: AmountRange): string {
  return range.min === range.max ? formatFare(range.min) : `${formatFare(range.min)}–${formatFare(range.max)}`;
}
