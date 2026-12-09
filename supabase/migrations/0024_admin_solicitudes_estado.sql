-- El superadmin, viendo la cuenta de un taller, también puede marcar solicitudes.
drop policy if exists solicitudes_estado_insert_own on public.solicitudes_estado;
create policy solicitudes_estado_insert_own on public.solicitudes_estado for insert
  with check (user_id = public.taller_id() or public.is_admin());
drop policy if exists solicitudes_estado_update_own on public.solicitudes_estado;
create policy solicitudes_estado_update_own on public.solicitudes_estado for update
  using (user_id = public.taller_id() or public.is_admin());
