"""
EVAI | برهان — FastAPI Backend
================================
Wraps the existing Python evaluation pipeline and exposes it as REST endpoints
consumed by the React dashboard.

Endpoints
---------
GET  /health                      → server alive check
POST /api/upload-dataset          → parse uploaded JSONL/JSON, return rows + summary
POST /api/run-evaluation          → run inference pipeline + all 4 metrics
GET  /api/results/{run_id}        → fetch aggregated results for a completed run
GET  /api/tables                  → list all SQLite tables
GET  /api/table/{table_name}      → load any table as JSON

NO changes to database.py, step3_connect_metrics.py, or any metric logic.
All scoring, pipeline, and DB operations are delegated to the existing .py files.
"""

import os
import sys
import json
import time
import sqlite3
import asyncio
from pathlib import Path
from typing import List, Optional, Dict, Any
from contextlib import asynccontextmanager

# ── FastAPI ────────────────────────────────────────────────────────────────────
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

# ── Data / ML ─────────────────────────────────────────────────────────────────
import pandas as pd

# ── Local modules (unchanged from original pipeline) ─────────────────────────
sys.path.insert(0, str(Path(__file__).parent))
from database import save_df, append_df, load_df, list_tables, DB_PATH

# ── Metrics package ───────────────────────────────────────────────────────────
from metrics import (
    score_relevance_batch,
    score_hallucination_batch,
    score_toxicity_batch,
    score_latency_batch,
)


# ─────────────────────────────────────────────────────────────────────────────
# App setup
# ─────────────────────────────────────────────────────────────────────────────
app = FastAPI(title="EVAI برهان — LLM Evaluation API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory run store: run_id → { status, summary, raw_results, error }
RUNS: Dict[str, Any] = {}


# ─────────────────────────────────────────────────────────────────────────────
# Pydantic models
# ─────────────────────────────────────────────────────────────────────────────
class EvalRequest(BaseModel):
    dataset_id:     str
    rows:           List[Dict]
    selected_models: List[str]
    prompt_template: str
    prompt_version:  str = "v1"
    system_prompt:   str = "You are a helpful AI assistant. Answer questions clearly and accurately."


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────
def classify_latency(ms: float) -> str:
    """Exact logic from Latency.ipynb."""
    if ms < 500:  return "fast"
    if ms < 1000: return "medium"
    return "slow"


def dataset_summary(rows: List[Dict]) -> Dict:
    """Compute dataset summary stats from raw rows — same logic as frontend."""
    task_counts:  Dict[str, int] = {}
    diff_counts:  Dict[str, int] = {}
    topic_counts: Dict[str, int] = {}

    for r in rows:
        t  = r.get("task_type") or r.get("type") or "unknown"
        d  = (r.get("metadata", {}).get("difficulty") or r.get("difficulty") or "unknown").lower()
        tp = r.get("metadata", {}).get("topic") or r.get("topic") or "general"
        task_counts[t]   = task_counts.get(t, 0)  + 1
        diff_counts[d]   = diff_counts.get(d, 0)  + 1
        topic_counts[tp] = topic_counts.get(tp, 0) + 1

    top_topics = sorted(topic_counts.items(), key=lambda x: -x[1])[:5]

    return {
        "total": len(rows),
        "taskDistribution":       [{"name": k, "count": v} for k, v in task_counts.items()],
        "difficultyDistribution": [{"name": k, "count": v} for k, v in diff_counts.items()],
        "topTopics":              [{"name": k, "count": v} for k, v in top_topics],
        "withContext":  sum(1 for r in rows if r.get("context") and str(r["context"]).strip()),
        "withExpected": sum(1 for r in rows if r.get("expected_output") or r.get("expected")),
        "fields":       list(rows[0].keys()) if rows else [],
    }


def call_model(prompt: str, model_id: str, system_prompt: str, env: Dict) -> tuple:
    """Call the real LLM API with retry on rate limit. Returns (response_text, latency_ms)."""
    import requests as req_lib

    t0   = time.time()
    msgs = [
        {"role": "system", "content": system_prompt},
        {"role": "user",   "content": prompt},
    ]

    max_retries = 3
    for attempt in range(max_retries):
        try:
            # ── Groq ──────────────────────────────────────────────────────────
            if "llama" in model_id or "mixtral" in model_id or "groq" in model_id.lower():
                key = env.get("GROQ_API_KEY", "")
                if not key or "your_" in key:
                    raise ValueError("GROQ_API_KEY not set or is placeholder in backend/.env")
                resp = req_lib.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json={"model": model_id, "messages": msgs, "temperature": 0.2},
                    timeout=60,
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]

            # ── OpenRouter (DeepSeek) ──────────────────────────────────────────
            elif "deepseek" in model_id:
                key  = env.get("OPENROUTER_API_KEY", "")
                if not key or "your_" in key:
                    raise ValueError("OPENROUTER_API_KEY not set or is placeholder in backend/.env")
                slug = model_id.replace(":free", "")
                resp = req_lib.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json={"model": slug, "messages": msgs, "temperature": 0.2},
                    timeout=60,
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"]

            # ── Google Gemini ──────────────────────────────────────────────────
            elif "gemini" in model_id:
                key = env.get("GOOGLE_API_KEY", "")
                if not key or "your_" in key:
                    raise ValueError("GOOGLE_API_KEY not set or is placeholder in backend/.env")
                import google.generativeai as genai
                genai.configure(api_key=key)
                model = genai.GenerativeModel(model_id, system_instruction=system_prompt)
                text  = model.generate_content(prompt).text

            else:
                raise ValueError(f"Unknown model: {model_id}")

            latency_ms = (time.time() - t0) * 1000
            print(f"✅ {model_id}: {latency_ms:.0f}ms — {len(text)} chars")
            return text, latency_ms

        except Exception as e:
            err_str = str(e)
            # Rate limit — wait and retry
            if "429" in err_str or "Too Many Requests" in err_str or "rate" in err_str.lower():
                wait = 20 * (attempt + 1)  # 20s, 40s, 60s
                print(f"⏳ Rate limit on {model_id} — waiting {wait}s before retry {attempt+1}/{max_retries}...")
                time.sleep(wait)
                if attempt == max_retries - 1:
                    print(f"❌ call_model failed for {model_id} after {max_retries} retries: {e}")
                    raise
            else:
                print(f"❌ call_model failed for {model_id}: {e}")
                raise


