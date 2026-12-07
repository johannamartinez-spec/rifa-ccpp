-- =====================================================================
-- RIFA ONLINE CCPP — 0014 Tesorería: socios, cuotas, libro de caja y aportes
-- =====================================================================
-- Reglas de cuotas (acordadas con Tesorería, diciembre 2026):
--   * Sistema antiguo (hasta 2024): $5.000 por estudiante. Los pagos se conservan
--     tal como están; no se calcula deuda año a año. Si a la familia le falta
--     algún año del período (desde su ingreso o desde 2022, el primer registro),
--     queda "Cuota de regularización" pendiente, con un monto único que define
--     la directiva (configurable; mientras no se defina aparece "por definir").
--   * Sistema anual (desde 2025): una cuota por familia y año. Valor por año
--     (2025 y 2026: $10.000). Un año sin valor usa el último definido.
--     Se cobra desde el año de ingreso. Vence el 30 de junio (configurable).
--   * Condonación: la directiva puede perdonar un año o la regularización;
--     queda registrada con motivo y quién autorizó.
--   * Socio retirado: no se le cobran años desde el año de su retiro.
-- Libro de caja: ingresos y egresos por actividad, con foto de respaldo que
-- se copia a Drive. Cuotas y aportes generan su ingreso automáticamente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
insert into public.permisos (codigo, descripcion, solo_lectura) values
  ('tesoreria.ver',       'Ver socios, cuotas, libro de caja y reportes de tesorería', true),
  ('tesoreria.gestionar', 'Registrar socios, pagos de cuotas, ingresos y egresos', false)
on conflict (codigo) do nothing;
insert into public.rol_permisos (rol, permiso) values
  ('superadmin', 'tesoreria.ver'), ('superadmin', 'tesoreria.gestionar'),
  ('tesorera', 'tesoreria.ver'), ('tesorera', 'tesoreria.gestionar'),
  ('presidenta', 'tesoreria.ver'), ('auditor', 'tesoreria.ver')
on conflict do nothing;

insert into public.configuraciones (clave, valor, descripcion) values
  ('tesoreria.anio_inicio_anual', '2025', 'Primer año con cuota anual por familia'),
  ('tesoreria.anio_inicio_registros', '2022', 'Primer año con registros de cuotas (sistema antiguo)'),
  ('tesoreria.regularizacion_monto', 'null', 'Monto único de la cuota de regularización del sistema antiguo (null = por definir)'),
  ('tesoreria.vencimiento', '"06-30"', 'Día y mes (MM-DD) en que vence la cuota anual')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.socios (
  id             uuid primary key default gen_random_uuid(),
  numero         integer not null unique check (numero > 0),
  nombre         text not null check (length(nombre) between 3 and 120),
  rut            text unique,
  telefono       text,
  email          text,
  estado         text not null default 'activo' check (estado in ('activo','retirado')),
  fecha_ingreso  date,
  fecha_retiro   date,
  motivo_retiro  text,
  cursos         text,
  observaciones  text,
  user_id        uuid unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (estado = 'retirado' or fecha_retiro is null)
);
create index socios_nombre_idx on public.socios (lower(nombre));

create table public.cuotas_anuales (
  anio        integer primary key check (anio between 2000 and 2100),
  monto       integer not null check (monto > 0),
  updated_at  timestamptz not null default now()
);
insert into public.cuotas_anuales (anio, monto) values (2025, 10000), (2026, 10000) on conflict do nothing;

