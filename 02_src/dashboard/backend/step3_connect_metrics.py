"""
STEP 3 — Connect Inference Outputs to Metric Notebooks
=======================================================
Usage in every metric notebook:
    from step3_connect_metrics import load_inference_outputs, InferenceOutput
    samples = load_inference_outputs()
"""

from dataclasses import dataclass
from typing import List
from database import load_df


@dataclass
class InferenceOutput:
    # ── from Step 1 (dataset) ─────────────────────────
    sample_id:       str
    input_prompt:    str
    expected_output: str
    task_type:       str
    difficulty:      str
    topic:           str
    context:         str
    # ── from Step 2 (inference) ───────────────────────
    model_name:      str
    model_response:  str
    latency_ms:      float
    system_prompt:   str
    prompt_version:  str    # ← tracks which prompt version produced this


def load_inference_outputs() -> List[InferenceOutput]:
    """
    Loads inference_outputs from SQLite.
    Returns List[InferenceOutput] ready for all 4 metrics.
    """
    df      = load_df("inference_outputs")
    samples = []

    for _, row in df.iterrows():
        samples.append(InferenceOutput(
            sample_id=       str(row["sample_id"]),
            input_prompt=    str(row["input_prompt"]),
            expected_output= str(row["expected_output"]),
            task_type=       str(row["task_type"]),
            difficulty=      str(row["difficulty"]),
            topic=           str(row["topic"]),
            context=         str(row["context"]) if str(row["context"]) != "nan" else "",
            model_name=      str(row["model_name"]),
            model_response=  str(row["model_response"]),
            latency_ms=      float(row["latency_ms"]),
            system_prompt=   str(row["system_prompt"]),
            prompt_version=  str(row["prompt_version"]),
        ))

    print(f"✅ Loaded {len(samples)} inference outputs")
    print(f"   Models          : {df['model_name'].unique().tolist()}")
    print(f"   Task types      : {df['task_type'].unique().tolist()}")
    print(f"   Prompt versions : {df['prompt_version'].unique().tolist()}")
    print(f"   Samples/model   : {df['sample_id'].nunique()}")
    return samples
