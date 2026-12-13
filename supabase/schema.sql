-- Esquema del chatbot. Se puede ejecutar varias veces sin error ni pérdida de datos.
-- Solo el servidor (clave secreta / service_role) accede a estas tablas.

-- Conversaciones
create table if not exists public.conversations (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mensajes (el id creciente fija el orden dentro de la conversación)
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(btrim(content)) > 0 and length(content) <= 20000),
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_id_idx
  on public.messages (conversation_id, id);

-- Contadores del límite por IP. ip_hash es un HMAC, nunca la IP.
create table if not exists public.rate_limits (
  ip_hash text not null,
  kind text not null check (kind in ('minute', 'day')),
  window_start timestamptz not null,
  count int not null default 0,
  primary key (ip_hash, kind, window_start)
);

-- Para borrar ventanas antiguas
create index if not exists rate_limits_window_start_idx
  on public.rate_limits (window_start);

-- Guarda un intercambio completo en una sola transacción.
create or replace function public.save_exchange(
  p_conversation_id uuid,
  p_user text,
  p_assistant text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.conversations (id)
  values (p_conversation_id)
  on conflict (id) do update set updated_at = now();

  insert into public.messages (conversation_id, role, content)
  values (p_conversation_id, 'user', p_user);

  insert into public.messages (conversation_id, role, content)
  values (p_conversation_id, 'assistant', p_assistant);
end;
$$;

-- Cuenta una petición. Devuelve 'ok', 'minute' o 'day'.
-- El insert ... on conflict es atómico: peticiones simultáneas se serializan en la fila.
-- Si se supera el minuto, se devuelve antes de tocar el contador diario.
create or replace function public.check_rate_limit(
  p_ip_hash text,
  p_per_minute int,
  p_per_day int
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
begin
  -- Limpieza de ventanas de más de 2 días
  delete from public.rate_limits where window_start < now() - interval '2 days';

  insert into public.rate_limits as r (ip_hash, kind, window_start, count)
  values (p_ip_hash, 'minute', date_trunc('minute', now()), 1)
  on conflict (ip_hash, kind, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  if v_count > p_per_minute then
    return 'minute';
  end if;

  insert into public.rate_limits as r (ip_hash, kind, window_start, count)
  values (p_ip_hash, 'day', date_trunc('day', now() at time zone 'utc') at time zone 'utc', 1)
  on conflict (ip_hash, kind, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  if v_count > p_per_day then
    return 'day';
  end if;

  return 'ok';
end;
$$;

-- Seguridad: RLS activado y sin políticas (anon y authenticated no ven nada).
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.rate_limits enable row level security;

-- Permisos: se quita todo y solo service_role recibe lo necesario.
revoke all on table public.conversations, public.messages, public.rate_limits
  from public, anon, authenticated, service_role;
revoke all on sequence public.messages_id_seq
  from public, anon, authenticated, service_role;
revoke all on function public.save_exchange(uuid, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.check_rate_limit(text, int, int)
  from public, anon, authenticated, service_role;

grant select, insert, update on table public.conversations to service_role;
grant select, insert on table public.messages to service_role;
grant select, insert, update, delete on table public.rate_limits to service_role;
grant usage on sequence public.messages_id_seq to service_role;
grant execute on function public.save_exchange(uuid, text, text) to service_role;
grant execute on function public.check_rate_limit(text, int, int) to service_role;

-- Que la API de Supabase vea las funciones nuevas
notify pgrst, 'reload schema';

-- Limpieza manual (ejecutar cuando se quiera): borra conversaciones de más de 30 días
-- y, por cascada, sus mensajes.
-- delete from public.conversations where updated_at < now() - interval '30 days';
