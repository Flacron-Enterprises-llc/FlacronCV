import { getTranslations } from 'next-intl/server';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { pageBreadcrumbs } from '@/lib/json-ld';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { STATUS_DESCRIPTION, STATUS_PATH, STATUS_TITLE, runStatusChecks, statusDocument } from '@/content/status';

// Checked on every request: a cached "operational" would be a false statement.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    locale: 'en',
    path: STATUS_PATH,
    title: STATUS_TITLE,
    description: STATUS_DESCRIPTION,
    englishDocument: true,
  });
}

export default async function StatusPage() {
  const tNav = await getTranslations();
  const doc = statusDocument(await runStatusChecks(), new Date());
  return (
    <>
      <JsonLd data={pageBreadcrumbs('en', tNav('nav.home'), doc.title, STATUS_PATH)} />
      <LegalDocumentView doc={doc} />
    </>
  );
}
