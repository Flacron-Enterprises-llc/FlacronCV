# FlacronCV web mirrors (Azure + IBM)

| | URL | Hosting |
|---|---|---|
| Primary (indexed) | https://www.flacroncv.com | AWS Amplify app `FlacronCV` (`d3369j4whz9ka6`), branch `main`, builds on every push |
| Azure mirror | https://ca-flacroncv-web-prod.happyplant-09cdc9a6.eastus.azurecontainerapps.io | Container Apps `ca-flacroncv-web-prod`, RG `rg-flacroncv-prod` (eastus), ACR Basic `acrflacroncv` |
| IBM mirror | https://flacroncv-web.2iwyv0ioj8n4.us-east.codeengine.appdomain.cloud | Code Engine app `flacroncv-web`, project `flacroncv-prod` (us-east, RG `FlacronCV`), ICR `icr.io/flacroncv` |

## Topology

- Web tier only. The API (`api.flacroncv.com`, ECS `flacroncv-api`), the career API, workers, Firestore/Firebase
  Auth/Storage and the Stripe webhook stay on AWS/Firebase. Mirrors are the same Next.js build (`apps/web/Dockerfile`)
  with `NEXT_PUBLIC_MIRROR=true` and call the AWS API from the browser.
- Mirrors are noindex: `X-Robots-Tag: noindex, nofollow` on every response, `robots` meta noindex, robots.txt
  `Disallow: /`. Canonicals, hreflang and the sitemap keep naming `https://www.flacroncv.com`.
- Growth Engine and GA4 are not loaded on the mirrors (the FCGE fallback is tied to the flacroncv.com hostname and the
  mirror build passes no FCGE/GA4 variables), so analytics only counts the primary.
- `/deploy-version.json` (`{"commit":"<sha>"}`) and `/build-info.json` show which commit a mirror serves.
- Scale to zero on both clouds (min 0, max 3 replicas); the first request after idle takes a few seconds.

## Allowlists (every mirror host must be in all of them)

- Main API CORS: `apps/api/src/cors-mirror-origins.ts` (code, deployed by the API pipeline).
- Career API CORS: `CORS_ORIGINS` on task definition `flacroncv-career-api` (revision 5+).
- Firebase Auth authorized domains, project `flacron-cv` (sign-in uses `signInWithPopup`, so no Google OAuth client
  origin change is needed).

## Pipeline

`.github/workflows/deploy-multicloud.yml` runs by itself on every push to `main` that can change the website
(`apps/web/**`, `packages/**`, root manifests/lockfile, the workflow) — the same pushes on which Amplify rebuilds the
primary. It builds one image, Trivy-scans it, then deploys Azure (OIDC app `gh-flacroncv-azure-deployer`, GitHub env
`azure-production`, no stored secret) and IBM (service ID `flacroncv-deployer` API key in GitHub env `ibm-production`
secret `IBM_CLOUD_API_KEY`; job gated by repository variable `IBM_ENABLED=true`). Each job verifies that
`/deploy-version.json` equals the commit, that key pages answer and that the mirror is noindex with canonicals on the
primary, and rolls back to the previous image on failure. ACR and ICR keep the newest 3 images. Pull requests only
build and scan. Manual: `workflow_dispatch` with `target` and optional `rollback_sha`.

Build-time public config comes from repository variables `MIRROR_API_URL`, `MIRROR_CAREER_API_URL`,
`MIRROR_CAREER_ENABLED`, `MIRROR_FIREBASE_*` (copied from the Amplify app; Firebase web config is public by design).

## Web-only deploys

- API: CodePipeline `flacroncv-api-pipeline` (V2) triggers only on `apps/api/**`, `packages/shared-types/**`,
  `packages/tsconfig/**`, `buildspec-api.yml` and the root manifests/lockfile; the `flacroncv-api-build` CodeBuild
  webhook has the matching `FILE_PATH` filter. A web-only push therefore rebuilds Amplify + both mirrors only.
- Career API / career worker / mobile: deployed manually (no push trigger).

## Bootstrap (idempotent, never prints secrets)

```bash
bash infra/azure/bootstrap.sh                          # az login (Sponsorship subscription) first
export IBMCLOUD_HOME=F:/dev-data/ibmcloud-home/flacroncv  # app-specific IBM CLI home
bash infra/ibm/bootstrap.sh
```

Cost: both clouds scale to zero; expected spend is the ACR Basic registry (~US$5/month) plus a few cents of
requests/storage; IBM Code Engine and ICR stay within the free allowances at this traffic.

## Known risk: Next.js 14.2 (owner action)

The image scan finds critical Next.js 14.2.35 advisories fixed only in Next 15.5/16: two RCEs in the image optimizer
(GHSA-2464-fhr4-w9xw, GHSA-2xp9-vwfh-vxw4) and one on Windows-hosted servers only (CVE-2026-75604). The mirrors are
built with `images.unoptimized`, so `/_next/image` answers 404 there (checked on every deploy), and they run on Linux;
those IDs are listed in `.trivyignore`. **The primary on Amplify still serves `/_next/image` on Next 14.2** — upgrading
Next.js (then deleting `.trivyignore`) is the real fix.
