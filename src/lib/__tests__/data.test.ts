import { describe, expect, it } from 'vitest';
import aliasesJson from '../../data/aliases.json';
import routesJson from '../../data/routes.json';
import transcript from '../../../Transkrip Lengkap Rute MJT (Versi PDF 2025).md?raw';
import type { AliasesData, RoutesData } from '../../types/transit';

const routes = routesJson as RoutesData;
const aliases = aliasesJson as AliasesData;

describe('data integrity', () => {
  it('matches all twelve main directions against the supplied transcript', () => {
    const main = routes.corridors.filter((corridor) => corridor.type === 'main');
    const sections = [...transcript.matchAll(/^### \*\*Arah [AB]:.*\r?\n([\s\S]*?)(?=^##|$(?![\s\S]))/gm)];
    expect(sections).toHaveLength(12);
    for (const [index, direction] of main.flatMap((corridor) => corridor.directions).entries()) {
      const expected = sections[index][1].split(/\r?\n/)
        .map((line) => line.match(/^\d+\.\s+(.+)/)?.[1].replace(/\\([\[\]])/g, '$1').trim())
        .filter((line): line is string => Boolean(line && !line.startsWith('*(')))
        .map((line) => ({
          name: line.split(/\s+\[|\s+\*\(/)[0],
          inactive: line.includes('[NONAKTIF]'),
        }));
      expect(direction.stops.map((stop) => ({ name: stop.name, inactive: Boolean(stop.inactive) })), direction.id).toEqual(expected);
    }
  });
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
          if (!stop.inactive) stopIds.add(stop.id);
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
          if (!stop.inactive) stopIds.add(stop.id);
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
