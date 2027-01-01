import { primaryFrontendUrl } from '../../config/configuration';

/**
 * Public URLs the broker, bindings and the agent OpenAPI document point to.
 * `PUBLIC_API_URL` (origin only, no /api/v1) defaults to the production API host;
 * the web base is the first FRONTEND_URL origin (https://www.flacroncv.com in production).
 */
export function agentLinks(env: NodeJS.ProcessEnv = process.env) {
  const apiOrigin = (env.PUBLIC_API_URL?.trim() || 'https://api.flacroncv.com').replace(/\/+$/, '');
  const web = primaryFrontendUrl(env.FRONTEND_URL) || 'https://www.flacroncv.com';
  return {
    apiOrigin,
    apiBaseUrl: `${apiOrigin}/api/v1`,
    openapiUrl: `${apiOrigin}/api/v1/agent/openapi.json`,
    docsUrl: `${web}/en/docs/ibm-watsonx-orchestrate`,
    apiKeyPage: `${web}/en/settings/api-keys?source=ibm-cloud`,
    supportUrl: `${web}/en/contact-us`,
  };
}
