// Solo el admin puede llamar a esta función.
// Crea un usuario en auth.users, su perfil (role='client') y su integración Retell.
// Body: { email, password, full_name, retellApiKey? }
// Si no se pasa retellApiKey, se usa la clave por defecto (RETELL_API_KEY).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/cors.ts'
import { getUser } from '../_shared/auth.ts'
import { encrypt } from '../_shared/crypto.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const caller = await getUser(req)
  if (!caller) return json({ error: 'No autorizado' }, 401)

  // Verificar que el caller es admin consultando su perfil con service_role.
  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role, owner_id')
    .eq('id', caller.id)
    .single()

  const { email, password, full_name, retellApiKey, owner_id, access, redirect_to } = await req
    .json()
    .catch(() => ({}))

  const isAdmin = callerProfile?.role === 'admin'
  // La dirección principal de un taller puede añadir usuarios a SU cuenta.
  const isDireccion = callerProfile?.role === 'client' && !callerProfile?.owner_id && owner_id === caller.id
  if (!isAdmin && !isDireccion) {
    return json({ error: 'Solo los administradores pueden crear clientes' }, 403)
  }

  if (!email) return json({ error: 'email requerido' }, 400)

  // Usuario de equipo (Taller o Dirección): cuelga de la cuenta principal y ve sus datos.
  if (owner_id) {
    const { data: owner } = await admin.from('profiles').select('id, role, owner_id').eq('id', owner_id).single()
    if (!owner || owner.role !== 'client' || owner.owner_id) {
      return json({ error: 'La cuenta de dirección indicada no existe' }, 400)
    }
    let newId: string
    if (password) {
      const { data: emp, error: empErr } = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name },
      })
      if (empErr) return json({ error: empErr.message }, 400)
      newId = emp.user.id
    } else {
      // Sin contraseña: invitación por correo para que la elija.
      const { data: inv, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name }, redirectTo: redirect_to,
      })
      if (invErr) return json({ error: invErr.message }, 400)
      newId = inv.user.id
    }
    await admin.from('profiles').update({
      full_name: full_name ?? null, role: 'client', owner_id,
      access: access === 'direccion' ? 'direccion' : 'taller', payment_method_added: true,
    }).eq('id', newId)
    return json({ ok: true, user_id: newId })
  }

  if (!isAdmin) return json({ error: 'No autorizado' }, 403)
  if (!password) return json({ error: 'password requerido' }, 400)

  // Clave de Retell: la que indique el admin o, si no, la por defecto del sistema.
  const apiKey = (retellApiKey && String(retellApiKey).trim()) ||
    Deno.env.get('RETELL_API_KEY')

  // Si el admin pasó una clave, validarla contra Retell antes de crear nada.
  if (retellApiKey) {
    const check = await fetch('https://api.retellai.com/list-agents', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    if (!check.ok) {
      return json({ error: 'La API Key de Retell indicada no es válida' }, 400)
    }
  }

  // Crear el usuario con la Admin API (service_role).
  const { data: newUser, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // No requiere confirmación de email.
    user_metadata: { full_name },
  })

  if (createErr) return json({ error: createErr.message }, 400)

  // El trigger on_auth_user_created ya creó el perfil; actualizamos full_name y rol.
  await admin
    .from('profiles')
    .update({ full_name: full_name ?? null, role: 'client' })
    .eq('id', newUser.user.id)

  // Guardar la integración de Retell (cifrada) para el nuevo cliente.
  if (apiKey) {
    try {
      const encrypted = await encrypt(apiKey)
      await admin.from('retell_integrations').upsert({
        user_id: newUser.user.id,
        api_key_encrypted: encrypted,
        connected_at: new Date().toISOString(),
      })
    } catch (_e) {
      // No bloquear la creación del cliente si falla el guardado de la clave.
    }
  }

  return json({ ok: true, user_id: newUser.user.id })
})
