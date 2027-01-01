import { getTranslations } from 'next-intl/server';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/seo/JsonLd';
import { pageBreadcrumbs } from '@/lib/json-ld';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { IBM_ORCHESTRATE_DOC } from '@/content/ibm-orchestrate';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    locale: 'en',
    path: IBM_ORCHESTRATE_DOC.path,
    title: IBM_ORCHESTRATE_DOC.title,
    description: IBM_ORCHESTRATE_DOC.description,
    englishDocument: true,
  });
}

export default async function IbmOrchestrateDocsPage() {
  const tNav = await getTranslations();
  return (
    <>
      <JsonLd data={pageBreadcrumbs('en', tNav('nav.home'), IBM_ORCHESTRATE_DOC.title, IBM_ORCHESTRATE_DOC.path)} />
      <LegalDocumentView doc={IBM_ORCHESTRATE_DOC} />
    </>
  );
}
