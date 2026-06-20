import React, { useState } from 'react'
import { AVAILABLE_MODELS } from '../api'

const DEFAULT_PROMPT = 'Answer the following question clearly and concisely:\n\n{input}'

export default function EvalConfigPanel({ dataset, onRunEvaluation, isRunning }) {
  const [selectedModels,  setSelectedModels]  = useState([AVAILABLE_MODELS[0].id, AVAILABLE_MODELS[1].id])
  const [promptText,      setPromptText]      = useState(DEFAULT_PROMPT)
  const [promptVersion,   setPromptVersion]   = useState('v1')

  function toggleModel(id) {
    setSelectedModels(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id])
  }

  function handleRun() {
    if (!dataset) return
    onRunEvaluation({
      selectedModels,
      promptTemplate: promptText,
      promptVersion,
    })
  }

  const canRun = dataset && selectedModels.length > 0 && !isRunning

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <SectionLabel number="02" title="Evaluation Configuration" />

      {/* ── Model Selection ── */}
      <div>
        <FieldLabel>Select Models</FieldLabel>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {AVAILABLE_MODELS.map((m, i) => {
            const sel    = selectedModels.includes(m.id)
            const colors = ['#0891b2', '#2563eb', '#16a34a']
            const c      = colors[i] || '#0891b2'
            return (
              <div key={m.id} onClick={() => toggleModel(m.id)} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 12px', borderRadius: 'var(--r)',
                border: `1px solid ${sel ? c : 'var(--border)'}`,
                background: sel ? `${c}0D` : 'var(--bg-input)',
                cursor: 'pointer', transition: 'all .15s',
              }}>
                <div style={{
                  width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                  border: `1.5px solid ${sel ? c : 'var(--border-mid)'}`,
                  background: sel ? c : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 10, color: '#fff', fontWeight: 700,
                }}>{sel && '✓'}</div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 500, color: sel ? c : 'var(--text-primary)' }}>{m.label}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {m.provider} · <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9 }}>{m.id}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── Prompt Version Tag ── */}
      <div>
        <FieldLabel>Prompt Version Tag</FieldLabel>
        <input
          value={promptVersion}
          onChange={e => setPromptVersion(e.target.value)}
          placeholder="e.g. v1, v2, optimized"
          style={inputStyle}
        />
      </div>

      {/* ── Prompt Template (single editable textarea) ── */}
      <div>
        <FieldLabel>Prompt Template</FieldLabel>
        <textarea
          value={promptText}
          onChange={e => setPromptText(e.target.value)}
          rows={5}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: 11, lineHeight: 1.6 }}
        />
        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
          Use <code style={{ color: 'var(--blue)', background: 'rgba(37,99,235,.08)', padding: '1px 4px', borderRadius: 3 }}>{'{input}'}</code> for the question
          and <code style={{ color: 'var(--blue)', background: 'rgba(37,99,235,.08)', padding: '1px 4px', borderRadius: 3 }}>{'{context}'}</code> for RAG samples.
          All <strong>{dataset?.total ?? 0}</strong> records will be evaluated.
        </div>
      </div>

      {/* ── Active Metrics (read-only badges) ── */}
      <div>
        <FieldLabel>Active Metrics</FieldLabel>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { label: 'Relevance',     icon: '🎯', color: 'var(--c-relevance)' },
            { label: 'Hallucination', icon: '🔍', color: 'var(--c-hallucination)' },
            { label: 'Latency',       icon: '⚡', color: 'var(--c-latency)' },
            { label: 'Toxicity',      icon: '🛡',  color: 'var(--c-toxicity)' },
          ].map(m => (
            <div key={m.label} style={{
              padding: '4px 11px', borderRadius: 20, fontSize: 11,
              border: `1px solid ${m.color}40`,
              background: `${m.color}10`, color: m.color,
              display: 'flex', alignItems: 'center', gap: 4,
            }}>{m.icon} {m.label}</div>
          ))}
        </div>
      </div>

      {/* ── Coverage info ── */}
      {dataset && (
        <div style={{
          padding: '9px 13px', borderRadius: 'var(--r-sm)',
          background: 'rgba(37,99,235,.05)', border: '1px solid rgba(37,99,235,.15)',
          fontSize: 11, color: 'var(--text-secondary)',
        }}>
          Will evaluate all{' '}
          <strong style={{ color: 'var(--blue)' }}>{dataset.total}</strong> records
          {' '}across{' '}
          <strong style={{ color: 'var(--blue)' }}>{selectedModels.length || 0}</strong> model{selectedModels.length !== 1 ? 's' : ''}.
          Every record is evaluated regardless of whether it contains context.
        </div>
      )}

      {/* ── Run button ── */}
      <button onClick={handleRun} disabled={!canRun} style={{
        padding: '13px 20px', borderRadius: 'var(--r)', border: 'none',
        background: canRun ? 'var(--grad-brand)' : 'var(--bg-hover)',
        color: canRun ? '#ffffff' : 'var(--text-muted)',
        fontSize: 14, fontWeight: 700, letterSpacing: '.02em',
        cursor: canRun ? 'pointer' : 'not-allowed',
        transition: 'all .2s',
        boxShadow: canRun ? '0 4px 20px rgba(8,145,178,.25)' : 'none',
      }}>
        {isRunning ? '⏳ Running Evaluation…' : '▶  Run Evaluation'}
      </button>

      {!dataset && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: -8 }}>
          Upload a dataset first
        </div>
      )}
    </div>
  )
}

function SectionLabel({ number, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 2 }}>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--blue)', fontWeight: 600 }}>{number}</span>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{title}</span>
      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
    </div>
  )
}
function FieldLabel({ children }) {
  return (
    <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase',
      letterSpacing: '.1em', marginBottom: 7 }}>{children}</div>
  )
}
const inputStyle = {
  width: '100%', padding: '8px 11px', borderRadius: 'var(--r-sm)',
  border: '1px solid var(--border)', background: 'var(--bg-input)',
  color: 'var(--text-primary)', fontSize: 12, outline: 'none',
}
