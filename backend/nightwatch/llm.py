"""Thin wrapper over google-genai. Key comes from GEMINI_API_KEY (env or Secret Manager-mounted env), never the browser."""
import json
import os
import time

_client = None
TIMEOUT_MS = 15_000  # default per call (prefilter, search); triage passes its own budget, see triage.BUDGET_S


def available() -> bool:
    return bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))


def client():
    global _client
    if _client is None:
        from google import genai
        _client = genai.Client(http_options={"timeout": TIMEOUT_MS})
    return _client


def json_call(model: str, prompt: str, schema, system: str | None = None, timeout_ms: int | None = None,
              thinking: str | None = None):
    """Returns (parsed_or_raw_text, usage). `schema` may be a Pydantic class or a JSON-schema dict."""
    from google.genai import types
    t0 = time.perf_counter()
    r = client().models.generate_content(
        model=model, contents=prompt,
        config=types.GenerateContentConfig(system_instruction=system, response_mime_type="application/json",
                                           response_schema=schema, temperature=0,
                                           http_options=types.HttpOptions(timeout=timeout_ms) if timeout_ms else None,
                                           thinking_config=types.ThinkingConfig(thinking_level=thinking.upper()) if thinking else None))
    u = r.usage_metadata
    usage = {"latency_ms": (time.perf_counter() - t0) * 1000,
             "prompt_tokens": (u.prompt_token_count or 0) if u else 0,
             # thinking tokens are billed as output
             "output_tokens": ((u.candidates_token_count or 0) + (u.thoughts_token_count or 0)) if u else 0}
    try:
        return json.loads(r.text), usage
    except (json.JSONDecodeError, TypeError):
        return r.text, usage


def web_search(model: str, query: str):
    """Answer from Google Search grounding. Returns (answer_text, sources[{title, uri}])."""
    from google.genai import types
    r = client().models.generate_content(
        model=model, contents=query,
        config=types.GenerateContentConfig(tools=[types.Tool(google_search=types.GoogleSearch())], temperature=0,
                                           http_options=types.HttpOptions(timeout=30_000)))  # model + search, one voice tool call
    gm = r.candidates[0].grounding_metadata if r.candidates else None
    sources = [{"title": c.web.title, "uri": c.web.uri} for c in (gm.grounding_chunks or []) if c.web] if gm else []
    return r.text or "", sources[:5]
