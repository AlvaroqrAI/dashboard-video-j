-- Informes: MecanIA sube los informes (PDF, Excel, imágenes…) de cada taller y el
-- taller los consulta y descarga desde su panel.
--  · Ficheros en el bucket privado `informes`, en la carpeta <user_id>/…
--  · Metadatos en la tabla `reports`.
-- Solo el admin sube y borra; cada taller solo ve lo suyo.

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'semanal' check (kind in ('semanal', 'mensual', 'especial')),
  period_label text not null default '',
  notes text not null default '',
  file_path text not null unique,
  file_name text not null,
  file_size bigint not null default 0,
  mime_type text not null default '',
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists reports_user_created_idx on public.reports (user_id, created_at desc);

alter table public.reports enable row level security;

create policy reports_select on public.reports for select
  using (user_id = auth.uid() or public.is_admin());
create policy reports_admin on public.reports for all
  using (public.is_admin()) with check (public.is_admin());

-- Bucket privado (20 MB por fichero). Los enlaces de descarga son firmados y caducan.
insert into storage.buckets (id, name, public, file_size_limit)
values ('informes', 'informes', false, 20971520)
on conflict (id) do nothing;

create policy informes_read on storage.objects for select
  using (
    bucket_id = 'informes'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );
create policy informes_admin_insert on storage.objects for insert
  with check (bucket_id = 'informes' and public.is_admin());
create policy informes_admin_update on storage.objects for update
  using (bucket_id = 'informes' and public.is_admin());
create policy informes_admin_delete on storage.objects for delete
  using (bucket_id = 'informes' and public.is_admin());
