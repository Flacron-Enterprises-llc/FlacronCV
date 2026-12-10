import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderPricing } from '@/components/pricing/test-utils';
import SettingsPage from './page';

const patch = vi.fn();
const replace = vi.fn();
const refreshUser = vi.fn();
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {},
  api: {
    get: vi.fn(() => Promise.resolve({})),
    post: vi.fn(() => Promise.resolve({})),
    put: vi.fn(() => Promise.resolve({})),
    patch: (...a: unknown[]) => patch(...a),
    delete: vi.fn(() => Promise.resolve({})),
  },
}));
vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/settings',
}));
vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    // The account still says English, but the page is shown in French.
    user: {
      uid: 'u1',
      email: 'dee@example.test',
      displayName: 'Dee Example',
      preferences: { language: 'en', theme: 'system', emailNotifications: true, marketingEmails: false },
      profile: {},
    },
    resetOwnPassword: vi.fn(),
    refreshUser,
    logout: vi.fn(),
  }),
}));
vi.mock('@/providers/ThemeProvider', () => ({ useTheme: () => ({ setTheme: vi.fn(), theme: 'system' }) }));
vi.mock('@/components/onboarding/AppTourProvider', () => ({ useAppTourReplay: () => vi.fn() }));
vi.mock('@/components/career/CareerServices', () => ({ isCareerEnabled: () => false, useCareerApi: () => ({}) }));
vi.mock('@/lib/consent', () => ({ isAllowed: () => false }));
vi.mock('@/lib/firebase', () => ({ storage: null, auth: null, isConfigured: false }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

async function languageSelect() {
  return (await screen.findAllByRole('combobox')).find((s) =>
    Array.from((s as HTMLSelectElement).options).some((o) => o.value === 'ur'),
  ) as HTMLSelectElement;
}

describe('Settings → Preferences → Language', () => {
  beforeEach(() => {
    patch.mockReset();
    patch.mockResolvedValue({});
    replace.mockReset();
    refreshUser.mockReset();
  });

  it('shows the language the page is in, not a stale account value', async () => {
    renderPricing(<SettingsPage />, undefined, 'fr');
    expect((await languageSelect()).value).toBe('fr');
  });

  it('switches and saves as soon as a language is picked (no Save click needed)', async () => {
    renderPricing(<SettingsPage />, undefined, 'fr');
    fireEvent.change(await languageSelect(), { target: { value: 'de' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settings', { locale: 'de' }));
    expect(patch).toHaveBeenCalledWith('/users/me/preferences', { language: 'de' });
    expect(refreshUser).toHaveBeenCalled();
  });

  it('does not switch when saving the account fails', async () => {
    patch.mockRejectedValue(new Error('offline'));
    renderPricing(<SettingsPage />, undefined, 'fr');
    const select = await languageSelect();
    fireEvent.change(select, { target: { value: 'de' } });
    await waitFor(() => expect(patch).toHaveBeenCalled());
    await waitFor(() => expect(select.value).toBe('fr'));
    expect(replace).not.toHaveBeenCalled();
  });
});
