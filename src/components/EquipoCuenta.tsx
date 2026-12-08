import { useEffect, useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/Card'
import { supabase, invokeFunction } from '@/lib/supabase'

const inputCls = 'w-full rounded-lg border border-white/10 bg-[#13141C] px-3 py-2.5 text-sm text-[#F1F0F5] placeholder:text-[#4A4960] outline-none focus:border-[#7C6FE0] [color-scheme:dark]'
const lblCls = 'mb-1.5 block text-xs font-semibold text-[#C4C3D0]'

interface Miembro { id: string; email: string | null; full_name: string | null; access: string | null }

function iniciales(n: string | null, e: string | null) {
  const base = (n || e || '?').trim()
  const p = base.split(/\s+/)
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || base[0].toUpperCase()
}

function Fila({ m, badge, acento, onDelete }: { m: Miembro; badge: string; acento?: boolean; onDelete?: () => void }) {
  return (
    <div className="flex items-center gap-3 border-t border-white/5 px-4 py-3 first:border-t-0">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#7C6FE0]/15 text-xs font-bold text-[#B4AAF5]">
        {iniciales(m.full_name, m.email)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-[#F1F0F5]">{m.full_name || '—'}</div>
        <div className="truncate text-xs text-[#8B8A99]">{m.email}</div>
      </div>
      <span className={`rounded-md px-2 py-1 text-[11px] font-semibold ${acento ? 'bg-[#7C6FE0]/15 text-[#B4AAF5]' : 'bg-white/5 text-[#C4C3D0]'}`}>{badge}</span>
      {onDelete && (
        <button type="button" onClick={onDelete} className="ml-1 text-xs font-semibold text-[#F87171] hover:opacity-80">Eliminar</button>
      )}
    </div>
  )
}

// Ajustes (cuenta de dirección): equipo con acceso al panel y alta de usuarios.
export default function EquipoCuenta({ ownerId, nombreTaller, direccion, puedeGestionar }: {
  ownerId: string; nombreTaller: string; direccion: Miembro; puedeGestionar: boolean
}) {
  const [rows, setRows] = useState<Miembro[]>([])
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [rol, setRol] = useState<'taller' | 'direccion'>('taller')
  const [ponerPass, setPonerPass] = useState(false)
  const [password, setPassword] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const recargar = async () => {
    const { data } = await supabase.from('profiles').select('id, email, full_name, access')
      .eq('owner_id', ownerId).order('created_at')
    setRows((data ?? []) as Miembro[])
  }
  useEffect(() => { void recargar() }, [ownerId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function crear(e: FormEvent) {
    e.preventDefault()
    if (ponerPass && password.length < 8) { setMsg({ text: 'La contraseña debe tener al menos 8 caracteres.', ok: false }); return }
    setSending(true); setMsg(null)
    try {
      await invokeFunction('create-client', {
        email: email.trim(), full_name: nombre.trim(), owner_id: ownerId, access: rol,
        password: ponerPass ? password : undefined,
        redirect_to: `${window.location.origin}/reset-password`,
      })
      setMsg({ text: ponerPass ? `Usuario creado. Pásale a ${email.trim()} su correo y contraseña.` : `Invitación enviada a ${email.trim()}.`, ok: true })
      setNombre(''); setEmail(''); setPassword(''); setPonerPass(false); setRol('taller')
      await recargar()
    } catch (err) {
      setMsg({ text: `No se pudo crear: ${err instanceof Error ? err.message : 'error'}`, ok: false })
    } finally {
      setSending(false)
    }
  }

  async function borrar(m: Miembro) {
    if (!window.confirm(`¿Eliminar el acceso de ${m.full_name || m.email}? No se puede deshacer.`)) return
    try {
      await invokeFunction('delete-client', { userId: m.id })
      await recargar()
    } catch {
      setMsg({ text: 'No se pudo eliminar el usuario', ok: false })
    }
  }

  return (
    <Card>
      <div className="text-[15px] font-bold text-[#F1F0F5]">Equipo de {nombreTaller}</div>
      <div className="mb-4 mt-1 text-xs text-[#8B8A99]">Personas con acceso a este panel.</div>

      <div className="overflow-hidden rounded-xl border border-white/10">
        <Fila m={{ id: 'mecania', full_name: 'Soporte MecanIA', email: 'alvaroqrmarketing@gmail.com', access: null }} badge="Superadmin" acento />
        <Fila m={direccion} badge="Dirección" />
        {rows.map(m => (
          <Fila key={m.id} m={m} badge={m.access === 'direccion' ? 'Dirección' : 'Taller'}
            onDelete={puedeGestionar ? () => void borrar(m) : undefined} />
        ))}
      </div>

      {puedeGestionar && (
        <form onSubmit={crear} className="mt-6 border-t border-white/10 pt-5">
          <div className="mb-4 text-sm font-bold text-[#F1F0F5]">Añadir usuario a esta cuenta</div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={lblCls}>Nombre</label>
              <input required value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej.: Recepción" className={inputCls} />
            </div>
            <div>
              <label className={lblCls}>Correo</label>
              <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="recepcion@taller.es" className={inputCls} />
            </div>
            <div>
              <label className={lblCls}>Rol</label>
              <select value={rol} onChange={e => setRol(e.target.value as 'taller' | 'direccion')} className={inputCls}>
                <option value="taller">Taller (llamadas, solicitudes, calendario, agente e informes)</option>
                <option value="direccion">Dirección (acceso completo de la cuenta)</option>
              </select>
            </div>
            {ponerPass && (
              <div>
                <label className={lblCls}>Contraseña</label>
                <input required type="text" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" className={inputCls} />
              </div>
            )}
          </div>
          <label className="mt-4 flex cursor-pointer items-center gap-2 text-[13px] text-[#C4C3D0]">
            <input type="checkbox" checked={ponerPass} onChange={e => setPonerPass(e.target.checked)} className="accent-[#7C6FE0]" />
            Ponerle yo la contraseña (si no, le llega una invitación por correo para que la elija)
          </label>
          <button type="submit" disabled={sending}
            className="mt-4 rounded-lg bg-[#7C6FE0] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#6B5ED0] disabled:opacity-40">
            {sending ? 'Enviando…' : ponerPass ? 'Crear usuario' : 'Enviar invitación'}
          </button>
          {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-[#34D399]' : 'text-[#F87171]'}`}>{msg.text}</p>}
        </form>
      )}
    </Card>
  )
}
