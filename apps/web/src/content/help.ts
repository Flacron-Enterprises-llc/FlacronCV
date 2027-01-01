import { SITE_DOCS_LAST_UPDATED, type SiteDocument, ol, p, ul, section } from '@/legal/types';

/**
 * Public help and documentation hub (English document, like the legal pages).
 * Describes only what the product does today; plan-dependent features say so.
 * Keep it in step with the pricing catalog and the FAQ in common.json.
 */
export const HELP: SiteDocument = {
  path: '/help',
  title: 'FlacronCV Help & Documentation',
  description:
    'Get started with FlacronCV: create a CV and cover letter, check a CV against a job advert, track applications, export documents and manage your account.',
  lastUpdated: SITE_DOCS_LAST_UPDATED,
  controlling: false,
  preamble: [
    p(
      'FlacronCV helps you build a CV from your real experience, write matching cover letters, check your CV against job adverts and track your applications. This guide covers the main tasks. If you cannot find an answer, contact support (details at the end of this page).',
    ),
  ],
  sections: [
    section('getting-started', 'Getting started', [
      ol([
        'Create a free account at https://www.flacroncv.com/en/register and confirm your email address.',
        'Open the Dashboard and create a new CV. Start from a template or paste content from an existing CV.',
        'Fill in each section. You can reorder sections with drag-and-drop and change colours, fonts and layout.',
        'Export your CV as a PDF. DOCX export is available on paid plans.',
      ]),
      p('The Free plan needs no payment card. Its monthly allowances are listed on the pricing page: https://www.flacroncv.com/en/pricing.'),
    ]),
    section('cv-builder', 'CV builder and templates', [
      ul([
        'Templates: browse the gallery at https://www.flacroncv.com/en/templates. Some templates need a paid plan, and the gallery shows which.',
        'AI writing suggestions: the AI assistant suggests bullet points and summaries for a target role. Each suggestion uses AI document credits from your plan. Review and edit every suggestion before you use it.',
        'Languages: the interface and your CV content can be in English, Spanish, French, German, Arabic or Urdu.',
      ]),
    ]),
    section('cover-letters', 'Cover letters', [
      p(
        'Open Cover Letters in the Dashboard to write a letter for a specific role. You can generate a draft from your CV and the job advert, then edit it in the editor and export it.',
      ),
    ]),
    section('ats-check', 'Checking a CV against a job advert', [
      p(
        'Paste a job advert into the CV check to see how well your CV matches its text (an ATS-style match score) which keywords match or are missing, and suggestions to improve it. A match score is not a prediction of interviews or hiring outcomes; see the AI, ATS & Employment Disclaimer at https://www.flacroncv.com/en/disclaimer.',
      ),
    ]),
    section('job-tracker', 'Tracking applications', [
      p(
        'Open Jobs in the Dashboard to record each application and move it from wishlist to applied, interviewing and offer. You can add notes, contacts, salary details and interview or follow-up dates.',
      ),
    ]),
    section('career-tools', 'Career tools on paid plans', [
      p(
        'Paid plans add career tools such as opportunity alerts and saved searches, interview practice, skill reports and coaching, within each plan\u2019s monthly allowance. The pricing page marks each feature as available, coming soon or dependent on a connected provider. The Business plan\u2019s shared workspace, in which staff support candidates with roles, invitations and assignment, is rolling out and is not yet generally available.',
      ),
      p('Online checkout for paid plans is not open yet. To discuss a paid or Business plan, contact us.'),
    ]),
    section('api-and-agents', 'API keys and IBM watsonx Orchestrate', [
      p(
        'You can create a personal API key in Settings \u2192 API keys and use it with the FlacronCV Career Documents Agent in IBM watsonx Orchestrate, which lists your CVs, checks a CV against a job advert and saves cover letter drafts in your account. Guide: https://www.flacroncv.com/en/docs/ibm-watsonx-orchestrate.',
      ),
    ]),
    section('account', 'Account, billing and data', [
      ul([
        'Account settings, language and password: Settings in the Dashboard.',
        'Plan and billing: Settings \u2192 Billing.',
        'Delete your account: https://www.flacroncv.com/en/delete-account.',
        'Policies: Terms of Service, End User License Agreement, Privacy Policy, Refund Policy and Cookie Policy are linked in the footer of every page.',
        'Security practices: https://www.flacroncv.com/en/security.',
      ]),
    ]),
    section('support', 'Getting support', [
      ul([
        'Signed-in users can open a support ticket from Support in the Dashboard and follow its replies there.',
        'Email: contact@flacroncv.com',
        'Phone: 929-990-1182',
        'Contact form: https://www.flacroncv.com/en/contact-us',
        'Service status: https://www.flacroncv.com/en/status',
      ]),
    ]),
  ],
};
