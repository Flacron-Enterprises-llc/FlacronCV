#!/usr/bin/env bash
# IBM Cloud catalog broker secret for FlacronCV (listing "FlacronCV Career Documents Agent", programmatic name
# flacroncv-agent). Prints key names and lengths only, never values. Runbook: docs/IBM_PARTNER_CENTER.md.
#
#   create   : creates flacroncv/<env>/ibm-osb (not "ibm-broker": a name ending in "-" + 6 characters is mistaken for the ARN suffix) with random broker credentials and empty ids.
#              Run BEFORE registering the task-definition revision that references it (tasks will not start without it).
#   set-ids  : after Partner Center shows them, stores IBM_SERVICE_ID and IBM_FREE_PLAN_ID (read from env vars),
#              keeping the credentials. Then force a new ECS deployment (secrets are read when a task starts).
#   reveal-credentials-to-file <path> : writes the broker username/password to a local file (mode 600) so the owner can
#              paste them into Partner Center -> Brokers. Delete the file afterwards. Never commit it.
#
#   AWS_PROFILE=flacron-cloudadmin bash scripts/ibm/create-broker-secret.sh create production
#   IBM_SERVICE_ID=... IBM_FREE_PLAN_ID=... AWS_PROFILE=flacron-cloudadmin bash scripts/ibm/create-broker-secret.sh set-ids production
#   aws ecs update-service --cluster flacroncv-production --service flacroncv-api --force-new-deployment
set -euo pipefail
mode="${1:?create|set-ids|reveal-credentials-to-file}"
envname="${2:-production}"
name="flacroncv/${envname}/ibm-osb"
region="${AWS_REGION:-us-east-1}"
export SECRET_NAME="$name" SECRET_REGION="$region" ENV_NAME="$envname"

acct="$(aws sts get-caller-identity --query Account --output text)"
[ "$acct" = "482881544977" ] || { echo "wrong AWS account ($acct)"; exit 1; }

# boto3 does the reads and writes, so no secret value ever passes through the shell or its output.
case "$mode" in
  create)
    python - <<'PY'
import json, os, secrets, boto3
sm = boto3.client("secretsmanager", region_name=os.environ["SECRET_REGION"])
name = os.environ["SECRET_NAME"]
try:
    sm.describe_secret(SecretId=name)
    print(f"{name} already exists; not touching it")
except sm.exceptions.ResourceNotFoundException:
    body = {"IBM_BROKER_USERNAME": "fcv-ibm-" + secrets.token_hex(6), "IBM_BROKER_PASSWORD": secrets.token_urlsafe(32),
            "IBM_SERVICE_ID": "", "IBM_FREE_PLAN_ID": ""}
    env = os.environ["ENV_NAME"]
    arn = sm.create_secret(Name=name, SecretString=json.dumps(body), Description="FlacronCV IBM Cloud OSB broker settings",
        Tags=[{"Key": "app", "Value": "flacroncv"}, {"Key": "application", "Value": "flacroncv"},
              {"Key": "environment", "Value": env}, {"Key": "owner", "Value": "flacron-enterprises"}])["ARN"]
    print(f"created {arn}")
    for k, v in body.items():
        print(k, len(v))
PY
    ;;
  set-ids)
    : "${IBM_SERVICE_ID:?}"; : "${IBM_FREE_PLAN_ID:?}"
    python - <<'PY'
import json, os, boto3
sm = boto3.client("secretsmanager", region_name=os.environ["SECRET_REGION"])
name = os.environ["SECRET_NAME"]
d = json.loads(sm.get_secret_value(SecretId=name)["SecretString"])
d["IBM_SERVICE_ID"] = os.environ["IBM_SERVICE_ID"].strip()
d["IBM_FREE_PLAN_ID"] = os.environ["IBM_FREE_PLAN_ID"].strip()
sm.put_secret_value(SecretId=name, SecretString=json.dumps(d))
for k, v in d.items():
    print(k, len(v))
PY
    ;;
  reveal-credentials-to-file)
    out="${3:?path}"
    umask 077
    OUT="$out" python - <<'PY'
import json, os, boto3
sm = boto3.client("secretsmanager", region_name=os.environ["SECRET_REGION"])
d = json.loads(sm.get_secret_value(SecretId=os.environ["SECRET_NAME"])["SecretString"])
with open(os.environ["OUT"], "w") as f:
    f.write(f"username: {d['IBM_BROKER_USERNAME']}\npassword: {d['IBM_BROKER_PASSWORD']}\n")
print("wrote broker credentials to", os.environ["OUT"], "(delete it after pasting into Partner Center)")
PY
    ;;
  *) echo "unknown mode $mode"; exit 1 ;;
esac
