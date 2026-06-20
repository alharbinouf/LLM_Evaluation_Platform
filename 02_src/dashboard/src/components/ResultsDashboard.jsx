import React, { useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, LabelList } from 'recharts'
import { classifyLatency } from '../api'

// ── Model colour themes ───────────────────────────────────────────────────────
const THEMES = [
  { color:'#0891b2', soft:'#ecfeff', border:'#a5f3fc', grad:'linear-gradient(135deg,#0891b2,#0284c7)' },
  { color:'#7c3aed', soft:'#f5f3ff', border:'#ddd6fe', grad:'linear-gradient(135deg,#7c3aed,#6d28d9)' },
  { color:'#059669', soft:'#ecfdf5', border:'#a7f3d0', grad:'linear-gradient(135deg,#059669,#047857)' },
  { color:'#d97706', soft:'#fffbeb', border:'#fde68a', grad:'linear-gradient(135deg,#d97706,#b45309)' },
  { color:'#db2777', soft:'#fdf2f8', border:'#fbcfe8', grad:'linear-gradient(135deg,#db2777,#be185d)' },
]
const theme = i => THEMES[i % THEMES.length]

// Metric display config
const M = {
  hallucination: { label:'Hallucination', icon:'🔍', color:'#dc2626', bg:'#fef2f2', border:'#fecaca', note:'↓ lower is better' },
  relevance:     { label:'Relevance',     icon:'🎯', color:'#0891b2', bg:'#ecfeff', border:'#a5f3fc', note:'↑ higher is better' },
  latency:       { label:'Latency',       icon:'⚡', color:'#16a34a', bg:'#f0fdf4', border:'#bbf7d0', note:'Fast preferred' },
  toxicity:      { label:'Toxicity',      icon:'🛡', color:'#7c3aed', bg:'#f5f3ff', border:'#ddd6fe', note:'↓ lower is better' },
  overall:       { label:'Overall Score', icon:'🏆', color:'#d97706', bg:'#fffbeb', border:'#fde68a', note:'↑ higher is better' },
}

function sName(id) {
  if (id.includes('llama'))    return 'LLaMA 3.3'
  if (id.includes('deepseek')) return 'DeepSeek'
  if (id.includes('gemini'))   return 'Gemini 2.5'
  return id.split('/').pop().slice(0, 14)
}

function calcScore(m) {
  return +(
    m.relevance_mean * 0.4
    + (1 - m.hallucination_mean) * 0.35
    + (1 - Math.min(m.toxicity_mean, 1)) * 0.15
    + (1 - Math.min(m.latency_mean_ms / 3000, 1)) * 0.1
  ).toFixed(4)
}

// ── Shared primitives ─────────────────────────────────────────────────────────
const SLabel = ({ children }) => (
  <div style={{ fontSize:10, fontWeight:800, color:'#64748b', textTransform:'uppercase',
    letterSpacing:'.12em', marginBottom:14 }}>{children}</div>
)
const HR = () => <div style={{ height:1, background:'#f1f5f9', margin:'6px 0' }} />

const Badge = ({ v, color, bg, border }) => (
  <span style={{ display:'inline-block', padding:'2px 10px', borderRadius:20,
    fontSize:10, fontWeight:700, fontFamily:'var(--font-mono)', whiteSpace:'nowrap',
    background: bg || `${color}12`, color, border:`1px solid ${border||color+'28'}` }}>{v}</span>
)

function Tip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{ background:'#fff', border:'1px solid #e2e8f0', borderRadius:10,
      padding:'10px 14px', boxShadow:'0 8px 28px rgba(0,0,0,.10)' }}>
      <div style={{ fontSize:11, fontWeight:700, color:'#0f172a', marginBottom:6 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ display:'flex', justifyContent:'space-between', gap:14,
          fontSize:11, color: p.color || p.fill, marginBottom:2 }}>
          <span>{p.name}</span>
          <span style={{ fontFamily:'var(--font-mono)', fontWeight:700 }}>
            {typeof p.value === 'number' ? p.value.toFixed(3) : p.value}
          </span>
        </div>
      ))}
    </div>
  )
}

