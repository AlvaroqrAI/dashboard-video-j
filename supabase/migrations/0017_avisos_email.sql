-- Avisos por correo de las solicitudes que recoge el agente.
-- agents.notify_email: buzón del taller que recibe un correo por cada solicitud
--   y el resumen diario (null = sin avisos).
-- call_logs.notified_at: marca de envío, para no repetir el aviso si Retell
--   reintenta el webhook.
alter table public.agents add column if not exists notify_email text;
alter table public.call_logs add column if not exists notified_at timestamptz;

update public.agents
   set notify_email = 'citas@srcautomocion.com'
 where retell_agent_id = 'agent_6fc32f179ee049223b5f9d3123';