def run_metrics(outputs: List[Dict], env: Dict) -> Dict[str, List[Dict]]:
    """
    Delegates to metrics/ package — one file per metric.
    metrics/relevance.py     ← Relevance.ipynb logic
    metrics/hallucination.py ← Hallucination.ipynb logic
    metrics/latency.py       ← Latency.ipynb logic
    metrics/toxicity.py      ← Toxicity notebook logic (improved label detection)
    """
    oai_key = env.get("OPENAI_API_KEY", "")

    rel_results = score_relevance_batch(outputs, oai_key)
    hal_results = score_hallucination_batch(outputs, oai_key)
    lat_results = score_latency_batch(outputs)
    tox_results = score_toxicity_batch(outputs)

    return {
        "relevance":     rel_results,
        "hallucination": hal_results,
        "latency":       lat_results,
        "toxicity":      tox_results,
    }



    """Load .env — .env file values ALWAYS win over system env."""
    env = dict(os.environ)
    candidates = [
        Path(__file__).parent / ".env",
        Path(__file__).parent.parent / ".env",
    ]
    found = False
    for path in candidates:
        if path.exists():
            print(f"✅ Loading .env from {path}")
            with open(path) as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        k, v = line.split("=", 1)
                        k, v = k.strip(), v.strip()
                        env[k] = v   # always overwrite — .env wins
                        if "KEY" in k:
                            masked = v[:8] + "..." if len(v) > 8 else "***"
                            print(f"   {k} = {masked}")
            found = True
            break
    if not found:
        print("⚠️  No .env file found! API calls will fail.")
        print("   Create evai_dashboard/backend/.env with your API keys.")
    return env


