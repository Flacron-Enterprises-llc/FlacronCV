# FlacronCV Career Documents Agent: IBM Partner Center native-agent package

Source for the IBM Cloud Partner Center listing **FlacronCV Career Documents Agent** (type Agent → Native agent,
programmatic name `flacroncv-agent`). Copied from the Flacron agent-package template (the layout that passed Partner
Center validation for FlacronLead, ADK 2.19.1). **Not built yet**: building needs a watsonx Orchestrate API key.

| File | What |
|---|---|
| `product.yaml` | offering/agent/app ids, publisher, tags, OpenAPI + docs URLs |
| `agents/flacroncv_agent.yaml` | agent: description, instructions, 3 tools, starter prompts, links (support, docs, EULA) |
| `connections/flacroncv.yaml` | per-member API-key connection (`x-api-key`, server `https://api.flacroncv.com`) |
| `tools/flacroncv_tools.py` | Python tools (Partner Center rejects OpenAPI tools in the package): `list_cvs`, `check_cv_against_job`, `draft_cover_letter` |
| `evaluation.tsv` | prompts + expected behaviour for review |
| `icon.svg` | 96×96 SVG with embedded PNG (`python -I make_icon.py ../../favicon_io/android-chrome-512x512.png icon.svg`) |
| `build-package.sh`, `finalize_package.py` | product-agnostic build + offline `check` |

The tools call `https://api.flacroncv.com/api/v1/agent/*` with the user's own personal API key
(FlacronCV → Settings → API keys). The API enforces ownership, plan limits, allowances, key scopes and a per-key
rate limit (60/min). Tools are read-only except `draft_cover_letter`, which saves a **draft** in the user's own
account and never sends anything. OpenAPI: `https://api.flacroncv.com/api/v1/agent/openapi.json`.

## Build (owner / lead session, needs IBM credentials)
```bash
pip install ibm-watsonx-orchestrate==2.19.1 pyyaml
WXO_API_KEY=... WXO_URL=https://api.us-south.watson-orchestrate.cloud.ibm.com/instances/<id> bash build-package.sh
# → dist/flacroncv_agent-1.0.0.zip (finalize_package.py check runs last)
```
Upload in Partner Center → product → Agent → Native agent. Validation credentials: a QA FlacronCV account's API key
(with at least one CV and remaining allowances) + service URL `https://api.flacroncv.com`. Full runbook:
`docs/IBM_PARTNER_CENTER.md`.
