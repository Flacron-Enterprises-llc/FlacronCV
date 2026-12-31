import { SITE_DOCS_LAST_UPDATED, type SiteDocument, p, ul, section } from './types';

/**
 * End User License Agreement. Marketplaces (IBM Partner Center, AWS, Microsoft)
 * link to an EULA that must not carry billing, payment or tax terms, so this
 * document licenses the software only. Prices, renewals, cancellation and
 * refunds stay in the Terms of Service and the Refund Policy, which it links to.
 * Needs counsel review before it is relied on (see the PR that added it).
 */
export const EULA: SiteDocument = {
  path: '/eula',
  title: 'FlacronCV End User License Agreement',
  description:
    'The FlacronCV End User License Agreement: your licence to use the software, its restrictions, ownership of your content, AI and ATS disclaimers, and liability.',
  lastUpdated: SITE_DOCS_LAST_UPDATED,
  controlling: true,
  preamble: [
    p(
      'This End User License Agreement ("EULA") is an agreement between you (an individual, or the organization you represent) and Flacron Enterprises, 410 E 95th St, Brooklyn, NY 11212, United States ("we", "us"), which operates FlacronCV.',
    ),
    p(
      'It governs your licence to use the FlacronCV software: the web application at flacroncv.com, the FlacronCV mobile apps, the browser extension, the FlacronCV APIs and any FlacronCV agent or integration made available through a third-party marketplace or platform (together, the "Software").',
    ),
    p(
      'This EULA covers the licence only. Plans, prices, renewals, cancellation and refunds are set out in the Terms of Service (https://www.flacroncv.com/en/terms-of-service) and the Refund Policy (https://www.flacroncv.com/en/refund-policy), or in the marketplace order through which you obtained the Software. How we handle personal data is set out in the Privacy Policy (https://www.flacroncv.com/en/privacy-policy).',
    ),
    p('By installing, accessing or using the Software, you agree to this EULA. If you do not agree, do not use the Software.'),
  ],
  sections: [
    section('1', '1. Licence Grant', [
      p(
        'Subject to this EULA, we grant you a limited, non-exclusive, non-transferable, non-sublicensable, revocable licence to access and use the Software during your subscription or free-plan term, for your own internal purposes (or, on the Business plan, to support the candidates your organization serves), within the features and limits of the plan you are on.',
      ),
      p(
        'If you use the Software on behalf of an organization, you confirm that you are authorized to accept this EULA for it, and the licence extends to the staff members it authorizes within its plan limits.',
      ),
    ]),
    section('2', '2. Restrictions', [
      p('You must not, and must not allow anyone else to:'),
      ul([
        'Copy, modify or create derivative works of the Software, except as the Software itself allows (for example, editing your own documents)',
        'Reverse engineer, decompile or disassemble the Software, except where applicable law expressly permits it despite this restriction',
        'Resell, rent, lease, sublicense or provide the Software to third parties as a service bureau, unless we agree in writing',
        'Circumvent plan limits, usage metering, authentication or security controls',
        'Access the Software by automated means (scraping, bulk account creation) other than through the APIs we publish, and then only within their documented limits',
        'Use the Software to build a competing product, or to train AI models on the Software or its templates',
        'Upload malware, or content you have no right to use, or use the Software in breach of law or of the Terms of Service',
      ]),
    ]),
    section('3', '3. Your Content', [
      p(
        'You keep all rights in the content you submit (CV details, cover letters, job adverts you paste, files you upload) and in the documents you create with the Software.',
      ),
      p(
        'You give us a limited licence to host, process, transmit and display that content only as needed to provide the Software to you, to keep it secure and to comply with law. We do not sell your content.',
      ),
      p('You are responsible for making sure the content you submit is accurate and that you have the right to use it.'),
    ]),
    section('4', '4. AI Suggestions and Match Scores', [
      p(
        'The Software uses AI to suggest wording, summaries and cover letters. Suggestions can be incomplete or wrong. You review, edit and own what you send to an employer.',
      ),
      p(
        'A match score (ATS-style check) shows how well a CV matches the text of a job advert. It is not a prediction of interviews, hiring decisions or how any employer\u2019s system will rank you. See the AI, ATS & Employment Disclaimer (https://www.flacroncv.com/en/disclaimer).',
      ),
      p('FlacronCV does not guarantee any employment outcome.'),
    ]),
    section('5', '5. Ownership of the Software', [
      p(
        'The Software, including its code, designs, templates, interfaces, logos and the Flacron Engine, is owned by or licensed to Flacron Enterprises and is protected by intellectual-property law. This EULA grants a licence, not a sale. All rights not expressly granted are reserved.',
      ),
      p(
        'If you send us feedback or suggestions, we may use them without obligation to you.',
      ),
    ]),
    section('6', '6. Third-Party Components and Platforms', [
      p(
        'The Software relies on third-party services (for example hosting, authentication, AI processing and email). If you obtain or use the Software through a third-party marketplace or agent platform, that platform\u2019s own terms also apply to your use of the platform. The platform provider is not a party to this EULA and is not responsible for the Software.',
      ),
    ]),
    section('7', '7. Updates and Availability', [
      p(
        'We may update, change or remove features of the Software. Updates are covered by this EULA. We do not guarantee that the Software will be uninterrupted or error-free. Current service status is shown at https://www.flacroncv.com/en/status.',
      ),
    ]),
    section('8', '8. Term and Termination', [
      p(
        'This EULA applies for as long as you use the Software. You may stop using the Software and delete your account at any time (https://www.flacroncv.com/en/delete-account).',
      ),
      p(
        'We may suspend or end your licence if you materially breach this EULA or the Terms of Service, or where needed for security or legal reasons. When the licence ends you must stop using the Software. You can download a copy of your documents before your account is deleted, as described on the account deletion page.',
      ),
      p('Sections 3 to 5 and 9 to 12 survive termination.'),
    ]),
    section('9', '9. Disclaimer of Warranties', [
      p(
        'To the fullest extent permitted by law, the Software is provided "AS IS" and "AS AVAILABLE", without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement.',
      ),
    ]),
    section('10', '10. Limitation of Liability', [
      p(
        'To the fullest extent permitted by law, Flacron Enterprises and its affiliates, officers, employees and suppliers will not be liable for indirect, incidental, special, consequential, exemplary or punitive damages, or for lost opportunities, lost profits or lost data, arising from the Software or this EULA.',
      ),
      p('Nothing in this EULA excludes or limits liability that cannot lawfully be excluded or limited.'),
    ]),
    section('11', '11. Export and Lawful Use', [
      p(
        'You must comply with the export-control and sanctions laws that apply to your use of the Software, and must not use it in or for a country, person or purpose prohibited by those laws.',
      ),
    ]),
    section('12', '12. Governing Law and General', [
      p(
        'This EULA is governed by the laws of the State of New York, United States, without regard to conflict-of-law principles, except where mandatory consumer-protection law provides otherwise.',
      ),
      p(
        'If a provision is unenforceable, the rest of this EULA stays in effect. You may not assign this EULA without our consent. If this EULA conflicts with the Terms of Service on the licence to use the Software, this EULA controls on that point; the Terms of Service control everything else. A separate written agreement signed by both parties controls over both.',
      ),
      p('We may update this EULA. The revised version shows a new Last Updated date, and material changes are communicated by email or in the Software.'),
    ]),
    section('13', '13. Contact', [
      p('FlacronCV, operated by Flacron Enterprises'),
      p('410 E 95th St, Brooklyn, NY 11212, United States'),
      p('Email: contact@flacroncv.com'),
      p('Phone: 929-990-1182'),
    ]),
  ],
};
