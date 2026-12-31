import { SITE_DOCS_LAST_UPDATED, type SiteDocument, p, ul, section } from './types';

/**
 * Security overview. Every statement here was checked against the code or the
 * live infrastructure on 2026-12-31 (deploy workflows, buildspecs, response
 * headers, RDS/ECS/Secrets Manager settings, firestore.rules). Do not add a
 * claim (certification, uptime figure, pen test, encryption detail) without
 * the same evidence. Third-party processors are not named one by one here:
 * that list belongs to the Privacy Policy, which is pending the client.
 */
export const SECURITY: SiteDocument = {
  path: '/security',
  title: 'FlacronCV Security',
  description:
    'How FlacronCV protects your account and documents: where it runs, encryption, access control, secrets, payments and how to report a security issue.',
  lastUpdated: SITE_DOCS_LAST_UPDATED,
  controlling: false,
  preamble: [
    p(
      'This page describes the security practices FlacronCV uses today. It is a factual overview, not a contract and not a certification. FlacronCV does not currently claim any third-party security certification (such as SOC 2 or ISO 27001).',
    ),
  ],
  sections: [
    section('hosting', 'Where FlacronCV runs', [
      ul([
        'Website: the primary site, www.flacroncv.com, is served by AWS Amplify through the Amazon CloudFront network.',
        'Website mirrors: copies of the same website front end also run on Microsoft Azure Container Apps (East US) and IBM Cloud Code Engine (us-east). The mirrors serve web pages only and call the same API; they hold no separate copy of your data.',
        'API and background services: Amazon ECS on AWS Fargate in the AWS us-east-1 (N. Virginia) region, behind an AWS Application Load Balancer at api.flacroncv.com.',
        'Accounts, CVs and uploaded files: Google Firebase (Firebase Authentication, Cloud Firestore and Cloud Storage for Firebase).',
        'Career tools data (for example opportunity alerts, coaching and Business workspaces): an Amazon RDS for PostgreSQL database in AWS us-east-1.',
      ]),
    ]),
    section('encryption', 'Encryption', [
      ul([
        'In transit: the website and the API are served over HTTPS only, with HTTP Strict Transport Security (HSTS) enabled.',
        'At rest: the PostgreSQL database uses Amazon RDS storage encryption. Firebase data is encrypted at rest by Google Cloud.',
      ]),
    ]),
    section('access', 'Access control', [
      ul([
        'Sign-in uses Firebase Authentication. FlacronCV does not store your password.',
        'The API verifies your sign-in token on every request and only returns data that belongs to your account.',
        'Database rules let a signed-in user read only their own records; changes are made by the FlacronCV API, not directly from the browser.',
        'In Business workspaces (rolling out), staff roles decide what each person can see: a counselor sees only the candidates assigned to them, and a billing admin sees billing only.',
        'The PostgreSQL database is not publicly accessible from the internet.',
      ]),
    ]),
    section('secrets', 'Secrets and keys', [
      ul([
        'API credentials (payment, email, AI and service-account keys) are stored in AWS Secrets Manager and injected into the containers when they start. They are not stored in source code or in the container images.',
        'Each API deployment checks that no credential appears as a plaintext setting before it builds.',
      ]),
    ]),
    section('payments', 'Payments', [
      p(
        'Payments are handled by Stripe on Stripe\u2019s hosted checkout pages. FlacronCV never receives or stores your full card number. Online checkout for paid plans is not open yet; see the pricing page.',
      ),
    ]),
    section('application', 'Application and build security', [
      ul([
        'Standard security headers are sent, including X-Content-Type-Options, X-Frame-Options and, on the API, a Content-Security-Policy.',
        'Every code change runs automated tests and type checks before it is merged.',
        'The website container image is scanned for critical vulnerabilities (Trivy) before it is deployed to the mirrors.',
        'Automated database backups for the PostgreSQL database are kept for 7 days.',
      ]),
    ]),
    section('ai', 'AI features', [
      p(
        'When you use an AI feature, the text needed for that request (for example a CV section or a job advert you paste) is sent to a third-party AI provider to generate a suggestion. AI suggestions are drafts for you to review. See the Privacy Policy for how personal data is processed.',
      ),
    ]),
    section('your-data', 'Your control over your data', [
      ul([
        'You can delete your account and its data at any time: https://www.flacroncv.com/en/delete-account.',
        'Details of what we collect and why are in the Privacy Policy: https://www.flacroncv.com/en/privacy-policy.',
      ]),
    ]),
    section('report', 'Reporting a security issue', [
      p(
        'If you believe you have found a security vulnerability, email contact@flacroncv.com with the subject "Security" and enough detail for us to reproduce it. Please do not access other people\u2019s data, disrupt the service or make the issue public before we have had a reasonable time to fix it. We will acknowledge your report and keep you informed.',
      ),
      p('Current service status: https://www.flacroncv.com/en/status.'),
    ]),
  ],
};
