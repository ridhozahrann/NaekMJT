import { describe, expect, it } from 'vitest';
import { resolveQuery, searchLocations } from '../search';

describe('search', () => {
  it('resolves exact aliases', () => {
    const bip = resolveQuery('BIP');
    expect(bip).not.toBeNull();
    expect(bip!.stopIds.length).toBeGreaterThan(0);

    const telU = resolveQuery('Tel-U');
    expect(telU).not.toBeNull();
    expect(telU!.stopIds.length).toBeGreaterThan(0);
  });

  it('tolerates minor typos via fuzzy search', () => {
    const result = resolveQuery('bojongsong');
    expect(result).not.toBeNull();
    expect(result!.title.toLowerCase()).toContain('bojongsoang');
  });

  it('returns null for empty query', () => {
    expect(resolveQuery('   ')).toBeNull();
  });

  it('returns popular alias items when search query is empty', () => {
    const popular = searchLocations('');
    expect(popular.length).toBeGreaterThan(0);
    expect(popular.every((item) => item.kind === 'alias')).toBe(true);
  });
});
