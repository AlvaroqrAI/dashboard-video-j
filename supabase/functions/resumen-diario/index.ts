// Resumen diario por correo de las llamadas que ha atendido cada agente con
// agents.notify_email. Lo lanza pg_cron cada día laborable a las 15:30 (Madrid).
// Seguridad (verify_jwt=false): exige la cabecera X-Mecania-Token.
import { json } from '../_shared/cors.ts'
import { adminClient } from '../_shared/auth.ts'
import { enviarCorreo, esc, horaMadrid, marco, tipoLegible } from '../_shared/avisos.ts'

Deno.serve(async (req) => {
  const token = Deno.env.get('MECANIA_TOOLS_TOKEN')
  if (!token || req.headers.get('x-mecania-token') !== token) {
    return json({ error: 'No autorizado' }, 401)
  }

  const admin = adminClient()
  const { data: agentes } = await admin
    .from('agents')
    .select('retell_agent_id, name, notify_email')
    .not('notify_email', 'is', null)

  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const informe: Record<string, unknown>[] = []

  for (const ag of agentes ?? []) {
    const { data: llamadas } = await admin
      .from('call_logs')
      .select('start_timestamp, from_number, duration_ms, call_summary, raw')
      .eq('agent_id', ag.retell_agent_id)
      .gte('start_timestamp', desde)
      .order('start_timestamp', { ascending: true })

    const lista = llamadas ?? []
    // Sin llamadas no se manda nada: un correo vacío cada día solo molesta.
    if (!lista.length) {
      informe.push({ agente: ag.name, llamadas: 0, enviado: false, motivo: 'sin llamadas' })
      continue
    }
    const filas = lista
      .map((c) => {
        const d = ((c.raw as Record<string, any>)?.call_analysis?.custom_analysis_data ?? {}) as Record<string, unknown>
        const min = Math.max(1, Math.round((c.duration_ms ?? 0) / 60000))
        return `<tr style="border-top:1px solid #2A2B36">
<td style="padding:8px 10px 8px 0;white-space:nowrap;vertical-align:top">${esc(horaMadrid(c.start_timestamp))}</td>
<td style="padding:8px 10px 8px 0;vertical-align:top">${esc(tipoLegible(d.tipo_solicitud))}</td>
<td style="padding:8px 10px 8px 0;vertical-align:top">${esc(d.nombre_cliente ?? '')}<br><span style="color:#8B8A99">${esc(d.telefono_contacto ?? c.from_number ?? '')}</span></td>
<td style="padding:8px 0;vertical-align:top">${esc(d.motivo ?? c.call_summary ?? '')}<br><span style="color:#8B8A99">${esc(d.vehiculo ?? '')} · ${min} min</span></td>
</tr>`
      })
      .join('')

    const cuerpo = lista.length
      ? `<p style="font-size:14px;margin:0 0 12px">Hoy el asistente ha atendido <b>${lista.length}</b> llamada${lista.length === 1 ? '' : 's'}.</p>
<table style="border-collapse:collapse;font-size:13px;width:100%">
<tr style="color:#8B8A99;text-align:left"><th style="padding:0 10px 6px 0">Hora</th><th style="padding:0 10px 6px 0">Tipo</th><th style="padding:0 10px 6px 0">Cliente</th><th style="padding:0 0 6px">Motivo</th></tr>
${filas}</table>`
      : `<p style="font-size:14px">Hoy el asistente no ha atendido ninguna llamada.</p>`

    const fecha = new Date().toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' })
    const fallo = await enviarCorreo(ag.notify_email, `Resumen del día ${fecha} · ${lista.length} llamadas`, marco(`Resumen del día ${fecha}`, cuerpo))
    informe.push({ agente: ag.name, llamadas: lista.length, enviado: !fallo, error: fallo })
  }

  return json({ ok: true, informe })
})
