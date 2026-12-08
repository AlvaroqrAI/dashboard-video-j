-- Roles dentro de cada taller:
--  · superadmin  = profiles.role 'admin' (MecanIA).
--  · dirección   = cuenta principal del taller (owner_id null, access 'direccion').
--  · taller      = empleados: owner_id apunta a la cuenta de dirección, access 'taller'.
-- Los empleados ven los datos del taller a través de public.taller_id().

alter table public.profiles
  add column if not exists owner_id uuid references public.profiles (id) on delete cascade,
  add column if not exists access text not null default 'direccion' check (access in ('direccion', 'taller'));

-- Id del taller del usuario conectado: el suyo, o el de su dirección si es empleado.
create or replace function public.taller_id()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select owner_id from public.profiles where id = auth.uid()), auth.uid())
$$;
grant execute on function public.taller_id() to authenticated;

-- El empleado puede leer el perfil de su dirección (nombre del taller).
drop policy if exists profiles_select_taller on public.profiles;
create policy profiles_select_taller on public.profiles for select
  using (id = public.taller_id());

-- Lectura compartida: agente, llamadas, citas, vehículos, reparaciones, informes.
drop policy if exists agents_select_own on public.agents;
create policy agents_select_own on public.agents for select using (user_id = public.taller_id() or public.is_admin());

drop policy if exists "Users can read own call_logs" on public.call_logs;
drop policy if exists call_logs_select_own on public.call_logs;
create policy call_logs_select_own on public.call_logs for select using (user_id = public.taller_id());

drop policy if exists "cliente ve sus citas" on public.appointments;
drop policy if exists "cliente inserta sus citas" on public.appointments;
drop policy if exists "cliente actualiza sus citas" on public.appointments;
create policy "cliente ve sus citas" on public.appointments for select using (user_id = public.taller_id());
create policy "cliente inserta sus citas" on public.appointments for insert with check (user_id = public.taller_id());
create policy "cliente actualiza sus citas" on public.appointments for update using (user_id = public.taller_id());

drop policy if exists "cliente ve sus vehiculos" on public.vehicles;
create policy "cliente ve sus vehiculos" on public.vehicles for select using (user_id = public.taller_id());
drop policy if exists "cliente ve sus reparaciones" on public.repairs;
create policy "cliente ve sus reparaciones" on public.repairs for select using (user_id = public.taller_id());

drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports for select using (user_id = public.taller_id() or public.is_admin());

drop policy if exists informes_read on storage.objects;
create policy informes_read on storage.objects for select
  using (bucket_id = 'informes' and (public.is_admin() or (storage.foldername(name))[1] = public.taller_id()::text));

-- Solicitudes: todo el equipo marca estados; se guarda quién lo hizo.
alter table public.solicitudes_estado
  add column if not exists updated_by uuid references auth.users (id) on delete set null;

drop policy if exists solicitudes_estado_select_own on public.solicitudes_estado;
drop policy if exists solicitudes_estado_insert_own on public.solicitudes_estado;
drop policy if exists solicitudes_estado_update_own on public.solicitudes_estado;
create policy solicitudes_estado_select_own on public.solicitudes_estado for select
  using (user_id = public.taller_id() or public.is_admin());
create policy solicitudes_estado_insert_own on public.solicitudes_estado for insert
  with check (user_id = public.taller_id()
    and exists (select 1 from public.call_logs c where c.call_id = solicitudes_estado.call_id and c.user_id = public.taller_id()));
create policy solicitudes_estado_update_own on public.solicitudes_estado for update
  using (user_id = public.taller_id()) with check (user_id = public.taller_id());

-- Nadie se cambia a sí mismo de taller ni de nivel de acceso (solo admin o service role).
create or replace function public.protect_profile_access()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.owner_id is distinct from old.owner_id or new.access is distinct from old.access then
    raise exception 'No tienes permiso para modificar estos campos del perfil' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_access on public.profiles;
create trigger profiles_protect_access before update on public.profiles
  for each row execute function public.protect_profile_access();
