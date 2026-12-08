import { useEffect, useState, type FormEvent } from 'react'
import { Card } from '@/components/ui/Card'
import {
  KIND_LABEL, MAX_BYTES, borrarInforme, cargarInformes, enlaceInforme, formatSize, subirInforme,
  type Report, type ReportKind,
} from '@/lib/informes'

const inputCls = 'w-full rounded-lg border border-white/10 bg-[#13141C] px-3 py-2.5 text-sm text-[#F1F0F5] placeholder:text-[#4A4960] outline-none focus:border-[#7C6FE0] [color-scheme:dark]'
const btnCls = 'rounded-lg bg-[#7C6FE0] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#6B5ED0] disabled:opacity-40'
const headCls = 'mb-6 text-xs font-bold uppercase tracking-[0.15em] text-[#F1F0F5]'
const ACCEPT = '.pdf,.xlsx,.xls,.csv,.docx,.doc,.pptx,.png,.jpg,.jpeg'

// Ficha de cliente (admin): subir, ver y borrar los informes que verá el taller.
export default function InformesCliente({ userId }: { userId: string }) {
  const [reports, setReports] = useState<Report[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<ReportKind>('semanal')
  const [title, setTitle] = useState('Informe semanal')
  const [period, setPeriod] = useState('')
  const [notes, setNotes] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [inputKey, setInputKey] = useState(0)
  const tooBig = !!file && file.size > MAX_BYTES

  const recargar = () => cargarInformes(userId).then(setReports).catch(() => setReports([]))
  useEffect(() => { void recargar() }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  function changeKind(k: ReportKind) {
    if (!title.trim() || title === `Informe ${kind}`) setTitle(k === 'especial' ? '' : `Informe ${k}`)
    setKind(k)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!file || tooBig || !title.trim()) return
    setSending(true)
    try {
      await subirInforme(userId, file, { title: title.trim(), kind, period_label: period.trim(), notes: notes.trim() })
      setMsg({ text: 'Informe subido. El taller ya lo ve en su panel.', ok: true })
      setFile(null); setPeriod(''); setNotes(''); setInputKey(k => k + 1)
      await recargar()
    } catch (err) {
      setMsg({ text: `No se pudo subir: ${err instanceof Error ? err.message : 'error'}`, ok: false })
    } finally {
      setSending(false)
    }
  }

  async function ver(r: Report) {
    const tab = window.open('', '_blank')
    const url = await enlaceInforme(r, false)
    if (url && tab) tab.location.href = url
    else tab?.close()
  }

  async function borrar(r: Report) {
    if (!window.confirm(`¿Borrar «${r.title}${r.period_label ? ` · ${r.period_label}` : ''}»? El taller dejará de verlo y no se puede deshacer.`)) return
    try {
      await borrarInforme(r)
      await recargar()
    } catch {
      setMsg({ text: 'No se pudo borrar el informe', ok: false })
    }
  }

  return (
    <Card className="mb-6">
      <h2 className={headCls}>Informes del cliente</h2>
      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <input key={inputKey} type="file" required accept={ACCEPT} onChange={e => setFile(e.target.files?.[0] ?? null)} className={inputCls} />
          <p className={`mt-1 text-xs ${tooBig ? 'text-[#F87171]' : 'text-[#8B8A99]'}`}>
            {tooBig ? 'El archivo pasa de 20 MB.' : file ? `${file.name} · ${formatSize(file.size)}` : 'PDF, Excel, Word, PowerPoint o imagen. Máximo 20 MB.'}
          </p>
        </div>
        <select value={kind} onChange={e => changeKind(e.target.value as ReportKind)} className={inputCls}>
          {(Object.keys(KIND_LABEL) as ReportKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        <input required value={title} onChange={e => setTitle(e.target.value)} placeholder="Título" className={inputCls} />
        <input value={period} onChange={e => setPeriod(e.target.value)} placeholder="Periodo (ej.: Semana del 1 al 7 de diciembre)" className={`sm:col-span-2 ${inputCls}`} />
        <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Comentario para el taller (opcional)" className={`sm:col-span-2 ${inputCls}`} />
        <div className="sm:col-span-2">
          <button type="submit" disabled={sending || !file || tooBig || !title.trim()} className={btnCls}>
            {sending ? 'Subiendo…' : 'Subir informe'}
          </button>
        </div>
      </form>
      {msg && <p className={`mt-3 text-xs ${msg.ok ? 'text-[#34D399]' : 'text-[#F87171]'}`}>{msg.text}</p>}

      <div className="mt-6">
        {reports.length === 0 ? (
          <p className="text-xs uppercase tracking-[0.2em] text-[#8B8A99]">Este cliente no tiene informes.</p>
        ) : reports.map(r => (
          <div key={r.id} className="flex items-center gap-3 border-t border-white/5 py-3 text-sm">
            <div className="flex-1">
              <span className="font-bold">{r.title}{r.period_label ? ` · ${r.period_label}` : ''}</span>
              <span className="ml-2 text-xs text-[#8B8A99]">{KIND_LABEL[r.kind]} · {new Date(r.created_at).toLocaleDateString('es-ES')} · {formatSize(r.file_size)}</span>
            </div>
            <button type="button" onClick={() => void ver(r)} className="text-xs font-bold uppercase underline">Ver</button>
            <button type="button" onClick={() => void borrar(r)} className="text-xs font-bold uppercase text-[#F87171] underline">Borrar</button>
          </div>
        ))}
      </div>
    </Card>
  )
}
