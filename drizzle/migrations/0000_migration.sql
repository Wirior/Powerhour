create extension if not exists pg_trgm;

create type public.app_role as enum ('admin','viewer');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "own roles readable" on public.user_roles for select to authenticated using (user_id = auth.uid());

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

-- first user becomes admin, everyone viewer
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_roles(user_id, role) values (new.id, 'viewer') on conflict do nothing;
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles(user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table public.clips (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  title text not null,
  artist text,
  year int,
  duration_seconds numeric not null default 0,
  priority int not null default 5,
  file_path text not null,
  thumbnail_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.clips(category_id);
create table public.category_bookends (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  placement text not null check (placement in ('start','end')),
  position int not null default 0,
  title text not null default '',
  file_path text not null,
  duration_seconds numeric not null default 0,
  created_at timestamptz not null default now()
);
create table public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  duration_seconds numeric not null default 0,
  file_path text not null,
  thumbnail_path text,
  created_at timestamptz not null default now()
);
create table public.song_reference (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'melodifestivalen',
  year int,
  artist text not null,
  title text not null
);
create index song_reference_trgm on public.song_reference using gin ((artist || ' ' || title) gin_trgm_ops);

do $$ declare t text; begin
  foreach t in array array['categories','clips','category_bookends','videos','song_reference'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "signed in read" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check (public.has_role(auth.uid(),''admin''))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using (public.has_role(auth.uid(),''admin''))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using (public.has_role(auth.uid(),''admin''))', t);
  end loop;
end $$;

create or replace function public.search_songs(q text)
returns setof public.song_reference language sql stable set search_path = public as $$
  select * from public.song_reference
  where (artist || ' ' || title) ilike '%' || q || '%' or similarity(artist || ' ' || title, q) > 0.25
  order by similarity(artist || ' ' || title, q) desc limit 10
$$;

insert into public.categories(name, slug, sort_order) values ('Mello','mello',0),('Annat','annat',1);

-- storage policies for bucket 'media'
create policy "media read" on storage.objects for select to authenticated using (bucket_id = 'media');
create policy "media admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.has_role(auth.uid(),'admin'));
create policy "media admin update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.has_role(auth.uid(),'admin'));
create policy "media admin delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.has_role(auth.uid(),'admin'));