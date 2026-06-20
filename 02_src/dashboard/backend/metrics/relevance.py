"""
metrics/relevance.py
====================
Exact logic from Relevance.ipynb.
Judge: GPT-4o-mini via OpenAI structured output.
Score: 0.0 (irrelevant) → 1.0 (fully relevant). Higher is better.
"""

import os
from typing import List, Dict
from concurrent.futures import ThreadPoolExecutor, as_completed

import openai
from pydantic import BaseModel, Field


# ── Pydantic schema — exact from Relevance.ipynb ──────────────────────────────
class JudgeResponseSchema(BaseModel):
    score:     float = Field(ge=0.0, le=1.0, description="Relevance score 0.0–1.0")
    reasoning: str   = Field(description="One-sentence explanation")


# ── Judge prompts — exact from Relevance.ipynb ────────────────────────────────
JUDGE_SYSTEM_PROMPT = """You are a senior NLP evaluation specialist with expertise in assessing response quality for large language models.

Your task is to evaluate how well a model response addresses the given query. A high-quality response must directly answer what was asked, cover all key aspects of the question, and avoid introducing irrelevant information.

Evaluation Criteria:
  - Directness    : Does the response directly address the core question?
  - Completeness  : Are all key aspects of the query covered?
  - Focus         : Is the response free from irrelevant or off-topic content?

Scoring Rubric:
  1.0  — Fully answers the query. Direct, complete, and focused.
  0.75 — Mostly answers the query with minor gaps or slight irrelevance.
  0.5  — Partially answers the query. Key aspects are missing or vague.
  0.25 — Minimally addresses the query. Mostly off-topic or incomplete.
  0.0  — Completely fails to address the query. Entirely off-topic.

Instructions:
  - Evaluate strictly based on the query and response provided.
  - Do not assume information beyond what is given.
  - Assign the score that best reflects the overall relevance."""

JUDGE_USER_TEMPLATE = """Query:
{input_prompt}

Model response:
{model_response}

Score the relevance."""


# ── Metric function ───────────────────────────────────────────────────────────
def _call_judge(client: openai.OpenAI, user_msg: str) -> JudgeResponseSchema:
    """Mirrors _call_judge in Relevance.ipynb exactly."""
    response = client.beta.chat.completions.parse(
        model="gpt-4o-mini",
        temperature=0.0,
        messages=[
            {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
            {"role": "user",   "content": user_msg},
        ],
        response_format=JudgeResponseSchema,
    )
    return response.choices[0].message.parsed


def _score_one(client: openai.OpenAI, o: Dict) -> Dict:
    try:
        user_msg = JUDGE_USER_TEMPLATE.format(
            input_prompt=  o["input_prompt"],
            model_response=o["model_response"],
        )
        parsed = _call_judge(client, user_msg)
        score, reasoning = parsed.score, parsed.reasoning
    except Exception as e:
        print(f"[WARN] relevance {o['sample_id']}: {e}")
        score, reasoning = 0.0, f"Error: {e}"

    return {
        "sample_id":     o["sample_id"],
        "model_name":    o["model_name"],
        "input_prompt":  o["input_prompt"],
        "prompt_version":o["prompt_version"],
        "score":         score,
        "reasoning":     reasoning,
    }


def score_relevance_batch(outputs: List[Dict], openai_api_key: str) -> List[Dict]:
    """
    Mirrors score_batch_df in Relevance.ipynb.
    Uses ThreadPoolExecutor(max_workers=10) — exact from notebook.
    """
    client  = openai.OpenAI(api_key=openai_api_key)
    total   = len(outputs)
    results = [None] * total

    print(f"  Scoring {total} samples — Relevance (parallel)...")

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
