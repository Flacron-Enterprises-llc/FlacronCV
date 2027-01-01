#!/usr/bin/env bash
# Fails if the flacroncv-api task definition holds a credential as a plaintext `environment` value
# instead of a Secrets Manager reference in `secrets`. Prints variable NAMES only, never values.
# CodeBuild (buildspec-api.yml) runs it before every API deploy: the pipeline's ECS deploy action copies
# the service's current revision and swaps only the image, so the live revision is the source of truth.
#   scripts/ci/assert-api-taskdef-secrets.sh                      # checks the service's live revision
#   scripts/ci/assert-api-taskdef-secrets.sh flacroncv-api:129    # checks one revision
# Plan and history: docs/SECRETS_MANAGER_MIGRATION.md, infra/flacroncv-api/README.md.
set -euo pipefail

CLUSTER="${ECS_CLUSTER:-flacroncv-production}"
SERVICE="${ECS_SERVICE:-flacroncv-api}"
TD="${1:-}"
if [ -z "$TD" ]; then
  TD="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --query 'services[0].taskDefinition' --output text)"
fi
echo "Checking secrets layout of ${TD##*/}"

# Must come from Secrets Manager (JSON keys of flacroncv/production/api; the IBM_BROKER_* ones of
# flacroncv/production/ibm-osb, see scripts/ibm/create-broker-secret.sh).
REQUIRED="STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET FIREBASE_PRIVATE_KEY OPENAI_API_KEY WATSONX_API_KEY BREVO_API_KEY APPLE_PRIVATE_KEY GOOGLE_PLAY_PRIVATE_KEY IBM_BROKER_USERNAME IBM_BROKER_PASSWORD"
# Names that look sensitive but are identifiers.
ALLOW='^(APPLE_KEY_ID|APPLE_ISSUER_ID|FIREBASE_CLIENT_EMAIL|GOOGLE_PLAY_CLIENT_EMAIL|BREVO_TEMPLATE_PASSWORD_RESET)$'
NAME_PATTERN='(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|API_KEY|_KEY$|CREDENTIAL|ACCESS_KEY|DATABASE_URL)'

q() { aws ecs describe-task-definition --task-definition "$TD" --query "taskDefinition.containerDefinitions[0].$1" --output text | tr '\t' '\n' | sed '/^None$/d;/^$/d'; }
ENV_NAMES="$(q 'environment[].name')"
SECRET_NAMES="$(q 'secrets[].name')"
# Names (only) of variables whose VALUE looks like a credential, whatever the name.
VALUE_HITS="$(q "environment[?starts_with(value,'sk_') || starts_with(value,'rk_') || starts_with(value,'whsec_') || starts_with(value,'sk-') || starts_with(value,'AKIA') || starts_with(value,'xkeysib-') || contains(value,'PRIVATE KEY') || contains(value,'://') && contains(value,'@')].name")"

fail=0
NAME_HITS="$(printf '%s\n' "$ENV_NAMES" | grep -E "$NAME_PATTERN" | grep -vE "$ALLOW" || true)"
for n in $(printf '%s\n' $NAME_HITS $VALUE_HITS | sort -u); do echo "::error:: plaintext credential in environment: $n"; fail=1; done
for n in $REQUIRED; do
  printf '%s\n' "$SECRET_NAMES" | grep -qx "$n" || { echo "::error:: $n is not a Secrets Manager reference"; fail=1; }
done
if [ "$fail" -ne 0 ]; then
  echo "Refusing to deploy: move these to flacroncv/production/api (see infra/flacroncv-api/README.md)."
  exit 1
fi
echo "OK: $(printf '%s\n' "$SECRET_NAMES" | grep -c .) secrets from Secrets Manager, $(printf '%s\n' "$ENV_NAMES" | grep -c .) plain variables, no credential in environment."
