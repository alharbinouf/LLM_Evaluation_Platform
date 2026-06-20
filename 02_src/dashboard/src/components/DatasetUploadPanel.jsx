import React, { useState, useRef } from 'react'
import { uploadDataset } from '../api'

const FIELD_COLORS = {
  input: '#2DD4BF', expected_output: '#60A5FA', context: '#a78bfa',
  task_type: '#34D399', id: '#94a3b8', metadata: '#FBBF24',
}

export default function DatasetUploadPanel({ onDatasetLoaded }) {
  const [dragging, setDragging]   = useState(false)
  const [loading,  setLoading]    = useState(false)
  const [error,    setError]      = useState(null)
  const [dataset,  setDataset]    = useState(null)
  const [previewPage, setPreviewPage] = useState(0)
  const fileRef = useRef()
  const PER_PAGE = 5

  async function handleFile(file) {
    if (!file) return
    setLoading(true); setError(null)
    try {
      const result = await uploadDataset(file)
      setDataset(result); onDatasetLoaded(result); setPreviewPage(0)
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  const previewRows = dataset?.rows.slice(previewPage * PER_PAGE, (previewPage + 1) * PER_PAGE) || []
  const totalPages  = dataset ? Math.ceil(dataset.rows.length / PER_PAGE) : 0
  const allKeys     = dataset?.rows[0] ? Object.keys(dataset.rows[0]) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SectionLabel number="01" title="Dataset Upload" />

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]) }}
        onClick={() => fileRef.current?.click()}
        style={{
          border: `1.5px dashed ${dragging ? 'var(--teal)' : 'var(--border-mid)'}`,
          borderRadius: 'var(--r-lg)', padding: '28px 20px',
          textAlign: 'center', cursor: 'pointer',
          background: dragging ? 'rgba(37,99,235,.05)' : 'var(--bg-input)',
          transition: 'all .2s',
        }}
      >
        <input ref={fileRef} type="file" accept=".jsonl,.json" className="sr-only"
          onChange={e => handleFile(e.target.files[0])} />
        <div style={{ fontSize: 28, marginBottom: 8 }}>📂</div>
        <div style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: 14 }}>
          {loading ? 'Parsing dataset…' : 'Drop dataset file here'}
        </div>
        <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 3 }}>
          Supports <code style={{ color: 'var(--teal)', fontSize: 11 }}>.jsonl</code> or <code style={{ color: 'var(--teal)', fontSize: 11 }}>.json</code>
        </div>
        {dataset && (
          <div style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'rgba(8,145,178,.08)', border: '1px solid var(--teal-dim)', borderRadius: 20,
            padding: '3px 12px', fontSize: 12, color: 'var(--teal)',
          }}>
            ✓ {dataset.filename} — <strong>{dataset.total}</strong> samples loaded
          </div>
        )}
      </div>

      {error && (
        <div style={{ padding: '9px 13px', borderRadius: 'var(--r-sm)',
          background: 'rgba(248,113,113,.08)', border: '1px solid rgba(248,113,113,.25)',
          color: '#fca5a5', fontSize: 12 }}>⚠ {error}</div>
      )}

      {dataset && allKeys.length > 0 && (
        <div>
          <FieldLabel>Detected Schema Fields</FieldLabel>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {allKeys.map(k => (
              <span key={k} style={{
                padding: '2px 9px', borderRadius: 20, fontSize: 11,
                border: `1px solid ${FIELD_COLORS[k] || 'var(--border)'}50`,
                color: FIELD_COLORS[k] || 'var(--text-secondary)',
                background: `${FIELD_COLORS[k] || '#60A5FA'}12`,
              }}>{k}</span>
            ))}
          </div>
        </div>
      )}

      {dataset && previewRows.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 }}>
            <FieldLabel>Preview ({previewPage*PER_PAGE+1}–{Math.min((previewPage+1)*PER_PAGE, dataset.total)} of {dataset.total})</FieldLabel>
            <div style={{ display: 'flex', gap: 5 }}>
              <PagBtn disabled={previewPage===0} onClick={()=>setPreviewPage(p=>p-1)}>←</PagBtn>
              <PagBtn disabled={previewPage>=totalPages-1} onClick={()=>setPreviewPage(p=>p+1)}>→</PagBtn>
            </div>
          </div>
          <div style={{ overflowX: 'auto', borderRadius: 'var(--r)', border: '1px solid var(--border)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ background: 'var(--bg-hover)' }}>
                  {allKeys.map(k => (
                    <th key={k} style={{ padding: '7px 11px', textAlign: 'left', color: 'var(--text-muted)',
                      fontWeight: 600, letterSpacing: '.05em', fontSize: 10, whiteSpace: 'nowrap',
                      borderBottom: '1px solid var(--border)', textTransform: 'uppercase' }}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)',
                    background: i%2===0 ? 'transparent' : 'rgba(255,255,255,.015)' }}>
                    {allKeys.map(k => {
                      const val = typeof row[k]==='object' ? JSON.stringify(row[k]) : String(row[k]??'')
                      return (
                        <td key={k} title={val} style={{ padding: '6px 11px', color: 'var(--text-secondary)',
                          maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {val}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function SectionLabel({ number, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 2 }}>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--teal)', fontWeight: 600 }}>{number}</span>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{title}</span>
      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
    </div>
  )
}
function FieldLabel({ children }) {
  return <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase',
    letterSpacing: '.1em', marginBottom: 7 }}>{children}</div>
}
function PagBtn({ children, onClick, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      padding: '2px 9px', borderRadius: 'var(--r-sm)', fontSize: 12,
      border: '1px solid var(--border)', background: disabled ? 'transparent' : 'var(--bg-hover)',
      color: disabled ? 'var(--text-muted)' : 'var(--text-secondary)', cursor: disabled ? 'not-allowed' : 'pointer',
    }}>{children}</button>
  )
}
