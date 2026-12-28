import { describe, it, expect } from 'vitest';
import { SOCIAL_ACCOUNTS } from './SocialLinks';

// The official Flacron Enterprises set (owner brief 2026-12-24): all ten, exact URLs.
const OFFICIAL = [
  'https://www.facebook.com/profile.php?id=61579538447653',
  'https://www.instagram.com/flacronenterprisesllc/',
  'https://www.linkedin.com/company/109062090',
  'https://www.pinterest.com/rodrigue0435',
  'https://www.tiktok.com/@flacronenterprises',
  'https://www.youtube.com/@FlacronEnterprises',
  'https://x.com/flacron14958',
  'https://www.twitch.tv/flacronenterprises',
  'https://www.reddit.com/user/flacronenterprises/',
  'https://bsky.app/profile/flacronenterprises.com',
];

describe('SOCIAL_ACCOUNTS', () => {
  it('is exactly the ten official Flacron Enterprises links', () => {
    expect(SOCIAL_ACCOUNTS.map((a) => a.href)).toEqual(OFFICIAL);
  });

  it('labels Bluesky by name', () => {
    expect(SOCIAL_ACCOUNTS.find((a) => a.href.includes('bsky.app'))?.platform).toBe('Bluesky');
  });
});
