import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getImageUrl } from '../../services/imageUrl';
import { demoGames, demoProfiles } from '../../services/demo/demoData';

describe('getImageUrl', () => {
  it('keeps absolute urls as-is (demo mode)', () => {
    expect(getImageUrl('https://picsum.photos/seed/x/460/215')).toBe(
      'https://picsum.photos/seed/x/460/215'
    );
    expect(getImageUrl('//cdn.example.com/a.png')).toBe('//cdn.example.com/a.png');
    expect(getImageUrl('data:image/svg+xml;base64,AAA')).toBe(
      'data:image/svg+xml;base64,AAA'
    );
  });

  it('prefixes relative paths with the icons endpoint', () => {
    expect(getImageUrl('steam/730/header.jpg')).toBe('/api/icons/steam/730/header.jpg');
  });

  it('returns undefined for missing paths', () => {
    expect(getImageUrl(undefined)).toBeUndefined();
    expect(getImageUrl(null)).toBeUndefined();
    expect(getImageUrl('')).toBeUndefined();
  });
});
