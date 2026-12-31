import { SITE_DOCS_LAST_UPDATED, type LegalBlock, type SiteDocument, p, ul, section } from '@/legal/types';

/**
 * Public status page. It reports a live check made when the page is served,
 * nothing more: no uptime percentage, no history, no SLA (none is offered).
 * The checks call the production health endpoints, so the page states the
 * truth on the primary site and on the mirrors alike.
 */
export const STATUS_PATH = '/status';
export const STATUS_TITLE = 'FlacronCV Service Status';
export const STATUS_DESCRIPTION =
  'Live status of the FlacronCV APIs, checked each time this page loads, plus how to report a problem with the website or the app to our support team.';

export interface StatusCheck {
  id: string;
  name: string;
  url: string;
}

export const STATUS_CHECKS: StatusCheck[] = [
  { id: 'api', name: 'FlacronCV API (accounts, CVs, cover letters, exports)', url: 'https://api.flacroncv.com/health' },
  { id: 'career', name: 'Career tools API (alerts, interview practice, Business workspaces)', url: 'https://api.flacroncv.com/api/career/v1/health' },
];

export type StatusResult = { check: StatusCheck; ok: boolean; detail: string };

export async function runStatusChecks(fetchImpl: typeof fetch = fetch, timeoutMs = 5000): Promise<StatusResult[]> {
  return Promise.all(
    STATUS_CHECKS.map(async (check) => {
      try {
        const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
        const res = await fetchImpl(check.url, { cache: 'no-store', signal });
        return res.ok
          ? { check, ok: true, detail: 'Operational' }
          : { check, ok: false, detail: `Not responding normally (HTTP ${res.status})` };
      } catch {
        return { check, ok: false, detail: 'Could not be reached from this page' };
      }
    }),
  );
}

export function statusDocument(results: StatusResult[], checkedAt: Date): SiteDocument {
  const stamp = `${checkedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const allOk = results.every((r) => r.ok);
  const summary: LegalBlock = p(
    allOk
      ? `All checked services are operational (checked ${stamp}).`
      : `Some services did not respond normally (checked ${stamp}). If this persists, contact support.`,
  );
  return {
    path: STATUS_PATH,
    title: STATUS_TITLE,
    description: STATUS_DESCRIPTION,
    lastUpdated: SITE_DOCS_LAST_UPDATED,
    controlling: false,
    preamble: [summary],
    sections: [
      section('services', 'Services', [ul(results.map((r) => `${r.check.name}: ${r.detail}`))]),
      section('website', 'Website', [
        p(
          'If you can read this page, the website is being served. The primary site is www.flacroncv.com; mirrors of the same website run on Microsoft Azure and IBM Cloud.',
        ),
      ]),
      section('about', 'About these checks', [
        p(
          'Each check calls the service\u2019s health endpoint when this page loads and shows the result. This page does not keep a history and does not publish an uptime figure. No service-level agreement applies unless one has been agreed in writing.',
        ),
      ]),
      section('report', 'Report a problem', [
        p(
          'If something is not working, email contact@flacroncv.com or open a support ticket from Support in the Dashboard. Please include what you were doing, the time and any error message. We reply by email.',
        ),
      ]),
    ],
  };
}
