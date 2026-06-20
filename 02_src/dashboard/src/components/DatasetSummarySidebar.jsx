import React from 'react'

const TASK_COLORS  = { qa:'#0891b2', QA:'#0891b2', summarization:'#2563eb', rag:'#16a34a', RAG:'#16a34a', unknown:'#94a3b8' }
const DIFF_COLORS  = { easy:'#16a34a', medium:'#2563eb', hard:'#dc2626', unknown:'#94a3b8' }

export default function DatasetSummarySidebar({ summary, evaluatedCount }) {
  const completionRate = (summary && evaluatedCount != null)
    ? Math.round((evaluatedCount / summary.total) * 100)
    : null

  return (
    <aside style={sidebarStyle}>
      <div style={{
        padding: '13px 16px', borderBottom: '1px solid var(--border)',
        background: 'var(--grad-soft)',
      }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>Dataset Insights</div>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>Automatic summary</div>
      </div>

      {!summary ? (
        <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
          <div style={{ fontSize: 26, marginBottom: 8 }}>📊</div>
          Upload a dataset to see<br />automatic insights here.
        </div>
      ) : (
        <div style={{ padding: '0 14px 16px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* ── Evaluation Coverage Block ── */}
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>

            {/* Total Samples */}
            <div style={statRowStyle('#0891b2')}>
              <div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em' }}>Total Samples</div>
                <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)', color: '#0891b2', lineHeight: 1.1 }}>
                  {summary.total}
                </div>
              </div>
              <div style={{ fontSize: 20 }}>📁</div>
            </div>

            {/* Evaluated Samples */}
            <div style={statRowStyle(evaluatedCount != null ? '#2563eb' : '#94a3b8')}>
              <div>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em' }}>Evaluated Samples</div>
                <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)',
                  color: evaluatedCount != null ? '#2563eb' : '#94a3b8', lineHeight: 1.1 }}>
                  {evaluatedCount != null ? evaluatedCount : '—'}
                </div>
              </div>
              <div style={{ fontSize: 20 }}>🔬</div>
            </div>

            {/* Completion Rate */}
            <div style={statRowStyle(completionRate === 100 ? '#16a34a' : completionRate != null ? '#2563eb' : '#94a3b8')}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 4 }}>
                  Completion Rate
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)',
                  color: completionRate === 100 ? '#16a34a' : completionRate != null ? '#2563eb' : '#94a3b8', lineHeight: 1.1 }}>
                  {completionRate != null ? `${completionRate}%` : '—'}
                </div>
                {completionRate != null && (
                  <div style={{ marginTop: 6, height: 4, background: 'var(--bg-hover)', borderRadius: 2 }}>
                    <div style={{
                      height: '100%', borderRadius: 2, transition: 'width .6s ease',
                      width: `${completionRate}%`,
                      background: completionRate === 100 ? '#16a34a' : '#2563eb',
                    }} />
                  </div>
                )}
              </div>
              <div style={{ fontSize: 20 }}>✅</div>
            </div>
          </div>

          {/* ── Task Distribution ── */}
          <Section title="Task Distribution">
            {summary.taskDistribution.map(({ name, count }) => (
              <BarRow key={name} label={name} count={count} total={summary.total}
                color={TASK_COLORS[name] || TASK_COLORS[name?.toLowerCase()] || '#2563eb'} />
            ))}
          </Section>

          {/* ── Difficulty ── */}
          {summary.difficultyDistribution.some(d => d.name !== 'unknown') && (
            <Section title="Difficulty">
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {summary.difficultyDistribution.map(({ name, count }) => (
                  <div key={name} style={{
                    flex: 1, minWidth: 52, padding: '7px 8px', borderRadius: 'var(--r-sm)',
                    border: `1px solid ${DIFF_COLORS[name]||'#94a3b8'}35`,
                    background: `${DIFF_COLORS[name]||'#94a3b8'}10`, textAlign: 'center',
                  }}>
                    <div style={{ fontSize: 16, fontWeight: 700, color: DIFF_COLORS[name]||'var(--text-secondary)',
                      fontFamily: 'var(--font-mono)' }}>{count}</div>
                    <div style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'capitalize', marginTop: 2 }}>{name}</div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* ── Top Topics ── */}
          {summary.topTopics.length > 0 && (
            <Section title="Top Topics">
              {summary.topTopics.map(({ name, count }, i) => (
                <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '3px 0' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--blue)', width: 14 }}>{i+1}</span>
                  <span style={{ flex: 1, fontSize: 11, color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{name}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{count}</span>
                </div>
              ))}
            </Section>
          )}

          {/* ── Schema Fields ── */}
          {summary.fields.length > 0 && (
            <Section title="Schema Fields">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {summary.fields.map(f => (
                  <span key={f} style={{
                    padding: '2px 7px', fontSize: 10, borderRadius: 10,
                    background: 'rgba(37,99,235,.08)', color: 'var(--blue)',
                    border: '1px solid rgba(37,99,235,.15)', fontFamily: 'var(--font-mono)',
                  }}>{f}</span>
                ))}
              </div>
            </Section>
          )}
        </div>
      )}
    </aside>
  )
}

const sidebarStyle = {
  width: 248, flexShrink: 0,
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--r-xl)',
  overflow: 'hidden',
  height: 'fit-content',
  position: 'sticky', top: 72,
  boxShadow: 'var(--shadow-card)',
}

function statRowStyle(color) {
  return {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 14px', borderRadius: 'var(--r)',
    background: 'var(--bg-surface)',
    border: `1px solid ${color}25`,
    boxShadow: `0 1px 4px ${color}10`,
  }
}

function Section({ title, children }) {
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase',
        letterSpacing: '.12em', marginBottom: 9 }}>{title}</div>
      {children}
    </div>
  )
}
function BarRow({ label, count, total, color }) {
  const pct = Math.round((count/total)*100)
  return (
    <div style={{ marginBottom: 7 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ fontSize: 11, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</span>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{count} ({pct}%)</span>
      </div>
      <div style={{ height: 4, background: 'var(--bg-hover)', borderRadius: 2 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 2, transition: 'width .6s ease' }} />
      </div>
    </div>
  )
}