create table public.actividades (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (length(nombre) between 2 and 80),
  sistema     boolean not null default false,   -- no se puede renombrar ni desactivar
  activa      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index actividades_nombre_uq on public.actividades (lower(nombre));
insert into public.actividades (nombre, sistema) values
  ('Cuotas sociales', true), ('Aportes', true), ('Poleras', true), ('Rifas', false), ('Gastos generales', false)
on conflict do nothing;

create table public.movimientos (
  id                uuid primary key default gen_random_uuid(),
  fecha             date not null,
  tipo              text not null check (tipo in ('ingreso','egreso')),
  monto             integer not null check (monto > 0),
  actividad_id      uuid not null references public.actividades(id),
  descripcion       text not null default '' check (length(descripcion) <= 300),
  medio             text not null default 'transferencia' check (medio in ('efectivo','transferencia','tarjeta','otro','sin_informacion')),
  persona           text check (length(persona) <= 120),
  documento         text check (documento in ('boleta','factura','comprobante','recibo','otro')),
  comprobante_path  text,
  origen            text not null default 'manual' check (origen in ('manual','aporte','cuota','polera','importacion')),
  referencia_id     uuid,
  clave_importacion text unique,
  registrado_por    uuid references public.usuarios(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  anulado_at        timestamptz,
  anulado_por       uuid references public.usuarios(id),
  motivo_anulacion  text
);
create index movimientos_fecha_idx on public.movimientos (fecha) where anulado_at is null;
create index movimientos_actividad_idx on public.movimientos (actividad_id);

create table public.pagos_cuota (
  id                uuid primary key default gen_random_uuid(),
  socio_id          uuid not null references public.socios(id) on delete restrict,
  fecha             date not null,
  monto             integer not null check (monto > 0),
  medio             text not null default 'transferencia' check (medio in ('efectivo','transferencia','tarjeta','otro','sin_informacion')),
  folio_recibo      integer check (folio_recibo > 0),
  concepto          text not null default 'cuota' check (concepto in ('cuota','regularizacion')),
  observacion       text check (length(observacion) <= 300),
  fecha_estimada    boolean not null default false,
  origen            text not null default 'registro' check (origen in ('registro','importacion','portal')),
  estado            text not null default 'aprobado' check (estado in ('aprobado','pendiente','rechazado','anulado')),
  comprobante_path  text,
  movimiento_id     uuid references public.movimientos(id),
  clave_importacion text unique,
  registrado_por    uuid references public.usuarios(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  anulado_at        timestamptz,
  anulado_por       uuid references public.usuarios(id),
  motivo_anulacion  text
);
create index pagos_cuota_socio_idx on public.pagos_cuota (socio_id);
create unique index pagos_cuota_folio_uq on public.pagos_cuota (folio_recibo) where estado <> 'anulado' and folio_recibo is not null and origen <> 'importacion';

-- A qué año (o a la regularización) se aplica cada pago
create table public.imputaciones_cuota (
  id        bigint generated always as identity primary key,
  pago_id   uuid not null references public.pagos_cuota(id) on delete cascade,
  anio      integer,
  concepto  text not null check (concepto in ('cuota','regularizacion')),
  monto     integer not null check (monto > 0),
  check ((concepto = 'cuota') = (anio is not null))
);
create index imputaciones_pago_idx on public.imputaciones_cuota (pago_id);

create table public.condonaciones (
  id               uuid primary key default gen_random_uuid(),
  socio_id         uuid not null references public.socios(id) on delete restrict,
  concepto         text not null check (concepto in ('cuota','regularizacion')),
  anio             integer,
  motivo           text not null check (length(motivo) between 10 and 300),
  autorizado_por   text not null check (length(autorizado_por) between 3 and 120),
  registrado_por   uuid references public.usuarios(id),
  created_at       timestamptz not null default now(),
  anulada_at       timestamptz,
  anulada_por      uuid references public.usuarios(id),
  check ((concepto = 'cuota') = (anio is not null))
);
create unique index condonaciones_uq on public.condonaciones (socio_id, concepto, coalesce(anio, 0)) where anulada_at is null;

-- Respaldo en Drive de los documentos de tesorería
alter table public.respaldos_drive drop constraint if exists respaldos_drive_tipo_evidencia_check;
alter table public.respaldos_drive add constraint respaldos_drive_tipo_evidencia_check
  check (tipo_evidencia in ('COMPROBANTES','REPORTES','GANADORES','EVIDENCIAS','ACTAS','TESORERIA'));

-- Archivos (fotos de boletas, comprobantes de cuotas)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tesoreria', 'tesoreria', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
create policy "tesoreria_lectura" on storage.objects for select to authenticated
  using (bucket_id = 'tesoreria' and public.tiene_permiso('tesoreria.ver'));
create policy "tesoreria_escritura" on storage.objects for insert to authenticated
  with check (bucket_id = 'tesoreria'
              and name ~ '^(caja|cuotas)/[0-9]{4}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$'
              and public.tiene_permiso('tesoreria.gestionar'));

-- ---------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------
create or replace function interno.config_int(p_clave text, p_defecto integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select case when jsonb_typeof(valor) = 'number' then (valor #>> '{}')::int end
                     from public.configuraciones where clave = p_clave), p_defecto);
$$;

create or replace function interno.anio_inicio_anual() returns integer language sql stable security definer set search_path = '' as
$$ select interno.config_int('tesoreria.anio_inicio_anual', 2025) $$;
create or replace function interno.anio_inicio_registros() returns integer language sql stable security definer set search_path = '' as
$$ select interno.config_int('tesoreria.anio_inicio_registros', 2022) $$;

create or replace function interno.monto_regularizacion() returns integer language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(valor) = 'number' then (valor #>> '{}')::int end
    from public.configuraciones where clave = 'tesoreria.regularizacion_monto';
$$;

-- Valor de la cuota de un año (si no está definido, el último anterior)
create or replace function interno.valor_cuota(p_anio integer) returns integer language sql stable security definer set search_path = '' as $$
  select monto from public.cuotas_anuales where anio <= p_anio order by anio desc limit 1;
$$;

create or replace function interno.fecha_vencimiento(p_anio integer) returns date language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select valor #>> '{}' into v from public.configuraciones where clave = 'tesoreria.vencimiento';
  if v is null or v !~ '^\d{2}-\d{2}$' then v := '06-30'; end if;
  return make_date(p_anio, split_part(v, '-', 1)::int, split_part(v, '-', 2)::int);
end; $$;

create or replace function interno.mes_es(p_mes integer) returns text language sql immutable set search_path = '' as $$
  select (array['01-Enero','02-Febrero','03-Marzo','04-Abril','05-Mayo','06-Junio','07-Julio','08-Agosto',
                '09-Septiembre','10-Octubre','11-Noviembre','12-Diciembre'])[p_mes];
$$;

create or replace function interno.limpiar_nombre_archivo(p text) returns text language sql immutable set search_path = '' as $$
  select left(trim(regexp_replace(regexp_replace(coalesce(p, ''), '[\\/:*?"<>|#%{}~&]', ' ', 'g'), '\s+', ' ', 'g')), 120);
$$;

-- Años que se cobran con el sistema anual a un socio
create or replace function interno.anios_cobrables(s public.socios) returns setof integer language sql stable security definer set search_path = '' as $$
  select y from generate_series(
           greatest(interno.anio_inicio_anual(), coalesce(extract(year from s.fecha_ingreso)::int, interno.anio_inicio_anual())),
           case when s.estado = 'retirado' then coalesce(extract(year from s.fecha_retiro)::int, interno.anio_inicio_anual()) - 1
                else extract(year from now() at time zone 'America/Santiago')::int end) y;
$$;

-- Detalle año a año (sistema anual)
create or replace function interno.deuda_anual(p_socio_id uuid)
returns table (anio integer, valor integer, pagado integer, condonado boolean, saldo integer, vencido boolean)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.socios where id = p_socio_id),
  a as (select y from s, lateral interno.anios_cobrables(s) y)
  select a.y, interno.valor_cuota(a.y),
         coalesce((select sum(i.monto) from public.imputaciones_cuota i join public.pagos_cuota p on p.id = i.pago_id
                    where p.socio_id = p_socio_id and p.estado = 'aprobado' and i.concepto = 'cuota' and i.anio = a.y), 0)::int,
         exists (select 1 from public.condonaciones c where c.socio_id = p_socio_id and c.concepto = 'cuota' and c.anio = a.y and c.anulada_at is null),
         0, (now() at time zone 'America/Santiago')::date > interno.fecha_vencimiento(a.y)
    from a
$$;

-- Estado del sistema antiguo de un socio
create or replace function interno.estado_antiguo(p_socio_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.socios%rowtype;
  v_desde integer; v_hasta integer;
  v_anios jsonb; v_faltan integer[];
  v_monto integer := interno.monto_regularizacion();
  v_pag integer; v_cond boolean; v_estado text;
begin
  select * into s from public.socios where id = p_socio_id;
  v_desde := greatest(interno.anio_inicio_registros(), coalesce(extract(year from s.fecha_ingreso)::int, interno.anio_inicio_registros()));
  v_hasta := least(interno.anio_inicio_anual() - 1,
                   case when s.estado = 'retirado' and s.fecha_retiro is not null then extract(year from s.fecha_retiro)::int - 1
                        when s.estado = 'retirado' then interno.anio_inicio_anual() - 1 else 9999 end);
  select coalesce(jsonb_agg(jsonb_build_object('anio', y, 'pagado', pag) order by y), '[]'::jsonb),
         array_agg(y order by y) filter (where pag = 0)
    into v_anios, v_faltan
    from (select y, coalesce((select sum(i.monto) from public.imputaciones_cuota i join public.pagos_cuota p on p.id = i.pago_id
                               where p.socio_id = p_socio_id and p.estado = 'aprobado' and i.concepto = 'cuota' and i.anio = y), 0)::int as pag
            from generate_series(v_desde, v_hasta) y) t;
  select coalesce(sum(i.monto), 0) into v_pag from public.imputaciones_cuota i join public.pagos_cuota p on p.id = i.pago_id
   where p.socio_id = p_socio_id and p.estado = 'aprobado' and i.concepto = 'regularizacion';
  v_cond := exists (select 1 from public.condonaciones where socio_id = p_socio_id and concepto = 'regularizacion' and anulada_at is null);
  v_estado := case when v_desde > v_hasta or v_faltan is null then 'no_aplica'
                   when v_cond then 'condonada'
                   when v_pag > 0 and (v_monto is null or v_pag >= v_monto) then 'pagada'
                   else 'pendiente' end;
  return jsonb_build_object('desde', v_desde, 'hasta', v_hasta, 'anios', v_anios, 'anios_sin_pago', coalesce(to_jsonb(v_faltan), '[]'::jsonb),
    'regularizacion', jsonb_build_object('estado', v_estado, 'monto', v_monto, 'pagado', v_pag,
       'saldo', case when v_estado = 'pendiente' and v_monto is not null then v_monto - v_pag end));
end; $$;

create or replace function public.puede_ver_socio(p_socio_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tiene_permiso('tesoreria.ver')
      or exists (select 1 from public.socios where id = p_socio_id and user_id = auth.uid() and estado = 'activo');
$$;

-- ---------------------------------------------------------------------
-- Estado de cuenta de un socio (panel y, más adelante, portal del socio)
-- ---------------------------------------------------------------------
create or replace function public.estado_cuenta_socio(p_socio_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.socios%rowtype;
  v_anios jsonb; v_ant jsonb; v_deuda integer; v_adeudados integer[];
begin
  if not public.puede_ver_socio(p_socio_id) then raise exception 'SIN_PERMISO'; end if;
  select * into s from public.socios where id = p_socio_id;
  if not found then raise exception 'SOCIO_NO_ENCONTRADO'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('anio', anio, 'valor', valor, 'pagado', pagado, 'condonado', condonado,
            'saldo', case when condonado then 0 else greatest(valor - pagado, 0) end, 'vencido', vencido) order by anio), '[]'::jsonb),
         coalesce(sum(case when condonado then 0 else greatest(valor - pagado, 0) end) filter (where vencido), 0),
         array_agg(anio order by anio) filter (where not condonado and valor > pagado and vencido)
    into v_anios, v_deuda, v_adeudados
    from interno.deuda_anual(p_socio_id);
  v_ant := interno.estado_antiguo(p_socio_id);

  return jsonb_build_object(
    'socio', jsonb_build_object('id', s.id, 'numero', s.numero, 'nombre', s.nombre, 'rut', s.rut, 'telefono', s.telefono,
       'email', s.email, 'estado', s.estado, 'fecha_ingreso', s.fecha_ingreso, 'fecha_retiro', s.fecha_retiro,
       'motivo_retiro', s.motivo_retiro, 'cursos', s.cursos, 'observaciones', case when public.tiene_permiso('tesoreria.ver') then s.observaciones end),
    'anual', v_anios,
    'antiguo', v_ant,
    'deuda_vencida', v_deuda,
    'anios_adeudados', coalesce(to_jsonb(v_adeudados), '[]'::jsonb),
    'deuda_total', v_deuda + coalesce((v_ant #>> '{regularizacion,saldo}')::int, 0),
    'al_dia', v_deuda = 0 and (v_ant #>> '{regularizacion,estado}') <> 'pendiente',
    'pagos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'fecha', p.fecha, 'monto', p.monto, 'medio', p.medio, 'folio_recibo', p.folio_recibo, 'concepto', p.concepto,
        'observacion', p.observacion, 'estado', p.estado, 'origen', p.origen, 'fecha_estimada', p.fecha_estimada,
        'tiene_comprobante', p.comprobante_path is not null, 'motivo_anulacion', p.motivo_anulacion,
        'imputaciones', (select coalesce(jsonb_agg(jsonb_build_object('anio', i.anio, 'concepto', i.concepto, 'monto', i.monto) order by i.anio nulls first), '[]'::jsonb)
                           from public.imputaciones_cuota i where i.pago_id = p.id))
        order by p.fecha desc, p.created_at desc) from public.pagos_cuota p where p.socio_id = s.id), '[]'::jsonb),
    'condonaciones', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'concepto', c.concepto, 'anio', c.anio, 'motivo', c.motivo,
        'autorizado_por', c.autorizado_por, 'created_at', c.created_at, 'anulada', c.anulada_at is not null) order by c.created_at)
        from public.condonaciones c where c.socio_id = s.id), '[]'::jsonb));
