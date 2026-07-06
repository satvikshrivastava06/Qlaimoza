"""
Unified LLM Client — Gemini → Groq Automatic Fallback
======================================================
Mirrors the logic in aegis-swarm/lib/llm-client.ts for the Python backend.

Usage:
    result = generate_text(prompt, response_schema=MyPydanticModel)
    # result["text"]     — raw response string
    # result["provider"] — "gemini" | "groq"

Fallback triggers on any Gemini error that indicates quota exhaustion:
  - HTTP 429  (Too Many Requests / quota exceeded)
  - HTTP 503  (Service Unavailable)
  - Messages containing: quota, rate, exceeded, too many, unavailable,
                         overloaded, resource_exhausted

Groq model map (mirrors capability tier):
  gemini-2.5-flash  → llama-3.3-70b-versatile   (best quality)
  gemini-2.0-flash  → llama3-8b-8192             (fast, lightweight)
  gemini-1.5-flash  → llama3-8b-8192
  gemini-1.5-pro    → llama-3.3-70b-versatile
  default           → llama-3.3-70b-versatile

NOTE: Groq does not support constrained JSON decoding (response_schema).
      When Groq is used, the schema is injected into the prompt as an
      instruction so the model still returns valid JSON.
"""

import os
import json
import re
from typing import Any, Optional, Type
from pydantic import BaseModel

# ── Groq model map ──────────────────────────────────────────────────────────
_GROQ_MODEL_MAP: dict[str, str] = {
    "gemini-2.5-flash":      "llama-3.3-70b-versatile",
    "gemini-2.5-pro":        "llama-3.3-70b-versatile",
    "gemini-2.0-flash":      "llama3-8b-8192",
    "gemini-2.0-flash-exp":  "llama3-8b-8192",
    "gemini-1.5-flash":      "llama3-8b-8192",
    "gemini-1.5-pro":        "llama-3.3-70b-versatile",
}

def _to_groq_model(gemini_model: str) -> str:
    return _GROQ_MODEL_MAP.get(gemini_model, "llama-3.3-70b-versatile")


# ── Rate-limit detector ─────────────────────────────────────────────────────
_RATE_LIMIT_KEYWORDS = (
    "429", "quota", "rate limit", "rate_limit",
    "exceeded", "too many", "unavailable",
    "overloaded", "503", "resource_exhausted",
)

def _is_rate_limit_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(kw in msg for kw in _RATE_LIMIT_KEYWORDS)


# ── Groq fallback ───────────────────────────────────────────────────────────
def _generate_with_groq(
    prompt: str,
    gemini_model: str,
    temperature: float,
    response_schema: Optional[Type[BaseModel]] = None,
) -> dict[str, Any]:
    """Call Groq. Injects schema instructions when response_schema is given."""
    try:
        from groq import Groq  # pip install groq
    except ImportError:
        raise ImportError(
            "The 'groq' package is not installed. Run: pip install groq"
        )

    groq_key = os.environ.get("GROQ_API_KEY", "")
    if not groq_key or groq_key == "your_groq_api_key_here":
        raise EnvironmentError(
            "GROQ_API_KEY is not set. Add it to your .env file to enable "
            "automatic Groq fallback when Gemini hits rate limits."
        )

    groq_model = _to_groq_model(gemini_model)

    # Inject schema hint so Groq returns valid JSON
    full_prompt = prompt
    if response_schema is not None:
        schema_json = json.dumps(response_schema.model_json_schema(), indent=2)
        full_prompt = (
            f"{prompt}\n\n"
            f"IMPORTANT: Your entire response must be a single valid JSON object "
            f"that strictly follows this JSON Schema. Output ONLY the JSON — no "
            f"markdown fences, no explanatory text, just the raw JSON object.\n\n"
            f"JSON Schema:\n{schema_json}"
        )

    client = Groq(api_key=groq_key)
    completion = client.chat.completions.create(
        model=groq_model,
        messages=[{"role": "user", "content": full_prompt}],
        temperature=temperature,
        max_tokens=4096,
    )

    text = completion.choices[0].message.content or ""
    # Strip markdown fences if the model wrapped its output anyway
    text = re.sub(r"^```(?:json)?\s*", "", text.strip(), flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text.strip())

    return {
        "text":       text.strip(),
        "provider":   "groq",
        "groq_model": groq_model,
    }


# ── Public API ───────────────────────────────────────────────────────────────
def generate_text(
    prompt: str,
    *,
    model: str = "gemini-2.0-flash",
    temperature: float = 0.1,
    response_schema: Optional[Type[BaseModel]] = None,
) -> dict[str, Any]:
    """
    Generate text with automatic Gemini → Groq fallback.

    Parameters
    ----------
    prompt          : The user / system prompt.
    model           : Gemini model name (default: gemini-2.0-flash).
    temperature     : Sampling temperature (default: 0.1).
    response_schema : Optional Pydantic model — enables constrained JSON output
                      on Gemini and schema-injected JSON on Groq.

    Returns
    -------
    dict with keys:
        text      — raw string response
        provider  — "gemini" | "groq"
        groq_model — Groq model name (only when provider == "groq")
    """
    api_key = os.environ.get("GEMINI_API_KEY", "")

    # ── Attempt 1: Gemini ────────────────────────────────────────────────────
    if api_key:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=api_key)

            config_kwargs: dict[str, Any] = {
                "temperature": temperature,
                "response_mime_type": "application/json",
            }
            if response_schema is not None:
                config_kwargs["response_schema"] = response_schema

            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            return {
                "text":     response.text.strip(),
                "provider": "gemini",
            }

        except Exception as gemini_exc:
            if not _is_rate_limit_error(gemini_exc):
                # Not a quota error — re-raise immediately, don't try Groq
                raise

            print(
                f"[LLM Fallback] Gemini '{model}' hit quota/rate-limit "
                f"({gemini_exc}). Switching to Groq automatically..."
            )
            # Fall through to Groq ↓

    else:
        print("[LLM Client] GEMINI_API_KEY not set — going directly to Groq.")

    # ── Attempt 2: Groq ──────────────────────────────────────────────────────
    try:
        return _generate_with_groq(prompt, model, temperature, response_schema)
    except Exception as groq_exc:
        raise RuntimeError(
            f"Both AI providers failed.\n"
            f"  Groq error: {groq_exc}"
        ) from groq_exc
