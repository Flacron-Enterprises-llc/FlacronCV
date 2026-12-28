'use client';

import { useTranslations } from 'next-intl';

/**
 * Parent-company social accounts (these are Flacron Enterprises' channels, not
 * FlacronCV-specific ones).
 *
 * Platform names are DATA, not copy: they are interpolated into
 * `footer.social_aria` so the sentence around them still translates while the
 * brand itself stays as written. Keeping them out of the locale files also
 * keeps six untranslatable proper nouns out of the parity and untranslated-value
 * gates.
 *
 * The full official Flacron Enterprises set, in the company-wide order. Every
 * public footer renders this one component (landing/public footer and the
 * sign-in/register panel), so a route can never show a partial set.
 *
 * TODO(design): these render as text links. Official brand marks need exact SVG
 * path data, and `lucide-react` 0.309 ships none of Pinterest, TikTok, Bluesky
 * or the current X mark — so an icon set means either a new dependency or paths
 * from the brand owner. An approximated logo is worse than a word, so this ships
 * as words until we have the real marks; swap the label for an icon then.
 */
export const SOCIAL_ACCOUNTS = [
  { platform: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61579538447653' },
  { platform: 'Instagram', href: 'https://www.instagram.com/flacronenterprisesllc/' },
  { platform: 'LinkedIn', href: 'https://www.linkedin.com/company/109062090' },
  { platform: 'Pinterest', href: 'https://www.pinterest.com/rodrigue0435' },
  { platform: 'TikTok', href: 'https://www.tiktok.com/@flacronenterprises' },
  { platform: 'YouTube', href: 'https://www.youtube.com/@FlacronEnterprises' },
  { platform: 'X', href: 'https://x.com/flacron14958' },
  { platform: 'Twitch', href: 'https://www.twitch.tv/flacronenterprises' },
  { platform: 'Reddit', href: 'https://www.reddit.com/user/flacronenterprises/' },
  { platform: 'Bluesky', href: 'https://bsky.app/profile/flacronenterprises.com' },
] as const;

const TONE_CLASS = {
  // Permanently dark surfaces: the landing footer and the auth brand panel.
  dark: 'text-stone-300 ring-white/20 hover:text-brand-400 hover:ring-brand-400/50 dark:text-stone-300 dark:ring-stone-700 dark:hover:text-brand-400 dark:hover:ring-brand-700',
  // Light page background (the auth pages below lg).
  light: 'text-stone-600 ring-stone-300 hover:text-brand-700 hover:ring-brand-500/60 dark:text-stone-300 dark:ring-stone-700 dark:hover:text-brand-400 dark:hover:ring-brand-700',
} as const;

export default function SocialLinks({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const t = useTranslations();

  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-2">
      {SOCIAL_ACCOUNTS.map(({ platform, href }) => (
        <li key={platform}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('footer.social_aria', { platform })}
            className={`rounded-md px-2 py-1 text-xs font-medium ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${TONE_CLASS[tone]}`}
          >
            {platform}
          </a>
        </li>
      ))}
    </ul>
  );
}
