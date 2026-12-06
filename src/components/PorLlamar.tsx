import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { TIPOS, cargarSolicitudes, haceCuanto, type Solicitud } from '@/lib/solicitudes'

// Tarjeta del Inicio: solicitudes pendientes de los últimos 7 días.
// Al pulsar una se abre esa llamada, con su resumen y transcripción.
export default function PorLlamar() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Solicitud[] | null>(null)

  useEffect(() => {
    if (!user) return
    cargarSolicitudes(user.id, 7).then(rs => setRows(rs.filter(r => r.estado === 'pendiente')))
  }, [user])

  // Va dentro de una tarjeta del Inicio: solo pinta su contenido.
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 18px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#F1F0F5' }}>Por llamar</div>
          <div style={{ fontSize: 11, color: '#4A4960', marginTop: 2 }}>Dejaron sus datos · últimos 7 días</div>
        </div>
        <button type="button" onClick={() => navigate('/solicitudes')}
          style={{ fontSize: 11, fontWeight: 600, color: '#9B8FEF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
          Ver todas →
        </button>
      </div>
      {rows && rows.length === 0 && (
        <div style={{ fontSize: 11, color: '#4A4960', textAlign: 'center', padding: '20px 0' }}>Nadie pendiente de llamar</div>
      )}
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        {(rows ?? []).map(r => {
          const d = r.datos
          const tipo = TIPOS[d.tipo_solicitud ?? ''] ?? 'Solicitud'
          const tel = d.telefono_contacto || r.from_number || ''
          return (
            <button
              key={r.call_id}
              type="button"
              onClick={() => navigate(`/calls?call=${encodeURIComponent(r.call_id)}`)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 18px', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(255,255,255,0.04)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(124,111,224,0.06)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#F5B94A', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#F1F0F5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {d.nombre_cliente || 'Sin nombre'}
                  <span style={{ fontWeight: 400, color: '#8B8A99' }}>{tel ? ` · ${tel}` : ''}</span>
                </div>
                <div style={{ fontSize: 12, color: '#8B8A99', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {tipo}{d.motivo ? ` · ${d.motivo}` : ''}
                </div>
              </div>
              <span style={{ fontSize: 11, color: '#4A4960', flexShrink: 0 }}>{haceCuanto(r.start_timestamp)}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}