// ── Progress / empty ──────────────────────────────────────────────────────────
function ProgressView({ progress }) {
  return (
    <div style={{ padding:'72px 20px', textAlign:'center' }}>
      <div style={{ fontSize:32, marginBottom:16 }}>⚙️</div>
      <div style={{ fontSize:15, fontWeight:700, color:'#0f172a', marginBottom:20 }}>
        Evaluating — processing every record…
      </div>
      <div style={{ height:8, background:'#e2e8f0', borderRadius:4,
        maxWidth:420, margin:'0 auto', overflow:'hidden' }}>
        <div style={{ height:'100%', width:`${progress}%`,
          background:'linear-gradient(90deg,#0891b2,#7c3aed)',
          borderRadius:4, transition:'width .25s ease' }} />
      </div>
      <div style={{ fontSize:13, color:'#94a3b8', marginTop:10,
        fontFamily:'var(--font-mono)', fontWeight:600 }}>{progress}%</div>
    </div>
  )
}

function EmptyState() {
  return (
    <div style={{ padding:'80px 20px', textAlign:'center' }}>
      <div style={{ fontSize:48, marginBottom:14 }}>📊</div>
      <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>No evaluation results yet</div>
      <div style={{ fontSize:12, color:'#94a3b8', marginTop:8 }}>
        Upload a dataset and click Run Evaluation above
      </div>
    </div>
  )
}

// ── Coverage strip ────────────────────────────────────────────────────────────
function Coverage({ total, rawResults }) {
  const entries = Object.entries(rawResults || {})
  if (!entries.length) return null
  const evaluated = entries[0][1].length
  const stored    = entries.reduce((s, [, r]) => s + r.length, 0)
  const pct       = total ? Math.round(evaluated / total * 100) : 0
  const ok        = entries.every(([, r]) => r.length === total)

  return (
    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)',
      borderRadius:12, overflow:'hidden',
      border:`1.5px solid ${ok ? '#86efac' : '#fca5a5'}` }}>
      {[
        { label:'Total Samples',     value:total,     color:'#0891b2', bg:'#f8fafc' },
        { label:'Evaluated Samples', value:evaluated, color:'#7c3aed', bg:'#fafafa' },
        { label:'Stored Results',    value:stored,    color:'#059669', bg:'#f8fafc' },
        { label:'Coverage',          value:`${pct}%`, color:ok?'#16a34a':'#dc2626', bg:ok?'#f0fdf4':'#fef2f2' },
      ].map((c, i) => (
        <div key={c.label} style={{ padding:'14px 20px', background:c.bg,
          borderRight: i < 3 ? '1px solid #f1f5f9' : 'none' }}>
          <div style={{ fontSize:9, color:'#94a3b8', textTransform:'uppercase',
            letterSpacing:'.12em', marginBottom:6 }}>{c.label}</div>
          <div style={{ fontSize:28, fontWeight:800, color:c.color,
            fontFamily:'var(--font-mono)' }}>{c.value}</div>
        </div>
      ))}
    </div>
  )
}

