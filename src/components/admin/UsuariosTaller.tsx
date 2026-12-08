import { useEffect, useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/Card'
import { supabase, invokeFunction } from '@/lib/supabase'

const inputCls = 'w-full rounded-lg border border-white/10 bg-[#13141C] px-3 py-2.5 text-sm text-[#F1F0F5] placeholder:text-[#4A4960] outline-none focus:border-[#7C6FE0] [color-scheme:dark]'
const btnCls = 'rounded-lg bg-[#7C6FE0] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#6B5ED0] disabled:opacity-40'
const headCls = 'mb-2 text-xs font-bold uppercase tracking-[0.15em] text-[#F1F0F5]'

interface Empleado { id: string; email: string | null; full_name: string | null; created_at: string }

// Ficha de cliente (admin): cuentas "Taller" (empleados) que cuelgan de esta cuenta de dirección.
export default function UsuariosTaller({ ownerId }: { ownerId: string }) {
  const [rows, setRows] = useState<Empleado[]>([])
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  const recargar = async () => {
    const { data } = await supabase.from('profiles').select('id, email, full_name, created_at')
      .eq('owner_id', ownerId).order('created_at')
    setRows((data ?? []) as Empleado[])
  }
  useEffect(() => { void recargar() }, [ownerId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function crear(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) { setMsg({ text: 'La contraseña debe tener al menos 8 caracteres.', ok: false }); return }
    setSending(true)
    try {
      await invokeFunction('create-client', { email: email.trim(), password, full_name: nombre.trim(), owner_id: ownerId })
      setMsg({ text: `Cuenta creada para ${email.trim()}. Pásale el correo y la contraseña.`, ok: true })
      setNombre(''); setEmail(''); setPassword('')
      await recargar()
    } catch (err) {
      setMsg({ text: `No se pudo crear: ${err instanceof Error ? err.message : 'error'}`, ok: false })
    } finally {
      setSending(false)
    }
  }

  async function borrar(r: Empleado) {
    if (!window.confirm(`¿Eliminar la cuenta de ${r.full_name || r.email}? Dejará de poder entrar y no se puede deshacer.`)) return
    try {
      await invokeFunction('delete-client', { userId: r.id })
      await recargar()
    } catch {
      setMsg({ text: 'No se pudo eliminar la cuenta', ok: false })
    }
  }

  return (
    <Card className="mb-6">
      <h2 className={headCls}>Usuarios del taller</h2>
      <p className="mb-5 text-xs text-[#8B8A99]">
        Esta es la cuenta de <b>Dirección</b> (lo ve todo). Las cuentas <b>Taller</b> son para los empleados:
        ven Inicio, Llamadas, Solicitudes, Calendario, Mi Agente e Informes.
      </p>
      <form onSubmit={crear} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <input required value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre (ej.: Ramón)" className={inputCls} />
        <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Correo" className={inputCls} />
        <input required type="text" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Contraseña (mín. 8)" className={inputCls} />
        <div className="sm:col-span-3">
          <button type="submit" disabled={sending} className={btnCls}>{sending ? 'Creando…' : 'Crear cuenta Taller'}</button>
        </div>
      </form>
      {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-[#34D399]' : 'text-[#F87171]'}`}>{msg.text}</p>}
      <div className="mt-6">
        {rows.length === 0 ? (
          <p className="text-xs uppercase tracking-[0.2em] text-[#8B8A99]">Todavía no hay cuentas de taller.</p>
        ) : rows.map(r => (
          <div key={r.id} className="flex items-center gap-3 border-t border-white/5 py-3 text-sm">
            <div className="flex-1">
              <span className="font-bold">{r.full_name || '—'}</span>
              <span className="ml-2 text-xs text-[#8B8A99]">{r.email} · Taller · desde {new Date(r.created_at).toLocaleDateString('es-ES')}</span>
            </div>
            <button type="button" onClick={() => void borrar(r)} className="text-xs font-bold uppercase text-[#F87171] underline">Eliminar</button>
          </div>
        ))}
      </div>
    </Card>
  )
}
