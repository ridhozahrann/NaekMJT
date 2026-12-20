import { describe, expect, it } from 'vitest';
import {
  getFavoriteRoutes,
  isFavoriteRoute,
  makeFavoriteId,
  MAX_FAVORITES,
  removeFavoriteRoute,
  toggleFavoriteRoute,
} from '../favorites';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('favorite routes storage', () => {
  it('normalizes favorite IDs consistently', () => {
    expect(makeFavoriteId('  Bojongsoang ', 'BIP')).toBe('bojongsoang::bip');
    expect(makeFavoriteId('bojongsoang', '  bip  ')).toBe('bojongsoang::bip');
  });

  it('toggles routes on and off and detects saved state', () => {
    const storage = createMemoryStorage();
    const entry = {
      originTitle: 'Bojongsoang',
      originStopIds: ['a'],
      destinationTitle: 'BIP',
      destinationStopIds: ['b'],
    };

    const added = toggleFavoriteRoute(entry, storage);
    expect(added.saved).toBe(true);
    expect(added.favorites).toHaveLength(1);
    expect(isFavoriteRoute(added.favorites, 'bojongsoang', 'bip')).toBe(true);

    const removed = toggleFavoriteRoute(entry, storage);
    expect(removed.saved).toBe(false);
    expect(removed.favorites).toHaveLength(0);
    expect(isFavoriteRoute(removed.favorites, 'Bojongsoang', 'BIP')).toBe(false);
  });

  it('removes a specific favorite by ID', () => {
    const storage = createMemoryStorage();
    toggleFavoriteRoute(
      { originTitle: 'A', originStopIds: ['a'], destinationTitle: 'B', destinationStopIds: ['b'] },
      storage,
    );
    toggleFavoriteRoute(
      { originTitle: 'C', originStopIds: ['c'], destinationTitle: 'D', destinationStopIds: ['d'] },
      storage,
    );

    const after = removeFavoriteRoute(makeFavoriteId('A', 'B'), storage);
    expect(after).toHaveLength(1);
    expect(after[0].originTitle).toBe('C');
    expect(getFavoriteRoutes(storage)).toHaveLength(1);
  });

  it('caps saved favorites at MAX_FAVORITES', () => {
    const storage = createMemoryStorage();
    for (let i = 0; i < MAX_FAVORITES + 3; i++) {
      toggleFavoriteRoute(
        {
          originTitle: `Asal ${i}`,
          originStopIds: [`o-${i}`],
          destinationTitle: `Tujuan ${i}`,
          destinationStopIds: [`d-${i}`],
        },
        storage,
      );
    }
    const list = getFavoriteRoutes(storage);
    expect(list).toHaveLength(MAX_FAVORITES);
    expect(list[0].originTitle).toBe(`Asal ${MAX_FAVORITES + 2}`);
  });
});
