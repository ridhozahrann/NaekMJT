import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RideSegment, RouteOption, RoutesData } from '../../types/transit';
import { buildGraph, findRoutes } from '../routing';
import { resolveQuery } from '../search';

const routesData = routesJson as RoutesData;
const graph = buildGraph(routesData);

function assertValidSegments(option: RouteOption) {
  for (let i = 0; i < option.segments.length; i++) {
    const seg = option.segments[i];
    if (i > 0 && seg.kind === 'transfer') {
      expect(option.segments[i - 1].kind).not.toBe('transfer');
    }

    if (seg.kind === 'ride') {
      const fromNode = graph.nodes.get(seg.fromStop.id);
      const toNode = graph.nodes.get(seg.toStop.id);
      expect(fromNode).toBeDefined();
      expect(toNode).toBeDefined();
      expect(fromNode!.direction.id).toBe(seg.direction.id);
      expect(toNode!.direction.id).toBe(seg.direction.id);
      expect(toNode!.index).toBeGreaterThan(fromNode!.index);
    }
  }
}

describe('routing', () => {
  it('routes Bojongsoang to BIP via Corridor 3 (direct walk or transfer to Corridor 4)', () => {
    const origin = resolveQuery('Bojongsoang');
    const dest = resolveQuery('BIP');
    expect(origin).not.toBeNull();
    expect(dest).not.toBeNull();

    const options = findRoutes(graph, origin!.stopIds, dest!.stopIds);
    expect(options.length).toBeGreaterThanOrEqual(1);

    const primary = options[0];
    const rideCorridors = new Set(
      primary.segments
        .filter((s): s is RideSegment => s.kind === 'ride')
        .map((s) => s.corridor.id),
    );
    expect(rideCorridors.has('3')).toBe(true);
    const hasCorridor4 = rideCorridors.has('4');
    const endsWithWalk = primary.segments[primary.segments.length - 1]?.kind === 'transfer';
    expect(hasCorridor4 || endsWithWalk).toBe(true);

    for (const option of options) {
      assertValidSegments(option);
    }
  });

  it('finds a valid route from KBP to Jatinangor', () => {
    const origin = resolveQuery('KBP');
    const dest = resolveQuery('Jatinangor');
    expect(origin).not.toBeNull();
    expect(dest).not.toBeNull();

    const options = findRoutes(graph, origin!.stopIds, dest!.stopIds);
    expect(options.length).toBeGreaterThanOrEqual(1);
    for (const option of options) {
      assertValidSegments(option);
    }
  });

  it('returns empty array when origin and destination share a stop', () => {
    const origin = resolveQuery('BIP');
    expect(origin).not.toBeNull();
    const options = findRoutes(graph, origin!.stopIds, origin!.stopIds);
    expect(options).toEqual([]);
  });
});
