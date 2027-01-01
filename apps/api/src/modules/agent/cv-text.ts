import type { CV, CVSection } from '@flacroncv/shared-types';

const MAX_CHARS = 12000;
/** Item fields that are ids, flags or styling, not CV content. */
const SKIP_KEYS = new Set(['id', 'isCurrent', 'order', 'level', 'rating', 'icon', 'color', 'photoURL', 'createdAt', 'updatedAt']);

function value(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(value).filter(Boolean).join(', ');
  return '';
}

/**
 * Plain-text rendering of a CV (personal headline/summary, then each visible section in order)
 * for the ATS check. Contact details are left out on purpose: they are not needed to match a
 * job advert, so they are never sent to the model from an agent call.
 */
export function cvToPlainText(cv: Pick<CV, 'personalInfo' | 'sectionOrder'>, sections: CVSection[]): string {
  const lines: string[] = [];
  const info = cv.personalInfo;
  if (info?.headline) lines.push(`Headline: ${value(info.headline)}`);
  if (info?.summary) lines.push(`Summary: ${value(info.summary)}`);

  const order = cv.sectionOrder ?? [];
  const sorted = [...sections]
    .filter((s) => s.isVisible !== false)
    .sort((a, b) => {
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 1e6 : ia) - (ib === -1 ? 1e6 : ib);
      return (a.order ?? 0) - (b.order ?? 0);
    });

  for (const s of sorted) {
    const items = (s.items ?? [])
      .map((item) =>
        Object.entries(item as unknown as Record<string, unknown>)
          .filter(([k]) => !SKIP_KEYS.has(k))
          .map(([, v]) => value(v))
          .filter(Boolean)
          .join(' | '),
      )
      .filter(Boolean);
    if (!items.length) continue;
    lines.push('', `${value(s.title) || s.type}:`, ...items.map((i) => `- ${i}`));
  }
  return lines.join('\n').slice(0, MAX_CHARS).trim();
}
