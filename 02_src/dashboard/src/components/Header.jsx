import React from 'react'

export default function Header() {
  return (
    <header style={{
      display: 'flex', alignItems: 'center', gap: 14,
      padding: '12px 28px',
      background: '#ffffff',
      borderBottom: '1px solid var(--border)',
      position: 'sticky', top: 0, zIndex: 100,
      boxShadow: '0 1px 4px rgba(15,23,42,.06)',
    }}>
      <img src="/logo.png" alt="EVAI برهان" style={{ height: 40, width: 40, objectFit: 'contain' }} />
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{
            fontSize: 19, fontWeight: 700, letterSpacing: '-0.03em',
            background: 'var(--grad-brand)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>EVAI</span>
          <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--teal)', fontFamily: 'serif' }}>برهان</span>
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.14em', textTransform: 'uppercase', marginTop: -1 }}>
          LLM Evaluation Platform
        </div>
      </div>

      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
        {[
          { label: 'Metrics',       dot: 'var(--c-relevance)' },
          { label: 'Benchmarking',  dot: 'var(--c-hallucination)' },
          { label: 'Observability', dot: 'var(--c-latency)' },
          { label: 'Optimization',  dot: 'var(--c-toxicity)' },
        ].map(p => (
          <span key={p.label} style={{
            fontSize: 11, padding: '4px 11px', borderRadius: 20,
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
            background: 'rgba(255,255,255,0.03)',
            display: 'flex', alignItems: 'center', gap: 5,
          }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: p.dot, display: 'inline-block' }} />
            {p.label}
          </span>
        ))}
      </div>
    </header>
  )
}