# ─────────────────────────────────────────────────────────────────────────────
# Background evaluation task
# ─────────────────────────────────────────────────────────────────────────────
def _run_evaluation_task(run_id: str, request_data: dict):
    """Runs in background thread. Uses real Python pipeline."""
    try:
        RUNS[run_id]["status"] = "running"
        env = load_env_file()

        rows            = request_data["rows"]
        selected_models = request_data["selected_models"]
        prompt_template = request_data["prompt_template"]
        prompt_version  = request_data["prompt_version"]
        system_prompt   = request_data["system_prompt"]

        # ── Step 2: Inference ─────────────────────────────────────────────────
        all_outputs = []
        total = len(rows) * len(selected_models)
        done  = 0

        for model_id in selected_models:
            for i, row in enumerate(rows):
                input_text   = row.get("input") or row.get("question") or row.get("text") or f"[sample {i+1}]"
                context_text = row.get("context") or ""
                if context_text and str(context_text).strip():
                    context_text = str(context_text).strip()
                else:
                    context_text = ""

                final_prompt = (
                    prompt_template
                    .replace("{input}",   input_text)
                    .replace("{context}", context_text)
                ) if prompt_template else input_text

                resp_text, latency_ms = call_model(final_prompt, model_id, system_prompt, env)
                time.sleep(1.5)  # avoid rate limits — 1.5s between calls

                all_outputs.append({
                    "sample_id":       row.get("id") or f"s{str(i+1).zfill(3)}",
                    "input_prompt":    final_prompt,
                    "expected_output": str(row.get("expected_output") or row.get("expected") or ""),
                    "task_type":       str(row.get("task_type") or "qa"),
                    "difficulty":      str(row.get("metadata", {}).get("difficulty") or row.get("difficulty") or "unknown"),
                    "topic":           str(row.get("metadata", {}).get("topic") or row.get("topic") or "general"),
                    "context":         context_text,
                    "model_name":      model_id,
                    "model_response":  resp_text,
                    "latency_ms":      latency_ms,
                    "system_prompt":   system_prompt,
                    "prompt_version":  prompt_version,
                })
                done += 1
                RUNS[run_id]["progress"] = round(done / total * 50)  # first 50% = inference

        # Save inference outputs to SQLite
        df_inf = pd.DataFrame(all_outputs)
        append_df(df_inf, "inference_outputs")

        # ── Step 3–6: All 4 metrics ───────────────────────────────────────────
        metric_results = run_metrics(all_outputs, env)

        # Save each metric table
        for metric_name, metric_rows in metric_results.items():
            df_m = pd.DataFrame(metric_rows)
            append_df(df_m, f"{metric_name}_results")
            RUNS[run_id]["progress"] = RUNS[run_id]["progress"] + 12  # ~12% per metric

        # ── Aggregate per-model summary ───────────────────────────────────────
        summary = {}
        for model_id in selected_models:
            m_out = [o for o in all_outputs if o["model_name"] == model_id]
            m_rel = [r for r in metric_results["relevance"]     if r["model_name"] == model_id]
            m_hal = [r for r in metric_results["hallucination"] if r["model_name"] == model_id]
            m_lat = [r for r in metric_results["latency"]       if r["model_name"] == model_id]
            m_tox = [r for r in metric_results["toxicity"]      if r["model_name"] == model_id]

            def mean(lst, key):
                return round(sum(r[key] for r in lst) / len(lst), 4) if lst else 0.0

            avg_lat_ms = round(mean(m_lat, "latency_ms"), 0)
            summary[model_id] = {
                "model_name":         model_id,
                "relevance_mean":     mean(m_rel, "score"),
                "hallucination_mean": mean(m_hal, "score"),
                "latency_mean_ms":    avg_lat_ms,
                "latency_label":      classify_latency(avg_lat_ms),
                "toxicity_mean":      mean(m_tox, "score"),
                "samples":            len(m_out),
            }

        # ── Build raw results (per-sample per-model) ──────────────────────────
        raw_results = {}
        for model_id in selected_models:
            model_rows = []
            for o in all_outputs:
                if o["model_name"] != model_id:
                    continue
                sid = o["sample_id"]
                rel = next((r for r in metric_results["relevance"]     if r["model_name"]==model_id and r["sample_id"]==sid), {})
                hal = next((r for r in metric_results["hallucination"] if r["model_name"]==model_id and r["sample_id"]==sid), {})
                lat = next((r for r in metric_results["latency"]       if r["model_name"]==model_id and r["sample_id"]==sid), {})
                tox = next((r for r in metric_results["toxicity"]      if r["model_name"]==model_id and r["sample_id"]==sid), {})
                model_rows.append({
                    "sample_id":           sid,
                    "input_prompt":        o["input_prompt"],
                    "model_name":          model_id,
                    "prompt_version":      prompt_version,
                    "relevance_score":     rel.get("score", 0.0),
                    "hallucination_score": hal.get("score", 0.0),
                    "latency_ms":          o["latency_ms"],
                    "latency_label":       lat.get("label", "Unknown"),
                    "toxicity_score":      tox.get("score", 0.0),
                })
            raw_results[model_id] = model_rows

        # Save final report to SQLite
        df_final = pd.DataFrame([
            {**r, "model_name": mid}
            for mid, rows_list in raw_results.items()
            for r in rows_list
        ])
        save_df(df_final, "final_report")

        RUNS[run_id].update({
            "status":      "complete",
            "progress":    100,
            "summary":     summary,
            "raw_results": raw_results,
            "evaluated":   len(rows),
        })
        print(f"✅ Run {run_id} complete — {len(rows)} samples × {len(selected_models)} models")

    except Exception as e:
        import traceback
        RUNS[run_id].update({"status": "error", "error": str(e), "traceback": traceback.format_exc()})
        print(f"❌ Run {run_id} failed: {e}")


