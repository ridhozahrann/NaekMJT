import type { RouteOption, Stop } from '../types/transit';
import { haversineMeters } from './geo';

interface MinuteRange {
  min: number;
  max: number;
}

const FAST_MINUTES_PER_STOP = 2;
const SLOW_MINUTES_PER_STOP = 4;
const FAST_METERS_PER_MINUTE = 500; // Asumsi 30 km/jam
const SLOW_METERS_PER_MINUTE = 250; // Asumsi 15 km/jam
const MIN_WAIT_PER_BOARDING = 5;
const MAX_WAIT_PER_BOARDING = 15;

function distanceBetweenStops(from: Stop, to: Stop): number {
  if (from.lat === null || from.lng === null || to.lat === null || to.lng === null) {
    return 0;
  }
  return haversineMeters(from.lat, from.lng, to.lat, to.lng);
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
    const stops = [segment.fromStop, ...segment.intermediateStops, segment.toStop];

    for (let index = 1; index < stops.length; index++) {
      const distance = distanceBetweenStops(stops[index - 1], stops[index]);
      rideMin += Math.max(FAST_MINUTES_PER_STOP, distance / FAST_METERS_PER_MINUTE);
      rideMax += Math.max(SLOW_MINUTES_PER_STOP, distance / SLOW_METERS_PER_MINUTE);
    }
  }

  const ride = { min: Math.ceil(rideMin), max: Math.ceil(rideMax) };
  const wait = {
    min: boardings * MIN_WAIT_PER_BOARDING,
    max: boardings * MAX_WAIT_PER_BOARDING,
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
