import { getTranslations } from 'next-intl/server';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { pageBreadcrumbs } from '@/lib/json-ld';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { HELP } from '@/content/help';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    locale: 'en',
    path: HELP.path,
    title: HELP.title,
    description: HELP.description,
    englishDocument: true,
  });
}

export default async function HelpPage() {
  const tNav = await getTranslations();
  return (
    <>
      <JsonLd data={pageBreadcrumbs('en', tNav('nav.home'), HELP.title, HELP.path)} />
      <LegalDocumentView doc={HELP} />
    </>
  );
}