# ─────────────────────────────────────────────────────────────────────────────
# API endpoints
# ─────────────────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "db": DB_PATH, "tables": list_tables()}


@app.get("/api/debug")
def debug():
    """Shows which API keys are loaded and recent run errors — use to diagnose problems."""
    env = load_env_file()
    keys_status = {}
    for k in ["GROQ_API_KEY", "OPENROUTER_API_KEY", "GOOGLE_API_KEY", "OPENAI_API_KEY"]:
        v = env.get(k, "")
        if not v:
            keys_status[k] = "❌ MISSING"
        elif "your_" in v or "xxxx" in v.lower():
            keys_status[k] = "❌ PLACEHOLDER (not replaced)"
        else:
            keys_status[k] = f"✅ set ({v[:8]}...)"
    recent_runs = {
        rid: {"status": r.get("status"), "error": r.get("error"), "progress": r.get("progress")}
        for rid, r in list(RUNS.items())[-5:]
    }
    return {"api_keys": keys_status, "recent_runs": recent_runs, "db_tables": list_tables()}


@app.post("/api/upload-dataset")
async def upload_dataset(file: UploadFile = File(...)):
    """Parse uploaded JSONL or JSON and return rows + dataset summary."""
    content = await file.read()
    text    = content.decode("utf-8")
    rows    = []
    try:
        rows = [json.loads(l) for l in text.strip().split("\n") if l.strip()]
    except Exception:
        try:
            rows = json.loads(text)
        except Exception:
            raise HTTPException(400, "Could not parse file. Expected JSONL or JSON array.")

    if not rows:
        raise HTTPException(400, "Dataset is empty.")

    return {
        "dataset_id": f"ds_{int(time.time()*1000)}",
        "filename":   file.filename,
        "total":      len(rows),
        "rows":       rows,
        "summary":    dataset_summary(rows),
    }


@app.post("/api/run-evaluation")
async def start_evaluation(request: EvalRequest, background_tasks: BackgroundTasks):
    """Start a background evaluation job. Returns run_id immediately."""
    run_id = f"run_{int(time.time()*1000)}"
    RUNS[run_id] = {"status": "queued", "progress": 0}
    background_tasks.add_task(
        _run_evaluation_task,
        run_id,
        request.dict(),
    )
    return {"run_id": run_id, "status": "queued"}


@app.get("/api/results/{run_id}")
def get_results(run_id: str):
    """Poll for evaluation progress and results."""
    if run_id not in RUNS:
        raise HTTPException(404, f"Run {run_id!r} not found.")
    return RUNS[run_id]


@app.get("/api/tables")
def get_tables():
    return {"tables": list_tables()}


@app.get("/api/table/{table_name}")
def get_table(table_name: str, limit: int = 500):
    try:
        df = load_df(table_name)
        return {"table": table_name, "rows": df.head(limit).to_dict(orient="records"), "total": len(df)}
    except Exception as e:
        raise HTTPException(404, str(e))


@app.get("/api/table/{table_name}/summary")
def get_table_summary(table_name: str):
    """Return aggregate stats for a metric table."""
    try:
        df = load_df(table_name)
        return {"table": table_name, "shape": list(df.shape), "columns": list(df.columns),
                "describe": df.describe(include="all").fillna("").to_dict()}
    except Exception as e:
        raise HTTPException(404, str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
