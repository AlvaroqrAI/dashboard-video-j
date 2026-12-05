import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/ui/Card'
import { SkeletonTableRows } from '@/components/ui/Skeleton'
import { Tooltip } from '@/components/ui/Tooltip'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

interface CallRow {
  call_id: string
  agent_id: string | null
  agent_name: string | null
  direction: string | null
  from_number: string | null
  to_number: string | null
  duration_ms: number | null
  start_timestamp: string | null
  disconnection_reason: string | null
  recording_url: string | null
  transcript: string | null
  call_summary: string | null
  user_sentiment: string | null
  call_successful: boolean | null
  call_reason: string | null
  is_appointment: boolean | null
}

interface ApptInfo { name: string | null; reason: string | null }

interface AgentOption { retell_agent_id: string | null; name: string }

interface Filters {
  search: string; callId: string; agentId: string; direction: string
  sentiment: string; result: string; fromNumber: string; toNumber: string
  dateFrom: string; dateTo: string
}

const emptyFilters: Filters = { search:'', callId:'', agentId:'', direction:'', sentiment:'', result:'', fromNumber:'', toNumber:'', dateFrom:'', dateTo:'' }
const PAGE_SIZE = 25
const COLS = 'call_id, agent_id, agent_name, direction, from_number, to_number, duration_ms, start_timestamp, disconnection_reason, recording_url, transcript, call_summary, user_sentiment, call_successful, call_reason, is_appointment'

const inp: React.CSSProperties = { width:'100%', background:'#0D0E14', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, padding:'8px 12px', fontSize:12, color:'#F1F0F5', fontFamily:'inherit', outline:'none', boxSizing:'border-box' as const }
const lbl: React.CSSProperties = { fontSize:10, fontWeight:600, color:'#4A4960', textTransform:'uppercase' as const, letterSpacing:'0.1em', marginBottom:5, display:'block' }
const sectionLabel: React.CSSProperties = { fontSize:10, fontWeight:600, color:'#4A4960', textTransform:'uppercase' as const, letterSpacing:'0.1em', marginBottom:8 }
const iconBtn: React.CSSProperties = { width:28, height:28, borderRadius:8, background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', display:'inline-flex', alignItems:'center', justifyContent:'center', color:'#8B8A99', cursor:'pointer', flexShrink:0 }

const detailIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10v4a1 1 0 0 0 1 1h3l4 4V5L7 9H4a1 1 0 0 0-1 1Z"/>
    <path d="M16 8a5 5 0 0 1 0 8"/>
  </svg>
)

function fmtDuration(ms?: number | null) {
  if (!ms) return '—'
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
function fmtDate(iso?: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('es-ES', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })
}
function sanitize(t: string) { return t.replace(/[,()*%\\:]/g, ' ').trim() }

const MOTIVO_CONFIG: { keys: string[]; label: string }[] = [
  { keys: ['aceite','filtro'],           label: 'Cambio aceite/filtro' },
  { keys: ['frenos','pastillas'],        label: 'Frenos' },
  { keys: ['revisión','revision'],       label: 'Revisión' },
  { keys: ['itv'],                       label: 'Revisión ITV' },
  { keys: ['neumático','neumatico','rueda'], label: 'Neumáticos' },
  { keys: ['batería','bateria'],         label: 'Batería' },
  { keys: ['mantenimiento'],             label: 'Mantenimiento' },
  { keys: ['diagnós','diagnostico'],     label: 'Diagnóstico' },
  { keys: ['cita','agendar'],            label: 'Cita' },
]

function getMotivoConfig(transcript: string | null, callReason: string | null) {
  const text = (callReason || transcript || '').toLowerCase()
  if (!text) return null
  for (const m of MOTIVO_CONFIG) {
    if (m.keys.some(k => text.includes(k))) return m
  }
  return null
}

// Un único acento (el morado de marca) graduado por relevancia — no un color por tema.
function durationColor(ms: number | null) {
  if (!ms) return '#4A4960'
  const s = ms / 1000
  if (s < 30) return '#4A4960'
  if (s > 120) return '#34D399'
  return '#F1F0F5'
}

