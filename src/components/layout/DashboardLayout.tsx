import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import Sidebar, { RUTAS_TALLER } from './Sidebar'
import Topbar from './Topbar'

const pageTitles: Record<string, string> = {
  '/': 'Inicio',
  '/agents': 'Mi Agente',
  '/calls': 'Llamadas',
  '/solicitudes': 'Solicitudes',
  '/informes': 'Informes',
  '/calendar': 'Calendario',
  '/billing': 'Facturación',
  '/settings': 'Ajustes',
}

export default function DashboardLayout() {
  const location = useLocation()
  const { profile } = useAuth()

  useEffect(() => {
    const label = pageTitles[location.pathname] ?? 'Dashboard'
    document.title = `${label} · MecanIA`
  }, [location.pathname])

  // Cuenta "Taller" (empleados): solo sus secciones; el resto vuelve al Inicio.
  if (profile?.access === 'taller' && !RUTAS_TALLER.includes(location.pathname)) return <Navigate to="/" replace />

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: '#0D0E14' }}>
      <Sidebar />
      <div style={{ display: 'flex', flex: 1, flexDirection: 'column', overflow: 'hidden' }}>
        <Topbar />
        <main style={{ flex: 1, overflowY: 'auto', background: '#0D0E14', padding: '20px 24px' }}>
          <div key={location.pathname} className="page-transition">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
