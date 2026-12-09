// Envía en UN correo todas las solicitudes reales (llamadas telefónicas) del panel de un taller.
// Body: { user_id, prueba?: boolean, dias?: number, como? }
//  - prueba=true → se envía al admin que llama. Si no, al buzón de avisos del taller (agents.notify_email).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/cors.ts'
import { getUser } from '../_shared/auth.ts'
import { enviarCorreo, esc, horaMadrid, marco, tipoLegible } from '../_shared/avisos.ts'

const ESTADO: Record<string, [string, string]> = {
  pendiente: ['Por llamar', '#FBBF24'],
  llamado: ['Llamado', '#34D399'],
  descartado: ['Descartado', '#8B8A99'],
}

// Teléfonos de pruebas internas de MecanIA: nunca se mandan al taller.
const TELEFONOS_PRUEBA = ['637619276']
const esPrueba = (t: unknown) => TELEFONOS_PRUEBA.some(p => String(t ?? '').replace(/\D/g, '').endsWith(p))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { user_id, prueba, dias, como } = await req.json().catch(() => ({}))
    if (!user_id) return json({ error: 'user_id requerido' }, 400)

    let caller = await getUser(req)
    if (!caller && como) {
      const k = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data, error } = await createClient(Deno.env.get('SUPABASE_URL')!, k).auth.admin.getUserById(como)
      if (!error) caller = data.user ?? null
    }
    if (!caller?.email) return json({ error: 'No autorizado' }, 401)
    const { data: yo } = await admin.from('profiles').select('role').eq('id', caller.id).single()
    if (yo?.role !== 'admin') return json({ error: 'Solo admin' }, 403)

    const desde = new Date(Date.now() - (dias ?? 60) * 86400000).toISOString()
    const { data: rows } = await admin.from('call_logs')
      .select('call_id, start_timestamp, from_number, call_summary, recording_url, raw')
      .eq('user_id', user_id).eq('call_type', 'phone_call').gte('start_timestamp', desde)
      .order('start_timestamp', { ascending: false })
    const sols = (rows ?? []).map(r => ({ ...r, d: ((r.raw as Record<string, any>)?.call_analysis?.custom_analysis_data ?? {}) as Record<string, unknown> }))
      .filter(r => r.d.tipo_solicitud !== 'duda_general' && r.d.nombre_cliente) // sin nombre = colgaron sin hablar
      .filter(r => !esPrueba(r.d.telefono_contacto) && !esPrueba(r.from_number) && !/álvaro quesada/i.test(String(r.d.nombre_cliente)))
    if (!sols.length) return json({ error: 'No hay solicitudes' }, 404)

    const { data: est } = await admin.from('solicitudes_estado').select('call_id, estado').in('call_id', sols.map(s => s.call_id))
    const mapa = new Map((est ?? []).map(e => [e.call_id, e.estado as string]))
    const conEstado = sols.map(s => ({ ...s, estado: mapa.get(s.call_id) ?? 'pendiente' }))
    // Primero las que faltan por llamar.
    conEstado.sort((a, b) => Number(b.estado === 'pendiente') - Number(a.estado === 'pendiente'))
    const pendientes = conEstado.filter(s => s.estado === 'pendiente').length

    const bloques = conEstado.map(s => {
      const [txt, color] = ESTADO[s.estado] ?? ESTADO.pendiente
      const tel = String(s.d.telefono_contacto || s.from_number || '')
      const extra = [s.d.vehiculo, s.d.motivo].filter(Boolean).map(esc).join(' · ')
      return `<div style="margin:0 0 10px;padding:13px 15px;background:#13141C;border:1px solid #2A2B36;border-radius:10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:14px;font-weight:700;color:#F1F0F5">${esc(s.d.nombre_cliente || 'Sin nombre')}</td>
<td align="right" style="font-size:11px;font-weight:700;color:${color};white-space:nowrap">${txt}</td></tr></table>
<div style="font-size:12px;color:#8B8A99;margin-top:3px">${esc(tipoLegible(s.d.tipo_solicitud))} · ${esc(horaMadrid(s.start_timestamp))}</div>
<div style="font-size:14px;margin-top:8px"><a href="tel:${esc(tel.replace(/\s/g, ''))}" style="color:#9B8FEF;font-weight:700;text-decoration:none">${esc(tel)}</a></div>
${extra ? `<div style="font-size:13px;color:#C4C3D0;margin-top:6px;line-height:1.5">${extra}</div>` : ''}
${s.call_summary ? `<div style="font-size:12px;color:#8B8A99;margin-top:6px;line-height:1.5">${esc(s.call_summary)}</div>` : ''}
${s.recording_url ? `<div style="margin-top:8px"><a href="${s.recording_url}" style="font-size:12px;color:#9B8FEF;text-decoration:none">Escuchar la grabación →</a></div>` : ''}
</div>`
    }).join('')

    const cuerpo = `<p style="font-size:14px;line-height:1.6;margin:0 0 6px">Estas son <b style="color:#F1F0F5">todas las solicitudes</b> que ha recogido Carolina y están en vuestro panel.</p>
<p style="font-size:14px;line-height:1.6;margin:0 0 18px"><b style="color:#FBBF24">${pendientes} por llamar</b> de ${conEstado.length} en total. Las pendientes van primero.</p>
${bloques}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 0"><tr><td style="background:#7C6FE0;border-radius:10px">
<a href="https://mecaniagroup.com/solicitudes" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none">Marcarlas en el panel</a></td></tr></table>`

    let to = caller.email
    if (!prueba) {
      const { data: ag } = await admin.from('agents').select('notify_email').eq('user_id', user_id).not('notify_email', 'is', null).limit(1)
      to = ag?.[0]?.notify_email
      if (!to) return json({ error: 'El taller no tiene correo de avisos' }, 400)
    }
    const titulo = `Todas vuestras solicitudes · ${pendientes} por llamar`
    const fallo = await enviarCorreo(to, `${prueba ? '[PRUEBA] ' : ''}${titulo}`, marco(titulo, cuerpo))
    if (fallo) return json({ error: fallo }, 500)
    return json({ ok: true, enviado_a: to, total: conEstado.length, pendientes })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
