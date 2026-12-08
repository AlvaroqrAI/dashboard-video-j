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
      ? `<p style="font-size:14px;margin:16px 0 0"><b>Resumen:</b> ${String(row.call_summary).replace(/</g, '&lt;')}</p>`
      : '') +
    (row.recording_url
      ? `<p style="font-size:14px;margin:8px 0 0"><a href="${row.recording_url}">Escuchar la grabación</a></p>`
      : '')
  const asunto = `${tipoLegible(tipo)} · ${datos.nombre_cliente ?? 'Nueva solicitud'}`
  return { asunto, html: marco(asunto, cuerpo) }
}

// Plantilla sobria: tabla de datos + resumen + enlace a la grabación.
export function marco(titulo: string, cuerpo: string): string {
  return `<div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:560px">
<p style="font-size:12px;color:#6f6d82;margin:0 0 4px">MecanIA · Aviso del asistente telefónico</p>
<h2 style="font-size:18px;margin:0 0 16px">${titulo}</h2>
${cuerpo}
<p style="font-size:12px;color:#6f6d82;margin-top:24px">Todas las llamadas están también en tu panel de MecanIA.</p>
</div>`
}

export function filas(pares: [string, unknown][]): string {
  const tr = pares
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6f6d82;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0">${esc(v)}</td></tr>`,
    )
    .join('')
  return `<table style="border-collapse:collapse;font-size:14px">${tr}</table>`
}