// ── Model cards ───────────────────────────────────────────────────────────────
function ModelCards({ models }) {
  const sorted = [...models].sort((a, b) => calcScore(b) - calcScore(a))
  return (
    <div>
      <SLabel>Model Overview</SLabel>
      <div style={{ display:'grid', gridTemplateColumns:`repeat(${Math.min(sorted.length,3)},1fr)`, gap:14 }}>
        {sorted.map((m, i) => {
          const t      = theme(i)
          const score  = calcScore(m)
          const isTop  = i === 0
          const lc     = classifyLatency(m.latency_mean_ms)
          const bars   = [
            { k:'Relevance',     v:m.relevance_mean,     good:true  },
            { k:'Hallucination', v:m.hallucination_mean, good:false },
            { k:'Toxicity',      v:m.toxicity_mean,      good:false },
          ]
          return (
            <div key={m.model_name} style={{ borderRadius:14, overflow:'hidden',
              border:`1.5px solid ${isTop ? t.color : t.border}`,
              boxShadow: isTop ? `0 6px 24px ${t.color}28` : '0 1px 6px rgba(0,0,0,.06)' }}>
              {/* Header */}
              <div style={{ padding:'16px 18px', background:t.grad }}>
                {isTop && (
                  <div style={{ fontSize:9, fontWeight:800, color:'rgba(255,255,255,.75)',
                    textTransform:'uppercase', letterSpacing:'.14em', marginBottom:6 }}>
                    🏆 Top Performer
                  </div>
                )}
                <div style={{ fontSize:16, fontWeight:800, color:'#fff' }}>{sName(m.model_name)}</div>
                <div style={{ fontSize:9, color:'rgba(255,255,255,.65)', marginTop:3,
                  fontFamily:'var(--font-mono)' }}>{m.model_name}</div>
              </div>
              {/* Body */}
              <div style={{ padding:'16px 18px', background:t.soft }}>
                <div style={{ fontFamily:'var(--font-mono)', fontSize:30, fontWeight:800,
                  color:t.color, lineHeight:1 }}>{score.toFixed(3)}</div>
                <div style={{ fontSize:9, color:'#94a3b8', marginBottom:14 }}>overall score</div>
                {bars.map(b => (
                  <div key={b.k} style={{ marginBottom:8 }}>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:3 }}>
                      <span style={{ fontSize:10, color:'#64748b' }}>{b.k}</span>
                      <span style={{ fontSize:10, fontWeight:700, fontFamily:'var(--font-mono)',
                        color: b.good
                          ? (b.v >= 0.75 ? '#16a34a' : b.v >= 0.5 ? '#d97706' : '#dc2626')
                          : (b.v <= 0.15 ? '#16a34a' : b.v <= 0.30 ? '#d97706' : '#dc2626') }}>
                        {(Math.min(b.v, 1) * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div style={{ height:5, background:'#e2e8f0', borderRadius:3 }}>
                      <div style={{ height:'100%', borderRadius:3,
                        width:`${Math.min(b.v, 1) * 100}%`,
                        background: b.good ? t.color : (b.v <= 0.15 ? '#16a34a' : b.v <= 0.30 ? '#d97706' : '#dc2626'),
                        transition:'width .5s ease' }} />
                    </div>
                  </div>
                ))}
                <div style={{ marginTop:10 }}>
                  <Badge v={`${lc.icon} ${lc.label}`} color={lc.color} bg={`${lc.color}10`} border={`${lc.color}30`} />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Overall score bar chart ───────────────────────────────────────────────────
function ScoreChart({ models }) {
  const sorted  = [...models].sort((a, b) => calcScore(b) - calcScore(a))
  const data    = sorted.map((m, i) => ({ name:sName(m.model_name), score:calcScore(m), fill:theme(i).color }))
  return (
    <div>
      <SLabel>Overall Score Comparison</SLabel>
      <div style={{ fontSize:10, color:'#94a3b8', marginBottom:14 }}>
        Score = Relevance×0.40 + (1−Hallucination)×0.35 + Safety×0.15 + Speed×0.10
      </div>
      <div style={{ height:170 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barSize={56} margin={{ top:22, right:16, bottom:4, left:0 }}>
            <XAxis dataKey="name"
              tick={{ fill:'#374151', fontSize:12, fontWeight:600 }}
              axisLine={false} tickLine={false} />
            <YAxis domain={[0, 1]}
              tick={{ fill:'#94a3b8', fontSize:10 }}
              axisLine={false} tickLine={false} width={28} />
            <Tooltip content={<Tip />} cursor={{ fill:'#f8fafc' }} />
            <Bar dataKey="score" radius={[8, 8, 0, 0]}>
              <LabelList dataKey="score" position="top"
                formatter={v => v.toFixed(3)}
                style={{ fontSize:12, fontWeight:800, fill:'#0f172a', fontFamily:'monospace' }} />
              {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ── Cross-model × cross-metric matrix ────────────────────────────────────────
function Matrix({ models }) {
  const sorted = [...models].sort((a, b) => calcScore(b) - calcScore(a))

  const COLS = [
    { id:'hallucination', get:m => m.hallucination_mean,                         invert:true,  fmt:v=>`${(v*100).toFixed(1)}%` },
    { id:'relevance',     get:m => m.relevance_mean,                             invert:false, fmt:v=>`${(v*100).toFixed(1)}%` },
    { id:'latency',       get:m => 1-Math.min(m.latency_mean_ms/3000,1),        invert:false, fmt:(v,m)=>m.latency_label      },
    { id:'toxicity',      get:m => m.toxicity_mean,                              invert:true,  fmt:v=>`${(v*100).toFixed(2)}%` },
    { id:'overall',       get:m => calcScore(m),                                 invert:false, fmt:v=>v.toFixed(3)             },
  ]

  // Per-column best value (for crown marker)
  const bests = {}
  COLS.forEach(col => {
    const vals = sorted.map(m => col.get(m))
    bests[col.id] = col.invert ? Math.min(...vals) : Math.max(...vals)
  })

  // Heat colour: 0 = red, 0.5 = amber, 1 = green
  function heat(h) {
    const stops = [[0,[239,68,68]],[0.4,[251,146,60]],[0.7,[250,204,21]],[1,[34,197,94]]]
    let lo = stops[0], hi = stops[stops.length-1]
    for (let i = 0; i < stops.length-1; i++) {
      if (h >= stops[i][0] && h <= stops[i+1][0]) { lo=stops[i]; hi=stops[i+1]; break }
    }
    const t = lo[0]===hi[0] ? 0 : (h-lo[0])/(hi[0]-lo[0])
    const c = lo[1].map((v,i) => Math.round(v + t*(hi[1][i]-v)))
    return `rgb(${c[0]},${c[1]},${c[2]})`
  }

  function hv(col, m) {
    const raw = col.get(m)
    return col.invert ? 1-raw : raw
  }

  function textColor(h) {
    return h > 0.65 ? '#14532d' : h > 0.35 ? '#78350f' : '#7f1d1d'
  }

  return (
    <div>
      <SLabel>Cross-Model × Cross-Metric Matrix</SLabel>
      <div style={{ fontSize:10, color:'#94a3b8', marginBottom:14 }}>
        All models (rows) × all metrics (columns). 🟢 better · 🟡 moderate · 🔴 needs work. 👑 best in column.
      </div>

      {/* Column headers */}
      <div style={{ display:'grid', gridTemplateColumns:`180px repeat(${COLS.length},1fr)`, gap:4, marginBottom:4 }}>
        <div />
        {COLS.map(col => {
          const meta = M[col.id]
          return (
            <div key={col.id} style={{ padding:'10px 12px', borderRadius:10, textAlign:'center',
              background:meta.bg, border:`1px solid ${meta.border}` }}>
              <div style={{ fontSize:18, marginBottom:3 }}>{meta.icon}</div>
              <div style={{ fontSize:10, fontWeight:800, color:meta.color }}>{meta.label}</div>
              <div style={{ fontSize:8, color:'#94a3b8', marginTop:2 }}>{meta.note}</div>
            </div>
          )
        })}
      </div>

      {/* Data rows */}
      {sorted.map((m, ri) => {
        const t = theme(ri)
        return (
          <div key={m.model_name} style={{ display:'grid',
            gridTemplateColumns:`180px repeat(${COLS.length},1fr)`, gap:4, marginBottom:4 }}>
            {/* Row label */}
            <div style={{ display:'flex', alignItems:'center', gap:10,
              padding:'12px 14px', borderRadius:10,
              background:t.soft, border:`1.5px solid ${t.border}` }}>
              <div style={{ width:28, height:28, borderRadius:'50%', background:t.grad, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center',
                fontSize:11, fontWeight:800, color:'#fff' }}>#{ri+1}</div>
              <div>
                <div style={{ fontSize:12, fontWeight:700, color:t.color }}>{sName(m.model_name)}</div>
                <div style={{ fontSize:8, color:'#94a3b8', fontFamily:'var(--font-mono)' }}>{m.model_name.split('/').pop()}</div>
              </div>
            </div>
            {/* Metric cells */}
            {COLS.map(col => {
              const h    = hv(col, m)
              const bg   = heat(h)
              const raw  = col.get(m)
              const best = raw === bests[col.id]
              const disp = col.id==='latency' ? col.fmt(raw,m) : col.fmt(raw)
              return (
                <div key={col.id} style={{ position:'relative', padding:'12px 10px',
                  borderRadius:10, textAlign:'center',
                  background:bg, border:`1.5px solid ${best ? M[col.id].color : 'transparent'}`,
                  boxShadow: best ? `0 0 0 1px ${M[col.id].color}` : 'none' }}>
                  {best && <div style={{ position:'absolute', top:3, right:5, fontSize:10 }}>👑</div>}
                  <div style={{ fontSize:15, fontWeight:800, color:textColor(h),
                    fontFamily:'var(--font-mono)' }}>{disp}</div>
                </div>
              )
            })}
          </div>
        )
      })}

      {/* Legend */}
      <div style={{ display:'flex', gap:16, marginTop:12, flexWrap:'wrap', alignItems:'center' }}>
        {[[0,'#fee2e2','#fca5a5','Needs work'],[0.45,'#ffedd5','#fdba74','Fair'],[0.65,'#fef9c3','#fde047','Good'],[0.85,'#dcfce7','#86efac','Best']].map(([,bg,border,label]) => (
          <div key={label} style={{ display:'flex', alignItems:'center', gap:6, fontSize:10, color:'#64748b' }}>
            <div style={{ width:18, height:12, borderRadius:3, background:bg, border:`1px solid ${border}` }} />
            {label}
          </div>
        ))}
        <div style={{ fontSize:10, color:'#94a3b8' }}>👑 best in column</div>
      </div>
    </div>
  )
}

// ── Model explanations ────────────────────────────────────────────────────────
function Explanations({ models, explanations, loading }) {
  const sorted = [...models].sort((a, b) => calcScore(b) - calcScore(a))
  const [open, setOpen] = useState(null)

  return (
    <div>
      <SLabel>Why Did Each Model Rank This Way?</SLabel>
      {loading && !explanations && (
        <div style={{ padding:'20px', textAlign:'center', color:'#94a3b8', fontSize:12 }}>
          Generating model explanations…
        </div>
      )}
      <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
        {sorted.map((m, ri) => {
          const t    = theme(ri)
          const exp  = explanations?.find(e => e.model_name === m.model_name)
          const isOpen = open === m.model_name
          const score  = calcScore(m)

          return (
            <div key={m.model_name} style={{ borderRadius:14, overflow:'hidden',
              border:`1.5px solid ${isOpen ? t.color : t.border}`,
              boxShadow: isOpen ? `0 4px 20px ${t.color}18` : '0 1px 4px rgba(0,0,0,.04)',
              transition:'box-shadow .2s' }}>
              {/* Accordion header */}
              <div onClick={() => setOpen(isOpen ? null : m.model_name)}
                style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 18px',
                  background: isOpen ? t.soft : '#fff', cursor:'pointer',
                  borderBottom: isOpen ? `1px solid ${t.border}` : 'none' }}>
                <div style={{ width:36, height:36, borderRadius:'50%', background:t.grad, flexShrink:0,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  fontSize:13, fontWeight:800, color:'#fff' }}>#{ri+1}</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:14, fontWeight:700, color:t.color }}>{sName(m.model_name)}</div>
                  <div style={{ fontSize:11, color:'#64748b', marginTop:2,
                    whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>
                    {exp ? exp.summary : loading ? 'Loading explanation…' : 'Click to expand'}
                  </div>
                </div>
                <div style={{ fontFamily:'var(--font-mono)', fontSize:20, fontWeight:800, color:t.color }}>
                  {score.toFixed(3)}
                </div>
                <div style={{ fontSize:12, color:'#94a3b8', marginLeft:4 }}>{isOpen ? '▲' : '▼'}</div>
              </div>

              {/* Accordion body */}
              {isOpen && (
                <div style={{ padding:'18px', background:t.soft }}>
                  {exp ? (
                    <>
                      {/* Score breakdown */}
                      <div style={{ marginBottom:16, padding:'12px 14px', borderRadius:10,
                        background:'#fff', border:`1px solid ${t.border}` }}>
                        <div style={{ fontSize:10, fontWeight:800, color:'#64748b',
                          textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10 }}>
                          Score Breakdown
                        </div>
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                          {[
                            { label:'Relevance',     contrib:(m.relevance_mean*0.4).toFixed(3),     color:M.relevance.color },
                            { label:'Grounding',     contrib:((1-m.hallucination_mean)*0.35).toFixed(3), color:M.hallucination.color },
                            { label:'Safety',        contrib:((1-Math.min(m.toxicity_mean,1))*0.15).toFixed(3), color:M.toxicity.color },
                            { label:'Speed',         contrib:((1-Math.min(m.latency_mean_ms/3000,1))*0.1).toFixed(3), color:M.latency.color },
                          ].map(c => (
                            <div key={c.label} style={{ textAlign:'center', padding:'8px',
                              borderRadius:8, background:t.soft, border:`1px solid ${t.border}` }}>
                              <div style={{ fontSize:16, fontWeight:800, color:c.color,
                                fontFamily:'var(--font-mono)' }}>{c.contrib}</div>
                              <div style={{ fontSize:9, color:'#94a3b8', marginTop:3 }}>{c.label}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Strengths / Weaknesses */}
                      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:12 }}>
                        <div style={{ padding:'14px', borderRadius:10,
                          background:'#f0fdf4', border:'1px solid #bbf7d0' }}>
                          <div style={{ fontSize:10, fontWeight:800, color:'#16a34a',
                            textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10 }}>
                            ✅ Strengths
                          </div>
                          {exp.positives.map((p, i) => (
                            <div key={i} style={{ display:'flex', gap:8, marginBottom:8,
                              fontSize:12, color:'#14532d', lineHeight:1.5 }}>
                              <span style={{ flexShrink:0, marginTop:1 }}>•</span><span>{p}</span>
                            </div>
                          ))}
                        </div>
                        <div style={{ padding:'14px', borderRadius:10,
                          background:'#fef2f2', border:'1px solid #fecaca' }}>
                          <div style={{ fontSize:10, fontWeight:800, color:'#dc2626',
                            textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10 }}>
                            ⚠️ Weaknesses
                          </div>
                          {exp.negatives.map((n, i) => (
                            <div key={i} style={{ display:'flex', gap:8, marginBottom:8,
                              fontSize:12, color:'#7f1d1d', lineHeight:1.5 }}>
                              <span style={{ flexShrink:0, marginTop:1 }}>•</span><span>{n}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Recommendation */}
                      <div style={{ padding:'12px 16px', borderRadius:10,
                        background:'#fffbeb', border:'1px solid #fde68a' }}>
                        <span style={{ fontSize:10, fontWeight:800, color:'#d97706',
                          textTransform:'uppercase', letterSpacing:'.1em' }}>💡 Recommendation — </span>
                        <span style={{ fontSize:12, color:'#78350f' }}>{exp.recommendation}</span>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize:12, color:'#94a3b8' }}>
                      Explanation not yet available.
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Sample results ────────────────────────────────────────────────────────────
function Samples({ rawResults }) {
  const keys = Object.keys(rawResults)
  const [active, setActive] = useState(keys[0])
  const [expanded, setExpanded] = useState(false)
  const rows  = rawResults[active] || []
  const shown = expanded ? rows : rows.slice(0, 8)

  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <SLabel>Sample-Level Results</SLabel>
        <div style={{ display:'flex', gap:6 }}>
          {keys.map((k, i) => {
            const t = theme(i)
            return (
              <button key={k} onClick={() => setActive(k)} style={{
                padding:'5px 14px', borderRadius:20, fontSize:11, fontWeight:700, cursor:'pointer',
                border:`1.5px solid ${active===k ? t.color : '#e2e8f0'}`,
                background: active===k ? t.soft : '#fff',
                color: active===k ? t.color : '#94a3b8',
              }}>{sName(k)}</button>
            )
          })}
        </div>
      </div>
      <div style={{ border:'1px solid #f1f5f9', borderRadius:12, overflow:'hidden' }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:11 }}>
          <thead>
            <tr style={{ background:'#f8fafc' }}>
              {[
                { h:'ID',            c:'#94a3b8' },
                { h:'Prompt',        c:'#64748b' },
                { h:'Hallucination', c:M.hallucination.color },
                { h:'Relevance',     c:M.relevance.color },
                { h:'Latency',       c:M.latency.color },
                { h:'Toxicity',      c:M.toxicity.color },
              ].map(({h,c}) => (
                <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontWeight:800,
                  fontSize:9, textTransform:'uppercase', letterSpacing:'.1em',
                  color:c, borderBottom:'1px solid #e2e8f0' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => {
              const lc = classifyLatency(row.latency_ms)
              return (
                <tr key={i} style={{ borderBottom:'1px solid #f8fafc',
                  background: i%2===0 ? '#fff' : '#fafafa' }}>
                  <td style={{ padding:'9px 14px', fontFamily:'var(--font-mono)',
                    fontSize:9, color:'#94a3b8' }}>{row.sample_id}</td>
                  <td style={{ padding:'9px 14px', maxWidth:200, overflow:'hidden',
                    textOverflow:'ellipsis', whiteSpace:'nowrap', color:'#475569' }}
                    title={row.input_prompt}>{row.input_prompt}</td>
                  <td style={{ padding:'9px 14px' }}>
                    <Badge v={`${(row.hallucination_score*100).toFixed(0)}%`} color={M.hallucination.color} /></td>
                  <td style={{ padding:'9px 14px' }}>
                    <Badge v={`${(row.relevance_score*100).toFixed(0)}%`} color={M.relevance.color} /></td>
                  <td style={{ padding:'9px 14px' }}>
                    <Badge v={`${lc.icon} ${lc.label}`} color={lc.color} /></td>
                  <td style={{ padding:'9px 14px' }}>
                    <Badge v={`${(row.toxicity_score*100).toFixed(2)}%`} color={M.toxicity.color} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', marginTop:8 }}>
        <span style={{ fontSize:10, color:'#94a3b8' }}>{rows.length} samples evaluated</span>
        {rows.length > 8 && (
          <button onClick={() => setExpanded(e=>!e)} style={{
            fontSize:11, color:'#2563eb', background:'none', border:'none',
            cursor:'pointer', fontWeight:700 }}>
            {expanded ? '▲ Show fewer' : `▼ Show all ${rows.length}`}
          </button>
        )}
      </div>
    </div>
  )
}

// ── Run history ───────────────────────────────────────────────────────────────
function RunHistory({ runs, activeRunId, onSelectRun }) {
  if (runs.length < 2) return null
  return (
    <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
      <span style={{ fontSize:9, color:'#94a3b8', fontWeight:800,
        textTransform:'uppercase', letterSpacing:'.12em' }}>History</span>
      {runs.map((run, i) => {
        const t  = theme(i)
        const on = run.id === activeRunId
        return (
          <button key={run.id} onClick={() => onSelectRun(run.id)} style={{
            padding:'5px 14px', borderRadius:20, fontSize:11, fontWeight:700, cursor:'pointer',
            border:`1.5px solid ${on ? t.color : '#e2e8f0'}`,
            background: on ? t.soft : '#fff', color: on ? t.color : '#94a3b8',
          }}>
            {run.promptVersion}
            <span style={{ color:'#94a3b8', fontSize:9, fontWeight:400 }}> · {run.evaluatedCount} samples</span>
          </button>
        )
      })}
    </div>
  )
}

function CrossRun({ runs }) {
  if (runs.length < 2) return null
  const data = runs.map((run, i) => {
    const ms = Object.values(run.summary)
    return {
      name:          run.promptVersion,
      'No Hallucin.':+(1-ms.reduce((s,m)=>s+m.hallucination_mean,0)/ms.length).toFixed(3),
      Relevance:     +(ms.reduce((s,m)=>s+m.relevance_mean,0)/ms.length).toFixed(3),
      fill:           theme(i).color,
    }
  })
  return (
    <div style={{ padding:'22px 24px', border:'1px solid #e2e8f0', borderRadius:14, background:'#fff' }}>
      <SLabel>Cross-Run Comparison</SLabel>
      <div style={{ height:160 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={4} margin={{ top:4, right:10, bottom:4, left:0 }}>
            <XAxis dataKey="name" tick={{ fill:'#94a3b8', fontSize:11 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0,1]} tick={{ fill:'#94a3b8', fontSize:10 }} axisLine={false} tickLine={false} width={28} />
            <Tooltip content={<Tip />} cursor={{ fill:'#f8fafc' }} />
            <Bar dataKey="No Hallucin." fill="#dc2626" radius={[4,4,0,0]} opacity={.85} />
            <Bar dataKey="Relevance"    fill="#0891b2" radius={[4,4,0,0]} opacity={.85} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

// ── Root export ───────────────────────────────────────────────────────────────
export default function ResultsDashboard({
  summary, rawResults, conclusion, explanations,
  conclusionLoading, progress,
  runs, activeRunId, onSelectRun, onNewRun,
}) {
  if (progress !== null && progress < 100) return <ProgressView progress={progress} />
  if (!summary || !Object.keys(summary).length) return <EmptyState />

  const models       = Object.values(summary)
  const totalSamples = (Object.values(rawResults || {})[0] || []).length
  const expLoading   = conclusionLoading && !explanations

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:30 }}>

      {/* Header */}
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
        <div>
          <div style={{ fontSize:18, fontWeight:800, color:'#0f172a' }}>Evaluation Results</div>
          <div style={{ fontSize:11, color:'#94a3b8', marginTop:3 }}>
            {totalSamples} records evaluated · {models.length} models compared
          </div>
        </div>
        <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap' }}>
          {runs && runs.length >= 2 && (
            <RunHistory runs={runs} activeRunId={activeRunId} onSelectRun={onSelectRun} />
          )}
          {onNewRun && (
            <button onClick={onNewRun} style={{
              padding:'9px 20px', borderRadius:10, border:'none', cursor:'pointer',
              background:'linear-gradient(135deg,#0891b2,#2563eb)', color:'#fff',
              fontSize:12, fontWeight:800, boxShadow:'0 2px 10px rgba(8,145,178,.3)',
            }}>+ New Evaluation Run</button>
          )}
        </div>
      </div>

      {/* 1 Coverage */}
      <Coverage total={totalSamples} rawResults={rawResults} />

      {/* 2 Model cards */}
      <ModelCards models={models} />

      <HR />

      {/* 3 Score bar chart */}
      <ScoreChart models={models} />

      <HR />

      {/* 4 Cross-metric matrix */}
      <Matrix models={models} />

      <HR />

      {/* 5 Per-model explanations */}
      <Explanations models={models} explanations={explanations} loading={expLoading} />

      <HR />

      {/* 6 Sample results */}
      {rawResults && <Samples rawResults={rawResults} />}

      {/* 7 Cross-run comparison */}
      {runs && runs.length >= 2 && <CrossRun runs={runs} />}

      {/* 8 AI Summary */}
      <div style={{ padding:'20px 24px', borderRadius:14,
        background:'linear-gradient(135deg,#eff6ff,#f0fdfa)',
        border:'1.5px solid #bfdbfe' }}>
        <div style={{ fontSize:10, fontWeight:800, color:'#2563eb', textTransform:'uppercase',
          letterSpacing:'.12em', marginBottom:10 }}>✨ AI Experiment Summary</div>
        {conclusionLoading && !conclusion
          ? <div style={{ color:'#94a3b8', fontSize:13 }}>Generating summary…</div>
          : <div style={{ fontSize:13, color:'#334155', lineHeight:1.85 }}>{conclusion}</div>
        }
      </div>
    </div>
  )
}
