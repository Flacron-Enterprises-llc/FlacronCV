import { SITE_DOCS_LAST_UPDATED, type SiteDocument, ol, p, ul, section } from '@/legal/types';

/**
 * Public guide for the FlacronCV Career Documents Agent in IBM watsonx Orchestrate (IBM Cloud catalog,
 * Partner Center programmatic name `flacroncv-agent`). English document, like /help.
 * Describes only what the API does today (apps/api/src/modules/agent). Keep in step with
 * agent-openapi.controller.ts and integrations/ibm-orchestrate/.
 */
export const IBM_ORCHESTRATE_DOC: SiteDocument = {
  path: '/docs/ibm-watsonx-orchestrate',
  title: 'FlacronCV in IBM watsonx Orchestrate',
  description:
    'Use FlacronCV in IBM watsonx Orchestrate: create a personal API key, add the agent tools, check a CV against a job advert and draft cover letters.',
  lastUpdated: SITE_DOCS_LAST_UPDATED,
  controlling: false,
  preamble: [
    p(
      'The FlacronCV Career Documents Agent lets you use FlacronCV from an IBM watsonx Orchestrate agent. It can list your CVs, check one of them against a job advert and draft a cover letter. The tools only read your documents or save a cover letter as a draft in your own FlacronCV account. They never send, submit or publish anything, and they never apply for a job for you.',
    ),
  ],
  sections: [
    section('what-you-need', 'What you need', [
      ul([
        'A FlacronCV account with a verified email address. Create one for free at https://www.flacroncv.com/en/register.',
        'At least one CV in your account.',
        'An IBM watsonx Orchestrate instance.',
        'The tools use your own FlacronCV plan and its monthly allowances, the same as in the app. Plans and allowances are on https://www.flacroncv.com/en/pricing.',
      ]),
    ]),
    section('api-key', '1. Create a personal API key', [
      ol([
        'Sign in to FlacronCV and open Settings \u2192 API keys (https://www.flacroncv.com/en/settings/api-keys).',
        'Enter a name, for example "watsonx Orchestrate", and create the key.',
        'Copy the key. It starts with fcv_ and is shown only once. FlacronCV stores only a one-way hash of it.',
      ]),
      p('Each key belongs to you and can reach only your own CVs and cover letters. You can have up to five active keys.'),
    ]),
    section('connect', '2. Connect it in watsonx Orchestrate', [
      ul([
        'From the IBM Cloud catalog: add the FlacronCV Career Documents Agent, open it in Orchestrate and enter your API key in its FlacronCV connection. Each person uses their own key.',
        'Or import the tools yourself: in Orchestrate choose Import tools from OpenAPI and use https://api.flacroncv.com/api/v1/agent/openapi.json. Set the connection to API key, sent in the x-api-key header.',
      ]),
      p('The API also accepts the same key as Authorization: Bearer fcv_\u2026. The API base URL is https://api.flacroncv.com/api/v1.'),
    ]),
    section('tools', '3. Tools', [
      ul([
        'list_cvs (GET /agent/cvs): lists the CVs in your account with their ids and titles. Read-only. Scope cvs:read.',
        'check_cv_against_job (POST /agent/cvs/{id}/ats-check): compares one CV with a job advert and returns an ATS-style match score, matched and missing keywords and suggestions. It changes nothing and uses one r\u00e9sum\u00e9 analysis from your monthly allowance. Scope ats:check.',
        'draft_cover_letter (POST /agent/cover-letters): writes a cover letter from one of your CVs and a job advert and saves it as a draft in your account. Nothing is sent to anyone. It uses one cover letter and one AI document credit from your plan. Scope cover_letters:draft.',
      ]),
      p('Successful responses use the FlacronCV envelope { "success": true, "data": \u2026 }.'),
    ]),
    section('limits', 'Limits and errors', [
      ul([
        'Rate limit: 60 requests per minute per key. Over the limit the API answers 429.',
        '401: the key is missing, wrong or revoked. 403: the key lacks the scope, or a plan limit is reached. 404: the CV is not in your account.',
        '503: this month\u2019s allowance for the action is used up, or the feature is paused. The response message says which.',
      ]),
    ]),
    section('results', 'What the results mean', [
      p(
        'An ATS-style match score compares the text of your CV with the job advert. It is not a prediction of interviews or hiring outcomes. AI-written drafts can contain mistakes: review and edit every draft before you use it. See the AI, ATS & Employment Disclaimer at https://www.flacroncv.com/en/disclaimer.',
      ),
    ]),
    section('revoke', 'Revoke access', [
      p('Revoke a key in Settings \u2192 API keys. Tools using it stop working at once.'),
    ]),
    section('support', 'Support and terms', [
      ul([
        'Email: contact@flacroncv.com',
        'Contact form: https://www.flacroncv.com/en/contact-us',
        'Service status: https://www.flacroncv.com/en/status',
        'End User License Agreement: https://www.flacroncv.com/en/eula',
        'Terms of Service: https://www.flacroncv.com/en/terms-of-service',
        'Privacy Policy: https://www.flacroncv.com/en/privacy-policy',
      ]),
    ]),
  ],
};
