import { WEB_MIRROR_ORIGINS } from './cors-mirror-origins';

describe('WEB_MIRROR_ORIGINS', () => {
  it('lists exact https origins only (no wildcard, path or trailing slash)', () => {
    expect(WEB_MIRROR_ORIGINS.length).toBeGreaterThan(0);
    for (const origin of WEB_MIRROR_ORIGINS) {
      expect(origin).toMatch(/^https:\/\/[a-z0-9.-]+$/);
      expect(new URL(origin).origin).toBe(origin);
    }
  });
});
