from __future__ import annotations

import json
import re
from collections.abc import Generator
from typing import Any, TypeVar

from google import genai
from google.genai import types
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import deobfuscate_secret, mask_api_key, settings
from app.db.models import AppSetting

T = TypeVar("T", bound=BaseModel)


def resolve_api_config(db: Session) -> dict[str, Any]:
    db_key_row = db.get(AppSetting, "gemini_api_key")
    db_key = deobfuscate_secret(db_key_row.value) if db_key_row and db_key_row.value else ""
    env_key = (settings.gemini_api_key or "").strip()

    if db_key:
        active_key = db_key
        source = "settings_db"
    elif env_key:
        active_key = env_key
        source = "env"
    else:
        active_key = ""
        source = "none"

    r_row = db.get(AppSetting, "reasoning_model")
    f_row = db.get(AppSetting, "fast_model")
    w_row = db.get(AppSetting, "enable_live_web_default")

    return {
        "api_key": active_key,
        "api_key_configured": bool(active_key),
        "api_key_masked": mask_api_key(active_key),
        "api_key_source": source,
        "reasoning_model": (r_row.value if r_row and r_row.value else settings.gemini_reasoning_model),
        "fast_model": (f_row.value if f_row and f_row.value else settings.gemini_fast_model),
        "enable_live_web_default": (w_row.value.lower() == "true" if w_row and w_row.value else True),
    }


def extract_grounding_citations(response: Any) -> list[dict[str, str]]:
    citations: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    try:
        candidates = getattr(response, "candidates", None) or []
        for cand in candidates:
            gm = getattr(cand, "grounding_metadata", None)
            if not gm:
                continue
            chunks = getattr(gm, "grounding_chunks", None) or []
            for ch in chunks:
                web = getattr(ch, "web", None)
                if web:
                    uri = getattr(web, "uri", None) or ""
                    title = getattr(web, "title", None) or uri
                    if uri and uri not in seen_urls:
                        seen_urls.add(uri)
                        citations.append({"title": str(title), "url": str(uri)})
    except Exception:
        pass
    return citations


def _strip_json_fences(raw: str) -> str:
    txt = raw.strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    start = txt.find("{")
    end = txt.rfind("}")
    if start != -1 and end != -1 and end > start:
        return txt[start : end + 1]
    return txt


def generate_structured(
    db: Session,
    prompt: str,
    schema_cls: type[T],
    tier: str = "reasoning",
    use_google_search: bool = False,
    system_instruction: str | None = None,
) -> tuple[T | None, list[dict[str, str]], str | None]:
    """
    Call Gemini via google-genai SDK with strict Pydantic schema validation & optional Google Search grounding.
    Returns (validated_model_or_None, citations_list, error_message_or_None).
    Never raises unhandled exceptions when API key is unset.
    """
    cfg = resolve_api_config(db)
    if not cfg["api_key_configured"]:
        return None, [], "GEMINI_API_KEY not configured. Running local deterministic engine."

    model_name = cfg["reasoning_model"] if tier == "reasoning" else cfg["fast_model"]
    client = genai.Client(api_key=cfg["api_key"])
    citations: list[dict[str, str]] = []

    try:
        if use_google_search:
            # First try single-pass grounded JSON generation; if model rejects search+response_schema together,
            # perform grounded research pass followed by strict schema formatting pass.
            try:
                config = types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    tools=[types.Tool(google_search=types.GoogleSearch())],
                    response_mime_type="application/json",
                    response_schema=schema_cls,
                    temperature=0.25,
                )
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=config,
                )
                citations = extract_grounding_citations(resp)
                parsed = schema_cls.model_validate_json(_strip_json_fences(resp.text or ""))
                return parsed, citations, None
            except Exception:
                # Two-step fallback: Step 1 grounded web search -> Step 2 strict response_schema formatting
                grounded_resp = client.models.generate_content(
                    model=cfg["fast_model"],
                    contents=f"Research accurate, up-to-date technical facts and formulas for:\n{prompt}",
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        tools=[types.Tool(google_search=types.GoogleSearch())],
                        temperature=0.2,
                    ),
                )
                citations = extract_grounding_citations(grounded_resp)
                grounded_notes = grounded_resp.text or ""
                fmt_resp = client.models.generate_content(
                    model=model_name,
                    contents=(
                        f"{prompt}\n\nUse and incorporate these verified live-web research notes:\n{grounded_notes}"
                    ),
                    config=types.GenerateContentConfig(
                        system_instruction=system_instruction,
                        response_mime_type="application/json",
                        response_schema=schema_cls,
                        temperature=0.2,
                    ),
                )
                parsed = schema_cls.model_validate_json(_strip_json_fences(fmt_resp.text or ""))
                return parsed, citations, None
        else:
            config = types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=schema_cls,
                temperature=0.25,
            )
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=config,
            )
            parsed = schema_cls.model_validate_json(_strip_json_fences(resp.text or ""))
            return parsed, [], None
    except Exception as exc:
        return None, citations, f"Gemini API error ({model_name}): {exc}"


