import configuration, { frontendOrigins, primaryFrontendUrl } from './configuration';

describe('FRONTEND_URL with several origins', () => {
  // Production sets both hostnames so CORS accepts them; links must use one.
  const prod = 'https://www.flacroncv.com,https://flacroncv.com';

  it('builds links from the first origin only', () => {
    expect(primaryFrontendUrl(prod)).toBe('https://www.flacroncv.com');
    expect(primaryFrontendUrl(' https://app.example.test/ ')).toBe('https://app.example.test');
    expect(primaryFrontendUrl(undefined)).toBeUndefined();
    expect(primaryFrontendUrl(' , ')).toBeUndefined();
  });

  it('allows every listed origin for CORS', () => {
    expect(frontendOrigins(`${prod}/`)).toEqual(['https://www.flacroncv.com', 'https://flacroncv.com']);
    expect(frontendOrigins('')).toEqual([]);
  });

  it('config.frontendUrl is a single usable base URL', () => {
    const saved = process.env.FRONTEND_URL;
    try {
      process.env.FRONTEND_URL = prod;
      const url = configuration().frontendUrl;
      expect(url).toBe('https://www.flacroncv.com');
      expect(`${url}/dashboard`).toBe('https://www.flacroncv.com/dashboard');
      delete process.env.FRONTEND_URL;
      expect(configuration().frontendUrl).toBe('http://localhost:3000');
    } finally {
      if (saved === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = saved;
    }
  });
});
