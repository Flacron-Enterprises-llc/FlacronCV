#!/usr/bin/env bash
# Idempotent bootstrap for the FlacronCV web tier on Azure Container Apps.
#
# Topology (docs/MULTICLOUD.md): the API, career API, Firestore,
# workers and the Stripe webhook stay on AWS (single source of truth for data).
# Azure runs the Next.js SSR web tier, built with NEXT_PUBLIC_API_URL = the AWS API.
#
# Creates (only if missing): resource group, ACR, Log Analytics, Container Apps
# environment, a user-assigned identity with AcrPull, the web Container App,
# and a GitHub OIDC deployer (no stored secret) scoped to this resource group.
# Never prints secrets. Re-run safely.
set -euo pipefail
export MSYS_NO_PATHCONV=1  # Git Bash on Windows would rewrite /subscriptions/... scopes
trap 'echo "bootstrap failed at line $LINENO: $BASH_COMMAND" >&2' ERR

: "${AZ_LOCATION:=eastus}"
: "${AZ_RG:=rg-flacroncv-prod}"
: "${AZ_ACR:=acrflacroncv}"
: "${AZ_LOG:=log-flacroncv-prod}"
: "${AZ_CAE:=cae-flacroncv-prod}"
: "${AZ_APP:=ca-flacroncv-web-prod}"
: "${AZ_IDENTITY:=id-flacroncv-web-prod}"
: "${GH_REPO:=Flacron-Enterprises-llc/FlacronCV}"
: "${GH_ENVIRONMENT:=azure-production}"
: "${DEPLOYER_APP:=gh-flacroncv-azure-deployer}"
TAGS=(Project=FlacronCV Environment=production ManagedBy=infra/azure/bootstrap.sh)

exists() { "$@" -o none >/dev/null 2>&1; }

az extension show --name containerapp -o none >/dev/null 2>&1 || az extension add --name containerapp --only-show-errors >/dev/null
SUB=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)

exists az group show -n "$AZ_RG" || az group create -n "$AZ_RG" -l "$AZ_LOCATION" --tags "${TAGS[@]}" -o none

exists az acr show -n "$AZ_ACR" -g "$AZ_RG" ||
  az acr create -n "$AZ_ACR" -g "$AZ_RG" --sku Basic --admin-enabled false --tags "${TAGS[@]}" -o none
ACR_ID=$(az acr show -n "$AZ_ACR" -g "$AZ_RG" --query id -o tsv)

exists az monitor log-analytics workspace show -g "$AZ_RG" -n "$AZ_LOG" ||
  az monitor log-analytics workspace create -g "$AZ_RG" -n "$AZ_LOG" --retention-time 30 --tags "${TAGS[@]}" -o none
LOG_ID=$(az monitor log-analytics workspace show -g "$AZ_RG" -n "$AZ_LOG" --query customerId -o tsv)

if ! exists az containerapp env show -n "$AZ_CAE" -g "$AZ_RG"; then
  LOG_KEY=$(az monitor log-analytics workspace get-shared-keys -g "$AZ_RG" -n "$AZ_LOG" --query primarySharedKey -o tsv)
  az containerapp env create -n "$AZ_CAE" -g "$AZ_RG" -l "$AZ_LOCATION" \
    --logs-workspace-id "$LOG_ID" --logs-workspace-key "$LOG_KEY" --tags "${TAGS[@]}" -o none
  LOG_KEY=""
fi

exists az identity show -n "$AZ_IDENTITY" -g "$AZ_RG" || az identity create -n "$AZ_IDENTITY" -g "$AZ_RG" --tags "${TAGS[@]}" -o none
ID_RESOURCE=$(az identity show -n "$AZ_IDENTITY" -g "$AZ_RG" --query id -o tsv)
ID_PRINCIPAL=$(az identity show -n "$AZ_IDENTITY" -g "$AZ_RG" --query principalId -o tsv)
if [ -z "$(az role assignment list --assignee "$ID_PRINCIPAL" --scope "$ACR_ID" --role AcrPull --query '[0].id' -o tsv)" ]; then
  az role assignment create --assignee-object-id "$ID_PRINCIPAL" --assignee-principal-type ServicePrincipal \
    --role AcrPull --scope "$ACR_ID" -o none
fi

if ! exists az containerapp show -n "$AZ_APP" -g "$AZ_RG"; then
  # Placeholder image until the first pipeline release replaces it.
  az containerapp create -n "$AZ_APP" -g "$AZ_RG" --environment "$AZ_CAE" \
    --image mcr.microsoft.com/k8se/quickstart:latest --target-port 10000 --ingress external \
    --user-assigned "$ID_RESOURCE" --registry-server "$AZ_ACR.azurecr.io" --registry-identity "$ID_RESOURCE" \
    --cpu 0.5 --memory 1.0Gi --min-replicas 0 --max-replicas 3 --tags "${TAGS[@]}" -o none
fi
WEB_URL="https://$(az containerapp show -n "$AZ_APP" -g "$AZ_RG" --query properties.configuration.ingress.fqdn -o tsv)"

# GitHub Actions deployer: OIDC federated credential, Contributor on this RG + AcrPush on this ACR only.
APP_ID=$(az ad app list --display-name "$DEPLOYER_APP" --query '[0].appId' -o tsv)
if [ -z "$APP_ID" ]; then
  APP_ID=$(az ad app create --display-name "$DEPLOYER_APP" --query appId -o tsv)
fi
exists az ad sp show --id "$APP_ID" || az ad sp create --id "$APP_ID" -o none
SP_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv)
# GitHub may present either the classic subject or the immutable-ID form
# (repo:<owner>@<ownerId>/<repo>@<repoId>:...), depending on org settings; trust both.
IMMUTABLE=$(gh api "repos/$GH_REPO" --jq '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"')
for SUBJECT in "repo:$GH_REPO:environment:$GH_ENVIRONMENT" "repo:$IMMUTABLE:environment:$GH_ENVIRONMENT"; do
  if [ -z "$(az ad app federated-credential list --id "$APP_ID" --query "[?subject=='$SUBJECT'].name | [0]" -o tsv)" ]; then
    NAME="github-$GH_ENVIRONMENT-$(printf '%s' "$SUBJECT" | md5sum | cut -c1-8)"
    az ad app federated-credential create --id "$APP_ID" --parameters "{\"name\":\"$NAME\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"$SUBJECT\",\"audiences\":[\"api://AzureADTokenExchange\"]}" -o none
  fi
done
RG_ID=$(az group show -n "$AZ_RG" --query id -o tsv)
for pair in "Contributor|$RG_ID" "AcrPush|$ACR_ID"; do
  role=${pair%%|*}; scope=${pair#*|}
  if [ -z "$(az role assignment list --assignee "$SP_ID" --scope "$scope" --role "$role" --query '[0].id' -o tsv)" ]; then
    az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal --role "$role" --scope "$scope" -o none
  fi
done

cat <<EOF
Azure web tier ready.
  Web URL:              $WEB_URL
GitHub environment "$GH_ENVIRONMENT" variables (non-secret):
  AZURE_CLIENT_ID=$APP_ID
  AZURE_TENANT_ID=$TENANT
  AZURE_SUBSCRIPTION_ID=$SUB
  AZURE_RG=$AZ_RG
  AZURE_ACR=$AZ_ACR
  AZURE_CONTAINERAPP=$AZ_APP
  WEB_URL=$WEB_URL
EOF
