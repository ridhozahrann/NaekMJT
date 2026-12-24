import distancesJson from '../data/route-distances.json';
import type { Direction, Stop, Transfer } from '../types/transit';
import { haversineMeters } from './geo';

const distances = distancesJson as { rides: Record<string, number>; transfers: Record<string, number> };

function straightDistance(from: Stop, to: Stop): number {
  if (from.lat === null || from.lng === null || to.lat === null || to.lng === null) return 0;
  return haversineMeters(from.lat, from.lng, to.lat, to.lng);
}

function rideKey(from: Stop, to: Stop): string {
  return `${from.id},${from.lat},${from.lng}>${to.id},${to.lat},${to.lng}`;
}

export function getRideDistanceMeters(direction: Direction, from: Stop, to: Stop): number {
  const start = direction.stops.findIndex((stop) => stop.id === from.id);
  const end = direction.stops.findIndex((stop) => stop.id === to.id);
  if (start < 0 || end <= start) return straightDistance(from, to);
  let meters = 0;
  let previous = from;
  for (let index = start + 1; index <= end; index++) {
    const next = index === end ? to : direction.stops[index];
    meters += Math.max(straightDistance(previous, next), distances.rides[rideKey(previous, next)] ?? 0);
    previous = next;
  }
  return meters;
}

export function getTransferWalkMinutes(transfer: Transfer, from: Stop, to: Stop): number {
  const direct = straightDistance(from, to);
  const key = `${from.lat},${from.lng}>${to.lat},${to.lng}`;
  const meters = Math.max(direct, distances.transfers[key] ?? direct * 1.25);
  return Math.max(transfer.walkMinutes, Math.ceil(meters / 75));
}
