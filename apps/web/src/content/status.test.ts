import { describe, it, expect } from 'vitest';
import { STATUS_CHECKS, runStatusChecks, statusDocument } from './status';
import { EULA } from '@/legal/eula';
import { SECURITY } from '@/legal/security';
import { HELP } from './help';

function text(doc: { preamble: { text?: string; items?: string[] }[]; sections: { blocks: { text?: string; items?: string[] }[] }[] }) {
  return [...doc.preamble, ...doc.sections.flatMap((s) => s.blocks)]
    .flatMap((b) => (b.text ? [b.text] : b.items ?? []))
    .join('\n');
}

describe('status page', () => {
  it('reports each health endpoint as it answered', async () => {
    const fake = (async (url: string) =>
      ({ ok: url.endsWith('/health') && !url.includes('career'), status: 503 }) as Response) as unknown as typeof fetch;
    const results = await runStatusChecks(fake);
    expect(results.map((r) => r.ok)).toEqual([true, false]);
    const body = text(statusDocument(results, new Date('2026-12-31T12:00:00Z')));
    expect(body).toContain('Some services did not respond normally (checked 2026-12-31 12:00 UTC)');
    expect(body).toContain('HTTP 503');
  });

  it('treats a network failure as not reachable, never as operational', async () => {
    const failing = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const results = await runStatusChecks(failing);
    expect(results).toHaveLength(STATUS_CHECKS.length);
    expect(results.every((r) => !r.ok)).toBe(true);
  });
});

describe('marketplace documents stay truthful', () => {
  it('publishes no uptime figure, rating or certification claim', () => {
    for (const doc of [EULA, SECURITY, HELP]) {
      const body = text(doc);
      expect(body).not.toMatch(/\d+(\.\d+)?\s*%/);
      expect(body).not.toMatch(/SOC 2 (Type|certified|compliant)|ISO 27001 certified/i);
    }
  });

  it('keeps billing, payment and tax terms out of the EULA body', () => {
    const body = text(EULA);
    expect(body).not.toMatch(/\$\d|chargeback|sales tax|\bVAT\b|billing period|payment method/i);
  });

  it('meta descriptions fit search snippets', () => {
    for (const doc of [EULA, SECURITY, HELP]) {
      expect(doc.description.length).toBeLessThanOrEqual(160);
      expect(doc.description.length).toBeGreaterThanOrEqual(120);
    }
  });
});
