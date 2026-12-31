import localFont from 'next/font/local';

/**
 * Self-hosted webfonts (latin subset, woff2), replacing next/font/google.
 *
 * WHY: next/font/google downloads the fonts from Google during `next build`.
 * That download failed intermittently on CI runners ("An error occurred in
 * `next/font`" … loader.js reading '1'), breaking the CI image build and
 * putting Amplify builds at risk. Committed files make the build hermetic.
 *
 * The files are exactly what Google Fonts serves next/font for the same
 * requests (latin, Chrome UA, fetched 2027-01-01). Every family is under the
 * SIL Open Font License 1.1 (see ./licenses), which allows redistribution and
 * web embedding. Families whose Google release is now a variable font
 * (Merriweather, Roboto and the others) come as one variable file; the weight
 * range covers the weights the old next/font/google calls asked for.
 *
 * Same CSS variable names as before, so nothing else changes. Fallback
 * metrics (adjustFontFallback) keep layout shift as low as next/font/google.
 */

export const inter = localFont({
  src: [{ path: './inter-latin-wght.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-inter',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
  adjustFontFallback: 'Arial',
});

export const merriweather = localFont({
  // Was weights 300, 400, 700.
  src: [{ path: './merriweather-latin-wght.woff2', weight: '300 700', style: 'normal' }],
  variable: '--font-merriweather',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
  adjustFontFallback: 'Times New Roman',
});

export const playfair = localFont({
  src: [{ path: './playfairdisplay-latin-wght.woff2', weight: '400 900', style: 'normal' }],
  variable: '--font-playfair',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
  adjustFontFallback: 'Times New Roman',
});

export const roboto = localFont({
  // Was weights 300, 400, 500, 700.
  src: [{ path: './roboto-latin-wght.woff2', weight: '300 700', style: 'normal' }],
  variable: '--font-roboto',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
  adjustFontFallback: 'Arial',
});

export const lora = localFont({
  src: [{ path: './lora-latin-wght.woff2', weight: '400 700', style: 'normal' }],
  variable: '--font-lora',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
  adjustFontFallback: 'Times New Roman',
});

export const openSans = localFont({
  src: [{ path: './opensans-latin-wght.woff2', weight: '300 800', style: 'normal' }],
  variable: '--font-opensans',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
  adjustFontFallback: 'Arial',
});

export const montserrat = localFont({
  src: [{ path: './montserrat-latin-wght.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-montserrat',
  display: 'swap',
  fallback: ['system-ui', 'arial'],
  adjustFontFallback: 'Arial',
});
