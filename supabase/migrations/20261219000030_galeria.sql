-- Tesorería CCPP — 0030 Galería ("book") de fotos por actividad
create table public.galeria_albumes (
  id           uuid primary key default gen_random_uuid(),
  titulo       text not null check (char_length(titulo) between 2 and 100),
  fecha        date,
  descripcion  text check (char_length(descripcion) <= 600),
  portada_path text check (portada_path ~ '^galeria/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'),
  activa       boolean not null default true,
  created_at   timestamptz not null default now()
);
create table public.galeria_fotos (
  id         uuid primary key default gen_random_uuid(),
  album_id   uuid not null references public.galeria_albumes(id) on delete cascade,
  path       text not null unique check (path ~ '^galeria/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'),
  orden      integer not null default 0,
  created_at timestamptz not null default now()
);
create index galeria_fotos_album on public.galeria_fotos (album_id, orden, created_at);

alter table public.galeria_albumes enable row level security;
alter table public.galeria_fotos enable row level security;
grant select on public.galeria_albumes, public.galeria_fotos to anon, authenticated;
grant insert, update, delete on public.galeria_albumes, public.galeria_fotos to authenticated;

create policy galeria_albumes_lectura on public.galeria_albumes for select to anon, authenticated
  using (activa or coalesce(public.tiene_permiso('configuracion.gestionar'), false));
create policy galeria_albumes_escritura on public.galeria_albumes for all to authenticated
  using (public.tiene_permiso('configuracion.gestionar')) with check (public.tiene_permiso('configuracion.gestionar'));
create policy galeria_fotos_lectura on public.galeria_fotos for select to anon, authenticated
  using (exists (select 1 from public.galeria_albumes a where a.id = album_id
                 and (a.activa or coalesce(public.tiene_permiso('configuracion.gestionar'), false))));
create policy galeria_fotos_escritura on public.galeria_fotos for all to authenticated
  using (public.tiene_permiso('configuracion.gestionar')) with check (public.tiene_permiso('configuracion.gestionar'));

create trigger tg_auditoria after insert or update or delete on public.galeria_albumes
  for each row execute function interno.tg_auditar();

create policy "galeria_escritura" on storage.objects for insert to authenticated
  with check (bucket_id = 'rifas-publico' and public.tiene_permiso('configuracion.gestionar')
              and name ~ '^galeria/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$');
create policy "galeria_eliminar" on storage.objects for delete to authenticated
  using (bucket_id = 'rifas-publico' and name like 'galeria/%' and public.tiene_permiso('configuracion.gestionar'));
