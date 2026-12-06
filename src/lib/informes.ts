// Informes que MecanIA sube a cada taller (bucket privado `informes/<user_id>/…`).
import { supabase } from '@/lib/supabase'

export type ReportKind = 'semanal' | 'mensual' | 'especial'

export interface Report {
  id: string
  user_id: string
  title: string
  kind: ReportKind
  period_label: string
  notes: string
  file_path: string
  file_name: string
  file_size: number
  mime_type: string
  created_at: string
}

export const KIND_LABEL: Record<ReportKind, string> = { semanal: 'Semanal', mensual: 'Mensual', especial: 'Especial' }
const BUCKET = 'informes'
const COLS = 'id, user_id, title, kind, period_label, notes, file_path, file_name, file_size, mime_type, created_at'
export const MAX_BYTES = 20 * 1024 * 1024

export async function cargarInformes(userId: string): Promise<Report[]> {
  const { data, error } = await supabase.from('reports').select(COLS).eq('user_id', userId).order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as Report[]).map(r => ({ ...r, file_size: Number(r.file_size) }))
}

export async function subirInforme(
  userId: string,
  file: File,
  meta: { title: string; kind: ReportKind; period_label: string; notes: string },
): Promise<void> {
  if (file.size > MAX_BYTES) throw new Error('El archivo pasa de 20 MB')
  const safe = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_')
  const path = `${userId}/${Date.now()}-${safe}`
  const mime = file.type || 'application/octet-stream'
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false })
  if (up.error) throw up.error
  const { data: auth } = await supabase.auth.getUser()
  const { error } = await supabase.from('reports').insert({
    user_id: userId, ...meta, file_path: path, file_name: file.name, file_size: file.size, mime_type: mime, uploaded_by: auth.user?.id ?? null,
  })
  if (error) {
    await supabase.storage.from(BUCKET).remove([path])
    throw error
  }
}

export async function enlaceInforme(r: Report, download: boolean): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(r.file_path, 300, download ? { download: r.file_name } : undefined)
  return data?.signedUrl ?? null
}

export async function borrarInforme(r: Report): Promise<void> {
  const { error } = await supabase.from('reports').delete().eq('id', r.id)
  if (error) throw error
  await supabase.storage.from(BUCKET).remove([r.file_path])
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`
}

export function fileType(name: string): string {
  const ext = name.split('.').pop()?.toUpperCase() ?? ''
  return ext.length <= 5 ? ext : 'ARCHIVO'
}
