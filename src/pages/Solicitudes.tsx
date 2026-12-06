import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/ui/Card'
import { useAuth } from '@/context/AuthContext'
import {
  ESTADOS, SOLICITUDES_CAMBIADAS, TIPOS, cargarSolicitudes, guardarEstado, haceCuanto,
  type Estado, type Solicitud,
} from '@/lib/solicitudes'

type Tab = 'pendientes' | 'todas'

const th: React.CSSProperties = { textAlign: 'left', fontSize: 11, fontWeight: 600, color: '#8B8A99', padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)', whiteSpace: 'nowrap' }
const td: React.CSSProperties = { padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.04)', verticalAlign: 'middle', fontSize: 13, color: '#C4C3D0' }

export default function Solicitudes() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Solicitud[] | null>(null)
  const [tab, setTab] = useState<Tab>('pendientes')
  const [q, setQ] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    cargarSolicitudes(user.id, 60).then(setRows)
  }, [user])

  const pendientes = (rows ?? []).filter(r => r.estado === 'pendiente').length

  const visibles = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (rows ?? [])
      .filter(r => tab === 'todas' || r.estado === 'pendiente')
      .filter(r => {
        if (!term) return true
        const d = r.datos
        return [d.nombre_cliente, d.telefono_contacto, d.motivo, d.vehiculo, r.from_number]
          .some(v => (v ?? '').toLowerCase().includes(term))
      })
  }, [rows, tab, q])

  async function cambiarEstado(callId: string, estado: Estado) {
    if (!user) return
    const anterior = rows
    setRows(rs => (rs ?? []).map(r => (r.call_id === callId ? { ...r, estado } : r)))
    const { error } = await guardarEstado(user.id, callId, estado)
    if (error) {
      setRows(anterior)
      setError('No se pudo guardar el estado. Inténtalo de nuevo.')
    } else {
      setError(null)
      window.dispatchEvent(new Event(SOLICITUDES_CAMBIADAS))
    }
  }

  const tabBtn = (t: Tab, label: string, n: number) => (
    <button type="button" onClick={() => setTab(t)}
      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
        background: tab === t ? '#1E1F2B' : 'transparent', color: tab === t ? '#F1F0F5' : '#8B8A99' }}>
      {label} <span style={{ marginLeft: 4, fontSize: 11, color: tab === t ? '#9B8FEF' : '#4A4960' }}>{n}</span>
    </button>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Solicitudes" subtitle="Clientes que dejaron sus datos al asistente. Marca cada una cuando la gestionéis." />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 4, background: '#13141C', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 4 }}>
          {tabBtn('pendientes', 'Por llamar', pendientes)}
          {tabBtn('todas', 'Todas', rows?.length ?? 0)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar nombre, teléfono, motivo o matrícula"
          style={{ width: 340, maxWidth: '100%', background: '#13141C', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '9px 14px', fontSize: 13, color: '#F1F0F5', fontFamily: 'inherit', outline: 'none' }} />
      </div>

      {error && <div style={{ fontSize: 12, color: '#F87171' }}>{error}</div>}

      <div style={{ background: '#181922', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
          <thead>
            <tr>
              <th style={th}>Cliente</th>
              <th style={th}>Teléfono</th>
              <th style={th}>Vehículo</th>
              <th style={th}>Tipo</th>
              <th style={th}>Recibida</th>
              <th style={th}>Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && (
              <tr><td style={{ ...td, color: '#4A4960' }} colSpan={6}>Cargando…</td></tr>
            )}
            {rows !== null && visibles.length === 0 && (
              <tr><td style={{ ...td, color: '#4A4960', textAlign: 'center', padding: '28px 16px' }} colSpan={6}>
                {tab === 'pendientes' ? 'No hay nadie pendiente de llamar.' : 'Todavía no hay solicitudes.'}
              </td></tr>
            )}
            {visibles.map(r => {
              const d = r.datos
              const tel = d.telefono_contacto || r.from_number || ''
              const est = ESTADOS.find(e => e.value === r.estado) ?? ESTADOS[0]
              return (
                <tr key={r.call_id} onClick={() => navigate(`/calls?call=${encodeURIComponent(r.call_id)}`)}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(124,111,224,0.05)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                  <td style={td}>
                    <div style={{ fontWeight: 600, color: d.nombre_cliente ? '#F1F0F5' : '#8B8A99' }}>{d.nombre_cliente || 'Sin nombre'}</div>
                    {d.motivo && <div style={{ fontSize: 12, color: '#8B8A99', marginTop: 3, maxWidth: 380 }}>{d.motivo}</div>}
                  </td>
                  <td style={{ ...td, color: '#9B8FEF', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{tel || '—'}</td>
                  <td style={td}>{d.vehiculo || '—'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {TIPOS[d.tipo_solicitud ?? ''] ?? 'Solicitud'}
                    {d.es_cliente === true && <div style={{ fontSize: 11, color: '#4A4960', marginTop: 3 }}>Ya es cliente</div>}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: '#8B8A99' }}>{haceCuanto(r.start_timestamp)}</td>
                  <td style={td} onClick={e => e.stopPropagation()}>
                    <select value={r.estado} onChange={e => cambiarEstado(r.call_id, e.target.value as Estado)}
                      aria-label="Estado de la solicitud"
                      style={{ background: est.bg, color: est.color, border: `1px solid ${est.color}40`, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', outline: 'none' }}>
                      {ESTADOS.map(e => <option key={e.value} value={e.value} style={{ background: '#181922', color: '#F1F0F5' }}>{e.label}</option>)}
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
