import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// Solicitudes que el asistente dejó para devolver la llamada (últimos 7 días):
// las llamadas cuyo análisis trae nombre o teléfono y no eran solo una duda.
// Al pulsar una se abre esa llamada, con su resumen y transcripción.

interface Datos {
  tipo_solicitud?: string
  nombre_cliente?: string
  telefono_contacto?: string
  vehiculo?: string
  motivo?: string
}

interface Row { call_id: string; start_timestamp: string | null; from_number: string | null; datos: Datos | null }

const TIPOS: Record<string, string> = {
  presupuesto_averia: 'Presupuesto / avería',
  cita: 'Petición de cita',
  estado_coche: 'Estado del coche',
  perito_renting: 'Perito / renting',
  otro: 'Otro',
}

function haceCuanto(iso: string | null) {
  if (!iso) return ''
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 60) return `hace ${Math.max(min, 1)} min`
  const d = new Date(iso)
  const hoy = new Date()
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === hoy.toDateString()) return `hoy ${hora}`
  const ayer = new Date(hoy.getTime() - 86400000)
  if (d.toDateString() === ayer.toDateString()) return `ayer ${hora}`
  return `${d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}, ${hora}`
}

export default function PorLlamar() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Row[] | null>(null)

  useEffect(() => {
    if (!user) return
    const desde = new Date(Date.now() - 7 * 86400000).toISOString()
    supabase
      .from('call_logs')
      .select('call_id, start_timestamp, from_number, datos:raw->call_analysis->custom_analysis_data')
      .eq('user_id', user.id)
      .gte('start_timestamp', desde)
      .order('start_timestamp', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        const lista = ((data ?? []) as Row[]).filter(r => {
          const d = r.datos
          return d && d.tipo_solicitud !== 'duda_general' && Boolean(d.nombre_cliente || d.telefono_contacto)
        })
        setRows(lista)
      })
  }, [user])

  // Va dentro de una tarjeta del Inicio: solo pinta su contenido.
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 18px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#F1F0F5' }}>Por llamar</div>
          <div style={{ fontSize: 11, color: '#4A4960', marginTop: 2 }}>Dejaron sus datos · últimos 7 días</div>
        </div>
        {rows && rows.length > 0 && (
          <span style={{ fontSize: 11, fontWeight: 700, color: '#9B8FEF', background: 'rgba(124,111,224,0.14)', border: '1px solid rgba(124,111,224,0.35)', borderRadius: 999, padding: '2px 10px' }}>
            {rows.length}
          </span>
        )}
      </div>
      {rows && rows.length === 0 && (
        <div style={{ fontSize: 11, color: '#4A4960', textAlign: 'center', padding: '20px 0' }}>Nadie pendiente de llamar</div>
      )}
      <div style={{ maxHeight: 300, overflowY: 'auto' }}>
        {(rows ?? []).map(r => {
          const d = r.datos ?? {}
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
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#9B8FEF', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#F1F0F5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {d.nombre_cliente || 'Sin nombre'}
                  <span style={{ fontWeight: 400, color: '#8B8A99' }}>{tel ? ` · ${tel}` : ''}</span>
                </div>
                <div style={{ fontSize: 12, color: '#8B8A99', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {tipo}{d.motivo ? ` · ${d.motivo}` : ''}{d.vehiculo ? ` · ${d.vehiculo}` : ''}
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
