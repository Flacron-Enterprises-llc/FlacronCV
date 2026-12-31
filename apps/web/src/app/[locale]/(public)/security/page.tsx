import { getTranslations } from 'next-intl/server';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { pageBreadcrumbs } from '@/lib/json-ld';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { SECURITY } from '@/legal/security';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    locale: 'en',
    path: SECURITY.path,
    title: SECURITY.title,
    description: SECURITY.description,
    englishDocument: true,
  });
}

export default async function SecurityPage() {
  const tNav = await getTranslations();
  return (
    <>
      <JsonLd data={pageBreadcrumbs('en', tNav('nav.home'), SECURITY.title, SECURITY.path)} />
      <LegalDocumentView doc={SECURITY} />
    </>
  );
}
