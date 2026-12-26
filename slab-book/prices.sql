-- Slab Book price checks: run after setup.sql (Supabase SQL Editor). Safe to run again. Holds no keys.
-- Each person's Card Hedge key sits in a table nobody can read back; the database makes the call for them.
create extension if not exists http with schema extensions;

create table if not exists public.slab_keys (
  uid uuid primary key references auth.users(id) on delete cascade,
  key text not null check (length(key) between 10 and 300),
  saved_at timestamptz not null default now()
);
alter table public.slab_keys enable row level security;
revoke all on public.slab_keys from anon, authenticated;

create or replace function public.slab_key_on() returns boolean
language sql stable security definer set search_path = '' as
$$ select public.slab_role() is not null and exists (select 1 from public.slab_keys where uid = auth.uid()) $$;

create or replace function public.slab_key_save(p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.slab_role() is null then raise exception 'no access'; end if;
  if coalesce(btrim(p_key), '') = '' then delete from public.slab_keys where uid = auth.uid(); return false; end if;
  if btrim(p_key) !~ '^[A-Za-z0-9._~+/=-]+$' or length(btrim(p_key)) not between 10 and 300 then raise exception 'not a key'; end if;
  insert into public.slab_keys (uid, key) values (auth.uid(), btrim(p_key))
    on conflict (uid) do update set key = excluded.key, saved_at = now();
  return true;
end $$;

-- Only these four lookups, only to Card Hedge, only with the caller's own key.
create or replace function public.slab_ch(p_path text, p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k text; r extensions.http_response; wait text; b jsonb;
begin
  if public.slab_role() is null then raise exception 'no access'; end if;
  if p_path is null or p_path not in ('card-search', 'comps', 'details-by-certs') then raise exception 'not allowed'; end if;
  select key into k from public.slab_keys where uid = auth.uid();
  if k is null then return jsonb_build_object('status', 0, 'error', 'no key'); end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '7000');
    r := extensions.http(('POST', 'https://api.cardhedger.com/v1/cards/' || p_path,
      array[extensions.http_header('X-API-Key', k)], 'application/json', p_body::text)::extensions.http_request);
  exception when others then return jsonb_build_object('status', 0, 'error', 'unreachable');
  end;
  select h.value into wait from unnest(r.headers) h where lower(h.field) = 'retry-after' limit 1;
  begin b := r.content::jsonb; exception when others then b := null; end;
  return jsonb_build_object('status', r.status, 'retry', wait, 'body', case when r.status = 200 then b end);
end $$;

revoke all on function public.slab_key_on(), public.slab_key_save(text), public.slab_ch(text, jsonb) from public, anon;
grant execute on function public.slab_key_on(), public.slab_key_save(text), public.slab_ch(text, jsonb) to authenticated;
select 'ready' as prices, (select extversion from pg_extension where extname = 'http') as http;
