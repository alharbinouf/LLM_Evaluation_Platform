import React, { useState } from 'react'
import Header from './components/Header'
import DatasetUploadPanel from './components/DatasetUploadPanel'
import DatasetSummarySidebar from './components/DatasetSummarySidebar'
import EvalConfigPanel from './components/EvalConfigPanel'
import ResultsDashboard from './components/ResultsDashboard'
import {
  getDatasetSummary, runEvaluation, aggregateResults,
  generateConclusion, generateModelExplanations,
} from './api'

export default function App() {
  const [dataset,    setDataset]    = useState(null)
  const [summary,    setSummary]    = useState(null)
  const [isRunning,  setIsRunning]  = useState(false)
  const [progress,   setProgress]   = useState(null)
  const [runs,       setRuns]       = useState([])
  const [activeRunId,setActiveRunId]= useState(null)
  const [showConfig, setShowConfig] = useState(true)

  const activeRun = runs.find(r => r.id === activeRunId) || null

  async function handleDatasetLoaded(result) {
    setDataset(result); setSummary(null)
    setRuns([]); setActiveRunId(null); setShowConfig(true); setProgress(null)
    const s = await getDatasetSummary(result.rows)
    setSummary(s)
  }

  const [runError, setRunError] = useState(null)

  async function handleRunEvaluation({ selectedModels, promptTemplate, promptVersion }) {
    setIsRunning(true); setProgress(0); setRunError(null)
    try {
      const raw = await runEvaluation({ datasetRows: dataset.rows, selectedModels, promptTemplate, promptVersion, onProgress: setProgress })
      const agg = aggregateResults(raw)
      const runId = 'run_' + Date.now()
      const evaluatedCount = (Object.values(raw)[0] || []).length

      const newRun = { id: runId, promptVersion, modelCount: selectedModels.length,
        recordCount: dataset.total, evaluatedCount, summary: agg,
        rawResults: raw, conclusion: null, explanations: null }

      setRuns(prev => [...prev, newRun])
      setActiveRunId(runId)
      setProgress(100)
      setShowConfig(false)

      const [text, exps] = await Promise.all([
        generateConclusion(agg).catch(() => 'Could not generate conclusion.'),
        generateModelExplanations(agg).catch(() => null),
      ])
      setRuns(prev => prev.map(r => r.id === runId ? { ...r, conclusion: text, explanations: exps } : r))
    } catch (e) {
      console.error(e)
      setRunError(e.message)
    } finally {
      setIsRunning(false); setProgress(null)
    }
  }

  function handleNewRun() { setShowConfig(true) }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc' }}>
      <Header />
      <main style={{ flex: 1, padding: '24px 28px', maxWidth: 1440, margin: '0 auto', width: '100%' }}>
        {/* Top row */}
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', marginBottom: 24 }}>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, minWidth: 0 }}>
            <Card><DatasetUploadPanel onDatasetLoaded={handleDatasetLoaded} /></Card>
            <Card>
              {!showConfig && activeRun ? (
                <div style={{ display:'flex', flexDirection:'column', alignItems:'center',
                  justifyContent:'center', height:'100%', gap:16, padding:'28px' }}>
                  <div style={{ width:56, height:56, borderRadius:'50%',
                    background:'linear-gradient(135deg,#22c55e,#16a34a)',
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize:24, boxShadow:'0 4px 16px rgba(22,163,74,.3)' }}>✓</div>
                  <div style={{ fontSize:15, fontWeight:700, color:'#0f172a', textAlign:'center' }}>
                    Run <span style={{ color:'#0891b2' }}>{activeRun.promptVersion}</span> complete
                  </div>
                  <div style={{ fontSize:12, color:'#64748b', textAlign:'center' }}>
                    {activeRun.evaluatedCount} records · {activeRun.modelCount} model{activeRun.modelCount!==1?'s':''}
                  </div>
                  <button onClick={handleNewRun} style={{
                    padding:'10px 22px', borderRadius:10, border:'none',
                    background:'linear-gradient(135deg,#0891b2,#2563eb)', color:'#fff',
                    fontSize:13, fontWeight:700, cursor:'pointer',
                    boxShadow:'0 4px 16px rgba(8,145,178,.3)',
                  }}>+ New Evaluation Run</button>
                  {runs.length > 1 && (
                    <div style={{ fontSize:11, color:'#94a3b8' }}>
                      {runs.length} runs saved — compare below ↓
                    </div>
                  )}
                </div>
              ) : (
                <EvalConfigPanel dataset={dataset} onRunEvaluation={handleRunEvaluation} isRunning={isRunning} />
              )}
            </Card>
          </div>
          <DatasetSummarySidebar summary={summary} evaluatedCount={activeRun?.evaluatedCount ?? null} />
        </div>

        {/* Results */}
        {runError && (
          <div style={{ marginBottom: 20, padding: '14px 18px', borderRadius: 12,
            background: '#fef2f2', border: '1.5px solid #fecaca' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#dc2626', marginBottom: 6 }}>
              ❌ Evaluation Error — check Terminal 1 for details
            </div>
            <pre style={{ fontSize: 11, color: '#7f1d1d', whiteSpace: 'pre-wrap',
              fontFamily: 'var(--font-mono)', lineHeight: 1.6 }}>{runError}</pre>
            <div style={{ marginTop: 10, fontSize: 11, color: '#94a3b8' }}>
              Quick fix: open <code>http://localhost:8000/api/debug</code> in your browser to check API key status.
            </div>
          </div>
        )}
        <Card>
          <ResultsDashboard
            summary={activeRun?.summary || null}
            rawResults={activeRun?.rawResults || null}
            conclusion={activeRun?.conclusion || null}
            explanations={activeRun?.explanations || null}
            conclusionLoading={isRunning || !!(activeRun && !activeRun.conclusion)}
            progress={isRunning ? progress : null}
            runs={runs}
            activeRunId={activeRunId}
            onSelectRun={setActiveRunId}
            onNewRun={runs.length > 0 ? handleNewRun : null}
          />
        </Card>
      </main>

      <footer style={{ padding:'12px 28px', borderTop:'1px solid #e2e8f0',
        display:'flex', justifyContent:'space-between', fontSize:10, color:'#94a3b8',
        background:'#fff' }}>
        <span>EVAI · برهان — LLM Evaluation Platform</span>
        <span>Metrics · Benchmarking · Observability · Optimization</span>
      </footer>
    </div>
  )
}

function Card({ children }) {
  return (
    <div style={{ background:'#fff', border:'1px solid #e2e8f0',
      borderRadius:16, padding:'22px 24px',
      boxShadow:'0 1px 8px rgba(15,23,42,.06)' }}>
      {children}
    </div>
  )
}
