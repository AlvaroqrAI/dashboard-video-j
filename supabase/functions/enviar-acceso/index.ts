// Envía a un usuario el correo de acceso al panel (en español, con marca MecanIA)
// con un enlace para elegir su contraseña. Lo llama el admin, o la dirección para su equipo.
// Body: { user_id, prueba?: boolean }
//  - prueba=true: el correo (con el texto del usuario indicado) se envía al que llama,
//    y el enlace es para la cuenta del que llama. Sirve para revisarlo antes de mandarlo.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/cors.ts'
import { getUser } from '../_shared/auth.ts'
import { enviarCorreo } from '../_shared/avisos.ts'

const PANEL = 'https://mecaniagroup.com'

function plantilla(nombre: string, taller: string, correo: string, enlace: string): string {
  return `<!DOCTYPE html><html><body style="margin:0;background:#0D0E14;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#181922;border:1px solid #2A2B36;border-radius:16px">
<tr><td style="padding:32px 32px 8px">
  <div style="font-size:22px;font-weight:800;color:#F1F0F5;letter-spacing:-0.5px">Mecan<span style="color:#9B8FEF">IA</span></div>
</td></tr>
<tr><td style="padding:16px 32px 0;color:#F1F0F5">
  <h1 style="font-size:20px;margin:0 0 12px;font-weight:700">Tu acceso al panel de ${taller}</h1>
  <p style="font-size:14px;line-height:1.6;color:#C4C3D0;margin:0 0 16px">Hola ${nombre},</p>
  <p style="font-size:14px;line-height:1.6;color:#C4C3D0;margin:0 0 16px">
    Ya tienes acceso al panel de MecanIA, donde verás las llamadas que atiende tu asistente telefónico,
    las solicitudes de los clientes, las citas y los informes.
  </p>
  <p style="font-size:14px;line-height:1.6;color:#C4C3D0;margin:0 0 24px">
    Pulsa el botón para elegir tu contraseña. Después entrarás siempre con tu correo
    <b style="color:#F1F0F5">${correo}</b> y esa contraseña.
  </p>
  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#7C6FE0;border-radius:10px">
    <a href="${enlace}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none">Elegir mi contraseña</a>
  </td></tr></table>
  <p style="font-size:12px;line-height:1.6;color:#8B8A99;margin:24px 0 0">
    El enlace caduca en 24 horas y solo sirve una vez. Si caduca, entra en ${PANEL.replace('https://', '')}
    y pulsa «¿Olvidaste tu contraseña?».
  </p>
</td></tr>
<tr><td style="padding:24px 32px 32px">
  <div style="border-top:1px solid #2A2B36;padding-top:16px;font-size:12px;line-height:1.6;color:#8B8A99">
    ¿Dudas? Escríbenos a alvaroqrmarketing@gmail.com<br>MecanIA · Asistentes telefónicos para talleres
  </div>
</td></tr>
</table></td></tr></table></body></html>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey)
    const { user_id, prueba, como } = await req.json().catch(() => ({}))
    if (!user_id) return json({ error: 'user_id requerido' }, 400)

    // Llamada interna (service role) en nombre de un admin: { como: <id del admin> }.
    let caller = await getUser(req)
    if (!caller && como) {
      // Solo una clave service_role válida puede usar la Admin API con ella.
      const k = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const conClave = createClient(Deno.env.get('SUPABASE_URL')!, k)
      const { data, error } = await conClave.auth.admin.getUserById(como)
      if (!error) caller = data.user ?? null
    }
    if (!caller) return json({ error: 'No autorizado' }, 401)

    const { data: yo } = await admin.from('profiles').select('role, owner_id').eq('id', caller.id).single()
    const { data: dest } = await admin.from('profiles').select('id, email, full_name, owner_id').eq('id', user_id).single()
    if (!dest?.email) return json({ error: 'Usuario no encontrado' }, 404)

    const esAdmin = yo?.role === 'admin'
    const esSuDireccion = yo?.role === 'client' && !yo.owner_id && dest.owner_id === caller.id
    if (!esAdmin && !esSuDireccion) return json({ error: 'No autorizado' }, 403)

    // Nombre del taller (el de la cuenta principal).
    const tallerId = dest.owner_id ?? dest.id
    const { data: t } = await admin.from('profiles').select('full_name').eq('id', tallerId).single()
    const taller = t?.full_name || 'tu taller'
    const nombre = dest.owner_id ? (dest.full_name || dest.email) : taller

    const paraQuien = prueba ? caller.email! : dest.email
    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'recovery', email: paraQuien, options: { redirectTo: `${PANEL}/reset-password` },
    })
    if (linkErr || !link?.properties?.hashed_token) return json({ error: linkErr?.message ?? 'No se pudo generar el enlace' }, 500)
    // Enlace a nuestra página con el token: no se gasta hasta que el usuario guarda la contraseña.
    const enlace = `${PANEL}/reset-password?token_hash=${encodeURIComponent(link.properties.hashed_token)}&type=recovery`

    const asunto = `${prueba ? '[PRUEBA] ' : ''}Tu acceso al panel de ${taller} · MecanIA`
    const fallo = await enviarCorreo(paraQuien, asunto, plantilla(nombre, taller, dest.email, enlace))
    if (fallo) return json({ error: fallo }, 500)
    return json({ ok: true, enviado_a: paraQuien })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
