import type { FavoriteRoute } from '../types/transit';

const FAVORITES_STORAGE_KEY = 'naekmjt_favorite_routes';
export const MAX_FAVORITES = 8;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function getDefaultStorage(): StorageLike | undefined {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function makeFavoriteId(originTitle: string, destinationTitle: string): string {
  return `${normalizeTitle(originTitle)}::${normalizeTitle(destinationTitle)}`;
}

export function getFavoriteRoutes(storage: StorageLike | undefined = getDefaultStorage()): FavoriteRoute[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FavoriteRoute[]) : [];
  } catch {
    return [];
  }
}

export function isFavoriteRoute(
  favorites: FavoriteRoute[],
  originTitle: string,
  destinationTitle: string,
): boolean {
  const targetId = makeFavoriteId(originTitle, destinationTitle);
  return favorites.some((fav) => fav.id === targetId);
}

export function toggleFavoriteRoute(
  entry: Omit<FavoriteRoute, 'id' | 'createdAt'>,
  storage: StorageLike | undefined = getDefaultStorage(),
): { favorites: FavoriteRoute[]; saved: boolean } {
  const id = makeFavoriteId(entry.originTitle, entry.destinationTitle);
  const current = getFavoriteRoutes(storage);
  const exists = current.some((fav) => fav.id === id);

  let updated: FavoriteRoute[];
  let saved: boolean;

  if (exists) {
    updated = current.filter((fav) => fav.id !== id);
    saved = false;
  } else {
    const nextEntry: FavoriteRoute = { ...entry, id, createdAt: Date.now() };
    updated = [nextEntry, ...current.filter((fav) => fav.id !== id)].slice(0, MAX_FAVORITES);
    saved = true;
  }

  try {
    storage?.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage write failures (e.g. private browsing quota)
  }

  return { favorites: updated, saved };
}

export function removeFavoriteRoute(
  id: string,
  storage: StorageLike | undefined = getDefaultStorage(),
): FavoriteRoute[] {
  const updated = getFavoriteRoutes(storage).filter((fav) => fav.id !== id);
  try {
    storage?.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage write failures
  }
  return updated;
}
