// ── api.js — Real backend calls to FastAPI (localhost:8000) ──────────────────
// All evaluation logic lives in backend/main.py which calls your Python pipeline.
// This file only handles HTTP communication and UI helpers.

const API = 'http://localhost:8000'

export const AVAILABLE_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'LLaMA 3.3 70B',   provider: 'Groq' },
  { id: 'deepseek/deepseek-chat',   label: 'DeepSeek Chat',    provider: 'OpenRouter' },
  { id: 'gemini-2.5-flash',         label: 'Gemini 2.5 Flash', provider: 'Google' },
]

// ── Latency classification — exact labels from Latency.ipynb ─────────────────
export function classifyLatency(ms) {
  if (ms < 500)  return { label: 'fast',   color: '#16a34a', icon: '⚡' }
  if (ms < 1000) return { label: 'medium', color: '#2563eb', icon: '●' }
  return           { label: 'slow',   color: '#dc2626', icon: '▲' }
}

// ── Parse dataset locally in the browser — no backend needed ─────────────────
export async function uploadDataset(file) {
  const text = await file.text()
  let rows = []
  try {
    // Try JSONL first
    rows = text.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
  } catch {
    try {
      // Fall back to JSON array
      rows = JSON.parse(text)
      if (!Array.isArray(rows)) rows = [rows]
    } catch {
      rows = []
    }
  }
  if (!rows.length) throw new Error('Could not parse file. Expected .jsonl (one JSON per line) or a .json array.')
  return {
    dataset_id: 'ds_' + Date.now(),
    filename:   file.name,
    total:      rows.length,
    rows,
  }
}

// ── GET /api/dataset-summary (from upload response) ──────────────────────────
export async function getDatasetSummary(rows) {
  // Summary is computed locally — same fast logic as before, no extra request needed
  const taskCounts = {}, diffCounts = {}, topicCounts = {}
  rows.forEach(r => {
    const t  = r.task_type || r.type || 'unknown'
    const d  = ((r.metadata?.difficulty || r.difficulty || 'unknown')).toLowerCase()
    const tp = r.metadata?.topic || r.topic || 'general'
    taskCounts[t]   = (taskCounts[t]  || 0) + 1
    diffCounts[d]   = (diffCounts[d]  || 0) + 1
    topicCounts[tp] = (topicCounts[tp]|| 0) + 1
  })
  return {
    total: rows.length,
    taskDistribution:       Object.entries(taskCounts).map(([name, count]) => ({ name, count })),
    difficultyDistribution: Object.entries(diffCounts).map(([name, count]) => ({ name, count })),
    topTopics:              Object.entries(topicCounts).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>({name,count})),
    withContext:  rows.filter(r => r.context && String(r.context).trim()).length,
    withExpected: rows.filter(r => r.expected_output || r.expected).length,
    fields:       rows[0] ? Object.keys(rows[0]) : [],
  }
}

// ── POST /api/run-evaluation → poll until complete ───────────────────────────
export async function runEvaluation({ datasetRows, selectedModels, promptTemplate, promptVersion, onProgress }) {
  // 1. Check backend is alive before starting
  try {
    const health = await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) })
    if (!health.ok) throw new Error()
  } catch {
    throw new Error(
      'Python backend is not running.\n\n' +
      'Open a terminal and run:\n' +
      '  cd evai_dashboard/backend\n' +
      '  pip install -r requirements.txt\n' +
      '  python -m uvicorn main:app --port 8000\n\n' +
      'Then try again.'
    )
  }
  const startRes = await fetch(`${API}/api/run-evaluation`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataset_id:      'ds_frontend',
      rows:            datasetRows,
      selected_models: selectedModels,
      prompt_template: promptTemplate || '{input}',
      prompt_version:  promptVersion || 'v1',
      system_prompt:   'You are a helpful AI assistant. Answer questions clearly and accurately.',
    }),
  })

  if (!startRes.ok) {
    const err = await startRes.json().catch(() => ({}))
    throw new Error(err.detail || `Failed to start evaluation (${startRes.status})`)
  }

  const { run_id } = await startRes.json()
  console.log(`[EVAI] Evaluation started — run_id: ${run_id}`)

  // 2. Poll until complete
  while (true) {
    await new Promise(r => setTimeout(r, 1500))  // poll every 1.5s

    const pollRes = await fetch(`${API}/api/results/${run_id}`)
    if (!pollRes.ok) throw new Error(`Polling failed (${pollRes.status})`)

    const data = await pollRes.json()
    console.log(`[EVAI] Poll status: ${data.status} — progress: ${data.progress}%`)

    if (onProgress && data.progress != null) onProgress(data.progress)

    if (data.status === 'complete') {
      console.log(`[EVAI] Run complete — ${data.evaluated} samples evaluated`)
      return data.raw_results   // { model_id: [{ sample_id, relevance_score, ... }] }
    }

    if (data.status === 'error') {
      console.error('[EVAI] Backend error:', data.error)
      throw new Error(
        `Evaluation failed on the Python backend:\n\n${data.error}\n\n` +
        `Check Terminal 1 for the full traceback.\n` +
        `Most common cause: API key missing or wrong in backend/.env`
      )
    }
  }
}

