import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import en from '../../../public/locales/en/common.json';
import TopBar from './TopBar';

vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { uid: 'u1', email: 'ada@example.test', displayName: 'Ada', role: 'user' }, logout: vi.fn() }),
}));
vi.mock('@/providers/ThemeProvider', () => ({ useTheme: () => ({ setTheme: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/components/shared/LanguageSwitcher', () => ({ default: () => null }));
vi.mock('@/components/ui/UserAvatar', () => ({ default: () => null }));
vi.mock('@/i18n/routing', () => ({
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function renderTopBar(area?: 'dashboard' | 'admin' | 'crm') {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <TopBar onMenuClick={() => {}} area={area} />
    </NextIntlClientProvider>,
  );
}

const logoLink = () => screen.getByAltText('FlacronCV').closest('a');

describe('TopBar logo (QA BUG-10)', () => {
  it('takes a signed-in user from the dashboard to the home page', () => {
    renderTopBar();
    expect(logoLink()?.getAttribute('href')).toBe('/');
  });

  it('keeps staff areas on their own home', () => {
    renderTopBar('admin');
    expect(logoLink()?.getAttribute('href')).toBe('/admin');
  });
});
