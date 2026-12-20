import { describe, expect, it } from 'vitest';
import aliasesJson from '../../data/aliases.json';
import routesJson from '../../data/routes.json';
import type { AliasesData, RoutesData } from '../../types/transit';

const routes = routesJson as RoutesData;
const aliases = aliasesJson as AliasesData;

describe('data integrity', () => {
  it('includes all 8 expected corridors with non-empty directions and stops', () => {
    const ids = routes.corridors.map((c) => c.id);
    expect(ids).toEqual(['1', '2', '3', '4', '5', '6', 'FD1', 'FD2']);

    for (const corridor of routes.corridors) {
      expect(corridor.directions.length).toBeGreaterThanOrEqual(1);
      for (const direction of corridor.directions) {
        expect(direction.stops.length).toBeGreaterThan(0);
      }
    }
  });

  it('has globally unique stop IDs across all corridors and directions', () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];

    for (const corridor of routes.corridors) {
      for (const direction of corridor.directions) {
        for (const stop of direction.stops) {
          if (seen.has(stop.id)) {
            duplicates.push(stop.id);
          }
          seen.add(stop.id);
        }
      }
    }

    expect(duplicates).toEqual([]);
  });

  it('has valid transfers referencing existing stops', () => {
    const stopIds = new Set<string>();
    for (const corridor of routes.corridors) {
      for (const direction of corridor.directions) {
        for (const stop of direction.stops) {
          stopIds.add(stop.id);
        }
      }
    }

    for (const transfer of routes.transfers) {
      expect(stopIds.has(transfer.fromStopId)).toBe(true);
      expect(stopIds.has(transfer.toStopId)).toBe(true);
      expect(transfer.fromStopId).not.toBe(transfer.toStopId);
      expect(transfer.walkMinutes).toBeGreaterThanOrEqual(0);
      expect(transfer.walkHint.trim().length).toBeGreaterThan(0);
    }
  });

  it('has valid aliases with non-empty keywords and existing target stops', () => {
    const stopIds = new Set<string>();
    for (const corridor of routes.corridors) {
      for (const direction of corridor.directions) {
        for (const stop of direction.stops) {
          stopIds.add(stop.id);
        }
      }
    }

    for (const alias of aliases.aliases) {
      expect(alias.keywords.length).toBeGreaterThan(0);
      expect(alias.targetStopIds.length).toBeGreaterThan(0);
      for (const targetId of alias.targetStopIds) {
        expect(stopIds.has(targetId)).toBe(true);
      }
    }
  });
});
