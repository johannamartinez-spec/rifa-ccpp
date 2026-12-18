-- Tesorería CCPP — 0021 Revista interactiva de actividades y aportes
create table public.revista_paginas (
  id          uuid primary key default gen_random_uuid(),
  orden       integer not null default 0,
  tipo        text not null default 'actividad' check (tipo in ('portada', 'actividad', 'contraportada', 'imagen')),
  color       text not null default 'celeste' check (color in ('rosa', 'celeste', 'amarillo', 'verde')),
  etiqueta    text check (char_length(etiqueta) <= 60),
  titulo      text not null check (char_length(titulo) between 1 and 120),
  texto       text check (char_length(texto) <= 3000),
  destacado   text check (char_length(destacado) <= 200),
  cita        text check (char_length(cita) <= 160),
  fotos       text[] not null default '{}' check (cardinality(fotos) <= 6),
  activa      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index revista_paginas_orden on public.revista_paginas (orden, created_at);

-- las fotos sólo pueden estar en la carpeta revista/ del bucket público
create or replace function interno.tg_revista_validar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.fotos) f where f !~ '^revista/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$') then
    raise exception 'Foto no válida para la revista';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger tg_revista_validar before insert or update on public.revista_paginas
  for each row execute function interno.tg_revista_validar();
create trigger tg_auditoria after insert or update or delete on public.revista_paginas
  for each row execute function interno.tg_auditar();

alter table public.revista_paginas enable row level security;
grant select on public.revista_paginas to anon, authenticated;
grant insert, update, delete on public.revista_paginas to authenticated;
create policy revista_lectura on public.revista_paginas for select to anon, authenticated
  using (activa or coalesce(public.tiene_permiso('configuracion.gestionar'), false));
create policy revista_insertar on public.revista_paginas for insert to authenticated
  with check (public.tiene_permiso('configuracion.gestionar'));
create policy revista_actualizar on public.revista_paginas for update to authenticated
  using (public.tiene_permiso('configuracion.gestionar')) with check (public.tiene_permiso('configuracion.gestionar'));
create policy revista_eliminar on public.revista_paginas for delete to authenticated
  using (public.tiene_permiso('configuracion.gestionar'));

create policy "revista_escritura" on storage.objects for insert to authenticated
  with check (bucket_id = 'rifas-publico' and public.tiene_permiso('configuracion.gestionar')
              and name ~ '^revista/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$');
create policy "revista_eliminar" on storage.objects for delete to authenticated
  using (bucket_id = 'rifas-publico' and name like 'revista/%' and public.tiene_permiso('configuracion.gestionar'));

-- Páginas iniciales, tomadas del tríptico 2026 (la tesorera agrega las fotos y edita los textos)
insert into public.revista_paginas (orden, tipo, color, etiqueta, titulo, texto, destacado, cita) values
(1, 'portada', 'celeste', 'Revista 2026', 'Centro de Padres y Madres El Sol',
 'Colegio Artístico Sol del Illimani. Conoce las actividades y los aportes que hemos realizado junto a las familias.', null,
 'Trabajando en equipo por una educación con sentido'),
(2, 'actividad', 'rosa', 'Actividades', 'Café literario',
 'Es una actividad creada en el año 2023 por el Centro de Padres del Colegio Sol del Illimani. Se ha instaurado como un hito anual en conjunto con el colegio, fomentando el conocimiento pedagógico y la participación de la comunidad educativa.', null, null),
(3, 'actividad', 'celeste', 'Actividades', 'Apoyo a cursos',
 'El CCPP realiza un aporte anual a los cursos de Kínder, 8° básico y 4° medio, apoyando sus actividades de cierre.

Además, fortalece la participación y el trabajo conjunto con la comunidad educativa.', null, null),
(4, 'actividad', 'amarillo', 'Actividades', 'Venta de uniformes',
 'El CCPP ha gestionado la venta de poleras del colegio con el objetivo de generar recursos y fortalecer el fondo del Centro de Padres. Esto nos permite apoyar necesidades que vayan surgiendo en el colegio, contribuyendo de manera activa al bienestar de la comunidad educativa.', null, null),
(5, 'actividad', 'verde', 'Actividades', 'Apoyo en deportes',
 'El CCPP ha adquirido camisetas para futsal, tenis de mesa y básquetbol, con el fin de apoyar a los alumnos para que puedan participar y representar al colegio en campeonatos deportivos.

Asimismo, se suma la compra de la malla para vóleibol, fortaleciendo la implementación deportiva disponible para los estudiantes.', null, null),
(6, 'actividad', 'amarillo', 'Aportes al colegio', 'Rifa anual: mejoramiento del patio',
 'Desde 2025, el Centro de Padres realiza una Rifa Anual para reunir fondos destinados a mejoras en el colegio.

Proyecto actual: nivelar el centro del patio e instalar pasto.

- Rifa anterior: $2.081.000
- Concierto aniversario: $378.898', 'Meta: $5.000.000 aprox.', null),
(7, 'actividad', 'rosa', 'Aportes al colegio', 'Aporte Fiesta de la Primavera',
 'Durante la actividad Primavera del Sol 2025, los cursos realizaron un aporte voluntario al Centro de Padres.

Estos fondos fueron destinados a la compra de manteles, flores y accesorios para el escenario, utilizados en las ceremonias de graduación de Kínder, Octavo Básico y Cuarto Medio.', 'Total reunido: $225.273', null),
(8, 'actividad', 'celeste', 'Segundo semestre 2025', 'Acciones del Centro de Padres',
 '- Compra de red para la cancha de vóley.
- Instalación de letreros informativos con el nuevo horario de retiro de estudiantes.
- Coordinación con presidentes de curso para la compra masiva de rejillas de seguridad para las salas, previo a la instalación de estufas.
- Instalación de rejillas de seguridad en las salas, con apoyo de apoderados bomberos y revisión de una apoderada prevencionista de riesgos.
- Apoyo en el catering para artistas durante el concierto de aniversario del colegio.
- Gestión de la participación de un humorista que colaboró solidariamente con la actividad destinada al hermoseamiento del patio.
- Compra de artículos para ceremonias de graduación, financiados con los aportes de los cursos.
- Presente para la secretaria del colegio con motivo del Día de la Secretaria.
- Entrega de premios de la primera Rifa Anual del CCPP.
- Desayuno de cierre de año para profesores, equipo directivo, funcionarios y apoderados.
- Entrega de bolsas de género en la transición de Kínder a Primero Básico.', null, null),
(9, 'contraportada', 'verde', 'Hazte socio', '¡Hazte socio del Centro de Padres!',
 'Somos una organización formada por madres, padres y apoderad@s que colaboran con el colegio por el bien de nuestros hij@s.

- Mejora la comunicación entre el colegio y las familias.
- Representa a los apoderad@s frente a la dirección.
- Apoya actividades y el bienestar de los estudiantes.', 'Aporte anual: $10.000', 'Ser socio es ser parte del cambio');
