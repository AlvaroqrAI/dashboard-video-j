import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'

const inputCls = 'w-full rounded-lg border border-white/10 bg-[#13141C] px-3 py-2.5 text-sm text-[#F1F0F5] placeholder:text-[#4A4960] outline-none focus:border-[#7C6FE0] [color-scheme:dark] disabled:text-[#8B8A99] disabled:bg-white/[0.03]'
const lblCls = 'mb-1.5 block text-xs font-semibold text-[#C4C3D0]'
const btnCls = 'rounded-lg bg-[#7C6FE0] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#6B5ED0] disabled:opacity-40'
const tituloCls = 'mb-4 text-[15px] font-bold text-[#F1F0F5]'
const errCls = 'mt-3 text-xs text-[#F87171]'

// Ajustes: datos de la persona que ha entrado (no del taller), contraseña y 2FA.
export default function CuentaPersonal() {
  const { profile, refreshProfile } = useAuth()
  const { showToast } = useToast()
  const [email, setEmail] = useState('')
  const [nombreOriginal, setNombreOriginal] = useState('')
  const [nombre, setNombre] = useState('')
  const [guardando, setGuardando] = useState(false)

  const [pass1, setPass1] = useState('')
  const [pass2, setPass2] = useState('')
  const [errPass, setErrPass] = useState<string | null>(null)
  const [cambiando, setCambiando] = useState(false)

  const [factorId, setFactorId] = useState<string | null>(null) // factor verificado
  const [alta, setAlta] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [err2fa, setErr2fa] = useState<string | null>(null)

  const rol = profile?.role === 'admin' ? 'Superadmin' : profile?.access === 'taller' ? 'Taller' : 'Dirección'

  useEffect(() => {
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setEmail(user.email ?? '')
      const { data } = await supabase.from('profiles').select('full_name').eq('id', user.id).single()
      const n = (data as { full_name: string | null } | null)?.full_name ?? ''
      setNombre(n); setNombreOriginal(n)
      await cargarFactores()
    })()
  }, [])

  async function cargarFactores() {
    const { data } = await supabase.auth.mfa.listFactors()
    setFactorId(data?.totp.find(f => f.status === 'verified')?.id ?? null)
  }

  async function guardarNombre() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setGuardando(true)
    const { error } = await supabase.from('profiles').update({ full_name: nombre.trim() }).eq('id', user.id)
    setGuardando(false)
    if (error) { showToast('No se pudo guardar el nombre'); return }
    setNombreOriginal(nombre.trim())
    await refreshProfile()
    showToast('Nombre guardado')
  }

  async function cambiarPass() {
    setErrPass(null)
    if (pass1.length < 8) { setErrPass('La contraseña debe tener al menos 8 caracteres.'); return }
    if (pass1 !== pass2) { setErrPass('Las dos contraseñas no coinciden.'); return }
    setCambiando(true)
    const { error } = await supabase.auth.updateUser({ password: pass1 })
    setCambiando(false)
    if (error) { setErrPass(error.message); return }
    setPass1(''); setPass2('')
    showToast('Contraseña cambiada')
  }

  async function empezarAlta() {
    setErr2fa(null)
    // Limpiar altas a medias para que no choque el nombre del factor.
    const { data: f } = await supabase.auth.mfa.listFactors()
    for (const x of f?.all ?? []) if (x.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: x.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'MecanIA' })
    if (error || !data) { setErr2fa(error?.message ?? 'No se pudo iniciar'); return }
    setAlta({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }

  async function confirmarAlta() {
    if (!alta) return
    setErr2fa(null)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: alta.id, code: codigo.trim() })
    if (error) { setErr2fa('Código incorrecto. Prueba con el que aparece ahora en la app.'); return }
    setAlta(null); setCodigo('')
    await cargarFactores()
    showToast('Verificación en dos pasos activada')
  }

  async function desactivar() {
    if (!factorId) return
    if (!window.confirm('¿Desactivar la verificación en dos pasos? Al entrar ya solo se pedirá la contraseña.')) return
    const { error } = await supabase.auth.mfa.unenroll({ factorId })
    if (error) { setErr2fa(error.message); return }
    await cargarFactores()
    showToast('Verificación en dos pasos desactivada')
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <div className={tituloCls}>Tu cuenta</div>
          <label className={lblCls}>Nombre</label>
          <input value={nombre} onChange={e => setNombre(e.target.value)} className={inputCls} />
          <label className={`${lblCls} mt-4`}>Correo</label>
          <input value={email} disabled className={inputCls} />
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={() => void guardarNombre()}
              disabled={guardando || !nombre.trim() || nombre.trim() === nombreOriginal} className={btnCls}>
              {guardando ? 'Guardando…' : 'Guardar nombre'}
            </button>
            <span className="rounded-md bg-[#7C6FE0]/15 px-2 py-1 text-[11px] font-semibold text-[#B4AAF5]">{rol}</span>
          </div>
        </Card>

        <Card>
          <div className={tituloCls}>Cambiar contraseña</div>
          <label className={lblCls}>Nueva contraseña</label>
          <input type="password" autoComplete="new-password" value={pass1} onChange={e => setPass1(e.target.value)} className={inputCls} />
          <label className={`${lblCls} mt-4`}>Repítela</label>
          <input type="password" autoComplete="new-password" value={pass2} onChange={e => setPass2(e.target.value)} className={inputCls} />
          <button type="button" onClick={() => void cambiarPass()} disabled={cambiando || !pass1 || !pass2} className={`${btnCls} mt-4`}>
            {cambiando ? 'Cambiando…' : 'Cambiar contraseña'}
          </button>
          {errPass && <p className={errCls}>{errPass}</p>}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-bold text-[#F1F0F5]">Verificación en dos pasos</div>
          <span className={`rounded-md px-2 py-1 text-[11px] font-semibold ${factorId ? 'bg-[#34D399]/15 text-[#34D399]' : 'bg-white/5 text-[#C4C3D0]'}`}>
            {factorId ? 'Activada' : 'Desactivada'}
          </span>
        </div>
        <p className="mb-4 mt-1 text-xs text-[#8B8A99]">
          Además de la contraseña, al entrar se pide un código de 6 cifras de una app en tu móvil (Google Authenticator, Microsoft Authenticator…).
        </p>

        {factorId ? (
          <button type="button" onClick={() => void desactivar()} className="text-[13px] font-semibold text-[#F87171] hover:opacity-80">
            Desactivar verificación en dos pasos
          </button>
        ) : alta ? (
          <div className="flex flex-wrap items-start gap-6">
            <img src={alta.qr} alt="Código QR para la app de verificación" className="h-40 w-40 rounded-lg bg-white p-2" />
            <div className="min-w-[240px] flex-1">
              <p className="text-[13px] text-[#C4C3D0]">1. Escanea el código con la app del móvil.</p>
              <p className="mt-1 text-xs text-[#8B8A99]">Si no puedes escanearlo, escribe esta clave: <span className="font-mono text-[#F1F0F5]">{alta.secret}</span></p>
              <p className="mt-4 text-[13px] text-[#C4C3D0]">2. Escribe el código de 6 cifras que te aparece:</p>
              <div className="mt-2 flex gap-3">
                <input inputMode="numeric" maxLength={6} value={codigo} onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456" className={`${inputCls} max-w-[140px] text-center tracking-[0.3em]`} />
                <button type="button" onClick={() => void confirmarAlta()} disabled={codigo.length !== 6} className={btnCls}>Activar</button>
                <button type="button" onClick={() => { setAlta(null); setCodigo('') }} className="text-[13px] text-[#8B8A99]">Cancelar</button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => void empezarAlta()} className={btnCls}>Activar verificación en dos pasos</button>
        )}
        {err2fa && <p className={errCls}>{err2fa}</p>}
      </Card>
    </>
  )
}
