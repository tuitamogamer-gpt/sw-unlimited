-- Run in the Supabase SQL editor before enabling private multiplayer.
-- Room documents and replay checkpoints are server-only.
create table if not exists public.swu_rooms (
  code text primary key check (code ~ '^[A-Z2-9]{12}$'),
  document jsonb not null check (jsonb_typeof(document) = 'object'
    and octet_length(document::text) <= 1048576),
  revision bigint not null check (revision > 0),
  expires_at timestamptz not null
);
create index if not exists swu_rooms_expires on public.swu_rooms (expires_at);
alter table public.swu_rooms enable row level security;
revoke all on public.swu_rooms from public, anon, authenticated;
grant select, insert, update, delete on public.swu_rooms to service_role;

create or replace function public.swu_read_room(p_code text) returns jsonb
language sql stable security invoker set search_path = public
as $$
  select document from public.swu_rooms where code = p_code and expires_at > now()
$$;

create or replace function public.swu_write_room(p_code text, p_revision bigint, p_room jsonb)
returns boolean language plpgsql security invoker set search_path = public
as $$
declare
  affected integer;
  expiry timestamptz;
begin
  if p_room is not null then
    if (p_room->>'revision')::bigint is distinct from coalesce(p_revision, 0) + 1 then return false; end if;
    expiry := to_timestamp((p_room->>'expiresAt')::double precision / 1000.0);
    if expiry <= now() or expiry > now() + interval '7 hours' then return false; end if;
  end if;
  if p_revision is null and p_room is not null then
    delete from public.swu_rooms where expires_at <= now();
    insert into public.swu_rooms (code, document, revision, expires_at)
      values (p_code, p_room, 1, expiry) on conflict (code) do nothing;
  elsif p_room is null then
    delete from public.swu_rooms where code = p_code and revision = p_revision;
  else
    update public.swu_rooms
      set document = p_room, revision = revision + 1, expires_at = expiry
      where code = p_code and revision = p_revision and expires_at > now();
  end if;
  get diagnostics affected = row_count;
  return affected = 1;
end;
$$;

revoke all on function public.swu_read_room(text) from public, anon, authenticated;
revoke all on function public.swu_write_room(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.swu_read_room(text) to service_role;
grant execute on function public.swu_write_room(text, bigint, jsonb) to service_role;
