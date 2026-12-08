// Correos de aviso al taller (Resend). Los usan retell-webhook (un correo por
// solicitud) y resumen-diario (un correo al final del día).
//
// Secretos: RESEND_API_KEY y AVISOS_FROM ("MecanIA <avisos@mecaniagroup.com>").

const TIPOS: Record<string, string> = {
  presupuesto_averia: 'Presupuesto / avería',
  cita: 'Petición de cita',
  estado_coche: 'Estado del coche',
  perito_renting: 'Perito / renting',
  duda_general: 'Duda general',
  otro: 'Otro',
}

export function tipoLegible(t: unknown): string {
  return TIPOS[String(t ?? '')] ?? 'Sin clasificar'
}

export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function horaMadrid(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export async function enviarCorreo(to: string, subject: string, html: string): Promise<string | null> {
  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('AVISOS_FROM') ?? 'MecanIA <avisos@mecaniagroup.com>'
  if (!key) return 'RESEND_API_KEY sin configurar'
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  })
  return res.ok ? null : `Resend ${res.status}: ${await res.text()}`
}

// Correo de aviso de una solicitud (lo usan retell-webhook y aviso-prueba).
export function correoAviso(
  datos: Record<string, unknown>,
  row: { from_number?: string | null; start_timestamp?: string | null; call_summary?: string | null; recording_url?: string | null },
): { asunto: string; html: string } {
  const tipo = datos.tipo_solicitud
  const cliente = datos.es_cliente === true ? 'Sí' : datos.es_cliente === false ? 'No, primera vez' : ''
  const cuerpo =
    filas([
      ['Tipo', tipoLegible(tipo)],
      ['Nombre', datos.nombre_cliente],
      ['Teléfono', datos.telefono_contacto || row.from_number],
      ['Vehículo', datos.vehiculo],
      ['Motivo', datos.motivo],
      ['¿Ya es cliente?', cliente],
      ['Seguro / renting', datos.seguro_renting],
      ['Llamada', horaMadrid(row.start_timestamp ?? null)],
    ]) +
    (row.call_summary
      ? `<div style="margin:20px 0 0;padding:14px 16px;background:#13141C;border:1px solid #2A2B36;border-radius:10px">
<div style="font-size:11px;font-weight:700;color:#8B8A99;margin:0 0 6px">Resumen de la llamada</div>
<div style="font-size:14px;line-height:1.6;color:#C4C3D0">${esc(row.call_summary)}</div></div>`
      : '') +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr>
<td style="background:#7C6FE0;border-radius:10px"><a href="${PANEL}/solicitudes" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none">Ver en el panel</a></td>
${row.recording_url ? `<td style="padding-left:14px"><a href="${row.recording_url}" style="font-size:14px;font-weight:600;color:#9B8FEF;text-decoration:none">Escuchar la grabación →</a></td>` : ''}
</tr></table>`
  const asunto = `${tipoLegible(tipo)} · ${datos.nombre_cliente ?? 'Nueva solicitud'}`
  return { asunto, html: marco(asunto, cuerpo) }
}

const PANEL = 'https://mecaniagroup.com'

// Plantilla de marca MecanIA (oscura, un solo acento morado), igual que el correo de acceso.
export function marco(titulo: string, cuerpo: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;background:#0D0E14;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#181922;border:1px solid #2A2B36;border-radius:16px">
<tr><td style="padding:28px 32px 0">
  <div style="font-size:22px;font-weight:800;color:#F1F0F5;letter-spacing:-0.5px">Mecan<span style="color:#9B8FEF">IA</span></div>
  <div style="font-size:12px;color:#8B8A99;margin-top:4px">Aviso de tu asistente telefónico</div>
</td></tr>
<tr><td style="padding:20px 32px 0;color:#C4C3D0">
  <h1 style="font-size:20px;margin:0 0 18px;font-weight:700;color:#F1F0F5">${esc(titulo)}</h1>
  ${cuerpo}
</td></tr>
<tr><td style="padding:24px 32px 28px">
  <div style="border-top:1px solid #2A2B36;padding-top:16px;font-size:12px;line-height:1.6;color:#8B8A99">
    Todas las llamadas están también en tu panel: <a href="${PANEL}" style="color:#9B8FEF;text-decoration:none">mecaniagroup.com</a><br>MecanIA · Asistentes telefónicos para talleres
  </div>
</td></tr>
</table></td></tr></table></body></html>`
}

export function filas(pares: [string, unknown][]): string {
  const tr = pares
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:9px 16px 9px 0;color:#8B8A99;white-space:nowrap;vertical-align:top;border-top:1px solid #2A2B36">${esc(k)}</td><td style="padding:9px 0;color:#F1F0F5;font-weight:600;border-top:1px solid #2A2B36">${esc(v)}</td></tr>`,
    )
    .join('')
  return `<table style="border-collapse:collapse;font-size:14px;width:100%">${tr}</table>`
}
