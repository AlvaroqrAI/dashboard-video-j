-- La cuenta de dirección puede ver los perfiles de su equipo (cuentas que cuelgan de ella).
drop policy if exists profiles_select_equipo on public.profiles;
create policy profiles_select_equipo on public.profiles for select
  using (owner_id = auth.uid());
