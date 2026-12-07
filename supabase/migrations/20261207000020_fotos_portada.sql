-- Tesorería CCPP — 0020 Carrusel de fotos en la página de inicio
create table public.fotos_portada (
  id          uuid primary key default gen_random_uuid(),
  path        text not null unique check (path ~ '^portada/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$'),
  titulo      text check (char_length(titulo) <= 120),
  orden       integer not null default 0,
  activa      boolean not null default true,
  created_at  timestamptz not null default now(),
  creado_por  uuid default auth.uid()
);
create index fotos_portada_orden on public.fotos_portada (orden, created_at);

alter table public.fotos_portada enable row level security;
grant select on public.fotos_portada to anon, authenticated;
grant insert, update, delete on public.fotos_portada to authenticated;
create policy fotos_portada_lectura on public.fotos_portada for select to anon, authenticated
  using (activa or coalesce(public.tiene_permiso('configuracion.gestionar'), false));
create policy fotos_portada_insertar on public.fotos_portada for insert to authenticated
  with check (public.tiene_permiso('configuracion.gestionar'));
create policy fotos_portada_actualizar on public.fotos_portada for update to authenticated
  using (public.tiene_permiso('configuracion.gestionar')) with check (public.tiene_permiso('configuracion.gestionar'));
create policy fotos_portada_eliminar on public.fotos_portada for delete to authenticated
  using (public.tiene_permiso('configuracion.gestionar'));
create trigger tg_auditoria after insert or update or delete on public.fotos_portada
  for each row execute function interno.tg_auditar();

-- Archivos: bucket público rifas-publico, carpeta portada/
create policy "portada_escritura" on storage.objects for insert to authenticated
  with check (bucket_id = 'rifas-publico' and public.tiene_permiso('configuracion.gestionar')
              and name ~ '^portada/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$');
create policy "portada_eliminar" on storage.objects for delete to authenticated
  using (bucket_id = 'rifas-publico' and name like 'portada/%' and public.tiene_permiso('configuracion.gestionar'));
