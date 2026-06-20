# 01_data — Datasets

Place your evaluation dataset here.

## Expected format: JSONL

Each line is one sample:
```json
{"id":"001","input":"What is the capital of France?","expected_output":"Paris","task_type":"qa","context":"","metadata":{"difficulty":"easy","topic":"geography"}}
```

## Fields
| Field | Required | Description |
|---|---|---|
| `id` | ✅ | Unique sample identifier |
| `input` | ✅ | The question or prompt |
| `expected_output` | ✅ | Ground truth answer (used for Hallucination metric) |
| `task_type` | ✅ | `qa`, `summarization`, or `rag` |
| `context` | Optional | Context passage for RAG samples |
| `metadata` | Optional | `{"difficulty": "easy", "topic": "geography"}` |

## Files
- `sample_dataset.jsonl` — 10-sample example for testing
- Place your full dataset here as `Dataset.jsonl`
