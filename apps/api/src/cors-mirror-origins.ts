/**
 * Origins of the FlacronCV web mirrors (docs/MULTICLOUD.md): the same Next.js
 * build served from Azure Container Apps and IBM Code Engine, calling this API.
 * They are allowed in every environment, alongside FRONTEND_URL and
 * ADDITIONAL_ORIGINS from the task definition, so adding a mirror is a reviewed
 * code change instead of a hand-edited ECS task definition (DEPLOYMENT_AND_OPS.md §8).
 * Exact origins only — never a wildcard on the shared cloud domains.
 */
export const WEB_MIRROR_ORIGINS = [
  'https://ca-flacroncv-web-prod.happyplant-09cdc9a6.eastus.azurecontainerapps.io',
  'https://flacroncv-web.2iwyv0ioj8n4.us-east.codeengine.appdomain.cloud',
] as const;
