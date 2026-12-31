import { getTranslations } from 'next-intl/server';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { pageBreadcrumbs } from '@/lib/json-ld';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { EULA } from '@/legal/eula';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    locale: 'en',
    path: EULA.path,
    title: EULA.title,
    description: EULA.description,
    englishDocument: true,
  });
}

export default async function EulaPage() {
  const tNav = await getTranslations();
  return (
    <>
      <JsonLd data={pageBreadcrumbs('en', tNav('nav.home'), EULA.title, EULA.path)} />
      <LegalDocumentView doc={EULA} />
    </>
  );
}