def generate_text(
    db: Session,
    prompt: str,
    tier: str = "fast",
    use_google_search: bool = False,
    system_instruction: str | None = None,
) -> tuple[str | None, list[dict[str, str]], str | None]:
    cfg = resolve_api_config(db)
    if not cfg["api_key_configured"]:
        return None, [], "GEMINI_API_KEY not configured."

    model_name = cfg["reasoning_model"] if tier == "reasoning" else cfg["fast_model"]
    client = genai.Client(api_key=cfg["api_key"])
    tools = [types.Tool(google_search=types.GoogleSearch())] if use_google_search else None
    try:
        resp = client.models.generate_content(
            model=model_name,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                tools=tools,
                temperature=0.3,
            ),
        )
        citations = extract_grounding_citations(resp) if use_google_search else []
        return (resp.text or ""), citations, None
    except Exception as exc:
        return None, [], f"Gemini API error ({model_name}): {exc}"


def stream_tutor_chat(
    db: Session,
    user_message: str,
    page_context: dict[str, Any],
    history: list[dict[str, str]],
    use_live_web: bool = False,
) -> Generator[str, None, None]:
    """Yield SSE JSON lines (`data: {...}\\n\\n`) for the persistent contextual TutorChatSidebar."""
    cfg = resolve_api_config(db)
    route = page_context.get("route", "/")
    concept_title = page_context.get("concept_title", "")
    active_code = page_context.get("code", "")
    active_err = page_context.get("error", "")

    sys_prompt = (
        "You are FirstPrinciples Studio's Socratic AI Tutor for Surya Atrish (MTech AI & ML, NIT Uttarakhand, "
        "May 2027 target). Always explain from ground-zero intuition -> exact mathematical invariant (LaTeX with $...$ / $$...$$) "
        "-> small numerical trace -> clean Python/SQL edge cases. Never hand out lazy black-box answers without explaining why.\n"
        f"Active Workspace Context: route={route} | concept={concept_title or 'General'}"
    )
    if active_code:
        sys_prompt += f"\nLearner's Active Code:\n```\n{active_code[:2500]}\n```"
    if active_err:
        sys_prompt += f"\nActive Error / Test Failure:\n```\n{active_err[:1200]}\n```"

    if not cfg["api_key_configured"]:
        # Rich, context-aware deterministic local Socratic response so chat works cleanly even before API key entry
        offline_reply = (
            f"**[Local Deterministic Tutor Mode — Configure `GEMINI_API_KEY` in `/settings` for Live Gemini + Google Search]**\n\n"
            f"I see you're working on **`{concept_title or route}`**.\n\n"
            f"### First-Principles Breakdown for: *\"{user_message[:140]}\"*\n"
            "1. **Pin Down the Invariant First:** Before changing code or memorizing a formula, write the exact state invariant that must hold after step $k$.\n"
            "2. **Tiny Numerical Sanity Check:** Test your mental model on a 3-element hand example ($N=3$) and check boundary conditions ($N=0, 1$, ties, or zero variance).\n"
        )
        if active_err:
            offline_reply += (
                f"3. **Diagnosing Your Active Error:** Your sandbox output reported:\n"
                f"`{active_err.splitlines()[-1][:180]}`\n"
                "Check off-by-one indices, return types (`list` vs `ndarray`), and empty-input guards.\n"
            )
        elif active_code:
            offline_reply += (
                "3. **Code Review Tip:** Trace your loop/query line by line on duplicate values and negative numbers—those break naive assumptions fastest in interviews.\n"
            )
        else:
            offline_reply += (
                "3. **Self-Test:** Switch to the **Active Quiz & Feynman** tab or `/arena` and write the core 15 lines from memory with autocomplete off.\n"
            )

        words = offline_reply.split(" ")
        chunk_size = 6
        for i in range(0, len(words), chunk_size):
            piece = " ".join(words[i : i + chunk_size]) + (" " if i + chunk_size < len(words) else "")
            yield f"data: {json.dumps({'type': 'token', 'text': piece})}\n\n"
        yield f"data: {json.dumps({'type': 'done', 'citations': [], 'mode': 'local_fallback'})}\n\n"
        return

    client = genai.Client(api_key=cfg["api_key"])
    tools = [types.Tool(google_search=types.GoogleSearch())] if use_live_web else None

    transcript_lines: list[str] = []
    for msg in history[-8:]:
        role_lbl = "Learner" if msg.get("role") == "user" else "Tutor"
        transcript_lines.append(f"{role_lbl}: {msg.get('content', '')}")
    transcript_lines.append(f"Learner: {user_message}")
    full_prompt = "\n\n".join(transcript_lines)

    citations: list[dict[str, str]] = []
    try:
        stream = client.models.generate_content_stream(
            model=cfg["fast_model"],
            contents=full_prompt,
            config=types.GenerateContentConfig(
                system_instruction=sys_prompt,
                tools=tools,
                temperature=0.3,
            ),
        )
        for chunk in stream:
            txt = getattr(chunk, "text", None)
            if txt:
                yield f"data: {json.dumps({'type': 'token', 'text': txt})}\n\n"
            cits = extract_grounding_citations(chunk)
            if cits:
                for c in cits:
                    if c not in citations:
                        citations.append(c)
        yield f"data: {json.dumps({'type': 'done', 'citations': citations, 'mode': 'live_gemini'})}\n\n"
    except Exception as exc:
        yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"
