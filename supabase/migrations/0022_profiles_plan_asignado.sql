-- La ficha de cliente (admin) y client-billing leen el plan asignado, pero las
-- columnas no existían: la ficha devolvía "Cliente no encontrado".
alter table public.profiles
  add column if not exists assigned_plan_name text,
  add column if not exists assigned_price_id text;
