import { describe, expect, it } from 'vitest';
import routesJson from '../../data/routes.json';
import type { RideSegment, RouteOption, RoutesData } from '../../types/transit';
import { buildGraph, findRoutes } from '../routing';
import { resolveQuery } from '../search';

const routesData = routesJson as RoutesData;
const graph = buildGraph(routesData);
const directions = routesData.corridors.flatMap((corridor) => corridor.directions);

function assertValidSegments(option: RouteOption) {
  for (let i = 0; i < option.segments.length; i++) {
    const seg = option.segments[i];
    if (i > 0) expect(option.segments[i - 1].toStop.id).toBe(seg.fromStop.id);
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

// Independent 0-1 BFS: count each bus boarding, allow walking only between rides.
function minimumBoardingsFrom(startId: string): Map<string, number> {
  interface State {
    id: string;
    lastWasWalk: boolean;
    boardings: number;
  }

  function stateKey(state: State): string {
    return `${state.id}:${state.lastWasWalk}:${state.boardings > 0}`;
  }

  const initial: State = { id: startId, lastWasWalk: false, boardings: 0 };
  const pending = [initial];
  const best = new Map([[stateKey(initial), 0]]);
  const boardingsByStop = new Map<string, number>();

  while (pending.length > 0) {
    const state = pending.shift()!;
    if (best.get(stateKey(state)) !== state.boardings) continue;
    if (state.boardings > 0) {
      const previous = boardingsByStop.get(state.id) ?? Infinity;
      boardingsByStop.set(state.id, Math.min(previous, state.boardings));
    }

    for (const edge of graph.adjacency.get(state.id) ?? []) {
      const walking = edge.kind === 'transfer';
      if (walking && state.lastWasWalk) continue;
      const boarding = !walking && (state.boardings === 0 || state.lastWasWalk || edge.requiresReboarding) ? 1 : 0;
      const next = { id: edge.to, lastWasWalk: walking, boardings: state.boardings + boarding };
      const key = stateKey(next);
      if (next.boardings >= (best.get(key) ?? Infinity)) continue;
      best.set(key, next.boardings);
      if (boarding === 0) pending.unshift(next);
      else pending.push(next);
    }
  }

  return boardingsByStop;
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

  it('counts an initial or final walk separately from changing buses', () => {
    const [option] = findRoutes(graph, ['japnas-3-to-bec'], ['stasiun-hall-4-to-dago']);
    expect(option.transferCount).toBe(0);
    expect(option.segments.filter((segment) => segment.kind === 'ride')).toHaveLength(1);
    expect(option.segments.at(-1)?.kind).toBe('transfer');
  });

  it('finds the minimum number of boardings across representative stops in every direction', () => {
    const anchors = directions.flatMap((direction) => {
      const active = direction.stops.filter((stop) => !stop.inactive);
      return [active[Math.floor(active.length / 3)], active[Math.floor(active.length * 2 / 3)]];
    });

    for (const origin of anchors) {
      const reference = minimumBoardingsFrom(origin.id);
      for (const destination of anchors) {
        if (origin.id === destination.id) continue;
        // A direct walking link alone does not require a bus journey.
        if (graph.adjacency.get(origin.id)?.some((edge) => edge.kind === 'transfer' && edge.to === destination.id)) continue;

        const expected = reference.get(destination.id);
        const options = findRoutes(graph, [origin.id], [destination.id], 1);
        const context = `${origin.id} → ${destination.id}`;
        if (expected === undefined) {
          expect(options, context).toHaveLength(0);
        } else {
          expect(options[0]?.transferCount, context).toBe(expected - 1);
          assertValidSegments(options[0]);
        }
      }
    }
  }, 20_000);

  for (const direction of directions) {
    it(`routes every ordered active stop pair in ${direction.id}`, () => {
      for (let from = 0; from < direction.stops.length - 1; from++) {
        for (let to = from + 1; to < direction.stops.length; to++) {
          const origin = direction.stops[from];
          const destination = direction.stops[to];
          const [option] = findRoutes(graph, [origin.id], [destination.id], 1);
          const context = `${origin.id} → ${destination.id}`;
          if (origin.inactive || destination.inactive) {
            expect(option, context).toBeUndefined();
          } else {
            const reboards = direction.stops.slice(from + 1, to).filter((stop) => stop.requiresReboarding).length;
            expect(option?.transferCount, context).toBe(reboards);
          }
        }
      }
    }, 20_000);
  }

  it('requires a bus change only when continuing through Pengendapan Bus Soreang', () => {
    const direction = directions.find((item) => item.id === '1-to-leuwipanjang')!;
    const depot = direction.stops.find((stop) => stop.requiresReboarding)!;
    const start = direction.stops[0].id;
    const end = direction.stops.at(-1)!.id;
    const [option] = findRoutes(graph, [start], [end], 1);
    expect(option.transferCount).toBe(1);
    expect(option.segments[1]).toMatchObject({ kind: 'transfer', fromStop: depot, toStop: depot,
      transfer: { type: 'reboard', walkMinutes: 0 } });
    expect(findRoutes(graph, [start], [depot.id], 1)[0].transferCount).toBe(0);
    expect(findRoutes(graph, [depot.id], [end], 1)[0].transferCount).toBe(0);
  });
});
