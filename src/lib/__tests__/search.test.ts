import { describe, expect, it } from 'vitest';
import { getLandmarkStopChoices, resolveQuery, resolveStopSelection, restoreSavedLocation, searchLocations } from '../search';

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

  it('distinguishes the Telkom University campus from Bojongsoang generally', () => {
    expect(resolveQuery('Telkom University')?.stopIds).toEqual([
      'puskesmas-bojongsoang-3-to-bec',
      'sd-negeri-lengkong-3-to-bec',
      'transmart-buah-batu-3-to-baleendah',
    ]);
    expect(resolveQuery('Bojongsoang')?.stopIds).toContain('borma-bojongsoang-3-to-bec');
  });

  it('offers actual nearby stop choices for several landmarks', () => {
    const campus = getLandmarkStopChoices(resolveQuery('Tel-U')!);
    expect(campus.map((item) => item.title)).toEqual(expect.arrayContaining([
      'Puskesmas Bojongsoang',
      'SD Negeri Lengkong',
      'Transmart Buah Batu',
    ]));
    const square = getLandmarkStopChoices(resolveQuery('Alun-alun')!);
    expect(square.map((item) => item.title)).toContain('Alun-alun Bandung');
    expect(square.length).toBeGreaterThan(1);
    expect(getLandmarkStopChoices(resolveQuery('SD Negeri Lengkong')!)).toEqual([]);
  });

  it('resolves a shared stop selection without switching to a same-name alias', () => {
    const ids = ['transmart-buah-batu-3-to-baleendah'];
    expect(resolveQuery('Transmart Buah Batu')?.kind).toBe('alias');
    expect(resolveStopSelection('Transmart Buah Batu', ids)?.stopIds).toEqual(ids);
    expect(resolveStopSelection('Transmart Buah Batu', ['puskesmas-bojongsoang-3-to-bec'])).toBeNull();
  });

  it('refreshes saved campus aliases and grouped stops after data corrections', () => {
    const telU = restoreSavedLocation('Tel-U', [
      'borma-bojongsoang-3-to-bec',
      'griya-bandung-asri-3-to-baleendah',
      'griya-bandung-asri-6-to-majalaya',
      'borma-bojongsoang-6-to-leuwipanjang',
    ]);
    const alunAlun = restoreSavedLocation('Alun-Alun Bandung', [
      'alun-alun-bandung-2-to-alun-alun',
      'alun-alun-bandung-3-to-baleendah',
      'alun-alun-bandung-fd2-to-elang',
    ]);

    expect(telU.stopIds).toContain('puskesmas-bojongsoang-3-to-bec');
    expect(telU.stopIds).not.toContain('borma-bojongsoang-3-to-bec');
    expect(alunAlun.stopIds).toContain('alun-alun-bandung-3-to-bec');
  });

  it('preserves a saved stop selected in one direction from the corridor explorer', () => {
    const ids = ['alun-alun-bandung-2-to-alun-alun'];
    expect(restoreSavedLocation('Alun-Alun Bandung', ids).stopIds).toEqual(ids);
  });

  it('returns null for empty query', () => {
    expect(resolveQuery('   ')).toBeNull();
  });

  it('excludes the three inactive stops from search results', () => {
    for (const [name, id] of [
      ['Palasari Ceres', 'palasari-ceres-6-to-leuwipanjang'],
      ['TK Kemala Bhayangkari 49', 'tk-kemala-bkari-49-6-to-leuwipanjang'],
      ['Biddokes', 'biddokkes-6-to-leuwipanjang'],
    ]) {
      expect(searchLocations(name).some((item) => item.stopIds.includes(id))).toBe(false);
    }
  });

  it('returns popular alias items when search query is empty', () => {
    const popular = searchLocations('');
    expect(popular.length).toBeGreaterThan(0);
    expect(popular.every((item) => item.kind === 'alias')).toBe(true);
  });
});
