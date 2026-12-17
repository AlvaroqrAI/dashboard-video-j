import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { DEMO_MODE, type DemoProfile, type Role } from '@/lib/demo'

interface AuthContextValue {
  user: User | { id: string; email: string } | null
  profile: DemoProfile | null
  // loading es true hasta que tanto la sesión como el perfil están resueltos.
  loading: boolean
  signIn: (email: string, password: string) => Promise<DemoProfile>
  signOut: () => Promise<void>
  demoLogin: (role: Role) => void
  markPaymentAdded: () => void
  // Vuelve a leer el perfil del backend (p.ej. tras volver de Stripe Checkout).
  refreshProfile: () => Promise<DemoProfile | null>
  verComo: (clientId: string | null) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

const demoProfiles: Record<Role, DemoProfile> = {
  admin: {
    id: 'demo-admin',
    email: 'admin@umindsai.com',
    full_name: 'Administrador',
    role: 'admin',
    payment_method_added: true,
  },
  client: {
    id: 'demo-client',
    email: 'cliente@demo.es',
    full_name: 'Clínica Dental Sonríe',
    role: 'client',
    payment_method_added: false,
  },
}

async function fetchProfile(userId: string): Promise<DemoProfile | null> {
  const { data } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, payment_method_added, owner_id, access')
    .eq('id', userId)
    .single()
  const p = data as DemoProfile | null
  // Empleado del taller: se muestra el nombre del taller (el de su dirección).
  if (p?.owner_id) {
    const { data: owner } = await supabase.from('profiles').select('full_name').eq('id', p.owner_id).single()
    p.user_name = p.full_name
    p.full_name = (owner as { full_name: string } | null)?.full_name || p.full_name
    p.payment_method_added = true
  }
  // Superadmin "dentro" de la cuenta de un cliente.
  const verComo = sessionStorage.getItem(VER_COMO_KEY)
  if (p?.role === 'admin' && verComo) {
    const { data: c } = await supabase.from('profiles').select('full_name, email').eq('id', verComo).single()
    if (c) {
      p.user_name = p.full_name || p.email
      p.full_name = (c as { full_name: string | null; email: string }).full_name || (c as { email: string }).email
      p.viendo_como = verComo
    } else {
      sessionStorage.removeItem(VER_COMO_KEY)
    }
  }
  return p
}

const VER_COMO_KEY = 'mecania_ver_como'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<DemoProfile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (DEMO_MODE) {
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(async ({ data }) => {
      // Con verificación en dos pasos activa, una sesión sin el código no vale: fuera.
      if (data.session) {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
          await supabase.auth.signOut()
          return
        }
      }
      setSession(data.session)
      if (data.session) {
        const p = await fetchProfile(data.session.user.id)
        setProfile(p)
      }
    }).catch((err) => {
      console.error('[auth] no se pudo recuperar la sesión:', err)
    }).finally(() => setLoading(false))

    // Supabase lanza este aviso con la sesión bloqueada: si aquí se espera a otra
    // consulta, las dos se bloquean entre sí y el login se queda en "Accediendo…".
    // Por eso el perfil se pide después, fuera del aviso.
    let usuarioActual: string | null = null
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      const id = s?.user.id ?? null
      usuarioActual = id
      if (!id) {
        setProfile(null)
        return
      }
      setTimeout(() => {
        void fetchProfile(id).then((p) => {
          // Si mientras tanto se cerró la sesión, este perfil ya no vale.
          if (p && usuarioActual === id) setProfile(p)
        })
      }, 0)
    })

    return () => sub.subscription.unsubscribe()
  }, [])

  // Devuelve el perfil para que el componente de login pueda redirigir por rol.
  const signIn = async (email: string, password: string): Promise<DemoProfile> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    const p = await fetchProfile(data.user.id)
    if (!p) throw new Error('No se encontró el perfil del usuario.')
    setProfile(p)
    return p
  }

  const signOut = async () => {
    if (DEMO_MODE) {
      setProfile(null)
      return
    }
    await supabase.auth.signOut()
    setProfile(null)
  }

  const demoLogin = (role: Role) => setProfile({ ...demoProfiles[role] })
  const markPaymentAdded = () =>
    setProfile((p) => (p ? { ...p, payment_method_added: true } : p))

  const refreshProfile = async (): Promise<DemoProfile | null> => {
    if (DEMO_MODE || !session) return profile
    const p = await fetchProfile(session.user.id)
    setProfile(p)
    return p
  }

  const user = DEMO_MODE
    ? profile
      ? { id: profile.id, email: profile.email }
      : null
    : session?.user
      // Para un empleado, "user.id" es el del taller: así todas las páginas cargan
      // los datos del taller. Su propio id queda en profile.id.
      ? (profile?.owner_id ? { ...session.user, id: profile.owner_id }
        : profile?.viendo_como ? { ...session.user, id: profile.viendo_como }
        : session.user)
      : null

  // Superadmin: entrar / salir del panel de un cliente.
  const verComo = async (clientId: string | null) => {
    if (clientId) sessionStorage.setItem(VER_COMO_KEY, clientId)
    else sessionStorage.removeItem(VER_COMO_KEY)
    await refreshProfile()
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        signIn,
        signOut,
        demoLogin,
        markPaymentAdded,
        refreshProfile,
        verComo,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
