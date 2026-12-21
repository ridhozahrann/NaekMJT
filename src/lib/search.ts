import Fuse from 'fuse.js';
import aliasesJson from '../data/aliases.json';
import routesJson from '../data/routes.json';
import type {
  AliasesData,
  MileInfo,
  RecentSearch,
  RoutesData,
  SearchCorridorBadge,
  SearchItem,
} from '../types/transit';

const routesData = routesJson as RoutesData;
const aliasesData = aliasesJson as AliasesData;

const RECENT_STORAGE_KEY = 'naekmjt_recent_searches';
const MAX_RECENT = 5;

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

function toTitleCaseFromKeyword(keyword: string): string {
  return keyword
    .split(' ')
    .map((word) => {
      if (['bip', 'bec', 'sthb', 'itc', 'lpkia', 'du', 'rs', 'unpad'].includes(word.toLowerCase())) {
        return word.toUpperCase();
      }
      if (word.toLowerCase() === 'tel-u') return 'Tel-U';
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function buildSearchItems(): SearchItem[] {
  const stopCorridorMap = new Map<string, SearchCorridorBadge>();
  const groupedStops = new Map<
    string,
    {
      name: string;
      stopIds: string[];
      corridors: Map<string, SearchCorridorBadge>;
    }
  >();

  for (const corridor of routesData.corridors) {
    const badge: SearchCorridorBadge = {
      id: corridor.id,
      shortLabel: corridor.shortLabel,
      color: corridor.color,
      textColor: corridor.textColor,
    };

    for (const direction of corridor.directions) {
      for (const stop of direction.stops) {
        if (stop.inactive) continue;
        stopCorridorMap.set(stop.id, badge);

        const key = normalizeName(stop.name);
        const existing = groupedStops.get(key);
        if (existing) {
          existing.stopIds.push(stop.id);
          existing.corridors.set(corridor.id, badge);
        } else {
          groupedStops.set(key, {
            name: stop.name,
            stopIds: [stop.id],
            corridors: new Map([[corridor.id, badge]]),
          });
        }
      }
    }
  }

  const aliasItems: SearchItem[] = aliasesData.aliases.map((alias, idx) => {
    const corridorMap = new Map<string, SearchCorridorBadge>();
    for (const id of alias.targetStopIds) {
      const badge = stopCorridorMap.get(id);
      if (badge) {
        corridorMap.set(badge.id, badge);
      }
    }

    const primaryTitle = toTitleCaseFromKeyword(alias.keywords[0] ?? `Landmark ${idx + 1}`);
    return {
      id: `alias:${idx}`,
      kind: 'alias',
      title: primaryTitle,
      subtitle: alias.note,
      keywords: alias.keywords,
      stopIds: alias.targetStopIds,
      corridors: Array.from(corridorMap.values()),
    };
  });

  const stopItems: SearchItem[] = Array.from(groupedStops.entries()).map(([key, group]) => {
    const corridorLabels = Array.from(group.corridors.values())
      .map((c) => `Koridor ${c.shortLabel}`)
      .join(', ');

    return {
      id: `stop:${key}`,
      kind: 'stop',
      title: group.name,
      subtitle: `Halte · ${corridorLabels}`,
      keywords: [group.name],
      stopIds: group.stopIds,
      corridors: Array.from(group.corridors.values()),
    };
  });

  return [...aliasItems, ...stopItems];
}

const ALL_SEARCH_ITEMS = buildSearchItems();

const fuse = new Fuse(ALL_SEARCH_ITEMS, {
  threshold: 0.35,
  ignoreLocation: true,
  keys: [
    { name: 'title', weight: 2 },
    { name: 'keywords', weight: 1.5 },
    { name: 'subtitle', weight: 0.5 },
  ],
});

const POPULAR_ITEMS = ALL_SEARCH_ITEMS.filter((item) => item.kind === 'alias').slice(0, 6);

export function searchLocations(query: string, limit = 8): SearchItem[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return POPULAR_ITEMS.slice(0, limit);
  }
  return fuse.search(trimmed, { limit }).map((result) => result.item);
}

export function resolveQuery(query: string): SearchItem | null {
  const trimmed = normalizeName(query);
  if (!trimmed) return null;

  const exactMatch = ALL_SEARCH_ITEMS.find(
    (item) =>
      normalizeName(item.title) === trimmed ||
      item.keywords.some((kw) => normalizeName(kw) === trimmed),
  );
  if (exactMatch) return exactMatch;

  const results = fuse.search(trimmed, { limit: 1 });
  return results[0]?.item ?? null;
}

export function getLandmarkStopChoices(item: SearchItem): SearchItem[] {
  if (item.kind !== 'alias') return [];
  const stopIds = new Set(item.stopIds);
  return ALL_SEARCH_ITEMS.filter(
    (candidate) => candidate.kind === 'stop' && candidate.stopIds.some((id) => stopIds.has(id)),
  );
}

export function resolveStopSelection(title: string, stopIds: string[]): SearchItem | null {
  const stopItem = ALL_SEARCH_ITEMS.find(
    (item) => item.kind === 'stop' && normalizeName(item.title) === normalizeName(title),
  );
  if (!stopItem) return null;
  const matchingIds = stopItem.stopIds.filter((id) => stopIds.includes(id));
  return matchingIds.length ? { ...stopItem, stopIds: matchingIds } : null;
}

export function restoreSavedLocation(
  title: string,
  stopIds: string[],
  mileInfo?: MileInfo,
): SearchItem {
  if (!mileInfo) {
    const normalizedTitle = normalizeName(title);
    const stopItem = ALL_SEARCH_ITEMS.find(
      (item) => item.kind === 'stop' && normalizeName(item.title) === normalizedTitle,
    );

    // Keep a single stop chosen from a specific corridor instead of expanding its direction.
    if (!(stopItem && stopIds.length === 1 && stopItem.stopIds.includes(stopIds[0]))) {
      if (stopItem && stopIds.every((id) => stopItem.stopIds.includes(id))) return stopItem;
      const alias = ALL_SEARCH_ITEMS.find(
        (item) => item.kind === 'alias' && normalizeName(item.title) === normalizedTitle,
      );
      if (alias) return alias;
      if (stopItem) return stopItem;
    }
  }

  return {
    id: `saved:${title}:${stopIds.join(',')}`,
    kind: mileInfo ? 'address' : 'stop',
    title,
    subtitle: '',
    keywords: [title],
    stopIds,
    corridors: [],
    mileInfo,
  };
}

export function getRecentSearches(): RecentSearch[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentSearch[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(entry: Omit<RecentSearch, 'timestamp'>): RecentSearch[] {
  const nextEntry: RecentSearch = { ...entry, timestamp: Date.now() };
  try {
    const current = getRecentSearches().filter(
      (item) =>
        !(
          normalizeName(item.originTitle) === normalizeName(entry.originTitle) &&
          normalizeName(item.destinationTitle) === normalizeName(entry.destinationTitle)
        ),
    );
    const updated = [nextEntry, ...current].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [nextEntry];
  }
}
