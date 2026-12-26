-- Slab Book card reading: run after setup.sql (Supabase SQL Editor). Safe to run again. Holds no keys.
-- Each person's Claude API key sits in a table nobody can read back; the database sends their card photos for them.
create extension if not exists pg_net;

create table if not exists public.slab_ai_keys (
  uid uuid primary key references auth.users(id) on delete cascade,
  key text not null,
  saved_at timestamptz not null default now()
);
create table if not exists public.slab_ai_jobs (
  id bigint primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.slab_ai_keys enable row level security;
alter table public.slab_ai_jobs enable row level security;
revoke all on public.slab_ai_keys, public.slab_ai_jobs from anon, authenticated;

create or replace function public.slab_ai_on() returns boolean
language sql stable security definer set search_path = '' as
$$ select public.slab_role() is not null and exists (select 1 from public.slab_ai_keys where uid = auth.uid()) $$;

create or replace function public.slab_ai_save(p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.slab_role() is null then raise exception 'no access'; end if;
  if coalesce(btrim(p_key), '') = '' then delete from public.slab_ai_keys where uid = auth.uid(); return false; end if;
  if btrim(p_key) !~ '^sk-ant-[A-Za-z0-9_-]+$' or length(btrim(p_key)) > 300 then raise exception 'not a key'; end if;
  insert into public.slab_ai_keys (uid, key) values (auth.uid(), btrim(p_key))
    on conflict (uid) do update set key = excluded.key, saved_at = now();
  return true;
end $$;

-- Starts one reading: a prompt plus one or two JPEG photos. Returns a job number, or null when no key is saved. 150 a day per person.
create or replace function public.slab_ai_read(p_prompt text, p_images text[]) returns bigint
language plpgsql security definer set search_path = '' as $$
declare k text; j bigint; c jsonb;
begin
  if public.slab_role() is null then raise exception 'no access'; end if;
  if coalesce(array_length(p_images, 1), 0) not between 1 and 2 or length(p_prompt) > 12000
    or exists (select 1 from unnest(p_images) i where i is null or length(i) > 3000000) then raise exception 'too big'; end if;
  select key into k from public.slab_ai_keys where uid = auth.uid();
  if k is null then return null; end if;
  if (select count(*) from public.slab_ai_jobs where uid = auth.uid() and at > now() - interval '1 day') >= 150 then raise exception 'day limit'; end if;
  select jsonb_agg(jsonb_build_object('type', 'image', 'source', jsonb_build_object('type', 'base64', 'media_type', 'image/jpeg', 'data', i)) order by n)
    into c from unnest(p_images) with ordinality u(i, n);
  select net.http_post(url := 'https://api.anthropic.com/v1/messages',
    body := jsonb_build_object('model', 'claude-sonnet-5-6', 'max_tokens', 8000,
      'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', c || jsonb_build_array(jsonb_build_object('type', 'text', 'text', p_prompt))))),
    headers := jsonb_build_object('content-type', 'application/json', 'x-api-key', k, 'anthropic-version', '2023-06-01'),
    timeout_milliseconds := 100000) into j;
  insert into public.slab_ai_jobs (id, uid) values (j, auth.uid()) on conflict (id) do update set uid = excluded.uid, at = now();
  return j;
end $$;

-- The answer to your own job: null while it is still working.
create or replace function public.slab_ai_result(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; b jsonb; t text;
begin
  if public.slab_role() is null or not exists (select 1 from public.slab_ai_jobs where id = p_id and uid = auth.uid()) then raise exception 'no access'; end if;
  select status_code, content, timed_out, error_msg into r from net._http_response where id = p_id;
  if not found then return null; end if;
  delete from net._http_response where id = p_id;
  begin b := r.content::jsonb; exception when others then b := null; end;
  select string_agg(x->>'text', '') into t from jsonb_array_elements(case when jsonb_typeof(b->'content') = 'array' then b->'content' else '[]'::jsonb end) x where x->>'type' = 'text';
  return jsonb_build_object('status', coalesce(r.status_code, 0), 'text', t, 'error', left(coalesce(b->'error'->>'message', r.error_msg), 200));
end $$;

revoke all on function public.slab_ai_on(), public.slab_ai_save(text), public.slab_ai_read(text, text[]), public.slab_ai_result(bigint) from public, anon;
grant execute on function public.slab_ai_on(), public.slab_ai_save(text), public.slab_ai_read(text, text[]), public.slab_ai_result(bigint) to authenticated;
select 'ready' as card_reading, (select extversion from pg_extension where extname = 'pg_net') as net;
