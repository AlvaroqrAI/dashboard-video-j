-- Nombre del asistente que ve el taller en su panel ("Sara", "Carolina"…).
-- agents.name sigue siendo el nombre interno del agente.
alter table public.agents add column if not exists assistant_name text not null default 'Sara';

update public.agents
   set assistant_name = 'Carolina'
 where retell_agent_id in ('agent_43aa16e8d95541e452f6dc7ff7', 'agent_6fc32f179ee049223b5f9d3123');
