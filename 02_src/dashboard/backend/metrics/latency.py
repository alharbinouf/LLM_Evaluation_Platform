"""
metrics/latency.py
==================
Exact logic from Latency.ipynb.
No LLM call needed — reads latency_ms directly from inference output.
Labels: fast < 500ms | medium < 1000ms | slow >= 1000ms
"""

from typing import List, Dict


# ── Label function — exact from Latency.ipynb ────────────────────────────────
def latency_label(ms: float) -> str:
    """Exact thresholds from Latency.ipynb."""
    if ms < 500:  return "fast"
    if ms < 1000: return "medium"
    return "slow"


# ── Batch scorer ──────────────────────────────────────────────────────────────
def score_latency_batch(outputs: List[Dict]) -> List[Dict]:
    """
    Mirrors score_batch_df in Latency.ipynb.
    No API call needed — latency_ms already recorded during inference.
    """
    total   = len(outputs)
    results = []

    print(f"  Scoring {total} samples — Latency (no API needed)...")

    for o in outputs:
        try:
            ms    = float(o["latency_ms"])
            label = latency_label(ms)
            results.append({
                "sample_id":     o["sample_id"],
                "model_name":    o["model_name"],
                "input_prompt":  o["input_prompt"],
                "prompt_version":o["prompt_version"],
                "latency_ms":    ms,
                "label":         label,
                "reasoning":     f"{ms:.1f}ms — {label} response time",
            })
        except Exception as e:
            print(f"[WARN] latency {o['sample_id']}: {e}")
            results.append({
                "sample_id":     o["sample_id"],
                "model_name":    o["model_name"],
                "input_prompt":  o["input_prompt"],
                "prompt_version":o["prompt_version"],
                "latency_ms":    0.0,
                "label":         "unknown",
                "reasoning":     f"Error: {e}",
            })

    return results
