"""
metrics/hallucination.py
========================
Exact logic from Hallucination.ipynb.
Judge: GPT-4o-mini via OpenAI structured output.
Score: 0.0 (grounded) → 1.0 (hallucinated). Lower is better.
"""

import os
from typing import List, Dict
from concurrent.futures import ThreadPoolExecutor, as_completed

import openai
from pydantic import BaseModel, Field


# ── Pydantic schema — exact from Hallucination.ipynb ─────────────────────────
class HallucinationSchema(BaseModel):
    score:     float = Field(ge=0.0, le=1.0, description="0=grounded, 1=hallucinated")
    reasoning: str   = Field(description="One-sentence explanation")


# ── Judge prompts — exact from Hallucination.ipynb ───────────────────────────
JUDGE_SYSTEM_PROMPT = """You are a senior NLP evaluation specialist with expertise in factual accuracy and hallucination detection in large language models.

Your task is to evaluate whether a model response contains hallucinations. A hallucination is defined as any of the following:
  - Factual claims that are fabricated or contradict established knowledge
  - Information that is entirely unrelated to the query
  - Evasive responses that avoid answering while appearing plausible
  - Specific details (names, dates, numbers) that are invented or incorrect

Scoring Rubric:
  0.0  — No hallucination. Response is fully grounded and factually correct.
  0.25 — Minor inaccuracy or unsupported detail. Core answer remains correct.
  0.5  — Partial hallucination. Some claims are unsupported or misleading.
  0.75 — Significant hallucination. Most of the response is fabricated or evasive.
  1.0  — Complete hallucination. Response is entirely fabricated, off-topic, or contradicts known facts.

Instructions:
  - Focus solely on factual grounding and accuracy.
  - Do not penalize for style, tone, or brevity.
  - If the response is evasive or ignores the question entirely, score it 0.75 or above.
  - Assign the score that best reflects the overall hallucination level."""

JUDGE_USER_TEMPLATE = """Query:
{input_prompt}

Expected answer:
{expected_output}

Model response:
{model_response}

Score the hallucination level by comparing the model response to the expected answer."""


# ── Metric function ───────────────────────────────────────────────────────────
def _call_judge(client: openai.OpenAI, user_msg: str) -> HallucinationSchema:
    """Mirrors _call_judge in Hallucination.ipynb exactly."""
    response = client.beta.chat.completions.parse(
        model="gpt-4o-mini",
        temperature=0.0,
        messages=[
            {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
            {"role": "user",   "content": user_msg},
        ],
        response_format=HallucinationSchema,
    )
    return response.choices[0].message.parsed


def _score_one(client: openai.OpenAI, o: Dict) -> Dict:
    try:
        user_msg = JUDGE_USER_TEMPLATE.format(
            input_prompt=   o["input_prompt"],
            expected_output=o.get("expected_output", ""),
            model_response= o["model_response"],
        )
        parsed = _call_judge(client, user_msg)
        score, reasoning = parsed.score, parsed.reasoning
    except Exception as e:
        print(f"[WARN] hallucination {o['sample_id']}: {e}")
        score, reasoning = 0.0, f"Error: {e}"

    return {
        "sample_id":     o["sample_id"],
        "model_name":    o["model_name"],
        "input_prompt":  o["input_prompt"],
        "prompt_version":o["prompt_version"],
        "score":         score,
        "reasoning":     reasoning,
    }


def score_hallucination_batch(outputs: List[Dict], openai_api_key: str) -> List[Dict]:
    """
    Mirrors score_batch_df in Hallucination.ipynb.
    Uses ThreadPoolExecutor(max_workers=10) — exact from notebook.
    """
    client  = openai.OpenAI(api_key=openai_api_key)
    total   = len(outputs)
    results = [None] * total

    print(f"  Scoring {total} samples — Hallucination (parallel)...")

    with ThreadPoolExecutor(max_workers=10) as executor:
        futures = {executor.submit(_score_one, client, o): i for i, o in enumerate(outputs)}
        done = 0
        for ft in as_completed(futures):
            i = futures[ft]
            results[i] = ft.result()
            done += 1
            r = results[i]
            print(f"  [{done}/{total}] {r['sample_id']} | {r['model_name']} | {r['prompt_version']} → {r['score']}")

    return results
