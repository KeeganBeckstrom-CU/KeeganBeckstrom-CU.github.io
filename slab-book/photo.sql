-- Slab Book photo lookups through Card Hedge: run after setup.sql, prices.sql and ai.sql. Safe to run again. Holds no keys.
-- Uses the key already saved for prices. Two lookups only: name a raw card from its photo, or read a slab's label.
create table if not exists public.slab_ch_jobs (
  id bigint primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.slab_ch_jobs enable row level security;
revoke all on public.slab_ch_jobs from anon, authenticated;

create or replace function public.slab_ch_photo(p_path text, p_image text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare k text; j bigint;
begin
  if public.slab_role() is null then raise exception 'no access'; end if;
  if p_path is null or p_path not in ('image-match', 'details-by-cert-ocr') then raise exception 'not allowed'; end if;
  if p_image is null or length(p_image) > 3000000 then raise exception 'too big'; end if;
  select key into k from public.slab_keys where uid = auth.uid();
  if k is null then return null; end if;
  select net.http_post(url := 'https://api.cardhedger.com/v1/cards/' || p_path,
    body := case p_path when 'image-match' then jsonb_build_object('image_base64', p_image, 'k', 10) else jsonb_build_object('image_base64', p_image) end,
    headers := jsonb_build_object('content-type', 'application/json', 'X-API-Key', k),
    timeout_milliseconds := 60000) into j;
  insert into public.slab_ch_jobs (id, uid) values (j, auth.uid()) on conflict (id) do update set uid = excluded.uid, at = now();
  return j;
end $$;

-- The answer to your own lookup: null while it is still working.
create or replace function public.slab_ch_answer(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; b jsonb;
begin
  if public.slab_role() is null or not exists (select 1 from public.slab_ch_jobs where id = p_id and uid = auth.uid()) then raise exception 'no access'; end if;
  select status_code, content into r from net._http_response where id = p_id;
  if not found then return null; end if;
  delete from net._http_response where id = p_id;
  begin b := r.content::jsonb; exception when others then b := null; end;
  return jsonb_build_object('status', coalesce(r.status_code, 0), 'body', case when r.status_code = 200 then b end);
end $$;

revoke all on function public.slab_ch_photo(text, text), public.slab_ch_answer(bigint) from public, anon;
grant execute on function public.slab_ch_photo(text, text), public.slab_ch_answer(bigint) to authenticated;
select 'ready' as photo_lookup;
