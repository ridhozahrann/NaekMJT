import { describe, expect, it } from 'vitest';
import { buildTripShareUrl, parseTripUrlParams } from '../url';

describe('trip share URL helpers', () => {
  it('round-trips stop-only parameters', () => {
    const shareUrl = buildTripShareUrl('https://ridhozahrann.github.io/NaekMJT/', {
      from: 'Bojongsoang',
      to: 'BIP',
    });
    const parsed = parseTripUrlParams(new URL(shareUrl).search);
    expect(parsed).toEqual({
      from: 'Bojongsoang',
      to: 'BIP',
    });
  });

  it('round-trips coordinates and departure timestamp', () => {
    const shareUrl = buildTripShareUrl('https://ridhozahrann.github.io/NaekMJT/?old=1', {
      from: 'Lokasi Saya',
      to: 'Pin Peta',
      fromCoord: { lat: -6.9733123, lng: 107.6305123 },
      toCoord: { lat: -6.9086, lng: 107.6108 },
      at: '2026-05-04T09:15',
    });
    const url = new URL(shareUrl);
    expect(url.searchParams.get('old')).toBe('1');
    expect(url.pathname).toBe('/NaekMJT/');

    const parsed = parseTripUrlParams(url.search);
    expect(parsed).toEqual({
      from: 'Lokasi Saya',
      to: 'Pin Peta',
      fromCoord: { lat: -6.973312, lng: 107.630512 },
      toCoord: { lat: -6.9086, lng: 107.6108 },
      at: '2026-05-04T09:15',
    });
  });

  it('returns null when required params are missing', () => {
    expect(parseTripUrlParams('')).toBeNull();
    expect(parseTripUrlParams('?from=Bojongsoang')).toBeNull();
    expect(parseTripUrlParams('?to=BIP')).toBeNull();
  });

  it('round-trips an explicitly selected stop instead of broadening it to a landmark', () => {
    const params = {
      from: 'Transmart Buah Batu',
      to: 'Alun-Alun Bandung',
      fromStops: ['transmart-buah-batu-3-to-baleendah'],
    };
    expect(parseTripUrlParams(new URL(buildTripShareUrl('https://ridhozahrann.github.io/NaekMJT/', params)).search))
      .toEqual(params);
  });

  it('drops malformed coordinates and timestamps', () => {
    const parsed = parseTripUrlParams(
      '?from=Bojongsoang&to=BIP&fromCoord=abc,107.6&toCoord=999,107.6&at=not-a-date',
    );
    expect(parsed).toEqual({
      from: 'Bojongsoang',
      to: 'BIP',
    });
  });
});
