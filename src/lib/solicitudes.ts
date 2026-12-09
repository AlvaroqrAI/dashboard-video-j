// Solicitudes que deja el asistente: llamadas cuyo análisis trae nombre o
// teléfono y que no eran solo una duda general. Su estado (pendiente / llamado /
// descartado) vive en solicitudes_estado; sin fila, la solicitud está pendiente.
import { supabase } from '@/lib/supabase'

export type Estado = 'pendiente' | 'llamado' | 'descartado'

export interface Datos {
  tipo_solicitud?: string
  nombre_cliente?: string
  telefono_contacto?: string
  vehiculo?: string
  motivo?: string
  es_cliente?: boolean
  seguro_renting?: string
}

export interface Solicitud {
  call_id: string
  start_timestamp: string | null
  from_number: string | null
  datos: Datos
  estado: Estado
}

export const TIPOS: Record<string, string> = {
  presupuesto_averia: 'Presupuesto / avería',
  cita: 'Petición de cita',
  estado_coche: 'Estado del coche',
  perito_renting: 'Perito / renting',
  otro: 'Otro',
}

export const ESTADOS: { value: Estado; label: string; color: string; bg: string }[] = [
  { value: 'pendiente', label: 'Pendiente', color: '#F5B94A', bg: 'rgba(245,185,74,0.12)' },
  { value: 'llamado', label: 'Llamado', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  { value: 'descartado', label: 'Descartado', color: '#8B8A99', bg: 'rgba(139,138,153,0.12)' },
]

// Teléfonos de pruebas internas de MecanIA: no cuentan como solicitudes del taller.
const TELEFONOS_PRUEBA = ['637619276']
const esPrueba = (t: unknown) => TELEFONOS_PRUEBA.some(p => String(t ?? '').replace(/\D/g, '').endsWith(p))

// Solicitud = dejó su nombre (sin nombre: colgó sin hablar) y no es duda general ni prueba interna.
export function esSolicitud(d: Datos | null | undefined, from?: string | null): d is Datos {
  return Boolean(
    d && d.tipo_solicitud !== 'duda_general' && d.nombre_cliente &&
    !esPrueba(d.telefono_contacto) && !esPrueba(from) && !/álvaro quesada/i.test(String(d.nombre_cliente)),
  )
}

export async function cargarSolicitudes(userId: string, dias: number): Promise<Solicitud[]> {
  const desde = new Date(Date.now() - dias * 86400000).toISOString()
  const { data } = await supabase
    .from('call_logs')
    .select('call_id, start_timestamp, from_number, datos:raw->call_analysis->custom_analysis_data')
    .eq('user_id', userId)
    .gte('start_timestamp', desde)
    .order('start_timestamp', { ascending: false })
    .limit(1000)
  const rows = ((data ?? []) as { call_id: string; start_timestamp: string | null; from_number: string | null; datos: Datos | null }[])
    .filter(r => esSolicitud(r.datos, r.from_number))
  if (rows.length === 0) return []

  const { data: estados } = await supabase
    .from('solicitudes_estado')
    .select('call_id, estado')
    .in('call_id', rows.map(r => r.call_id))
  const mapa = new Map(((estados ?? []) as { call_id: string; estado: Estado }[]).map(e => [e.call_id, e.estado]))

  return rows.map(r => ({ ...r, datos: r.datos as Datos, estado: mapa.get(r.call_id) ?? 'pendiente' }))
}

export async function guardarEstado(userId: string, callId: string, estado: Estado) {
  // userId es el del taller; updated_by, la persona que lo marca (dirección o empleado).
  const { data: auth } = await supabase.auth.getUser()
  return supabase
    .from('solicitudes_estado')
    .upsert({ call_id: callId, user_id: userId, estado, updated_by: auth.user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'call_id' })
}

export function haceCuanto(iso: string | null) {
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

// Aviso entre páginas para que el contador del menú se refresque al cambiar un estado.
export const SOLICITUDES_CAMBIADAS = 'solicitudes-cambiadas'
