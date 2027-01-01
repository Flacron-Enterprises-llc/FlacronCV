#!/usr/bin/env bash
# Builds the IBM Partner Center "native agent" package (Agent → Native agent → "Add your agent package").
# Product-agnostic: everything product-specific is in product.yaml, agents/, connections/, tools/, icon.svg.
# Same flow that produced the FlacronLead package accepted by Partner Center validation (ADK 2.19.1).
#
# Needs: Python 3.11+, `pip install ibm-watsonx-orchestrate==2.19.1 pyyaml`, and an IBM Cloud API key for the
# account's watsonx Orchestrate instance in WXO_API_KEY (never commit or print it). WXO_URL = instance API URL.
#
#   WXO_API_KEY=... WXO_URL=https://api.us-south.watson-orchestrate.cloud.ibm.com/instances/<id> bash build-package.sh
#
# Output: dist/<offering>-1.0.0.zip
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
cfg() { python -c "import sys,yaml;print(yaml.safe_load(open(sys.argv[1]))[sys.argv[2]])" "$HERE/product.yaml" "$1"; }
OFFERING="$(cfg offering)"; AGENT="$(cfg agent)"; APP_ID="$(cfg app_id)"; PUBLISHER="$(cfg publisher)"
OUT="$HERE/dist"
: "${WXO_API_KEY:?Set WXO_API_KEY to an IBM Cloud API key for the Orchestrate instance}"
: "${WXO_URL:?Set WXO_URL to the watsonx Orchestrate instance API URL}"

orchestrate env add -n flacron-wxo -u "$WXO_URL" -t ibm_iam >/dev/null 2>&1 || true
orchestrate env activate flacron-wxo -a "$WXO_API_KEY"

# Re-importing an existing connection can fail on IBM's side; the first import is what matters.
for c in "$HERE"/connections/*.yaml; do
  orchestrate connections import -f "$c" || echo "Connection import failed for $c; continuing with the existing one."
done

# Partner Center accepts only Python tools (thin wrappers over the product's public API).
for t in "$HERE"/tools/*.py; do
  orchestrate tools import -k python -f "$t" -r "$HERE/tools/requirements.txt" -p "$HERE/tools" -a "$APP_ID"
done

tmp="$(mktemp -d)"
python - "$HERE" "$AGENT" "$tmp/agent.yaml" <<'PY'
import sys, yaml
here, agent, out = sys.argv[1:4]
d = yaml.safe_load(open(f"{here}/agents/{agent}.yaml", encoding="utf-8"))
d["icon"] = open(f"{here}/icon.svg", encoding="utf-8").read()
for catalog_only in ("tags", "related_links"):  # restored in the package by finalize_package.py
    d.pop(catalog_only, None)
yaml.safe_dump(d, open(out, "w", encoding="utf-8"), sort_keys=False, allow_unicode=True)
PY
orchestrate agents import -f "$tmp/agent.yaml"

rm -rf "$OUT" && mkdir -p "$OUT" && cd "$OUT"
orchestrate partners offering create -o "$OFFERING" -p "$PUBLISHER" -t native -a "$AGENT"
python "$HERE/finalize_package.py" export "$OUT/$OFFERING"
orchestrate partners offering package -o "$OFFERING"
python "$HERE/finalize_package.py" zip "$OUT/$OFFERING-1.0.0.zip"
python "$HERE/finalize_package.py" check "$OUT/$OFFERING-1.0.0.zip"
echo "Upload $OUT/$OFFERING-1.0.0.zip in Partner Center (Agent > Native agent)."
