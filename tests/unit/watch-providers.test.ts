import { describe, expect, it } from 'vitest';
import {
  buildProviderWatchUrl,
  normalizeProviderGroup,
  normalizeProviderName,
} from '@/lib/watch-providers';

describe('watch-providers normalization and Universal Links', () => {
  it('normalizes ad-supported and regional provider variants', () => {
    expect(normalizeProviderName('Netflix Standard with Ads')).toBe('Netflix');
    expect(normalizeProviderName('Amazon Prime Video with Ads')).toBe('Amazon Prime Video');
    expect(normalizeProviderName('HBO Max')).toBe('Max');
    expect(normalizeProviderName('MUBI Amazon Channel')).toBe('MUBI');
    expect(normalizeProviderName('Disney Plus')).toBe('Disney+');
  });

  it('builds Universal Links for Brazilian streaming providers with encoded movie title', () => {
    expect(buildProviderWatchUrl('Netflix', 'Parasita', null)).toBe(
      'https://www.netflix.com/search?q=Parasita',
    );
    expect(buildProviderWatchUrl('Amazon Prime Video', 'Mandy', null)).toBe(
      'https://www.primevideo.com/search/ref=atv_nb_sr?phrase=Mandy',
    );
    expect(buildProviderWatchUrl('MUBI', 'Beau Travail', null)).toBe(
      'https://mubi.com/pt/search/films?query=Beau%20Travail',
    );
    expect(buildProviderWatchUrl('Unknown Service', 'Titane', 'https://www.themoviedb.org/movie/630240/watch?locale=BR')).toBe(
      'https://www.themoviedb.org/movie/630240/watch?locale=BR',
    );
  });

  it('deduplicates ad-tier variants within the same category', () => {
    const items = normalizeProviderGroup(
      [
        { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.jpg' },
        { provider_id: 1796, provider_name: 'Netflix Standard with Ads', logo_path: '/nf-ads.jpg' },
        { provider_id: 119, provider_name: 'Amazon Prime Video', logo_path: '/apv.jpg' },
        { provider_id: 2100, provider_name: 'Amazon Prime Video with Ads', logo_path: '/apv-ads.jpg' },
      ],
      'flatrate',
      'Parasita',
      'https://www.themoviedb.org/movie/496243/watch?locale=BR',
    );

    expect(items).toHaveLength(2);
    expect(items.map((i) => i.name)).toEqual(['Netflix', 'Amazon Prime Video']);
    expect(items[0]!.logoUrl).toBe('https://image.tmdb.org/t/p/w92/nf.jpg');
    expect(items[0]!.watchUrl).toBe('https://www.netflix.com/search?q=Parasita');
  });
});
