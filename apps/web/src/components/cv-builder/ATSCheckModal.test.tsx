import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderPricing } from '../pricing/test-utils';
import ATSCheckModal from './ATSCheckModal';
import { useCVStore } from '@/store/cv-store';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  ApiError: class extends Error {},
  api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));
vi.mock('@/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: { plan: 'professional', usage: { analysesUsed: 0, analysesLimit: 10, aiCreditsUsed: 0, aiCreditsLimit: 10 } },
    refreshUser: vi.fn(),
  }),
}));
vi.mock('@/components/shared/UpgradeModal', () => ({ default: () => null }));
vi.mock('@/lib/analytics', () => ({ track: vi.fn() }));
vi.mock('@/lib/fcge', () => ({ fcgeTrack: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

function cv(id: string, title: string, summary: string) {
  return {
    id,
    title,
    updatedAt: '2026-12-01T10:00:00.000Z',
    sectionOrder: [],
    personalInfo: { firstName: 'Dee', lastName: 'Example', summary },
  };
}

const RESULT = JSON.stringify({ score: 80, matchedKeywords: ['SQL'], missingKeywords: [], suggestions: [], overallFeedback: 'Good' });

describe('ATS Score Check: choosing the CV', () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    post.mockResolvedValue({ content: RESULT, provider: 'x' });
    get.mockImplementation((url: string) => {
      if (url.startsWith('/cvs?')) return Promise.resolve({ items: [cv('open', 'Open CV', 'open'), cv('other', 'Analyst CV', 'other')] });
      if (url === '/cvs/other') return Promise.resolve(cv('other', 'Analyst CV', 'Summary of the other CV'));
      if (url === '/cvs/other/sections') return Promise.resolve([]);
      return Promise.reject(new Error('unexpected ' + url));
    });
    useCVStore.setState({ cv: cv('open', 'Open CV', 'Summary of the open CV') as never, sections: [] });
  });

  it('lists the open CV first and the user’s other CVs, without repeating the open one', async () => {
    const { missing } = renderPricing(<ATSCheckModal open onClose={() => {}} />);
    const select = screen.getByLabelText('CV to check') as HTMLSelectElement;
    await screen.findByRole('option', { name: /Analyst CV · updated/ }, { timeout: 8000 });
    const names = Array.from(select.options).map((o) => o.textContent);
    expect(names[0]).toBe('Open CV (open now)');
    expect(names.filter((n) => n?.startsWith('Open CV'))).toHaveLength(1);
    expect(missing).toEqual([]);
  });

  it('scores the open CV by default', async () => {
    renderPricing(<ATSCheckModal open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Data analyst, SQL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Analyze CV' }));
    await waitFor(() => expect(post).toHaveBeenCalled(), { timeout: 8000 });
    expect(post.mock.calls[0][1].cvContent).toContain('Summary of the open CV');
  });

  it('scores another saved CV when the user picks it', async () => {
    renderPricing(<ATSCheckModal open onClose={() => {}} />);
    await screen.findByRole('option', { name: /Analyst CV · updated/ }, { timeout: 8000 });
    fireEvent.change(screen.getByLabelText('CV to check'), { target: { value: 'other' } });
    fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Data analyst, SQL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Analyze CV' }));
    await waitFor(() => expect(post).toHaveBeenCalled(), { timeout: 8000 });
    expect(get).toHaveBeenCalledWith('/cvs/other');
    expect(post.mock.calls[0][1].cvContent).toContain('Summary of the other CV');
    expect(post.mock.calls[0][1].cvContent).not.toContain('Summary of the open CV');
  });
});
