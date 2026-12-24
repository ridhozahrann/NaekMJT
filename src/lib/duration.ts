import type { RideSegment, RouteOption } from '../types/transit';
import { getRideDistanceMeters } from './routeDistances';

export interface MinuteRange {
  min: number;
  max: number;
}

const FAST_MINUTES_PER_STOP = 2;
const SLOW_MINUTES_PER_STOP = 4;
const FAST_METERS_PER_MINUTE = 500; // Asumsi 30 km/jam
const SLOW_METERS_PER_MINUTE = 250; // Asumsi 15 km/jam
export const BOARDING_WAIT_MINUTES: MinuteRange = { min: 5, max: 15 };

export function estimateRideMinutes(segment: RideSegment): MinuteRange {
  const stops = [segment.fromStop, ...segment.intermediateStops, segment.toStop];
  let min = 0;
  let max = 0;
  for (let index = 1; index < stops.length; index++) {
    const distance = getRideDistanceMeters(segment.direction, stops[index - 1], stops[index]);
    min += Math.max(FAST_MINUTES_PER_STOP, distance / FAST_METERS_PER_MINUTE);
    max += Math.max(SLOW_MINUTES_PER_STOP, distance / SLOW_METERS_PER_MINUTE);
  }
  return { min, max };
}

export function estimateTripDuration(
  option: Pick<RouteOption, 'segments' | 'walkMinutes'>,
  accessWalkMinutes = 0,
) {
  let rideMin = 0;
  let rideMax = 0;
  let boardings = 0;

  for (const segment of option.segments) {
    if (segment.kind !== 'ride') continue;
    boardings++;
    const minutes = estimateRideMinutes(segment);
    rideMin += minutes.min;
    rideMax += minutes.max;
  }

  const ride = { min: Math.ceil(rideMin), max: Math.ceil(rideMax) };
  const wait = {
    min: boardings * BOARDING_WAIT_MINUTES.min,
    max: boardings * BOARDING_WAIT_MINUTES.max,
  };
  const walkMinutes = option.walkMinutes + accessWalkMinutes;

  return {
    ride,
    wait,
    walkMinutes,
    total: {
      min: ride.min + wait.min + walkMinutes,
      max: ride.max + wait.max + walkMinutes,
    },
  };
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours === 0) return `${minutes} menit`;
  return remainder === 0 ? `${hours} jam` : `${hours} jam ${remainder} menit`;
}

export function formatDurationRange(range: MinuteRange): string {
  if (range.min === range.max) return formatMinutes(range.min);
  if (range.max < 60) return `${range.min}–${range.max} menit`;
  return `${formatMinutes(range.min)} – ${formatMinutes(range.max)}`;
}
