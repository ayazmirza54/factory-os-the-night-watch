"""Thin wrapper over google-genai. Key comes from GEMINI_API_KEY (env or Secret Manager-mounted env), never the browser."""
import json
import os
import time

_client = None


def available() -> bool:
    return bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))


def client():
    global _client
    if _client is None:
        from google import genai
        _client = genai.Client()
    return _client


def json_call(model: str, prompt: str, schema, system: str | None = None):
    """Returns (parsed_or_raw_text, usage). `schema` may be a Pydantic class or a JSON-schema dict."""
    from google.genai import types
    t0 = time.perf_counter()
    r = client().models.generate_content(
        model=model, contents=prompt,
        config=types.GenerateContentConfig(system_instruction=system, response_mime_type="application/json",
                                           response_schema=schema, temperature=0))
    u = r.usage_metadata
    usage = {"latency_ms": (time.perf_counter() - t0) * 1000,
             "prompt_tokens": (u.prompt_token_count or 0) if u else 0,
             # thinking tokens are billed as output
             "output_tokens": ((u.candidates_token_count or 0) + (u.thoughts_token_count or 0)) if u else 0}
    try:
        return json.loads(r.text), usage
    except (json.JSONDecodeError, TypeError):
        return r.text, usage
