-- Estado de cada solicitud que deja el asistente (pendiente / llamado / descartado).
-- Tabla aparte para que el taller pueda marcarlas sin tener permiso de escritura
-- sobre call_logs. Sin fila = pendiente.
create table if not exists public.solicitudes_estado (
  call_id    text primary key references public.call_logs(call_id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  estado     text not null default 'pendiente' check (estado in ('pendiente', 'llamado', 'descartado')),
  updated_at timestamptz not null default now()
);

alter table public.solicitudes_estado enable row level security;

drop policy if exists solicitudes_estado_select_own on public.solicitudes_estado;
create policy solicitudes_estado_select_own on public.solicitudes_estado
  for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists solicitudes_estado_insert_own on public.solicitudes_estado;
create policy solicitudes_estado_insert_own on public.solicitudes_estado
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.call_logs c where c.call_id = solicitudes_estado.call_id and c.user_id = auth.uid())
  );

drop policy if exists solicitudes_estado_update_own on public.solicitudes_estado;
create policy solicitudes_estado_update_own on public.solicitudes_estado
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
