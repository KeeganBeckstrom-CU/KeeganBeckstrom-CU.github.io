-- Slab Book: run once in a Supabase project (SQL Editor). Safe to run again.
-- Holds no secrets. The last line prints Keegan's one-time owner code.

create table if not exists public.slab_members (
  uid uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  role text not null default 'friend' check (role in ('owner','friend')),
  joined_at timestamptz not null default now()
);
create unique index if not exists slab_one_owner on public.slab_members (role) where role = 'owner';

create table if not exists public.slab_invites (
  code text primary key,
  name text not null default '',
  role text not null default 'friend' check (role in ('owner','friend')),
  created_at timestamptz not null default now(),
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);

create table if not exists public.slab_docs (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  coll text not null check (coll in ('cards','teams','graders','settings','status')),
  id text not null check (length(id) between 1 and 200),
  data jsonb not null check (pg_column_size(data) < 600000),
  updated_at timestamptz not null default now(),
  primary key (owner, coll, id)
);

alter table public.slab_members enable row level security;
alter table public.slab_invites enable row level security;
alter table public.slab_docs enable row level security;
revoke all on public.slab_members, public.slab_invites, public.slab_docs from anon, authenticated;
grant select, insert, update, delete on public.slab_docs to authenticated;

create or replace function public.slab_role() returns text
language sql stable security definer set search_path = '' as
$$ select role from public.slab_members where uid = auth.uid() $$;

create or replace function public.slab_owner_id() returns uuid
language sql stable security definer set search_path = '' as
$$ select uid from public.slab_members where role = 'owner' and public.slab_role() is not null $$;

drop policy if exists slab_docs_own on public.slab_docs;
create policy slab_docs_own on public.slab_docs for all to authenticated
  using (owner = auth.uid() and public.slab_role() is not null)
  with check (owner = auth.uid() and public.slab_role() is not null);

-- An invite code works once.
create or replace function public.slab_join(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare inv public.slab_invites; me uuid := auth.uid(); r text;
begin
  if me is null then raise exception 'sign in first'; end if;
  select role into r from public.slab_members where uid = me;
  if r is not null then return r; end if;
  update public.slab_invites set used_by = me, used_at = now()
    where code = p_code and used_at is null returning * into inv;
  if inv.code is null then raise exception 'bad code'; end if;
  insert into public.slab_members (uid, name, role) values (me, inv.name, inv.role);
  return inv.role;
end $$;

create or replace function public.slab_invite(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare c text := replace(gen_random_uuid()::text, '-', '');
begin
  if public.slab_role() is distinct from 'owner' then raise exception 'owner only'; end if;
  insert into public.slab_invites (code, name) values (c, left(coalesce(p_name, ''), 60));
  return c;
end $$;

create or replace function public.slab_people() returns table (kind text, ref text, name text, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.slab_role() is distinct from 'owner' then raise exception 'owner only'; end if;
  return query
    select 'member'::text, m.uid::text, m.name, m.joined_at from public.slab_members m where m.role = 'friend'
    union all
    select 'invite'::text, i.code, i.name, i.created_at from public.slab_invites i where i.used_at is null and i.role = 'friend'
    order by 4;
end $$;

-- Takes away a friend's access, or cancels an unused invite. Their cards are kept.
create or replace function public.slab_remove(p_kind text, p_ref text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.slab_role() is distinct from 'owner' then raise exception 'owner only'; end if;
  if p_kind = 'member' then delete from public.slab_members m where m.uid::text = p_ref and m.role = 'friend';
  else delete from public.slab_invites i where i.code = p_ref and i.used_at is null and i.role = 'friend'; end if;
end $$;

-- What friends see of the owner's cards: never what he paid, sold for, where or when he got it, or notes.
create or replace function public.slab_shared_cards() returns table (id text, data jsonb)
language sql stable security definer set search_path = '' as $$
  select d.id, d.data - array['cost','fees','notes','source','date','soldprice','solddate','manualValue']
  from public.slab_docs d
  where d.coll = 'cards' and d.owner = public.slab_owner_id()
$$;

revoke all on function public.slab_role(), public.slab_owner_id(), public.slab_join(text), public.slab_invite(text),
  public.slab_people(), public.slab_remove(text, text), public.slab_shared_cards() from public, anon;
grant execute on function public.slab_role(), public.slab_owner_id(), public.slab_join(text), public.slab_invite(text),
  public.slab_people(), public.slab_remove(text, text), public.slab_shared_cards() to authenticated;

-- Photos: private. Each person writes only their own folder; members can also open the owner's photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slab-photos', 'slab-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists slab_photos_read on storage.objects;
create policy slab_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'slab-photos' and public.slab_role() is not null
    and (storage.foldername(name))[1] in (auth.uid()::text, public.slab_owner_id()::text));
drop policy if exists slab_photos_add on storage.objects;
create policy slab_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'slab-photos' and public.slab_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists slab_photos_change on storage.objects;
create policy slab_photos_change on storage.objects for update to authenticated
  using (bucket_id = 'slab-photos' and public.slab_role() is not null and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'slab-photos' and public.slab_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists slab_photos_delete on storage.objects;
create policy slab_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'slab-photos' and public.slab_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);

-- The owner's one-time code. Open https://keeganbeckstrom-cu.github.io/slab-book/#join=THE_CODE and create your account.
insert into public.slab_invites (code, name, role)
select replace(gen_random_uuid()::text, '-', ''), 'Keegan', 'owner'
where not exists (select 1 from public.slab_members where role = 'owner')
  and not exists (select 1 from public.slab_invites where role = 'owner' and used_at is null);
select code as owner_code from public.slab_invites where role = 'owner' and used_at is null;
