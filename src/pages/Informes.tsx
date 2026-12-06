import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui/Card'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/context/ToastContext'
import { KIND_LABEL, cargarInformes, enlaceInforme, fileType, formatSize, type Report, type ReportKind } from '@/lib/informes'

type Filter = 'all' | ReportKind

// "Diciembre de 2026": agrupa los informes por el mes en que se subieron.
function monthKey(iso: string): string {
  const s = new Date(iso).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const fecha = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: '#13141C', color: '#F1F0F5', fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }

export default function Informes() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [reports, setReports] = useState<Report[] | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    cargarInformes(user.id).then(setReports).catch(() => setReports([]))
  }, [user])

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    const out: { month: string; items: Report[] }[] = []
    for (const r of reports ?? []) {
      if (filter !== 'all' && r.kind !== filter) continue
      if (term && ![r.title, r.period_label, r.file_name].some(v => v.toLowerCase().includes(term))) continue
      const m = monthKey(r.created_at)
      const last = out[out.length - 1]
      if (last && last.month === m) last.items.push(r)
      else out.push({ month: m, items: [r] })
    }
    return out
  }, [reports, filter, q])

  const count = (k: Filter) => (reports ?? []).filter(r => k === 'all' || r.kind === k).length

  async function abrir(r: Report, download: boolean) {
    // La pestaña se abre dentro del clic para que el navegador no la bloquee.
    const tab = download ? null : window.open('', '_blank')
    setBusy(r.id)
    try {
      const url = await enlaceInforme(r, download)
      if (!url) throw new Error()
      if (tab) tab.location.href = url
      else window.location.href = url
    } catch {
      tab?.close()
      showToast('No se pudo abrir el informe', 'error')
    } finally {
      setBusy(null)
    }
  }

  const tabBtn = (k: Filter) => (
    <button key={k} type="button" onClick={() => setFilter(k)}
      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
        background: filter === k ? '#1E1F2B' : 'transparent', color: filter === k ? '#F1F0F5' : '#8B8A99' }}>
      {k === 'all' ? 'Todos' : KIND_LABEL[k]} <span style={{ marginLeft: 4, fontSize: 11, color: filter === k ? '#9B8FEF' : '#4A4960' }}>{count(k)}</span>
    </button>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Informes" subtitle="Los informes que prepara MecanIA sobre vuestro asistente, listos para ver y descargar." />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 4, background: '#13141C', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: 4 }}>
          {(['all', 'semanal', 'mensual', 'especial'] as Filter[]).map(tabBtn)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por título o periodo"
          style={{ width: 280, maxWidth: '100%', background: '#13141C', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '9px 14px', fontSize: 13, color: '#F1F0F5', fontFamily: 'inherit', outline: 'none' }} />
      </div>

      {reports === null ? (
        <div style={{ fontSize: 13, color: '#4A4960' }}>Cargando…</div>
      ) : groups.length === 0 ? (
        <div style={{ background: '#181922', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, padding: '44px 16px', textAlign: 'center', fontSize: 13, color: '#8B8A99' }}>
          {reports.length > 0 ? 'No hay informes con estos filtros.' : 'Todavía no hay informes. Aquí aparecerán en cuanto estén listos.'}
        </div>
      ) : groups.map(g => (
        <div key={g.month}>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: '#4A4960', letterSpacing: '0.12em', textTransform: 'uppercase', margin: '0 2px 8px' }}>{g.month}</div>
          <div style={{ background: '#181922', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14 }}>
            {g.items.map((r, i) => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', borderTop: i ? '1px solid rgba(255,255,255,0.05)' : 'none', flexWrap: 'wrap' }}>
                <div style={{ width: 42, height: 48, borderRadius: 8, background: '#13141C', border: '1px solid rgba(255,255,255,0.06)', color: '#9B8FEF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{fileType(r.file_name)}</div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#F1F0F5' }}>{r.title}{r.period_label ? ` · ${r.period_label}` : ''}</span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: '#9B8FEF', background: 'rgba(124,111,224,0.12)', borderRadius: 999, padding: '2px 8px' }}>{KIND_LABEL[r.kind]}</span>
                  </div>
                  {r.notes && <div style={{ fontSize: 13, color: '#C4C3D0', marginTop: 3 }}>{r.notes}</div>}
                  <div style={{ fontSize: 12, color: '#4A4960', marginTop: 3 }}>Subido el {fecha(r.created_at)} · {formatSize(r.file_size)}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button type="button" style={btn} disabled={busy === r.id} onClick={() => abrir(r, false)}>Ver</button>
                  <button type="button" style={btn} disabled={busy === r.id} onClick={() => abrir(r, true)}>Descargar</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
