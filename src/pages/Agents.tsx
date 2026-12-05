import { useEffect, useState } from 'react'
import { supabase, invokeFunction } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

interface AgentRow {
  id: string
  retell_agent_id: string | null
  name: string
  assistant_name: string
  status: 'active' | 'paused'
}

interface AgentPrompt {
  editable: boolean
  agent_name: string
  voice_id: string | null
  language: string | null
  engine_type: string
  prompt: string
}

interface Metrics {
  total: number
  citas: number
  tasa: number
}

function getInitials(name: string) {
  return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
}

export default function Agents() {
  const { user } = useAuth()
  const [agents, setAgents] = useState<AgentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [metrics, setMetrics] = useState<Metrics>({ total: 0, citas: 0, tasa: 0 })

  const [editing, setEditing] = useState<AgentRow | null>(null)
  const [detail, setDetail] = useState<AgentPrompt | null>(null)
  const [draft, setDraft] = useState('')
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null)

  useEffect(() => {
    if (!user) return
    supabase
      .from('agents')
      .select('id, retell_agent_id, name, assistant_name, status')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setAgents((data ?? []) as AgentRow[])
        setLoading(false)
      })

    Promise.all([
      supabase.from('call_logs').select('call_id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('user_id', user.id).neq('status', 'cancelled'),
    ]).then(([callsRes, apptsRes]) => {
      const total = callsRes.count ?? 0
      const citas = apptsRes.count ?? 0
      const tasa = total > 0 ? Math.round((citas / total) * 100) : 0
      setMetrics({ total, citas, tasa })
    })
  }, [user])

  async function openEditor(a: AgentRow) {
    setEditing(a)
    setDetail(null)
    setDraft('')
    setFeedback(null)
    setLoadingDetail(true)
    try {
      const d = await invokeFunction<AgentPrompt>('retell-agent', { action: 'get', agentId: a.id })
      setDetail(d)
      setDraft(d.prompt ?? '')
    } catch (e) {
      setFeedback({ text: e instanceof Error ? e.message : 'No se pudo cargar el prompt.', ok: false })
    } finally {
      setLoadingDetail(false)
    }
  }

  function closeEditor() {
    setEditing(null)
    setDetail(null)
    setDraft('')
    setFeedback(null)
  }

  async function savePrompt() {
    if (!editing) return
    setSaving(true)
    setFeedback(null)
    try {
      await invokeFunction('retell-agent', { action: 'update-prompt', agentId: editing.id, prompt: draft })
      setFeedback({ text: 'Prompt guardado correctamente.', ok: true })
    } catch (e) {
      setFeedback({ text: e instanceof Error ? e.message : 'No se pudo guardar.', ok: false })
    } finally {
      setSaving(false)
    }
  }

  const agent = agents[0]
  const assistant = agent?.assistant_name || 'Sara'

  return (
    <div style={{ padding: '2rem' }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', color: '#7C6FE0', textTransform: 'uppercase', marginBottom: 4 }}>MECANIA</p>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#F1F0F5', letterSpacing: '-0.02em' }}>Mi Agente</h1>
        <p style={{ fontSize: 13, color: '#4A4960', marginTop: 4 }}>Gestiona tu asistente de voz</p>
      </div>

      {loading ? (
        <p style={{ fontSize: 12, color: '#4A4960' }}>Cargando…</p>
      ) : !agent ? (
        <div style={{ background: '#13141C', border: '1px solid #2A2B35', borderRadius: 12, padding: '2rem', textAlign: 'center' }}>
          <p style={{ fontSize: 13, color: '#4A4960' }}>Tu administrador aún no te ha asignado agentes.</p>
        </div>
      ) : (
        <>
          {/* Avatar card — compacta horizontal */}
          <div style={{
            background: 'linear-gradient(160deg, rgba(124,111,224,0.12) 0%, #13141C 45%)',
            border: '1px solid rgba(124,111,224,0.3)', borderRadius: 20, padding: '1.2rem 1.5rem',
            marginBottom: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2rem',
            position: 'relative', overflow: 'hidden'
          }}>
            {/* Glow decorativo */}
            <div style={{ position: 'absolute', top: -80, left: 40, width: 280, height: 280, borderRadius: '50%', background: 'radial-gradient(circle, rgba(124,111,224,0.22) 0%, rgba(124,111,224,0) 70%)', pointerEvents: 'none' }} />

            {/* Viñeta compacta */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <div style={{
                width: 260, height: 320, borderRadius: 18, overflow: 'hidden',
                border: '2px solid rgba(124,111,224,0.45)', boxShadow: '0 0 40px rgba(124,111,224,0.3)',
                background: 'linear-gradient(135deg, #7C6FE0, #9B8FEF)',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <img
                  src="/sara-avatar.png"
                  alt={assistant}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
                  onError={(e) => {
                    const el = e.currentTarget
                    el.style.display = 'none'
                    if (el.parentElement) {
                      // textContent, no innerHTML: el nombre del agente no se interpreta como HTML.
                      const span = document.createElement('span')
                      span.style.cssText = 'font-size:40px;font-weight:800;color:#fff'
                      span.textContent = getInitials(agent.name)
                      el.parentElement.replaceChildren(span)
                    }
                  }}
                />
              </div>
              {/* La ilustración lleva el rótulo "Sara" dibujado abajo: para otros
                  nombres se tapa con un rótulo propio del mismo estilo. */}
              {assistant !== 'Sara' && (
                <div style={{
                  position: 'absolute', left: 2, bottom: 2, width: 128, padding: '7px 10px',
                  background: '#0D0E14', borderTop: '1px solid rgba(124,111,224,0.45)',
                  borderRight: '1px solid rgba(124,111,224,0.45)', borderRadius: '0 8px 0 16px'
                }}>
                  <div style={{ fontSize: 17, color: '#F1F0F5', lineHeight: 1.1 }}>{assistant}</div>
                  <div style={{ fontSize: 9, color: '#8B8A9E' }}>Recepción</div>
                </div>
              )}
              {/* Badge de estado sobre la viñeta */}
              <div style={{
                position: 'absolute', top: 8, right: 8, display: 'flex', alignItems: 'center', gap: 5,
                background: 'rgba(13,14,20,0.78)', backdropFilter: 'blur(4px)',
                borderRadius: 999, padding: '3px 9px',
                border: `1px solid ${agent.status === 'active' ? 'rgba(52,211,153,0.4)' : '#2A2B35'}`
              }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: agent.status === 'active' ? '#34D399' : '#4A4960' }} />
                <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: agent.status === 'active' ? '#34D399' : '#4A4960', textTransform: 'uppercase' }}>
                  {agent.status === 'active' ? 'En línea' : 'Pausada'}
                </span>
              </div>
            </div>

            {/* Info a la derecha */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <h2 style={{ fontSize: 22, fontWeight: 800, color: '#F1F0F5', margin: 0, letterSpacing: '-0.01em' }}>
                {assistant} <span style={{ color: '#9B8FEF' }}>— Recepcionista IA</span>
              </h2>
              <p style={{ fontSize: 13, color: '#8B8A9E', marginTop: 4 }}>Atiende las llamadas de tu taller</p>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: '1rem' }}>
              <span style={{
                fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase',
                padding: '5px 12px', borderRadius: 999,
                background: agent.status === 'active' ? 'rgba(52,211,153,0.12)' : 'rgba(74,73,96,0.2)',
                color: agent.status === 'active' ? '#34D399' : '#4A4960',
                border: `1px solid ${agent.status === 'active' ? 'rgba(52,211,153,0.3)' : '#2A2B35'}`
              }}>
                {agent.status === 'active' ? '● Activa 24/7' : '● Pausada'}
              </span>
              <button
                type="button"
                onClick={() => void openEditor(agent)}
                disabled={!agent.retell_agent_id}
                style={{
                  background: 'rgba(124,111,224,0.12)', border: '1px solid rgba(124,111,224,0.35)',
                  borderRadius: 999, padding: '5px 14px', fontSize: 11, fontWeight: 700,
                  color: '#9B8FEF', cursor: 'pointer', letterSpacing: '0.05em'
                }}
              >
                Editar prompt
              </button>
              </div>
            </div>
          </div>

          {/* Métricas */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
            {[
              { label: 'Llamadas totales', value: metrics.total, sub: 'desde el inicio' },
              { label: 'Citas agendadas', value: metrics.citas, sub: 'confirmadas por el agente' },
              { label: 'Tasa de conversión', value: `${metrics.tasa}%`, sub: 'llamadas → citas' },
            ].map(m => (
              <div key={m.label} style={{ background: '#13141C', border: '1px solid #2A2B35', borderRadius: 12, padding: '1.25rem' }}>
                <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.15em', color: '#4A4960', textTransform: 'uppercase', marginBottom: 8 }}>{m.label}</p>
                <p style={{ fontSize: 32, fontWeight: 800, color: '#9B8FEF', margin: '0 0 4px' }}>{m.value}</p>
                <p style={{ fontSize: 11, color: '#4A4960', margin: 0 }}>{m.sub}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Modal editor */}
      {editing && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)', padding: '1rem' }}>
          <div style={{ background: '#13141C', border: '1px solid #2A2B35', borderRadius: 16, width: '100%', maxWidth: 760, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #2A2B35', padding: '1rem 1.5rem' }}>
              <h2 style={{ fontSize: 14, fontWeight: 700, color: '#F1F0F5' }}>{detail?.agent_name || editing.name}</h2>
              <button type="button" onClick={closeEditor} style={{ fontSize: 11, fontWeight: 700, color: '#4A4960', background: 'none', border: 'none', cursor: 'pointer', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Cerrar</button>
            </div>
            <div style={{ overflowY: 'auto', padding: '1.5rem' }}>
              {loadingDetail ? (
                <p style={{ fontSize: 12, color: '#4A4960' }}>Cargando prompt…</p>
              ) : detail && !detail.editable ? (
                <p style={{ fontSize: 13, color: '#4A4960', background: '#0D0E14', border: '1px solid #2A2B35', borderRadius: 8, padding: '1rem' }}>
                  Este agente usa un flujo de conversación ({detail.engine_type}) y no tiene un prompt único editable desde aquí.
                </p>
              ) : detail ? (
                <>
                  <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.15em', color: '#4A4960', textTransform: 'uppercase', marginBottom: 8 }}>Prompt del agente</p>
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={18}
                    style={{ width: '100%', resize: 'vertical', background: '#0D0E14', border: '1px solid #2A2B35', borderRadius: 8, padding: '0.75rem', fontFamily: 'monospace', fontSize: 12, color: '#F1F0F5', outline: 'none', lineHeight: 1.6, boxSizing: 'border-box' }}
                  />
                </>
              ) : (
                <p style={{ fontSize: 12, color: '#EF4444' }}>{feedback?.text || 'No se pudo cargar el prompt.'}</p>
              )}
            </div>
            {detail?.editable && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderTop: '1px solid #2A2B35', padding: '1rem 1.5rem' }}>
                <button
                  type="button"
                  onClick={() => void savePrompt()}
                  disabled={saving}
                  style={{ background: '#7C6FE0', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 20px', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}
                >
                  {saving ? 'Guardando…' : 'Guardar cambios'}
                </button>
                {feedback && (
                  <span style={{ fontSize: 12, fontWeight: 700, color: feedback.ok ? '#7C6FE0' : '#EF4444' }}>{feedback.text}</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
