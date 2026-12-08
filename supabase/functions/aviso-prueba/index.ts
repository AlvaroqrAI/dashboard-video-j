// Reenvía AL ADMIN que la llama el aviso de una llamada real, tal cual le llega al taller.
// Body: { call_id?, user_id?, como? }  (sin call_id: la última solicitud con datos de ese taller)
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/cors.ts'
import { getUser } from '../_shared/auth.ts'
import { correoAviso, enviarCorreo } from '../_shared/avisos.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { call_id, user_id, como } = await req.json().catch(() => ({}))

    let caller = await getUser(req)
    if (!caller && como) {
      const k = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data, error } = await createClient(Deno.env.get('SUPABASE_URL')!, k).auth.admin.getUserById(como)
      if (!error) caller = data.user ?? null
    }
    if (!caller?.email) return json({ error: 'No autorizado' }, 401)
    const { data: yo } = await admin.from('profiles').select('role').eq('id', caller.id).single()
    if (yo?.role !== 'admin') return json({ error: 'Solo admin' }, 403)

    let q = admin.from('call_logs').select('call_id, from_number, start_timestamp, call_summary, recording_url, raw')
      .eq('call_type', 'phone_call').order('start_timestamp', { ascending: false }).limit(50)
    q = call_id ? q.eq('call_id', call_id) : q.eq('user_id', user_id)
    const { data: calls } = await q
    const call = (calls ?? []).find(c => {
      const d = ((c.raw as Record<string, any>)?.call_analysis?.custom_analysis_data ?? {}) as Record<string, unknown>
      return (d.nombre_cliente || d.telefono_contacto) && d.tipo_solicitud !== 'duda_general'
    })
    if (!call) return json({ error: 'No hay llamadas con solicitud' }, 404)

    const datos = (call.raw as Record<string, any>).call_analysis.custom_analysis_data as Record<string, unknown>
    const { asunto, html } = correoAviso(datos, call)
    const fallo = await enviarCorreo(caller.email, `[PRUEBA] ${asunto}`, html)
    if (fallo) return json({ error: fallo }, 500)
    return json({ ok: true, enviado_a: caller.email, call_id: call.call_id, asunto })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
