#!/usr/bin/env bash
# Idempotent bootstrap for the FlacronCV web tier on IBM Cloud Code Engine.
#
# Same topology as Azure (docs/MULTICLOUD.md): data, API,
# workers and the Stripe webhook stay on AWS; Code Engine runs the Next.js web
# tier built against the AWS API.
#
# Creates (only if missing): resource group, Code Engine project, ICR namespace,
# a pull-only service ID (its key goes straight into a Code Engine registry
# secret), a deployer service ID (its key goes straight into the GitHub
# environment secret IBM_CLOUD_API_KEY) and the web app. Keys are never printed.
set -euo pipefail
trap 'echo "bootstrap failed at line $LINENO: $BASH_COMMAND" >&2' ERR
# Several Flacron apps share this workstation: use a CLI home of this app's own so the
# targeted resource group / Code Engine project never leaks between parallel sessions.
: "${IBMCLOUD_HOME:?export IBMCLOUD_HOME (e.g. F:/dev-data/ibmcloud-home/flacroncv) first}"

: "${IBM_REGION:=us-east}"
: "${IBM_RG:=FlacronCV}"
: "${IBM_CE_PROJECT:=flacroncv-prod}"
: "${ICR_REGION:=global}"             # icr.io (global registry: no 512 MB free-plan cap)
: "${ICR_SERVER:=icr.io}"
: "${ICR_NAMESPACE:=flacroncv}"
: "${IBM_APP:=flacroncv-web}"
: "${PULL_SECRET:=icr-flacroncv-pull-global}"
: "${GH_REPO:=Flacron-Enterprises-llc/FlacronCV}"
: "${GH_ENVIRONMENT:=ibm-production}"
DEPLOYER=flacroncv-deployer
PULLER=flacroncv-puller

json() { python -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1]) or '')" "$1"; }

ibmcloud resource group "$IBM_RG" >/dev/null 2>&1 || ibmcloud resource group-create "$IBM_RG" >/dev/null
RG_ID=$(ibmcloud resource group "$IBM_RG" --id)
ibmcloud target -r "$IBM_REGION" -g "$IBM_RG" >/dev/null

ibmcloud ce project get --name "$IBM_CE_PROJECT" >/dev/null 2>&1 || ibmcloud ce project create --name "$IBM_CE_PROJECT" >/dev/null
ibmcloud ce project select --name "$IBM_CE_PROJECT" >/dev/null
PROJECT_GUID=$(ibmcloud ce project get --name "$IBM_CE_PROJECT" --output json | json "d['guid']")

ibmcloud cr region-set "$ICR_REGION" >/dev/null
ibmcloud cr namespace-list 2>/dev/null | tr -d '\r ' | grep -x "$ICR_NAMESPACE" >/dev/null || ibmcloud cr namespace-add -g "$IBM_RG" "$ICR_NAMESPACE" >/dev/null
# icr.io storage is billed: keep only the newest 3 images per repository (rollback needs the previous one).
ibmcloud cr retention-policy-set --images 3 --force "$ICR_NAMESPACE" >/dev/null

service_id() {
  ibmcloud iam service-id "$1" --output json 2>/dev/null | json "d[0]['id'] if isinstance(d, list) else d['id']" || true
}
ensure_service_id() {
  local name=$1 desc=$2 id
  id=$(service_id "$name")
  [ -n "$id" ] || ibmcloud iam service-id-create "$name" -d "$desc" >/dev/null
}
ensure_service_id "$PULLER" "FlacronCV: pull images from icr namespace $ICR_NAMESPACE (Code Engine)"
ensure_service_id "$DEPLOYER" "FlacronCV GitHub Actions: deploy $IBM_CE_PROJECT and push to $ICR_NAMESPACE"

has_policies() { [ "$(ibmcloud iam service-policies "$1" --output json 2>/dev/null | json "len(d)")" != "" ] && [ "$(ibmcloud iam service-policies "$1" --output json | json "len(d)")" -gt 0 ]; }
# Registry policies are namespace-scoped with no region: the CLI rejects --region global.
if ! has_policies "$PULLER"; then
  ibmcloud iam service-policy-create "$PULLER" --roles Reader --service-name container-registry \
    --resource-type namespace --resource "$ICR_NAMESPACE" >/dev/null
fi
if ! has_policies "$DEPLOYER"; then
  ibmcloud iam service-policy-create "$DEPLOYER" --roles Writer --service-name container-registry \
    --resource-type namespace --resource "$ICR_NAMESPACE" >/dev/null
  ibmcloud iam service-policy-create "$DEPLOYER" --roles Editor,Writer --service-name codeengine \
    --service-instance "$PROJECT_GUID" >/dev/null
  ibmcloud iam service-policy-create "$DEPLOYER" --roles Viewer --resource-type resource-group --resource "$RG_ID" >/dev/null
fi

# Registry pull secret inside the project (key piped, never echoed).
if ! ibmcloud ce registry get --name "$PULL_SECRET" >/dev/null 2>&1; then
  PULL_KEY=$(ibmcloud iam service-api-key-create "$PULLER-ce" "$PULLER" -d "Code Engine pull secret $PULL_SECRET" --output json | json "d['apikey']")
  ibmcloud ce registry create --name "$PULL_SECRET" --server "$ICR_SERVER" --username iamapikey --password "$PULL_KEY" >/dev/null
  unset PULL_KEY
fi

# Deployer key -> GitHub environment secret, created once (IBM cannot show it again).
if ! ibmcloud iam service-api-keys "$DEPLOYER" --output json 2>/dev/null | grep -q '"name": "'"$DEPLOYER"'-github"'; then
  gh api -X PUT "repos/$GH_REPO/environments/$GH_ENVIRONMENT" >/dev/null
  ibmcloud iam service-api-key-create "$DEPLOYER-github" "$DEPLOYER" -d "GitHub Actions $GH_REPO ($GH_ENVIRONMENT)" --output json |
    json "d['apikey']" | gh secret set IBM_CLOUD_API_KEY --repo "$GH_REPO" --env "$GH_ENVIRONMENT"
fi

if ! ibmcloud ce app get --name "$IBM_APP" >/dev/null 2>&1; then
  # Placeholder until the first pipeline release replaces it.
  ibmcloud ce app create --name "$IBM_APP" --image icr.io/codeengine/helloworld --port 8080 \
    --cpu 0.5 --memory 1G --min-scale 0 --max-scale 3 --wait >/dev/null
fi
WEB_URL=$(ibmcloud ce app get --name "$IBM_APP" --output url)

cat <<EOF
IBM web tier ready.
  Web URL: $WEB_URL
GitHub environment "$GH_ENVIRONMENT" variables (non-secret):
  IBM_REGION=$IBM_REGION
  IBM_RESOURCE_GROUP=$IBM_RG
  IBM_CE_PROJECT=$IBM_CE_PROJECT
  ICR_NAMESPACE=$ICR_NAMESPACE
  IBM_APP=$IBM_APP
  WEB_URL=$WEB_URL
EOF
