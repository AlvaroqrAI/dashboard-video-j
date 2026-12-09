import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

// Elegir / cambiar contraseña.
// - Enlace de MecanIA: ?token_hash=…&type=recovery. El enlace NO se gasta al abrirlo
//   (Gmail y otros lo "visitan" para revisarlo); solo al pulsar Guardar.
// - Enlace estándar de Supabase (#access_token / ?code): la sesión llega sola.
export default function ResetPassword() {
  const navigate = useNavigate()
  const params = new URLSearchParams(window.location.search)
  const tokenHash = params.get('token_hash')
  const tipo = (params.get('type') as 'recovery' | 'invite' | null) ?? 'recovery'

  const [pass1, setPass1] = useState('')
  const [pass2, setPass2] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [haySesion, setHaySesion] = useState(false)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setHaySesion(!!data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setHaySesion(!!s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (pass1.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return }
    if (pass1 !== pass2) { setError('Las dos contraseñas no coinciden.'); return }
    setLoading(true)
    if (tokenHash && !haySesion) {
      const { error: errVer } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo })
      if (errVer) {
        setLoading(false)
        setError('Este enlace ha caducado o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?» en la pantalla de acceso.')
        return
      }
    } else if (!haySesion) {
      setLoading(false)
      setError('Este enlace ha caducado o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?» en la pantalla de acceso.')
      return
    }
    const { error: errUpd } = await supabase.auth.updateUser({ password: pass1 })
    if (errUpd) { setLoading(false); setError(errUpd.message); return }
    // Cerrar la sesión de recuperación: que entre con su correo y la contraseña nueva.
    await supabase.auth.signOut()
    setLoading(false)
    setDone(true)
    setTimeout(() => navigate('/login', { replace: true }), 1800)
  }

  const input = { width: '100%', background: '#1E1F2B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 9, color: '#F1F0F5', padding: '0.75rem 1rem', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' } as const
  const label = { display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#C4C3D0', marginBottom: '0.5rem' } as const

  return (
    <div style={{ minHeight: '100vh', background: '#0D0E14', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 16px' }}>
      <div style={{ width: '100%', maxWidth: 420, background: '#181922', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: '2.5rem' }}>
        <div style={{ fontSize: '1.6rem', fontWeight: 800, letterSpacing: '-0.02em', color: '#F1F0F5' }}>
          Mecan<span style={{ color: '#9B8FEF' }}>IA</span>
        </div>
        <h1 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#F1F0F5', margin: '1.2rem 0 0.3rem' }}>Elige tu contraseña</h1>
        <p style={{ fontSize: '0.8rem', color: '#8B8A99', marginBottom: '1.6rem' }}>Con ella entrarás al panel junto a tu correo.</p>

        {done ? (
          <p style={{ fontSize: '0.85rem', color: '#34D399' }}>Contraseña guardada. Te llevamos a la pantalla de acceso…</p>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={label}>Nueva contraseña</label>
              <input type="password" required autoComplete="new-password" value={pass1} onChange={e => setPass1(e.target.value)} style={input} />
            </div>
            <div>
              <label style={label}>Repítela</label>
              <input type="password" required autoComplete="new-password" value={pass2} onChange={e => setPass2(e.target.value)} style={input} />
            </div>
            {error && (
              <div style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 8, padding: '0.6rem 0.9rem', fontSize: '0.8rem', color: '#F87171' }}>{error}</div>
            )}
            <button type="submit" disabled={loading}
              style={{ width: '100%', background: '#7C6FE0', color: '#fff', border: 'none', borderRadius: 9, padding: '0.85rem', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer', opacity: loading ? 0.5 : 1, fontFamily: 'inherit' }}>
              {loading ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
