# FlacronCV on IBM Cloud Partner Center (Agent listing)

Listing: **FlacronCV Career Documents Agent** · type Agent (native) · programmatic name **`flacroncv-agent`** ·
Free plan only (the buyer uses their own FlacronCV account and plan). Nothing is submitted from this repo; Partner
Center clicks are done by the owner.

## Endpoints (production)
| What | URL |
|---|---|
| OSB broker (register in Partner Center → Brokers) | `https://api.flacroncv.com/api/v1/ibm-broker` |
| Broker health (no auth) | `GET https://api.flacroncv.com/api/v1/ibm-broker` → `{"ok":true,"name":"flacroncv-osb-broker","configured":<bool>}` |
| Agent tools OpenAPI (public) | `https://api.flacroncv.com/api/v1/agent/openapi.json` |
| Agent tools (personal API key) | `GET /api/v1/agent/cvs`, `POST /api/v1/agent/cvs/{id}/ats-check`, `POST /api/v1/agent/cover-letters` |
| API key management (signed-in user) | `GET/POST /api/v1/api-keys`, `DELETE /api/v1/api-keys/{id}`; UI: `/en/settings/api-keys` |
| Public guide (SEO, sitemap) | `https://www.flacroncv.com/en/docs/ibm-watsonx-orchestrate` |
| EULA / support / status | `https://www.flacroncv.com/en/eula` · `/en/contact-us` · `/en/status` |

Code: `apps/api/src/modules/agent/` (broker, keys, tools, OpenAPI), `apps/web/src/content/ibm-orchestrate.ts`,
package source `integrations/ibm-orchestrate/`.

## Broker behaviour
OSB v2.12 with HTTP Basic auth. Until `IBM_BROKER_USERNAME`, `IBM_BROKER_PASSWORD`, `IBM_SERVICE_ID` and
`IBM_FREE_PLAN_ID` are all set, every `/v2/*` call answers **503** `{"description":"Broker is not configured","configured":false}`.
Catalog: one service (`name` = `flacroncv-agent`), one plan `free`. Provision stores the instance in Firestore
`ibm_instances` (201, then 200 on identical repeat, 409 on conflicting repeat) with `dashboard_url` =
`/en/settings/api-keys?source=ibm-cloud`; deprovision marks it `deprovisioned` (never deleted; 410 when gone); bind
returns URLs only, never a secret; `bluemix_v1` enable/disable is supported.

## Secret and deploy wiring
- Secret **`flacroncv/production/ibm-osb`** (JSON: `IBM_BROKER_USERNAME`, `IBM_BROKER_PASSWORD` random; `IBM_SERVICE_ID`,
  `IBM_FREE_PLAN_ID` empty until Partner Center shows them). Created with `scripts/ibm/create-broker-secret.sh create production`
  (boto3; prints names/lengths only). Not named `ibm-broker`: a name ending in `-` + 6 characters is mistaken for the
  random ARN suffix. (An earlier `flacroncv/production/ibm-broker` copy exists and is unused; leave it or delete it with owner approval.)
- Execution role `flacroncv-api-execution` policy `read-flacroncv-api-secret` = `infra/flacroncv-api/execution-role-secrets-policy.json`
  (the api secret + ibm-osb).
- Task definition `flacroncv-api:132` = `:130` + `secrets` for the four IBM names (full ARN `…:secret:flacroncv/production/ibm-osb-JSeyrE:<KEY>::`).
  The pipeline copies the live revision and swaps only the image, so these carry forward. `scripts/ci/assert-api-taskdef-secrets.sh`
  now also requires `IBM_BROKER_USERNAME` and `IBM_BROKER_PASSWORD` as Secrets Manager references.

## Owner steps (Partner Center)
1. Product (type Agent) → programmatic name `flacroncv-agent`, display name "FlacronCV Career Documents Agent".
2. Catalog entry + support: data sheet `F:\dev-data\temp\ibm-marketplace\listings\flacroncv.md`; docs URL and EULA URL above.
3. Brokers: URL above + credentials. Write them to a local file with
   `AWS_PROFILE=flacron-cloudadmin bash scripts/ibm/create-broker-secret.sh reveal-credentials-to-file ~/cv-broker.txt production`, paste, delete the file.
4. Pricing: Free plan → link the broker → copy the service id and plan id, then
   `IBM_SERVICE_ID=… IBM_FREE_PLAN_ID=… AWS_PROFILE=flacron-cloudadmin bash scripts/ibm/create-broker-secret.sh set-ids production`
   and `aws ecs update-service --cluster flacroncv-production --service flacroncv-api --force-new-deployment`.
   Check `GET /api/v1/ibm-broker` shows `"configured":true`.
5. Agent → Native agent → build `integrations/ibm-orchestrate` (needs a watsonx Orchestrate API key) → upload the zip →
   validation credentials: a QA account's personal API key + `https://api.flacroncv.com`.