// Semántico, no decorativo: verde/rojo solo para positivo/negativo real.
function sentimentColor(s: string | null) {
  if (s === 'Positive') return '#34D399'
  if (s === 'Negative') return '#F87171'
  return '#8B8A99'
}

export default function Calls() {
  const { user } = useAuth()
  const [rows, setRows] = useState<CallRow[]>([])
  const [agents, setAgents] = useState<AgentOption[]>([])
  const [selected, setSelected] = useState<CallRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const [page, setPage] = useState(0)
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [applied, setApplied] = useState<Filters>(emptyFilters)
  const [apptInfo, setApptInfo] = useState<Record<string, ApptInfo>>({})
  const [showDateMenu, setShowDateMenu] = useState(false)
  const [hoverInfo, setHoverInfo] = useState<{ phone: string; x: number; y: number } | null>(null)
  const dateMenuRef = useRef<HTMLDivElement>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedCallId = searchParams.get('call')
  const openedFromLink = useRef(false)

  // Enlace directo desde el Inicio ("Por llamar"): /calls?call=<id> abre esa llamada.
  useEffect(() => {
    if (!user || !linkedCallId) return
    supabase.from('call_logs').select(COLS).eq('user_id', user.id).eq('call_id', linkedCallId).maybeSingle()
      .then(({ data }) => { if (data) { openedFromLink.current = true; setSelected(data as CallRow) } })
  }, [user, linkedCallId])

  // Al cerrar ese detalle se quita el enlace, para que no se vuelva a abrir al recargar.
  useEffect(() => {
    if (!selected && openedFromLink.current) {
      openedFromLink.current = false
      setSearchParams({}, { replace: true })
    }
  }, [selected, setSearchParams])

  useEffect(() => {
    if (!user) return
    supabase.from('agents').select('retell_agent_id, name').eq('user_id', user.id)
      .then(({ data }) => setAgents((data ?? []) as AgentOption[]))
  }, [user])

  // Nombre y motivo real de la cita (si la llamada terminó en una reserva) — consulta aislada
  // y con captura silenciosa: si falla, la tabla de llamadas sigue funcionando igual.
  useEffect(() => {
    if (!user) return
    const ids = rows.map(r => r.call_id).filter(Boolean)
    if (ids.length === 0) { setApptInfo({}); return }
    let cancelled = false
    supabase.from('appointments').select('call_id, client_name, reason')
      .eq('user_id', user.id).in('call_id', ids)
      .then(({ data }) => {
        if (cancelled || !data) return
        const map: Record<string, ApptInfo> = {}
        for (const a of data as { call_id: string | null; client_name: string | null; reason: string | null }[]) {
          if (a.call_id) map[a.call_id] = { name: a.client_name, reason: a.reason }
        }
        setApptInfo(map)
      }, () => {})
    return () => { cancelled = true }
  }, [user, rows])

  useEffect(() => {
    const t = setTimeout(() => { setApplied(filters); setPage(0) }, 350)
    return () => clearTimeout(t)
  }, [filters])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const run = async () => {
      setLoading(true); setError(null)
      let q = supabase.from('call_logs').select(COLS, { count:'estimated' })
        .eq('user_id', user.id).order('start_timestamp', { ascending:false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
      if (applied.agentId) q = q.eq('agent_id', applied.agentId)
      if (applied.direction) q = q.eq('direction', applied.direction)
      if (applied.sentiment) q = q.eq('user_sentiment', applied.sentiment)
      if (applied.result === 'success') q = q.eq('call_successful', true)
      if (applied.result === 'fail') q = q.eq('call_successful', false)
      if (applied.callId) q = q.ilike('call_id', `%${applied.callId}%`)
      if (applied.fromNumber) q = q.ilike('from_number', `%${applied.fromNumber}%`)
      if (applied.toNumber) q = q.ilike('to_number', `%${applied.toNumber}%`)
      if (applied.dateFrom) q = q.gte('start_timestamp', new Date(`${applied.dateFrom}T00:00:00`).toISOString())
      if (applied.dateTo) q = q.lte('start_timestamp', new Date(`${applied.dateTo}T23:59:59.999`).toISOString())
      const term = sanitize(applied.search)
      if (term) q = q.or([`call_id.ilike.*${term}*`,`agent_name.ilike.*${term}*`,`from_number.ilike.*${term}*`,`to_number.ilike.*${term}*`,`call_summary.ilike.*${term}*`].join(','))
      const { data, error, count } = await q
      if (cancelled) return
      if (error) { setError(error.message); setRows([]) }
      else { setRows((data ?? []) as CallRow[]); setCount(count ?? null) }
      setLoading(false)
    }
    void run()
    return () => { cancelled = true }
  }, [user, applied, page])

  function setFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters(f => ({ ...f, [key]: value }))
  }

  useEffect(() => {
    if (!selected) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setSelected(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected])

  const selectedIndex = selected ? rows.findIndex(r => r.call_id === selected.call_id) : -1
  const goPrev = () => { if (selectedIndex > 0) setSelected(rows[selectedIndex - 1]) }
  const goNext = () => { if (selectedIndex >= 0 && selectedIndex < rows.length - 1) setSelected(rows[selectedIndex + 1]) }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) setShowDateMenu(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function applyDatePreset(days: number | 'month' | null) {
    if (days === null) { setFilters(f => ({ ...f, dateFrom: '', dateTo: '' })); setShowDateMenu(false); return }
    const to = new Date()
    const from = days === 'month' ? new Date(to.getFullYear(), to.getMonth(), 1) : new Date(Date.now() - days * 86400000)
    setFilters(f => ({ ...f, dateFrom: from.toISOString().split('T')[0], dateTo: to.toISOString().split('T')[0] }))
    setShowDateMenu(false)
  }

  function dateRangeLabel() {
    const short = (d: string) => d.split('-').reverse().slice(0, 2).join('/')
    if (!filters.dateFrom && !filters.dateTo) return 'Todo el histórico'
    if (filters.dateFrom && filters.dateTo) return `${short(filters.dateFrom)} – ${short(filters.dateTo)}`
    if (filters.dateFrom) return `Desde ${short(filters.dateFrom)}`
    return `Hasta ${short(filters.dateTo)}`
  }

  const phoneHistory = useMemo(() => {
    if (!hoverInfo) return []
    return rows.filter(r => r.from_number === hoverInfo.phone)
  }, [hoverInfo, rows])

  const activeFilters = useMemo(() => Object.values(filters).some(v => v !== ''), [filters])
  const hasNext = rows.length === PAGE_SIZE
  const rangeStart = count === 0 ? 0 : page * PAGE_SIZE + 1
  const rangeEnd = page * PAGE_SIZE + rows.length

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
      <PageHeader title="Llamadas" subtitle="Historial con grabaciones y transcripciones" />

      {error && (
        <div style={{ background:'rgba(248,113,113,0.1)', border:'1px solid rgba(248,113,113,0.3)', borderRadius:10, padding:'10px 16px', fontSize:12, color:'#F87171' }}>{error}</div>
      )}

      {/* Filtros */}
      <div style={{ background:'#181922', border:'1px solid rgba(255,255,255,0.06)', borderRadius:16, padding:20 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
          <span style={{ fontSize:10, fontWeight:700, color:'#4A4960', textTransform:'uppercase', letterSpacing:'0.12em' }}>Filtros</span>
          {activeFilters && (
            <button type="button" onClick={() => setFilters(emptyFilters)} style={{ background:'none', border:'none', fontSize:11, fontWeight:600, color:'#9B8FEF', cursor:'pointer', fontFamily:'inherit' }}>Limpiar filtros</button>
          )}
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:12 }}>
          <div style={{ gridColumn:'span 2' }}>
            <span style={lbl}>Búsqueda general</span>
            <input style={inp} value={filters.search} onChange={e => setFilter('search', e.target.value)} placeholder="ID, agente, números, resumen…" />
          </div>
          <div>
            <span style={lbl}>ID de la llamada</span>
            <input style={inp} value={filters.callId} onChange={e => setFilter('callId', e.target.value)} placeholder="call_..." />
          </div>
          <div>
            <span style={lbl}>Agente</span>
            <select style={inp} value={filters.agentId} onChange={e => setFilter('agentId', e.target.value)}>
              <option value="">Todos</option>
              {agents.map(a => <option key={a.retell_agent_id ?? a.name} value={a.retell_agent_id ?? ''}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <span style={lbl}>Dirección</span>
            <select style={inp} value={filters.direction} onChange={e => setFilter('direction', e.target.value)}>
              <option value="">Todas</option>
              <option value="inbound">Entrante</option>
              <option value="outbound">Saliente</option>
            </select>
          </div>
          <div>
            <span style={lbl}>Sentimiento</span>
            <select style={inp} value={filters.sentiment} onChange={e => setFilter('sentiment', e.target.value)}>
              <option value="">Todos</option>
              <option value="Positive">Positivo</option>
              <option value="Neutral">Neutral</option>
              <option value="Negative">Negativo</option>
              <option value="Unknown">Desconocido</option>
            </select>
          </div>
          <div>
            <span style={lbl}>Resultado</span>
            <select style={inp} value={filters.result} onChange={e => setFilter('result', e.target.value)}>
              <option value="">Todos</option>
              <option value="success">Éxito</option>
              <option value="fail">Fallo</option>
            </select>
          </div>
          <div>
            <span style={lbl}>Nº origen</span>
            <input style={inp} value={filters.fromNumber} onChange={e => setFilter('fromNumber', e.target.value)} placeholder="+34…" />
          </div>
          <div>
            <span style={lbl}>Nº destino</span>
            <input style={inp} value={filters.toNumber} onChange={e => setFilter('toNumber', e.target.value)} placeholder="+34…" />
          </div>
          <div style={{ gridColumn:'span 2', position:'relative' }} ref={dateMenuRef}>
            <span style={lbl}>Fecha</span>
            <button type="button" onClick={() => setShowDateMenu(v => !v)}
              style={{ ...inp, display:'flex', alignItems:'center', gap:8, cursor:'pointer', textAlign:'left' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink:0, opacity:0.6 }}><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
              {dateRangeLabel()}
            </button>

            {showDateMenu && (
              <div style={{ position:'absolute', top:'calc(100% + 6px)', left:0, zIndex:30, background:'#1E1F2B', border:'1px solid rgba(255,255,255,0.1)', borderRadius:10, padding:14, width:280, boxShadow:'0 12px 32px rgba(0,0,0,0.4)' }}>
                <div style={{ display:'flex', flexDirection:'column', gap:2, marginBottom:12 }}>
                  {[
                    { label:'Todo el histórico', action: () => applyDatePreset(null) },
                    { label:'Hoy', action: () => applyDatePreset(0) },
                    { label:'Últimos 7 días', action: () => applyDatePreset(7) },
                    { label:'Últimos 30 días', action: () => applyDatePreset(30) },
                    { label:'Últimos 90 días', action: () => applyDatePreset(90) },
                    { label:'Este mes', action: () => applyDatePreset('month') },
                  ].map(opt => (
                    <button key={opt.label} type="button" onClick={opt.action}
                      style={{ textAlign:'left', background:'none', border:'none', borderRadius:6, padding:'7px 9px', fontSize:12, color:'#F1F0F5', cursor:'pointer', fontFamily:'inherit' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.05)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'none')}>
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div style={{ borderTop:'1px solid rgba(255,255,255,0.06)', paddingTop:12, display:'flex', gap:8 }}>
                  <div style={{ flex:1 }}>
                    <span style={{ ...lbl, marginBottom:4 }}>Desde</span>
                    <input type="date" style={{ ...inp, padding:'6px 8px', fontSize:11 }} value={filters.dateFrom} max={filters.dateTo || undefined} onChange={e => setFilter('dateFrom', e.target.value)} />
                  </div>
                  <div style={{ flex:1 }}>
                    <span style={{ ...lbl, marginBottom:4 }}>Hasta</span>
                    <input type="date" style={{ ...inp, padding:'6px 8px', fontSize:11 }} value={filters.dateTo} min={filters.dateFrom || undefined} onChange={e => setFilter('dateTo', e.target.value)} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <SkeletonTableRows rows={8} cols={7} />
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>

          {/* Tabla */}
          <div style={{ background:'#181922', border:'1px solid rgba(255,255,255,0.06)', borderRadius:16, overflow:'hidden' }}>
            {rows.length === 0 ? (
              <div style={{ padding:'32px 24px', fontSize:12, color:'#4A4960', textAlign:'center' }}>Ninguna llamada coincide con los filtros.</div>
            ) : (
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <thead>
                  <tr style={{ borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
                    {['Motivo','Teléfono','Duración','Fecha','Cita agendada','Estado',''].map(h => (
                      <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:10, fontWeight:600, color:'#4A4960', textTransform:'uppercase', letterSpacing:'0.1em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(c => {
                    const appt = apptInfo[c.call_id]
                    const motivo = appt?.reason || getMotivoConfig(c.transcript, c.call_reason)?.label
                    return (
                    <tr key={c.call_id} onClick={() => setSelected(c)}
                      style={{ borderBottom:'1px solid rgba(255,255,255,0.04)', cursor:'pointer', background: selected?.call_id === c.call_id ? 'rgba(124,111,224,0.08)' : 'transparent', transition:'background 0.1s' }}>
                      <td style={{ padding:'12px 16px', fontSize:12, color:'#F1F0F5' }}>
                        {motivo ?? <span style={{ color:'#4A4960' }}>—</span>}
                      </td>
                      <td style={{ padding:'12px 16px' }}
                        onMouseEnter={e => { if (c.from_number) { const r = e.currentTarget.getBoundingClientRect(); setHoverInfo({ phone: c.from_number, x: r.left, y: r.bottom + 6 }) } }}
                        onMouseLeave={() => setHoverInfo(null)}>
                        <div style={{ fontSize:12, color:'#F1F0F5', fontFamily:'monospace' }}>{c.from_number || '—'}</div>
                        {appt?.name && <div style={{ fontSize:11, color:'#8B8A99', marginTop:2 }}>{appt.name}</div>}
                      </td>
                      <td style={{ padding:'12px 16px', fontSize:13, fontWeight:700, color: durationColor(c.duration_ms) }}>{fmtDuration(c.duration_ms)}</td>
                      <td style={{ padding:'12px 16px', fontSize:12, color:'#8B8A99' }}>{fmtDate(c.start_timestamp)}</td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12, fontWeight:500, color: c.is_appointment ? '#34D399' : '#4A4960' }}>
                          {c.is_appointment && <span style={{ width:5, height:5, borderRadius:'50%', background:'#34D399', display:'inline-block' }}/>}
                          {c.is_appointment ? 'Sí' : 'No'}
                        </span>
                      </td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12, fontWeight:500,
                          color: c.call_successful == null ? '#4A4960' : c.call_successful ? '#34D399' : '#F87171' }}>
                          {c.call_successful != null && <span style={{ width:5, height:5, borderRadius:'50%', background: c.call_successful ? '#34D399' : '#F87171', display:'inline-block' }}/>}
                          {c.call_successful == null ? '—' : c.call_successful ? 'Efectiva' : 'Fallida'}
                        </span>
                      </td>
                      <td style={{ padding:'12px 16px' }}>
                        <Tooltip label="Ver detalle">
                          <button type="button" aria-label="Ver detalle" onClick={e => { e.stopPropagation(); setSelected(c) }} style={iconBtn}>
                            {detailIcon}
                          </button>
                        </Tooltip>
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Hover card: historial de este número en la página actual */}
          {hoverInfo && phoneHistory.length > 1 && (
            <div style={{ position:'fixed', left: hoverInfo.x, top: hoverInfo.y, zIndex:40, background:'#1E1F2B', border:'1px solid rgba(255,255,255,0.1)', borderRadius:10, padding:12, width:260, boxShadow:'0 12px 32px rgba(0,0,0,0.4)', pointerEvents:'none' }}>
              <div style={{ fontSize:10, fontWeight:600, color:'#4A4960', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:8 }}>
                {phoneHistory.length} llamadas de este número (en esta página)
              </div>
              {phoneHistory.slice(0, 4).map(h => (
                <div key={h.call_id} style={{ display:'flex', justifyContent:'space-between', gap:8, padding:'5px 0', borderBottom:'1px solid rgba(255,255,255,0.05)', fontSize:11.5 }}>
                  <span style={{ color:'#C4C3D0', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                    {apptInfo[h.call_id]?.reason || getMotivoConfig(h.transcript, h.call_reason)?.label || 'Sin motivo'}
                  </span>
                  <span style={{ color:'#4A4960', flexShrink:0 }}>{fmtDate(h.start_timestamp)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Paginación */}
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <span style={{ fontSize:11, color:'#4A4960' }}>
              {rows.length > 0 ? `${rangeStart}–${rangeEnd}${count != null ? ` de ~${count.toLocaleString('es-ES')}` : ''}` : '0 resultados'}
            </span>
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <button type="button" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0 || loading}
                style={{ background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8, padding:'6px 16px', fontSize:12, fontWeight:600, color:'#F1F0F5', cursor:'pointer', fontFamily:'inherit', opacity: page === 0 || loading ? 0.3 : 1 }}>
                ← Anterior
              </button>
              <span style={{ fontSize:12, color:'#8B8A99', minWidth:20, textAlign:'center' }}>{page + 1}</span>
              <button type="button" onClick={() => setPage(p => p + 1)} disabled={!hasNext || loading}
                style={{ background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8, padding:'6px 16px', fontSize:12, fontWeight:600, color:'#F1F0F5', cursor:'pointer', fontFamily:'inherit', opacity: !hasNext || loading ? 0.3 : 1 }}>
                Siguiente →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de detalle */}
      {selected && (
        <div onClick={() => setSelected(null)}
          style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.6)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:50, padding:20 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width:'100%', maxWidth:640, maxHeight:'88vh', overflowY:'auto', background:'#181922', border:'1px solid rgba(255,255,255,0.08)', borderRadius:16 }}>

            {/* Header */}
            <div style={{ display:'flex', alignItems:'center', gap:12, padding:'18px 22px', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ width:40, height:40, borderRadius:'50%', background:'#1E1F2B', color:'#9B8FEF', display:'flex', alignItems:'center', justifyContent:'center', fontSize:15, fontWeight:700, flexShrink:0 }}>
                {(apptInfo[selected.call_id]?.name || selected.from_number || '?').charAt(0).toUpperCase()}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:14.5, fontWeight:700, color:'#F1F0F5' }}>{apptInfo[selected.call_id]?.name || selected.from_number || 'Llamada'}</div>
                <div style={{ fontSize:11, color:'#8B8A99', marginTop:2, fontFamily:'monospace' }}>{selected.from_number || '—'} · {fmtDate(selected.start_timestamp)}</div>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0 }}>
                <span style={{ fontSize:11, color:'#4A4960', minWidth:44, textAlign:'center' }}>{selectedIndex + 1} de {rows.length}</span>
                <Tooltip label="Llamada anterior">
                  <button type="button" aria-label="Anterior" onClick={goPrev} disabled={selectedIndex <= 0}
                    style={{ ...iconBtn, opacity: selectedIndex <= 0 ? 0.3 : 1 }}>‹</button>
                </Tooltip>
                <Tooltip label="Llamada siguiente">
                  <button type="button" aria-label="Siguiente" onClick={goNext} disabled={selectedIndex >= rows.length - 1}
                    style={{ ...iconBtn, opacity: selectedIndex >= rows.length - 1 ? 0.3 : 1 }}>›</button>
                </Tooltip>
                <Tooltip label="Cerrar">
                  <button type="button" aria-label="Cerrar" onClick={() => setSelected(null)} style={iconBtn}>✕</button>
                </Tooltip>
              </div>
            </div>

            <div style={{ padding:'20px 22px', display:'flex', flexDirection:'column', gap:18 }}>

              {/* Pills + duración */}
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
                <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
                  {selected.call_successful != null && (
                    <span style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:11.5, fontWeight:500, color: selected.call_successful ? '#34D399' : '#F87171', border:'1px solid rgba(255,255,255,0.08)', borderRadius:7, padding:'5px 10px' }}>
                      <span style={{ width:5, height:5, borderRadius:'50%', background: selected.call_successful ? '#34D399' : '#F87171', display:'inline-block' }}/>
                      {selected.call_successful ? 'Efectiva' : 'Fallida'}
                    </span>
                  )}
                  <span style={{ fontSize:11.5, fontWeight:500, color:'#8B8A99', border:'1px solid rgba(255,255,255,0.08)', borderRadius:7, padding:'5px 10px' }}>
                    {selected.agent_name || selected.agent_id || 'Sin agente'} · {selected.direction === 'inbound' ? 'Entrante' : 'Saliente'}
                  </span>
                  {selected.user_sentiment && (
                    <span style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:11.5, fontWeight:500, color: sentimentColor(selected.user_sentiment), border:'1px solid rgba(255,255,255,0.08)', borderRadius:7, padding:'5px 10px' }}>
                      <span style={{ width:5, height:5, borderRadius:'50%', background: sentimentColor(selected.user_sentiment), display:'inline-block' }}/>
                      {selected.user_sentiment}
                    </span>
                  )}
                </div>
                <span style={{ fontSize:13, fontWeight:700, color: durationColor(selected.duration_ms) }}>{fmtDuration(selected.duration_ms)}</span>
              </div>

              {selected.call_summary && (
                <div>
                  <div style={sectionLabel}>Resumen</div>
                  <p style={{ fontSize:12, color:'#C4BCFF', lineHeight:1.6, margin:0 }}>{selected.call_summary}</p>
                </div>
              )}

              <div style={{ background:'#131318', border:'1px solid rgba(255,255,255,0.06)', borderRadius:12, padding:16 }}>
                <div style={sectionLabel}>Reproductor</div>
                {selected.recording_url
                  ? <audio controls style={{ width:'100%', accentColor:'#7C6FE0' }} src={selected.recording_url} />
                  : <span style={{ fontSize:12, color:'#4A4960' }}>Sin grabación.</span>}
              </div>

              <div>
                <div style={sectionLabel}>Transcripción de la llamada</div>
                <div style={{ maxHeight:280, overflowY:'auto', background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:10, padding:14, fontSize:12, color:'#C4BCFF', lineHeight:1.7, whiteSpace:'pre-wrap' }}>
                  {selected.transcript
                    ? selected.transcript.split(/(?=Agent:|User:|Sara:|Cliente:)/).map((turn, i) => {
                        const isAgent = /^(Agent:|Sara:)/.test(turn.trim())
                        return <span key={i} style={{ display:'block', marginBottom:6, color: isAgent ? '#9B8FEF' : '#F1F0F5' }}>{turn.trim()}</span>
                      })
                    : <span style={{ color:'#4A4960' }}>Sin transcripción.</span>}
                </div>
              </div>
            </div>

            <div style={{ display:'flex', justifyContent:'flex-end', padding:'14px 22px', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
              <button type="button" onClick={() => setSelected(null)}
                style={{ background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:8, padding:'8px 18px', fontSize:12, fontWeight:600, color:'#F1F0F5', cursor:'pointer', fontFamily:'inherit' }}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