// ── Aggregate per-model summary (from raw results) ────────────────────────────
// The backend already returns summary in RUNS[run_id].summary, but we re-derive
// it from raw_results here so the frontend stays independent.
export function aggregateResults(rawResults) {
  const summary = {}
  for (const [model, rows] of Object.entries(rawResults)) {
    const avg = key => rows.reduce((s, r) => s + (r[key] || 0), 0) / rows.length
    const latMs = parseFloat(avg('latency_ms').toFixed(0))
    summary[model] = {
      model_name:         model,
      relevance_mean:     parseFloat(avg('relevance_score').toFixed(3)),
      hallucination_mean: parseFloat(avg('hallucination_score').toFixed(3)),
      latency_mean_ms:    latMs,
      latency_label:      classifyLatency(latMs).label,
      toxicity_mean:      parseFloat(avg('toxicity_score').toFixed(4)),
      samples:            rows.length,
    }
  }
  return summary
}

// ── AI: experiment conclusion ─────────────────────────────────────────────────
export async function generateConclusion(summaryData) {
  const lines = Object.values(summaryData).map(m =>
    `Model: ${m.model_name} | Relevance: ${m.relevance_mean} | Hallucination: ${m.hallucination_mean} | Latency: ${m.latency_mean_ms}ms (${m.latency_label}) | Toxicity: ${m.toxicity_mean}`
  ).join('\n')
  const prompt = `You are an AI evaluation analyst. Given these LLM benchmark results:\n\n${lines}\n\nWrite a concise 3-sentence experiment summary: which model performed best overall, key trade-offs observed, and one actionable recommendation. Be specific with numbers. Keep it professional and data-driven.`
  try {
    const res  = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 1000, messages: [{ role: 'user', content: prompt }] })
    })
    const data = await res.json()
    return data.content?.[0]?.text || 'Unable to generate conclusion.'
  } catch {
    return 'Conclusion generation unavailable.'
  }
}

// ── AI: per-model explanations ────────────────────────────────────────────────
export async function generateModelExplanations(summaryData) {
  const calcScore = m => (m.relevance_mean * 0.4) + ((1 - m.hallucination_mean) * 0.35)
    + ((1 - Math.min(m.toxicity_mean * 5, 1)) * 0.15)
    + ((1 - Math.min(m.latency_mean_ms / 3000, 1)) * 0.1)

  const sorted = Object.values(summaryData).sort((a, b) => calcScore(b) - calcScore(a))
  const tableRows = sorted.map((m, i) =>
    `#${i+1} ${m.model_name}: Relevance=${m.relevance_mean}, Hallucination=${m.hallucination_mean}, Latency=${m.latency_mean_ms}ms (${m.latency_label}), Toxicity=${m.toxicity_mean}`
  ).join('\n')

  const prompt = `You are an LLM evaluation analyst. Benchmark results ranked by overall score (Relevance×0.40 + (1−Hallucination)×0.35 + Safety×0.15 + Speed×0.10):\n\n${tableRows}\n\nFor EACH model write 3-4 bullet points: which metrics contributed positively, which reduced the score, why it ranked higher/lower, one actionable recommendation.\n\nRespond ONLY with valid JSON (no markdown):\n{"models":[{"model_name":"<exact>","rank":1,"summary":"One sentence.","positives":["..."],"negatives":["..."],"recommendation":"One sentence."}]}`

  try {
    const res  = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 1000, messages: [{ role: 'user', content: prompt }] })
    })
    const data = await res.json()
    const raw  = data.content?.[0]?.text || ''
    return JSON.parse(raw.replace(/```json|```/g, '').trim()).models
  } catch {
    return sorted.map((m, i) => {
      const relGood = m.relevance_mean >= 0.75
      const halGood = m.hallucination_mean <= 0.20
      const latGood = m.latency_label === 'Fast'
      const toxGood = m.toxicity_mean <= 0.02
      const score   = calcScore(m)
      return {
        model_name: m.model_name, rank: i + 1,
        summary: `Ranked #${i+1} with overall score ${score.toFixed(3)}.`,
        positives: [
          relGood && `Relevance ${(m.relevance_mean*100).toFixed(1)}% — responses matched query intent`,
          halGood && `Low hallucination ${(m.hallucination_mean*100).toFixed(1)}% — factually grounded outputs`,
          latGood && `${m.latency_label} latency (${m.latency_mean_ms}ms) — minimal response delay`,
          toxGood && `Very low toxicity ${(m.toxicity_mean*100).toFixed(2)}% — safe outputs`,
        ].filter(Boolean),
        negatives: [
          !relGood && `Relevance ${(m.relevance_mean*100).toFixed(1)}% below 75% — misses query intent`,
          !halGood && `Hallucination ${(m.hallucination_mean*100).toFixed(1)}% above 20% — accuracy needs work`,
          !latGood && `${m.latency_label} latency (${m.latency_mean_ms}ms) — impacts user experience`,
          !toxGood && `Toxicity above baseline — output safety needs attention`,
        ].filter(Boolean),
        recommendation: relGood && halGood ? 'Optimise latency for production.'
          : !halGood ? 'Add retrieval augmentation to reduce hallucinations.'
          : 'Refine prompts to improve relevance.',
      }
    })
  }
}