end; $$;

-- Lista de socios con su situación (panel)
create or replace function public.socios_resumen() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.ver');
  return coalesce((select jsonb_agg(x order by (x->>'numero')::int) from (
    select jsonb_build_object(
      'id', s.id, 'numero', s.numero, 'nombre', s.nombre, 'rut', s.rut, 'telefono', s.telefono, 'estado', s.estado,
      'fecha_ingreso', s.fecha_ingreso, 'cursos', s.cursos,
      'deuda_vencida', d.deuda, 'anios_adeudados', coalesce(to_jsonb(d.anios), '[]'::jsonb),
      'regularizacion', a #>> '{regularizacion,estado}',
      'regularizacion_saldo', (a #>> '{regularizacion,saldo}')::int,
      'ultimo_pago', (select max(fecha) from public.pagos_cuota p where p.socio_id = s.id and p.estado = 'aprobado'),
      'al_dia', d.deuda = 0 and (a #>> '{regularizacion,estado}') <> 'pendiente') as x
    from public.socios s
    cross join lateral (select coalesce(sum(case when condonado then 0 else greatest(valor - pagado, 0) end) filter (where vencido), 0)::int as deuda,
                               array_agg(anio order by anio) filter (where not condonado and valor > pagado and vencido) as anios
                          from interno.deuda_anual(s.id)) d
    cross join lateral interno.estado_antiguo(s.id) a) t), '[]'::jsonb);
end; $$;

-- ---------------------------------------------------------------------
-- Socios
-- ---------------------------------------------------------------------
create or replace function public.guardar_socio(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_rut text; v_tel text; v_estado text := coalesce(nullif(p->>'estado', ''), 'activo');
  v_num integer;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p->>'nombre', ''))) < 3 then raise exception 'VALIDACION: el nombre es obligatorio'; end if;
  if nullif(trim(coalesce(p->>'rut', '')), '') is not null then
    v_rut := interno.normalizar_rut(p->>'rut');
    if v_rut is null then raise exception 'VALIDACION: el RUT no es válido'; end if;
  end if;
  if nullif(trim(coalesce(p->>'telefono', '')), '') is not null then
    v_tel := interno.normalizar_telefono(p->>'telefono');
    if v_tel is null then raise exception 'VALIDACION: el teléfono no es válido'; end if;
  end if;
  if nullif(trim(coalesce(p->>'email', '')), '') is not null and (p->>'email') !~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' then
    raise exception 'VALIDACION: el correo no es válido';
  end if;
  if v_estado = 'retirado' and nullif(p->>'fecha_retiro', '') is null then
    raise exception 'VALIDACION: indique la fecha de retiro';
  end if;
  v_num := coalesce(nullif(p->>'numero', '')::int, (select coalesce(max(numero), 0) + 1 from public.socios));

  if v_id is null then
    insert into public.socios (numero, nombre, rut, telefono, email, estado, fecha_ingreso, fecha_retiro, motivo_retiro, cursos, observaciones)
    values (v_num, regexp_replace(trim(p->>'nombre'), '\s+', ' ', 'g'), v_rut, v_tel, nullif(trim(p->>'email'), ''), v_estado,
            coalesce(nullif(p->>'fecha_ingreso', '')::date, current_date),
            case when v_estado = 'retirado' then nullif(p->>'fecha_retiro', '')::date end,
            case when v_estado = 'retirado' then nullif(trim(p->>'motivo_retiro'), '') end,
            nullif(trim(p->>'cursos'), ''), nullif(trim(p->>'observaciones'), ''))
    returning id into v_id;
  else
    update public.socios set numero = v_num, nombre = regexp_replace(trim(p->>'nombre'), '\s+', ' ', 'g'), rut = v_rut, telefono = v_tel,
           email = nullif(trim(p->>'email'), ''), estado = v_estado, fecha_ingreso = nullif(p->>'fecha_ingreso', '')::date,
           fecha_retiro = case when v_estado = 'retirado' then nullif(p->>'fecha_retiro', '')::date end,
           motivo_retiro = case when v_estado = 'retirado' then nullif(trim(p->>'motivo_retiro'), '') end,
           cursos = nullif(trim(p->>'cursos'), ''), observaciones = nullif(trim(p->>'observaciones'), ''), updated_at = now()
     where id = v_id;
    if not found then raise exception 'SOCIO_NO_ENCONTRADO'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'VALIDACION: ya existe un socio con ese número o RUT';
end; $$;

-- ---------------------------------------------------------------------
-- Libro de caja
-- ---------------------------------------------------------------------
create or replace function interno.actividad_por_nombre(p_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
begin
  if length(v) < 2 then raise exception 'VALIDACION: indique la actividad'; end if;
  select id into v_id from public.actividades where lower(nombre) = lower(v);
  if v_id is null then insert into public.actividades (nombre) values (left(v, 80)) returning id into v_id; end if;
  return v_id;
end; $$;

create or replace function interno.respaldar_archivo_tesoreria(p_id uuid, p_path text, p_carpeta text, p_nombre text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_path is null then return; end if;
  insert into public.respaldos_drive (tipo_evidencia, entidad, entidad_id, storage_bucket, storage_path, nombre_archivo, carpeta_drive)
  values ('TESORERIA', 'tesoreria', p_id, 'tesoreria', p_path,
          interno.limpiar_nombre_archivo(p_nombre) || '.' || split_part(p_path, '.', 2), p_carpeta)
  on conflict (storage_bucket, storage_path) do nothing;
end; $$;

create or replace function interno.validar_archivo_tesoreria(p_path text, p_prefijo text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if nullif(p_path, '') is null then return null; end if;
  if p_path !~ ('^' || p_prefijo || '/[0-9]{4}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$')
     or not exists (select 1 from storage.objects where bucket_id = 'tesoreria' and name = p_path) then
    raise exception 'VALIDACION: el archivo adjunto no se encontró; vuelva a subirlo';
  end if;
  return p_path;
end; $$;

create or replace function interno.nombre_respaldo_movimiento(m public.movimientos, p_actividad text) returns text
language sql stable set search_path = '' as $$
  select to_char(m.fecha, 'YYYY-MM-DD') || ' - ' || upper(m.tipo) || ' - $' || m.monto || ' - ' || p_actividad
         || case when m.descripcion <> '' then ' - ' || left(m.descripcion, 60) else '' end;
$$;

create or replace function public.registrar_movimiento(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.movimientos%rowtype;
  v_act text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  m.id := gen_random_uuid();
  m.tipo := p->>'tipo';
  m.fecha := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Santiago')::date);
  m.monto := nullif(p->>'monto', '')::int;
  m.origen := coalesce(nullif(p->>'origen', ''), 'manual');
  if m.tipo not in ('ingreso','egreso') then raise exception 'VALIDACION: indique si es ingreso o egreso'; end if;
  if m.monto is null or m.monto <= 0 or m.monto > 100000000 then raise exception 'VALIDACION: el monto no es válido'; end if;
  if m.fecha > (now() at time zone 'America/Santiago')::date + 1 or m.fecha < date '2015-01-01' then raise exception 'VALIDACION: la fecha no es válida'; end if;
  if m.origen not in ('manual','aporte') then raise exception 'VALIDACION: origen no permitido'; end if;
  if m.origen = 'aporte' and m.tipo <> 'ingreso' then raise exception 'VALIDACION: un aporte es un ingreso'; end if;
  m.actividad_id := coalesce(nullif(p->>'actividad_id', '')::uuid,
                             interno.actividad_por_nombre(coalesce(p->>'actividad', case when m.origen = 'aporte' then 'Aportes' end)));
  select nombre into v_act from public.actividades where id = m.actividad_id;
  if v_act is null then raise exception 'VALIDACION: actividad no encontrada'; end if;
  m.descripcion := left(trim(coalesce(p->>'descripcion', '')), 300);
  m.medio := coalesce(nullif(p->>'medio', ''), 'transferencia');
  m.persona := nullif(left(trim(coalesce(p->>'persona', '')), 120), '');
  if m.origen = 'aporte' and m.persona is null then m.persona := 'Anónimo'; end if;
  m.documento := nullif(p->>'documento', '');
  m.comprobante_path := interno.validar_archivo_tesoreria(p->>'comprobante_path', 'caja');
  m.registrado_por := auth.uid();
  insert into public.movimientos (id, fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, comprobante_path, origen, registrado_por)
  values (m.id, m.fecha, m.tipo, m.monto, m.actividad_id, m.descripcion, m.medio, m.persona, m.documento, m.comprobante_path, m.origen, m.registrado_por);
  perform interno.respaldar_archivo_tesoreria(m.id, m.comprobante_path,
    'CENTRO_DE_PADRES/TESORERIA/CAJA/' || extract(year from m.fecha) || '/' || interno.mes_es(extract(month from m.fecha)::int),
    interno.nombre_respaldo_movimiento(m, v_act));
  return m.id;
end; $$;

create or replace function public.editar_movimiento(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.movimientos%rowtype; v_act text; v_path text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into m from public.movimientos where id = p_id for update;
  if not found then raise exception 'MOVIMIENTO_NO_ENCONTRADO'; end if;
  if m.anulado_at is not null then raise exception 'VALIDACION: el movimiento está anulado'; end if;
  if m.origen in ('cuota','polera') then raise exception 'VALIDACION: este ingreso viene de un pago; corrija o anule el pago'; end if;
  m.fecha := coalesce(nullif(p->>'fecha', '')::date, m.fecha);
  m.monto := coalesce(nullif(p->>'monto', '')::int, m.monto);
  if m.monto <= 0 or m.monto > 100000000 then raise exception 'VALIDACION: el monto no es válido'; end if;
  if m.fecha > (now() at time zone 'America/Santiago')::date + 1 then raise exception 'VALIDACION: la fecha no es válida'; end if;
  if p ? 'tipo' and m.origen <> 'aporte' then m.tipo := p->>'tipo'; end if;
  if m.tipo not in ('ingreso','egreso') then raise exception 'VALIDACION: tipo inválido'; end if;
  if nullif(p->>'actividad_id', '') is not null then m.actividad_id := (p->>'actividad_id')::uuid;
  elsif nullif(p->>'actividad', '') is not null then m.actividad_id := interno.actividad_por_nombre(p->>'actividad'); end if;
  if p ? 'descripcion' then m.descripcion := left(trim(coalesce(p->>'descripcion', '')), 300); end if;
  if p ? 'medio' then m.medio := p->>'medio'; end if;
  if p ? 'persona' then m.persona := nullif(left(trim(coalesce(p->>'persona', '')), 120), ''); end if;
  if p ? 'documento' then m.documento := nullif(p->>'documento', ''); end if;
  if nullif(p->>'comprobante_path', '') is not null and p->>'comprobante_path' is distinct from m.comprobante_path then
    v_path := interno.validar_archivo_tesoreria(p->>'comprobante_path', 'caja');
    m.comprobante_path := v_path;
  end if;
  update public.movimientos set fecha = m.fecha, monto = m.monto, tipo = m.tipo, actividad_id = m.actividad_id,
         descripcion = m.descripcion, medio = m.medio, persona = m.persona, documento = m.documento,
         comprobante_path = m.comprobante_path, updated_at = now()
   where id = p_id;
  if v_path is not null then
    select nombre into v_act from public.actividades where id = m.actividad_id;
    perform interno.respaldar_archivo_tesoreria(m.id, v_path,
      'CENTRO_DE_PADRES/TESORERIA/CAJA/' || extract(year from m.fecha) || '/' || interno.mes_es(extract(month from m.fecha)::int),
      interno.nombre_respaldo_movimiento(m, v_act));
  end if;
end; $$;

create or replace function public.anular_movimiento(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.movimientos%rowtype;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'VALIDACION: indique el motivo'; end if;
  select * into m from public.movimientos where id = p_id for update;
  if not found then raise exception 'MOVIMIENTO_NO_ENCONTRADO'; end if;
  if m.anulado_at is not null then raise exception 'VALIDACION: ya está anulado'; end if;
  if m.origen in ('cuota','polera') then raise exception 'VALIDACION: este ingreso viene de un pago; anule el pago'; end if;
  update public.movimientos set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo) where id = p_id;
end; $$;

create or replace function public.guardar_actividad(p_id uuid, p_nombre text, p_activa boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id; v text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(v) < 2 or length(v) > 80 then raise exception 'VALIDACION: nombre inválido'; end if;
  if v_id is null then
    insert into public.actividades (nombre, activa) values (v, coalesce(p_activa, true)) returning id into v_id;
  else
    update public.actividades set nombre = case when sistema then nombre else v end,
           activa = case when sistema then true else coalesce(p_activa, true) end where id = v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'VALIDACION: ya existe una actividad con ese nombre';
end; $$;

-- ---------------------------------------------------------------------
-- Pagos de cuotas
-- ---------------------------------------------------------------------
-- Reparte un pago de cuota anual: primero el año indicado (o el más antiguo
-- con saldo), luego los siguientes; puede adelantar hasta el próximo año.
create or replace function interno.imputar_pago_cuota(p_pago_id uuid, p_anio integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.pagos_cuota%rowtype;
  s public.socios%rowtype;
  v_resto integer; v_saldo integer; y integer;
  v_actual integer := extract(year from now() at time zone 'America/Santiago')::int;
  v_ini integer;
begin
  select * into p from public.pagos_cuota where id = p_pago_id;
  select * into s from public.socios where id = p.socio_id;
  v_resto := p.monto;
  if p.concepto = 'regularizacion' then
    insert into public.imputaciones_cuota (pago_id, anio, concepto, monto) values (p.id, null, 'regularizacion', p.monto);
    return;
  end if;
  v_ini := greatest(interno.anio_inicio_anual(), coalesce(extract(year from s.fecha_ingreso)::int, interno.anio_inicio_anual()));
  if p_anio is not null and p_anio < interno.anio_inicio_anual() then
    raise exception 'VALIDACION: los años anteriores a % se pagan con la cuota de regularización', interno.anio_inicio_anual();
  end if;
  for y in select g from generate_series(least(coalesce(p_anio, v_ini), v_actual + 1), v_actual + 1) g loop
    exit when v_resto <= 0;
    continue when y < v_ini and p_anio is null;
    continue when exists (select 1 from public.condonaciones c where c.socio_id = s.id and c.concepto = 'cuota' and c.anio = y and c.anulada_at is null);
    v_saldo := interno.valor_cuota(y) - coalesce((select sum(i.monto) from public.imputaciones_cuota i join public.pagos_cuota x on x.id = i.pago_id
                 where x.socio_id = s.id and x.estado = 'aprobado' and i.concepto = 'cuota' and i.anio = y and x.id <> p.id), 0);
    if v_saldo > 0 then
      insert into public.imputaciones_cuota (pago_id, anio, concepto, monto) values (p.id, y, 'cuota', least(v_saldo, v_resto));
      v_resto := v_resto - least(v_saldo, v_resto);
    end if;
  end loop;
  if v_resto > 0 then
    raise exception 'VALIDACION: el monto supera lo adeudado (incluido el próximo año) en $%', v_resto;
  end if;
end; $$;

create or replace function public.siguiente_folio_recibo() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(max(folio_recibo), 0) + 1 from public.pagos_cuota where estado <> 'anulado';
$$;

create or replace function public.registrar_pago_cuota(
  p_socio_id uuid, p_monto integer, p_fecha date default null, p_medio text default 'transferencia',
  p_concepto text default 'cuota', p_anio integer default null, p_folio integer default null,
  p_observacion text default null, p_comprobante_path text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.socios%rowtype;
  v_id uuid := gen_random_uuid();
  v_fecha date := coalesce(p_fecha, (now() at time zone 'America/Santiago')::date);
  v_folio integer;
  v_mov uuid;
  v_path text;
  v_detalle text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into s from public.socios where id = p_socio_id for update;
  if not found then raise exception 'SOCIO_NO_ENCONTRADO'; end if;
  if p_monto is null or p_monto <= 0 or p_monto > 10000000 then raise exception 'VALIDACION: el monto no es válido'; end if;
  if p_concepto not in ('cuota','regularizacion') then raise exception 'VALIDACION: concepto inválido'; end if;
  if v_fecha > (now() at time zone 'America/Santiago')::date + 1 then raise exception 'VALIDACION: la fecha no es válida'; end if;
  if p_concepto = 'regularizacion' and (interno.estado_antiguo(s.id) #>> '{regularizacion,estado}') = 'no_aplica' then
    raise exception 'VALIDACION: este socio no tiene años del sistema antiguo por regularizar';
  end if;
  v_folio := coalesce(p_folio, public.siguiente_folio_recibo());
  v_path := interno.validar_archivo_tesoreria(p_comprobante_path, 'cuotas');

  insert into public.pagos_cuota (id, socio_id, fecha, monto, medio, folio_recibo, concepto, observacion, comprobante_path, registrado_por)
  values (v_id, s.id, v_fecha, p_monto, coalesce(p_medio, 'transferencia'), v_folio, p_concepto,
          nullif(left(trim(coalesce(p_observacion, '')), 300), ''), v_path, auth.uid());
  perform interno.imputar_pago_cuota(v_id, p_anio);

  select string_agg(coalesce(i.anio::text, 'regularización'), ', ' order by i.anio nulls first) into v_detalle
    from public.imputaciones_cuota i where i.pago_id = v_id;
  insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, origen, referencia_id, comprobante_path, registrado_por)
  values (v_fecha, 'ingreso', p_monto, interno.actividad_por_nombre('Cuotas sociales'),
          'Cuota ' || v_detalle || ' · recibo N° ' || v_folio, coalesce(p_medio, 'transferencia'), s.nombre, 'recibo', 'cuota', v_id, v_path, auth.uid())
  returning id into v_mov;
  update public.pagos_cuota set movimiento_id = v_mov where id = v_id;

  perform interno.respaldar_archivo_tesoreria(v_id, v_path,
    'CENTRO_DE_PADRES/TESORERIA/SOCIOS/' || interno.limpiar_nombre_archivo(lpad(s.numero::text, 3, '0') || ' - ' || s.nombre),
    to_char(v_fecha, 'YYYY-MM-DD') || ' - Cuota ' || v_detalle || ' - $' || p_monto || ' - Recibo ' || v_folio);
  return jsonb_build_object('id', v_id, 'folio', v_folio, 'imputado', v_detalle);
exception when unique_violation then
  raise exception 'VALIDACION: el folio de recibo % ya está usado', v_folio;
end; $$;

create or replace function public.anular_pago_cuota(p_pago_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.pagos_cuota%rowtype;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p_motivo, ''))) < 10 then raise exception 'VALIDACION: indique el motivo (mínimo 10 caracteres)'; end if;
  select * into p from public.pagos_cuota where id = p_pago_id for update;
  if not found then raise exception 'PAGO_NO_ENCONTRADO'; end if;
  if p.estado = 'anulado' then raise exception 'VALIDACION: el pago ya está anulado'; end if;
  update public.pagos_cuota set estado = 'anulado', anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = trim(p_motivo), updated_at = now()
   where id = p.id;
  update public.movimientos set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = 'Pago de cuota anulado: ' || trim(p_motivo)
   where id = p.movimiento_id and anulado_at is null;
end; $$;

create or replace function public.condonar(p_socio_id uuid, p_concepto text, p_anio integer, p_motivo text, p_autorizado_por text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if p_concepto = 'cuota' and (p_anio is null or p_anio < interno.anio_inicio_anual()) then
    raise exception 'VALIDACION: indique un año desde %', interno.anio_inicio_anual();
  end if;
  insert into public.condonaciones (socio_id, concepto, anio, motivo, autorizado_por, registrado_por)
  values (p_socio_id, p_concepto, case when p_concepto = 'cuota' then p_anio end, trim(coalesce(p_motivo, '')), trim(coalesce(p_autorizado_por, '')), auth.uid())
  returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'VALIDACION: ya está condonado';
  when check_violation then raise exception 'VALIDACION: indique el motivo (mínimo 10 caracteres) y quién autorizó';
end; $$;

create or replace function public.anular_condonacion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  update public.condonaciones set anulada_at = now(), anulada_por = auth.uid() where id = p_id and anulada_at is null;
  if not found then raise exception 'VALIDACION: condonación no encontrada'; end if;
end; $$;

-- ---------------------------------------------------------------------
-- Configuración de cuotas
-- ---------------------------------------------------------------------
create or replace function public.configurar_cuotas(p_valores jsonb, p_regularizacion integer, p_vencimiento text)
returns void language plpgsql security definer set search_path = '' as $$
declare e jsonb;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  for e in select * from jsonb_array_elements(coalesce(p_valores, '[]'::jsonb)) loop
    if (e->>'anio')::int < interno.anio_inicio_anual() or (e->>'monto')::int <= 0 then
      raise exception 'VALIDACION: valor de cuota inválido para %', e->>'anio';
    end if;
    insert into public.cuotas_anuales (anio, monto) values ((e->>'anio')::int, (e->>'monto')::int)
    on conflict (anio) do update set monto = excluded.monto, updated_at = now();
  end loop;
  if p_regularizacion is not null and p_regularizacion <= 0 then raise exception 'VALIDACION: monto de regularización inválido'; end if;
  update public.configuraciones set valor = coalesce(to_jsonb(p_regularizacion), 'null'::jsonb), updated_at = now(), updated_by = auth.uid()
   where clave = 'tesoreria.regularizacion_monto';
  if p_vencimiento is not null then
    if p_vencimiento !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then raise exception 'VALIDACION: vencimiento inválido (MM-DD)'; end if;
    update public.configuraciones set valor = to_jsonb(p_vencimiento), updated_at = now(), updated_by = auth.uid()
     where clave = 'tesoreria.vencimiento';
  end if;
end; $$;

-- ---------------------------------------------------------------------
-- Importación del historial (Excel de socios y de movimientos)
-- ---------------------------------------------------------------------
-- p: {socios:[{numero,nombre,estado,fecha_ingreso,fecha_retiro,cursos,observaciones}],
--     pagos:[{numero,anio,monto,fecha,fecha_estimada,folio,medio,observacion}],
--     aportes:[{nombre,fecha,monto,observacion,actividad}]}
-- Clave de importación: filas idénticas dentro del mismo archivo son movimientos distintos
-- (se numeran por aparición), y reimportar el mismo archivo no duplica.
create or replace function interno.clave_ocurrencia(p_base text, inout p_vistos jsonb, out p_clave text)
language plpgsql immutable set search_path = '' as $$
declare n integer := coalesce((p_vistos->>p_base)::int, 0) + 1;
begin
  p_vistos := p_vistos || jsonb_build_object(p_base, n);
  p_clave := p_base || '#' || n;
end; $$;

create or replace function public.importar_historial_socios(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb; v_pago uuid; v_mov uuid; v_clave text; v_socio public.socios%rowtype;
  v_antes integer; v_np integer := 0; v_dup integer := 0; v_na integer := 0;
  v_err jsonb := '[]'::jsonb;
  v_act_cuota uuid := interno.actividad_por_nombre('Cuotas sociales');
  v_act_aporte uuid;
  v_fecha date;
  v_vistos jsonb := '{}'::jsonb;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select count(*) into v_antes from public.socios;

  for e in select * from jsonb_array_elements(coalesce(p->'socios', '[]'::jsonb)) loop
    begin
      insert into public.socios (numero, nombre, estado, fecha_ingreso, fecha_retiro, cursos, observaciones)
      values ((e->>'numero')::int, regexp_replace(trim(e->>'nombre'), '\s+', ' ', 'g'),
              case when e->>'estado' = 'retirado' then 'retirado' else 'activo' end,
              nullif(e->>'fecha_ingreso', '')::date,
              case when e->>'estado' = 'retirado' then nullif(e->>'fecha_retiro', '')::date end,
              nullif(trim(e->>'cursos'), ''), nullif(trim(e->>'observaciones'), ''))
      on conflict (numero) do update set
        nombre = excluded.nombre, estado = excluded.estado,
        fecha_ingreso = coalesce(excluded.fecha_ingreso, public.socios.fecha_ingreso),
        fecha_retiro = excluded.fecha_retiro,
        cursos = coalesce(excluded.cursos, public.socios.cursos),
        observaciones = coalesce(public.socios.observaciones, excluded.observaciones), updated_at = now();
    exception when others then
      v_err := v_err || jsonb_build_object('tipo', 'socio', 'ref', e->>'numero', 'error', sqlerrm);
    end;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p->'pagos', '[]'::jsonb)) loop
    begin
      select * into v_socio from public.socios where numero = (e->>'numero')::int;
      if not found then raise exception 'socio N° % no existe', e->>'numero'; end if;
      v_fecha := coalesce(nullif(e->>'fecha', '')::date, make_date((e->>'anio')::int, 12, 31));
      select o.p_vistos, o.p_clave into v_vistos, v_clave
        from interno.clave_ocurrencia('socio:' || v_socio.numero || ':' || (e->>'anio') || ':' || (e->>'monto') || ':' || v_fecha || ':' || coalesce(e->>'folio', ''), v_vistos) o;
      if exists (select 1 from public.pagos_cuota where clave_importacion = v_clave) then v_dup := v_dup + 1; continue; end if;
      v_pago := gen_random_uuid();
      insert into public.pagos_cuota (id, socio_id, fecha, monto, medio, folio_recibo, concepto, observacion, fecha_estimada, origen, clave_importacion, registrado_por)
      values (v_pago, v_socio.id, v_fecha, (e->>'monto')::int, coalesce(nullif(e->>'medio', ''), 'sin_informacion'),
              nullif(e->>'folio', '')::int, 'cuota', nullif(left(trim(coalesce(e->>'observacion', '')), 300), ''),
              nullif(e->>'fecha', '') is null, 'importacion', v_clave, auth.uid());
      -- el historial se respeta tal cual: el pago queda en el año de la planilla
      insert into public.imputaciones_cuota (pago_id, anio, concepto, monto) values (v_pago, (e->>'anio')::int, 'cuota', (e->>'monto')::int);
      insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, origen, referencia_id, registrado_por)
      values (v_fecha, 'ingreso', (e->>'monto')::int, v_act_cuota,
              'Cuota ' || (e->>'anio') || coalesce(' · recibo N° ' || nullif(e->>'folio', ''), '') || ' (historial)',
              coalesce(nullif(e->>'medio', ''), 'sin_informacion'), v_socio.nombre, 'recibo', 'cuota', v_pago, auth.uid())
      returning id into v_mov;
      update public.pagos_cuota set movimiento_id = v_mov where id = v_pago;
      v_np := v_np + 1;
    exception when others then
      v_err := v_err || jsonb_build_object('tipo', 'pago', 'ref', coalesce(e->>'numero', '?') || '/' || coalesce(e->>'anio', '?'), 'error', sqlerrm);
    end;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p->'aportes', '[]'::jsonb)) loop
    begin
      v_fecha := nullif(e->>'fecha', '')::date;
      if v_fecha is null then raise exception 'falta la fecha'; end if;
      select o.p_vistos, o.p_clave into v_vistos, v_clave
        from interno.clave_ocurrencia('aporte:' || lower(coalesce(e->>'nombre', '')) || ':' || (e->>'monto') || ':' || v_fecha || ':' || coalesce(e->>'actividad', ''), v_vistos) o;
      if exists (select 1 from public.movimientos where clave_importacion = v_clave) then v_dup := v_dup + 1; continue; end if;
      v_act_aporte := interno.actividad_por_nombre(coalesce(nullif(e->>'actividad', ''), 'Aportes'));
      insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, origen, clave_importacion, registrado_por)
      values (v_fecha, 'ingreso', (e->>'monto')::int, v_act_aporte, coalesce(nullif(left(trim(e->>'observacion'), 300), ''), 'Aporte (historial)'),
              coalesce(nullif(e->>'medio', ''), 'sin_informacion'), coalesce(nullif(trim(e->>'nombre'), ''), 'Anónimo'), 'aporte', v_clave, auth.uid());
      v_na := v_na + 1;
    exception when others then
      v_err := v_err || jsonb_build_object('tipo', 'aporte', 'ref', e->>'nombre', 'error', sqlerrm);
    end;
  end loop;

  perform interno.auditar_accion('socios', null, 'IMPORTAR_HISTORIAL',
    jsonb_build_object('socios', jsonb_array_length(coalesce(p->'socios', '[]'::jsonb)), 'pagos', v_np, 'aportes', v_na, 'errores', jsonb_array_length(v_err)));
  return jsonb_build_object('socios_nuevos', (select count(*) from public.socios) - v_antes,
    'socios_procesados', jsonb_array_length(coalesce(p->'socios', '[]'::jsonb)), 'pagos', v_np, 'aportes', v_na,
    'duplicados', v_dup, 'errores', v_err);
end; $$;

-- p_filas: [{fecha, tipo, monto, actividad, descripcion, medio, persona}]
create or replace function public.importar_movimientos(p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e jsonb; v_clave text; v_n integer := 0; v_dup integer := 0; v_err jsonb := '[]'::jsonb; v_i integer := 0; v_vistos jsonb := '{}'::jsonb;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if jsonb_array_length(coalesce(p_filas, '[]'::jsonb)) > 5000 then raise exception 'VALIDACION: máximo 5000 filas por importación'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    v_i := v_i + 1;
    begin
      if e->>'tipo' not in ('ingreso','egreso') then raise exception 'tipo debe ser ingreso o egreso'; end if;
      if nullif(e->>'fecha', '') is null then raise exception 'falta la fecha'; end if;
      if coalesce((e->>'monto')::int, 0) <= 0 then raise exception 'monto inválido'; end if;
      select o.p_vistos, o.p_clave into v_vistos, v_clave
        from interno.clave_ocurrencia('mov:' || (e->>'fecha') || ':' || (e->>'tipo') || ':' || (e->>'monto') || ':' || lower(coalesce(e->>'actividad', ''))
                                      || ':' || lower(coalesce(e->>'descripcion', '')) || ':' || lower(coalesce(e->>'persona', '')), v_vistos) o;
      if exists (select 1 from public.movimientos where clave_importacion = v_clave) then v_dup := v_dup + 1; continue; end if;
      insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, origen, clave_importacion, registrado_por)
      values ((e->>'fecha')::date, e->>'tipo', (e->>'monto')::int, interno.actividad_por_nombre(coalesce(nullif(e->>'actividad', ''), 'Gastos generales')),
              left(trim(coalesce(e->>'descripcion', '')), 300), coalesce(nullif(e->>'medio', ''), 'sin_informacion'),
              nullif(left(trim(coalesce(e->>'persona', '')), 120), ''), 'importacion', v_clave, auth.uid());
      v_n := v_n + 1;
    exception when others then
      v_err := v_err || jsonb_build_object('fila', v_i, 'error', sqlerrm);
    end;
  end loop;
  perform interno.auditar_accion('movimientos', null, 'IMPORTAR', jsonb_build_object('importados', v_n, 'duplicados', v_dup));
  return jsonb_build_object('importados', v_n, 'duplicados', v_dup, 'errores', v_err);
end; $$;

-- ---------------------------------------------------------------------
-- Reporte de tesorería (dashboard)
-- ---------------------------------------------------------------------
create or replace function public.reporte_tesoreria(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_socios jsonb;
begin
  perform interno.exigir_permiso('tesoreria.ver');
  if p_desde is null or p_hasta is null or p_desde > p_hasta then raise exception 'VALIDACION: rango de fechas inválido'; end if;
  v_socios := public.socios_resumen();
  return jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta,
    'totales', (select jsonb_build_object(
        'ingresos', coalesce(sum(monto) filter (where tipo = 'ingreso'), 0),
        'egresos', coalesce(sum(monto) filter (where tipo = 'egreso'), 0),
        'cuotas', coalesce(sum(monto) filter (where origen = 'cuota'), 0),
        'aportes', coalesce(sum(monto) filter (where origen = 'aporte'), 0),
        'movimientos', count(*))
      from public.movimientos where anulado_at is null and fecha between p_desde and p_hasta),
    'por_actividad', coalesce((select jsonb_agg(x order by x.ingresos + x.egresos desc) from (
        select a.nombre as actividad, coalesce(sum(m.monto) filter (where m.tipo = 'ingreso'), 0) as ingresos,
               coalesce(sum(m.monto) filter (where m.tipo = 'egreso'), 0) as egresos,
               coalesce(sum(case when m.tipo = 'ingreso' then m.monto else -m.monto end), 0) as saldo, count(*) as movimientos
          from public.movimientos m join public.actividades a on a.id = m.actividad_id
         where m.anulado_at is null and m.fecha between p_desde and p_hasta group by a.nombre) x), '[]'::jsonb),
    'por_mes', coalesce((select jsonb_agg(x order by x.mes) from (
        select to_char(date_trunc('month', fecha), 'YYYY-MM') as mes,
               coalesce(sum(monto) filter (where tipo = 'ingreso'), 0) as ingresos,
               coalesce(sum(monto) filter (where tipo = 'egreso'), 0) as egresos
          from public.movimientos where anulado_at is null and fecha between p_desde and p_hasta group by 1) x), '[]'::jsonb),
    'cuotas_por_anio', coalesce((select jsonb_agg(x order by x.anio) from (
        select coalesce(i.anio::text, 'Regularización') as anio, sum(i.monto) as monto, count(distinct p.socio_id) as familias
          from public.imputaciones_cuota i join public.pagos_cuota p on p.id = i.pago_id
         where p.estado = 'aprobado' and p.fecha between p_desde and p_hasta group by 1) x), '[]'::jsonb),
    'socios', (select jsonb_build_object(
        'activos', count(*) filter (where x->>'estado' = 'activo'),
        'al_dia', count(*) filter (where x->>'estado' = 'activo' and (x->>'al_dia')::boolean),
        'morosos', count(*) filter (where x->>'estado' = 'activo' and not (x->>'al_dia')::boolean),
        'deuda_vencida', coalesce(sum((x->>'deuda_vencida')::int) filter (where x->>'estado' = 'activo'), 0),
        'regularizacion_pendiente', count(*) filter (where x->>'estado' = 'activo' and x->>'regularizacion' = 'pendiente'),
        'retirados', count(*) filter (where x->>'estado' = 'retirado'))
      from jsonb_array_elements(v_socios) x));
end; $$;

-- ---------------------------------------------------------------------
-- Auditoría, RLS y privilegios
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['socios','cuotas_anuales','actividades','movimientos','pagos_cuota','condonaciones'] loop
    execute format('create trigger tg_auditoria after insert or update or delete on public.%I for each row execute function interno.tg_auditar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.imputaciones_cuota enable row level security;
grant select on public.imputaciones_cuota to authenticated;

-- Pagos y anulaciones no se borran
create or replace function interno.tg_tesoreria_sin_borrado() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'VALIDACION: los registros de tesorería no se eliminan; anúlelos'; end; $$;
create trigger tg_sin_borrado before delete on public.pagos_cuota for each row execute function interno.tg_tesoreria_sin_borrado();
create trigger tg_sin_borrado before delete on public.movimientos for each row execute function interno.tg_tesoreria_sin_borrado();

create policy socios_lectura on public.socios for select to authenticated
  using (public.tiene_permiso('tesoreria.ver') or (user_id = auth.uid() and estado = 'activo'));
create policy cuotas_anuales_lectura on public.cuotas_anuales for select to authenticated using (true);
create policy actividades_lectura on public.actividades for select to authenticated using (public.tiene_permiso('tesoreria.ver'));
create policy movimientos_lectura on public.movimientos for select to authenticated using (public.tiene_permiso('tesoreria.ver'));
create policy pagos_cuota_lectura on public.pagos_cuota for select to authenticated using (public.puede_ver_socio(socio_id));
create policy imputaciones_lectura on public.imputaciones_cuota for select to authenticated
  using (exists (select 1 from public.pagos_cuota p where p.id = pago_id and public.puede_ver_socio(p.socio_id)));
create policy condonaciones_lectura on public.condonaciones for select to authenticated using (public.puede_ver_socio(socio_id));

alter default privileges revoke execute on functions from public;
revoke execute on function
  interno.config_int(text, integer), interno.anio_inicio_anual(), interno.anio_inicio_registros(), interno.monto_regularizacion(),
  interno.valor_cuota(integer), interno.fecha_vencimiento(integer), interno.mes_es(integer), interno.limpiar_nombre_archivo(text),
  interno.anios_cobrables(public.socios), interno.deuda_anual(uuid), interno.estado_antiguo(uuid),
  interno.actividad_por_nombre(text), interno.respaldar_archivo_tesoreria(uuid, text, text, text),
  interno.validar_archivo_tesoreria(text, text), interno.nombre_respaldo_movimiento(public.movimientos, text),
  interno.imputar_pago_cuota(uuid, integer), interno.tg_tesoreria_sin_borrado(), interno.clave_ocurrencia(text, jsonb),
  public.estado_cuenta_socio(uuid), public.socios_resumen(), public.guardar_socio(jsonb), public.registrar_movimiento(jsonb),
  public.editar_movimiento(uuid, jsonb), public.anular_movimiento(uuid, text), public.guardar_actividad(uuid, text, boolean),
  public.siguiente_folio_recibo(),
  public.registrar_pago_cuota(uuid, integer, date, text, text, integer, integer, text, text), public.anular_pago_cuota(uuid, text),
  public.condonar(uuid, text, integer, text, text), public.anular_condonacion(uuid), public.configurar_cuotas(jsonb, integer, text),
  public.importar_historial_socios(jsonb), public.importar_movimientos(jsonb), public.reporte_tesoreria(date, date)
from public, anon;
grant execute on function public.puede_ver_socio(uuid) to authenticated;
revoke execute on function public.puede_ver_socio(uuid) from anon;
grant execute on function
  public.estado_cuenta_socio(uuid), public.socios_resumen(), public.guardar_socio(jsonb), public.registrar_movimiento(jsonb),
  public.editar_movimiento(uuid, jsonb), public.anular_movimiento(uuid, text), public.guardar_actividad(uuid, text, boolean),
  public.siguiente_folio_recibo(),
  public.registrar_pago_cuota(uuid, integer, date, text, text, integer, integer, text, text), public.anular_pago_cuota(uuid, text),
  public.condonar(uuid, text, integer, text, text), public.anular_condonacion(uuid), public.configurar_cuotas(jsonb, integer, text),
  public.importar_historial_socios(jsonb), public.importar_movimientos(jsonb), public.reporte_tesoreria(date, date)
to authenticated;
