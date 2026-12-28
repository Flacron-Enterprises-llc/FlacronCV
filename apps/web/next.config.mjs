import createNextIntlPlugin from 'next-intl/plugin';
import path from 'path';
import { fileURLToPath } from 'url';
import { legacyRedirects } from './legacy-redirects.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Local verification only: NEXT_DIST_DIR builds beside a running dev server
  // without touching its `.next`. Unset (every hosted build) keeps `.next`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  output: 'standalone',
  // Do not advertise the framework in every response.
  poweredByHeader: false,
  // Trace from the monorepo root so the hoisted node_modules and the
  // @flacroncv/* workspace packages land in .next/standalone. Next 15 reads this
  // at the top level (on Next 14 it lived under `experimental`).
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // The career packages export TypeScript source (former V2 workspace packages).
  transpilePackages: ['jspdf', 'html2canvas', 'docx', 'file-saver', '@flacroncv/career-api-client', '@flacroncv/career-shared'],
  images: {
    domains: ['firebasestorage.googleapis.com', 'lh3.googleusercontent.com'],
  },
  // Old V2 portfolio links (`/p/:slug`) → `/:locale/portfolio/:slug`, keeping `?token=`.
  async redirects() {
    return legacyRedirects;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'unsafe-none',
          },
          // Azure / IBM web mirrors (NEXT_PUBLIC_MIRROR=true at build time) are
          // never indexed; the primary site is the only canonical copy.
          ...(process.env.NEXT_PUBLIC_MIRROR === 'true'
            ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
            : []),
          // Baseline hardening, the same family the API sends (helmet). HTTPS only, for a year.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // No other site may frame the app (clickjacking). Same-origin frames stay
          // allowed: the PDF export renders inside one (html2canvas).
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          // Voice practice records with the microphone; nothing uses camera or location.
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self), browsing-topics=()' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
