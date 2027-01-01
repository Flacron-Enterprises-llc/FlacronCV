"""Makes the ADK partner package pass IBM Partner Center's catalog validation (product-agnostic).

ADK 2.19.1 `orchestrate partners offering create/package` leaves placeholders and drops fields that Partner
Center's validator requires (learned on the FlacronLead package). Settings come from product.yaml.

    python finalize_package.py export dist/<offering>      # after `offering create`, before `offering package`
    python finalize_package.py zip dist/<offering>-1.0.0.zip
    python finalize_package.py check dist/<offering>-1.0.0.zip   # offline sanity check of the final zip
"""
import json
import shutil
import sys
import zipfile
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
P = yaml.safe_load((HERE / "product.yaml").read_text(encoding="utf-8"))
ICON = (HERE / "icon.svg").read_text(encoding="utf-8")
SOURCE_AGENT = yaml.safe_load((HERE / "agents" / f"{P['agent']}.yaml").read_text(encoding="utf-8"))

AGENT_FIELDS = {
    "style": "react",  # Partner Center accepts only default | react | planner.
    "agent_role": "manager",
    # Free catalog listing; any paid IBM plan is billed through the broker + Usage Metering, not the package.
    "part_number": {"aws": None, "ibmcloud": None, "cp4d": None},
    "scope": {"form_factor": {"aws": "free", "ibmcloud": "free", "cp4d": "free"}},
    "tags": P["agent_tags"],
    "channels": [],
    "related_links": SOURCE_AGENT["related_links"],
}
CONNECTION_CATALOG = {
    "name": P["display_name"],
    "description": P["connection_description"],
    "icon": ICON,
    "security_schema": {"api_key_auth": {}},
    "documentation_link": P["documentation_link"],
}
TOOL_FIELDS = {
    "category": "tool",
    "tags": P["tool_tags"],
    "applications": [{"app_id": P["app_id"], **CONNECTION_CATALOG}],
    "icon": ICON,
    "change_log": ["Initial release"],
    "version": "1.0.0",
}


def finalize_export(root: Path) -> None:
    for cache in root.rglob("__pycache__"):
        shutil.rmtree(cache)
    (root / f"{root.name}.zip").unlink(missing_ok=True)
    offering = next((root / "offerings").glob("*.yaml"))
    data = yaml.safe_load(offering.read_text(encoding="utf-8"))
    data["domain"] = P["domain"]
    offering.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    for conn in (root / "connections").glob("*.yaml"):
        data = yaml.safe_load(conn.read_text(encoding="utf-8"))
        data["catalog"] = CONNECTION_CATALOG
        conn.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    for tool_config in (root / "tools").glob("*/config.json"):
        data = json.loads(tool_config.read_text(encoding="utf-8"))
        data.update({"icon": ICON, "change_log": ["Initial release"], "version": "1.0.0"})
        tool_config.write_text(json.dumps(data, indent=2), encoding="utf-8")


def finalize_zip(path: Path) -> None:
    tmp = path.with_suffix(".tmp.zip")
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            parts = item.filename.split("/")
            if item.filename.endswith("/config.json") and len(parts) == 4 and parts[1] == "agents":
                agent = json.loads(data)
                agent.update(AGENT_FIELDS)
                data = json.dumps(agent, indent=2).encode()
            elif item.filename.endswith("/config.json") and len(parts) == 4 and parts[1] == "tools":
                tool = json.loads(data)
                tool.update(TOOL_FIELDS)
                tool["display_name"] = tool["name"].replace("_", " ").capitalize()
                data = json.dumps(tool, indent=2).encode()
            zout.writestr(item, data)
    shutil.move(tmp, path)


def check(path: Path) -> None:
    """Fails loudly if the zip lacks what Partner Center rejected before (FlacronLead lessons)."""
    problems = []
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        agents = [n for n in names if n.split("/")[1:2] == ["agents"] and n.endswith("/config.json")]
        tools = [n for n in names if n.split("/")[1:2] == ["tools"] and n.endswith("/config.json")]
        if len(agents) != 1:
            problems.append(f"expected 1 agent config, found {len(agents)}")
        for n in agents:
            a = json.loads(z.read(n))
            for k in ("style", "agent_role", "part_number", "scope", "tags", "related_links"):
                if not a.get(k):
                    problems.append(f"{n}: missing {k}")
            if a.get("style") not in ("default", "react", "planner"):
                problems.append(f"{n}: style {a.get('style')!r} not accepted")
        expected = set(SOURCE_AGENT["tools"])
        found = {n.split("/")[2] for n in tools}
        if found != expected:
            problems.append(f"tools in zip {sorted(found)} != agent tools {sorted(expected)}")
        for n in tools:
            t = json.loads(z.read(n))
            for k in ("category", "applications", "icon", "version", "display_name"):
                if not t.get(k):
                    problems.append(f"{n}: missing {k}")
        if not any(n.endswith("applications/config.json") for n in names):
            problems.append("applications/config.json missing")
        if any("__pycache__" in n for n in names):
            problems.append("__pycache__ inside the zip")
    if problems:
        sys.exit("package check failed:\n- " + "\n- ".join(problems))
    print(f"package check ok: {path} ({len(tools)} tools)")


if __name__ == "__main__":
    stage, target = sys.argv[1], Path(sys.argv[2])
    {"export": finalize_export, "zip": finalize_zip, "check": check}[stage](target)
    if stage != "check":
        print(f"finalized {stage}: {target}")
