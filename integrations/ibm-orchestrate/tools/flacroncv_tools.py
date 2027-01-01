"""FlacronCV tools for the watsonx Orchestrate catalog agent "FlacronCV Career Documents Agent".

Each tool calls the FlacronCV agent API (`/api/v1/agent/*`, see apps/api/src/modules/agent) with the user's own
personal API key, taken from the per-member `flacroncv` API-key connection. The API enforces ownership, the user's
plan limits and allowances, key scopes and rate limits. Tools only read, or save a cover letter as a draft.
"""
from typing import Optional

import requests
from ibm_watsonx_orchestrate.agent_builder.connections import ConnectionType
from ibm_watsonx_orchestrate.agent_builder.tools import tool
from ibm_watsonx_orchestrate.run import connections

APP_ID = "flacroncv"
DEFAULT_BASE_URL = "https://api.flacroncv.com"
PREFIX = "/api/v1"
CREDENTIALS = [{"app_id": APP_ID, "type": ConnectionType.API_KEY_AUTH}]
TIMEOUT_SECONDS = 90  # AI-backed tools can take up to a minute
MAX_TEXT = 15000

ERRORS = {
    400: "FlacronCV rejected the request.",
    401: "The FlacronCV API key is missing, invalid or revoked. Create one in FlacronCV Settings > API keys and update the connection.",
    403: "The API key lacks the permission for this action, or a FlacronCV plan limit is reached.",
    404: "Not found in this FlacronCV account.",
    429: "Too many requests to FlacronCV. Try again in a minute.",
    503: "This month's FlacronCV allowance for this action is used up, or the feature is paused.",
}


def _call(method: str, path: str, json_body: Optional[dict] = None, params: Optional[dict] = None) -> dict:
    creds = connections.api_key_auth(APP_ID)
    base = (getattr(creds, "url", None) or DEFAULT_BASE_URL).rstrip("/")
    if base.endswith(PREFIX):
        base = base[: -len(PREFIX)]
    response = requests.request(
        method,
        f"{base}{PREFIX}{path}",
        headers={"x-api-key": creds.api_key, "Accept": "application/json"},
        json=json_body,
        params={k: v for k, v in (params or {}).items() if v not in (None, "")},
        timeout=TIMEOUT_SECONDS,
    )
    if response.status_code >= 400:
        detail = ""
        try:
            detail = response.json().get("message") or ""
        except ValueError:
            pass
        if isinstance(detail, list):
            detail = "; ".join(str(d) for d in detail)
        message = ERRORS.get(response.status_code, f"FlacronCV returned HTTP {response.status_code}.")
        return {"error": True, "status": response.status_code, "message": f"{message} {detail}".strip()}
    body = response.json() if response.content else {}
    # FlacronCV wraps every success in {"success": true, "data": ..., "timestamp": ...}.
    if isinstance(body, dict) and "data" in body and body.get("success") is True:
        return body["data"]
    return body


@tool(expected_credentials=CREDENTIALS)
def list_cvs(limit: int = 20) -> dict:
    """List the CVs in the user's FlacronCV account, newest first.

    Args:
        limit (int): Maximum number of CVs to return, 1 to 50.

    Returns:
        dict: items (id, title, headline, status, templateId, updatedAt) and hasMore.
    """
    return _call("GET", "/agent/cvs", params={"limit": max(1, min(limit, 50))})


@tool(expected_credentials=CREDENTIALS)
def check_cv_against_job(cv_id: str, job_description: str) -> dict:
    """Check one of the user's CVs against a job advert (ATS-style match). Changes nothing.

    Uses one résumé analysis from the user's monthly FlacronCV allowance.

    Args:
        cv_id (str): CV id from list_cvs.
        job_description (str): The job advert text.

    Returns:
        dict: analysis with score (0-100 text match, not a hiring prediction), matchedKeywords, missingKeywords,
        suggestions and overallFeedback, plus a disclaimer.
    """
    return _call(
        "POST",
        f"/agent/cvs/{requests.utils.quote(cv_id.strip(), safe='')}/ats-check",
        json_body={"jobDescription": job_description.strip()[:MAX_TEXT]},
    )


@tool(expected_credentials=CREDENTIALS)
def draft_cover_letter(
    cv_id: str,
    job_title: str,
    company_name: str,
    job_description: str = "",
    tone: str = "professional",
    language: str = "English",
) -> dict:
    """Write a cover letter from one of the user's CVs and save it as a DRAFT in their FlacronCV account.

    Nothing is sent to anyone. Uses one cover letter and one AI document credit from the user's plan.

    Args:
        cv_id (str): CV id from list_cvs.
        job_title (str): The role, for example "Product Manager".
        company_name (str): The employer, for example "Acme".
        job_description (str): The job advert text, if the user gave one.
        tone (str): professional, friendly, enthusiastic or formal.
        language (str): Language to write in, for example "English" or "French".

    Returns:
        dict: The saved draft (id, title, status "draft", text) and a notice that nothing was sent.
    """
    tone = tone.lower().strip() if tone and tone.lower().strip() in ("professional", "friendly", "enthusiastic", "formal") else "professional"
    body = {
        "cvId": cv_id.strip(),
        "jobTitle": job_title.strip()[:200],
        "companyName": company_name.strip()[:200],
        "tone": tone,
        "language": (language or "English").strip()[:40],
    }
    if job_description and job_description.strip():
        body["jobDescription"] = job_description.strip()[:MAX_TEXT]
    return _call("POST", "/agent/cover-letters", json_body=body)
