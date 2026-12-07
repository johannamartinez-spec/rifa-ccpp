-- =====================================================================
-- RIFA ONLINE CCPP — 0012 Talonarios por vendedor (estudiantes, profesores, funcionarios)
--
-- Flujo:
--   1. Se carga la lista de vendedores (una vez por año).
--   2. "Asignar talonarios": cada vendedor recibe N números correlativos (estado 'asignado').
--   3. "Rendición": Tesorería registra los números vendidos (pasan a vendidos y pagados,
--      participan en el sorteo) y los devueltos (vuelven a disponibles).
--   4. Reportes por curso y por vendedor.
-- Las rendiciones reutilizan reservas + pagos aprobados, así el sorteo, la auditoría
-- y los reportes financieros existentes funcionan sin cambios.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rifas: modalidad
-- ---------------------------------------------------------------------
alter table public.rifas
  add column if not exists modalidad text not null default 'online' check (modalidad in ('online','talonarios')),
  add column if not exists numeros_por_talonario integer not null default 10 check (numeros_por_talonario between 1 and 100);

-- ---------------------------------------------------------------------
-- Vendedores
-- ---------------------------------------------------------------------
create table public.vendedores (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null default 'estudiante' check (tipo in ('estudiante','profesor','funcionario')),
  nombre      text not null check (length(trim(nombre)) between 3 and 120),
  curso       text not null check (length(trim(curso)) between 1 and 40),
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index vendedores_nombre_curso_uk on public.vendedores (lower(nombre), lower(curso)) where activo;
create index vendedores_curso_idx on public.vendedores (lower(curso));
create trigger tg_upd before update on public.vendedores for each row execute function interno.tg_updated_at();

-- Compradores generados por rendición de talonario (no tienen teléfono propio)
alter table public.compradores
  add column if not exists origen text not null default 'online' check (origen in ('online','talonario')),
  add column if not exists vendedor_id uuid references public.vendedores(id);
alter table public.compradores drop constraint if exists compradores_tel_ck;
alter table public.compradores add constraint compradores_tel_ck
  check (anonimizado_at is not null or telefono is not null or origen = 'talonario');
create unique index compradores_vendedor_uk on public.compradores (vendedor_id) where vendedor_id is not null;

-- ---------------------------------------------------------------------
-- Talonarios y rendiciones
-- ---------------------------------------------------------------------
create table public.talonarios (
  id            uuid primary key default gen_random_uuid(),
  rifa_id       uuid not null references public.rifas(id) on delete restrict,
  vendedor_id   uuid not null references public.vendedores(id) on delete restrict,
  correlativo   integer not null,
  numero_desde  integer not null,
  numero_hasta  integer not null,
  estado        text not null default 'entregado' check (estado in ('entregado','rendido_parcial','rendido','devuelto')),
  created_at    timestamptz not null default now(),
  cerrado_at    timestamptz,
  constraint talonarios_rango_ck check (numero_hasta >= numero_desde),
  unique (rifa_id, vendedor_id),
  unique (rifa_id, correlativo),
  unique (rifa_id, numero_desde)
);
create index talonarios_rifa_idx on public.talonarios (rifa_id, estado);

create table public.rendiciones (
  id                 uuid primary key default gen_random_uuid(),
  talonario_id       uuid not null references public.talonarios(id) on delete restrict,
  rifa_id            uuid not null references public.rifas(id) on delete restrict,
  reserva_id         uuid references public.reservas(id) on delete restrict,
  numeros_vendidos   integer[] not null default '{}',
  numeros_devueltos  integer[] not null default '{}',
  monto              integer not null check (monto >= 0),
  metodo             text check (metodo in ('efectivo','transferencia')),
  referencia         text check (length(referencia) <= 200),
  observacion        text check (length(observacion) <= 1000),
  compradores_talon  jsonb not null default '{}'::jsonb,   -- {"123": {"nombre": "...", "telefono": "..."}} (opcional)
  registrado_por     uuid not null references public.usuarios(id),
  created_at         timestamptz not null default now(),
  anulada_at         timestamptz,
  anulada_por        uuid references public.usuarios(id),
  motivo_anulacion   text check (length(motivo_anulacion) <= 500),
  constraint rendiciones_metodo_ck check (cardinality(numeros_vendidos) = 0 or metodo is not null)
);
create index rendiciones_talonario_idx on public.rendiciones (talonario_id, created_at);

-- Rendiciones: sólo se puede marcar la anulación (una vez); nunca borrar
create or replace function interno.tg_rendicion_proteger()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'REGISTRO_INMUTABLE: las rendiciones no se eliminan' using errcode = '42501'; end if;
  if old.anulada_at is not null
     or (to_jsonb(new) - 'anulada_at' - 'anulada_por' - 'motivo_anulacion')
        <> (to_jsonb(old) - 'anulada_at' - 'anulada_por' - 'motivo_anulacion') then
    raise exception 'REGISTRO_INMUTABLE: una rendición sólo puede anularse' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger tg_rendicion_proteger before update or delete on public.rendiciones
  for each row execute function interno.tg_rendicion_proteger();

do $$
declare t text;
begin
  foreach t in array array['vendedores','talonarios','rendiciones'] loop
    execute format('create trigger tg_auditoria after insert or update or delete on public.%I
                    for each row execute function interno.tg_auditar()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------
-- Orden natural de cursos: Kínder/Pre-kínder primero, luego 1° a 8° básico, 1° a 4° medio
create or replace function interno.orden_curso(p_curso text, p_tipo text)
returns text language sql immutable set search_path = '' as $$
  select case p_tipo when 'profesor' then '9' when 'funcionario' then 'A' else
    case
      when lower(p_curso) ~ 'pre' then '0'
      when lower(p_curso) ~ 'k[ií]nder|kinder' then '1'
      when lower(p_curso) ~ 'medio|m$|°m|º m' then '4' || lpad(coalesce(substring(p_curso from '\d+'), '0'), 2, '0')
      else '3' || lpad(coalesce(substring(p_curso from '\d+'), '0'), 2, '0')
    end end || lower(p_curso);
$$;

create or replace function interno.recalcular_talonario(p_talonario_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t public.talonarios%rowtype;
  v_pend integer; v_vend integer; v_rend integer; v_estado text;
begin
  select * into t from public.talonarios where id = p_talonario_id for update;
  select count(*) into v_pend from public.numeros
   where rifa_id = t.rifa_id and numero between t.numero_desde and t.numero_hasta and estado = 'asignado';
  select coalesce(sum(cardinality(numeros_vendidos)), 0), count(*) into v_vend, v_rend
    from public.rendiciones where talonario_id = t.id and anulada_at is null;
  v_estado := case when v_pend = 0 and v_vend > 0 then 'rendido'
                   when v_pend = 0 then 'devuelto'
                   when v_rend > 0 then 'rendido_parcial'
                   else 'entregado' end;
  update public.talonarios set estado = v_estado,
         cerrado_at = case when v_pend = 0 then coalesce(cerrado_at, now()) else null end
   where id = t.id;
  return v_estado;
end; $$;

-- ---------------------------------------------------------------------
-- Importación de vendedores (desde Excel/CSV en el panel)
-- p_filas: [{"nombre": "...", "curso": "4°B", "tipo": "estudiante"}, ...]
-- ---------------------------------------------------------------------
create or replace function public.importar_vendedores(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  f jsonb; i integer := 0;
  v_nombre text; v_curso text; v_tipo text;
  v_nuevos integer := 0; v_existentes integer := 0;
  v_errores jsonb := '[]'::jsonb;
begin
  perform interno.exigir_permiso('rifas.gestionar');
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'VALIDACION: formato inválido'; end if;
  if jsonb_array_length(p_filas) > 3000 then raise exception 'VALIDACION: máximo 3000 filas por importación'; end if;
  for f in select * from jsonb_array_elements(p_filas) loop
    i := i + 1;
    v_nombre := regexp_replace(trim(coalesce(f ->> 'nombre', '')), '\s+', ' ', 'g');
    v_tipo := lower(trim(coalesce(f ->> 'tipo', '')));
    v_tipo := case
      when v_tipo like 'prof%' or v_tipo like 'docen%' then 'profesor'
      when v_tipo like 'func%' or v_tipo like 'asist%' or v_tipo like 'admin%' then 'funcionario'
      else 'estudiante' end;
    v_curso := regexp_replace(trim(coalesce(f ->> 'curso', '')), '\s+', ' ', 'g');
    if v_curso = '' and v_tipo = 'profesor' then v_curso := 'Profesores'; end if;
    if v_curso = '' and v_tipo = 'funcionario' then v_curso := 'Funcionarios'; end if;
    if length(v_nombre) < 3 or length(v_nombre) > 120 then
      v_errores := v_errores || jsonb_build_object('fila', i, 'error', 'Nombre inválido'); continue;
    end if;
    if length(v_curso) < 1 or length(v_curso) > 40 then
      v_errores := v_errores || jsonb_build_object('fila', i, 'error', 'Curso vacío o inválido'); continue;
    end if;
    if exists (select 1 from public.vendedores where activo and lower(nombre) = lower(v_nombre) and lower(curso) = lower(v_curso)) then
      v_existentes := v_existentes + 1;
      update public.vendedores set tipo = v_tipo where activo and lower(nombre) = lower(v_nombre) and lower(curso) = lower(v_curso) and tipo <> v_tipo;
    else
      insert into public.vendedores (tipo, nombre, curso) values (v_tipo, v_nombre, v_curso);
      v_nuevos := v_nuevos + 1;
    end if;
  end loop;
  return jsonb_build_object('nuevos', v_nuevos, 'existentes', v_existentes, 'errores', v_errores);
end; $$;

-- ---------------------------------------------------------------------
-- Asignación de talonarios (a vendedores activos que aún no tienen uno en la rifa)
-- ---------------------------------------------------------------------
create or replace function public.asignar_talonarios(p_rifa_id uuid, p_vendedor_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rifa public.rifas%rowtype;
  v_n integer; v_inicio integer; v_fin integer; v_k integer; v_corr integer;
  v record; v_desde integer;
begin
  perform interno.exigir_permiso('rifas.gestionar');
  select * into v_rifa from public.rifas where id = p_rifa_id for update;
  if not found then raise exception 'RIFA_NO_ENCONTRADA'; end if;
  if v_rifa.modalidad <> 'talonarios' then raise exception 'VALIDACION: la rifa no está en modalidad talonarios'; end if;
  if v_rifa.estado in ('cerrada','sorteada') then raise exception 'ESTADO_INVALIDO: la rifa ya cerró sus ventas'; end if;

  v_n := v_rifa.numeros_por_talonario;
  select count(*) into v_k from public.vendedores ve
   where ve.activo and (p_vendedor_ids is null or ve.id = any(p_vendedor_ids))
     and not exists (select 1 from public.talonarios t where t.rifa_id = p_rifa_id and t.vendedor_id = ve.id);
  if v_k = 0 then return jsonb_build_object('asignados', 0); end if;

  select coalesce(max(numero_hasta), v_rifa.numero_inicial - 1) + 1, coalesce(max(correlativo), 0)
    into v_inicio, v_corr from public.talonarios where rifa_id = p_rifa_id;
  v_fin := v_inicio + v_k * v_n - 1;
  if v_fin - v_rifa.numero_inicial + 1 > 10000 then
    raise exception 'VALIDACION: se necesitan % números y el máximo por rifa es 10.000', v_fin - v_rifa.numero_inicial + 1;
  end if;
  if v_fin > v_rifa.numero_final then
    update public.rifas set numero_final = v_fin where id = p_rifa_id;   -- genera los números faltantes
  end if;
  if exists (select 1 from public.numeros where rifa_id = p_rifa_id and numero between v_inicio and v_fin and estado <> 'disponible') then
    raise exception 'VALIDACION: hay números entre % y % que ya no están disponibles (vendidos online o bloqueados)', v_inicio, v_fin;
  end if;

  v_desde := v_inicio;
  for v in
    select ve.id from public.vendedores ve
     where ve.activo and (p_vendedor_ids is null or ve.id = any(p_vendedor_ids))
       and not exists (select 1 from public.talonarios t where t.rifa_id = p_rifa_id and t.vendedor_id = ve.id)
     order by interno.orden_curso(ve.curso, ve.tipo), lower(ve.nombre)
  loop
    v_corr := v_corr + 1;
    insert into public.talonarios (rifa_id, vendedor_id, correlativo, numero_desde, numero_hasta)
    values (p_rifa_id, v.id, v_corr, v_desde, v_desde + v_n - 1);
    v_desde := v_desde + v_n;
  end loop;

  update public.numeros set estado = 'asignado'
   where rifa_id = p_rifa_id and numero between v_inicio and v_fin and estado = 'disponible';
  perform interno.auditar_accion('rifas', p_rifa_id::text, 'ASIGNAR_TALONARIOS',
          jsonb_build_object('cantidad', v_k, 'desde', v_inicio, 'hasta', v_fin));
  return jsonb_build_object('asignados', v_k, 'desde', v_inicio, 'hasta', v_fin);
end; $$;

-- Quitar un talonario asignado por error (sólo si no tiene rendiciones)
create or replace function public.quitar_talonario(p_talonario_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.talonarios%rowtype;
begin
  perform interno.exigir_permiso('rifas.gestionar');
  select * into t from public.talonarios where id = p_talonario_id for update;
  if not found then raise exception 'TALONARIO_NO_ENCONTRADO'; end if;
  if exists (select 1 from public.rendiciones where talonario_id = t.id) then
    raise exception 'VALIDACION: el talonario ya tiene rendiciones; registre la devolución en su lugar';
  end if;
  update public.numeros set estado = 'disponible'
   where rifa_id = t.rifa_id and numero between t.numero_desde and t.numero_hasta and estado = 'asignado';
  delete from public.talonarios where id = t.id;
end; $$;

-- ---------------------------------------------------------------------
-- Rendición de un talonario (total o parcial)
-- ---------------------------------------------------------------------
create or replace function public.registrar_rendicion(
  p_talonario_id uuid, p_vendidos integer[], p_devueltos integer[], p_monto integer,
  p_metodo text default null, p_referencia text default null, p_observacion text default null,
  p_compradores jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := interno.exigir_permiso('pagos.validar');
  t record;
  v_vend integer[]; v_dev integer[]; v_todos integer[];
  v_malos integer[];
  v_comprador uuid; v_reserva uuid; v_codigo text; v_rend uuid; v_estado text; i integer;
begin
  select ta.*, ri.precio_numero, ri.estado as rifa_estado, ve.nombre as vendedor_nombre, ve.curso as vendedor_curso
    into t
    from public.talonarios ta
    join public.rifas ri on ri.id = ta.rifa_id
    join public.vendedores ve on ve.id = ta.vendedor_id
   where ta.id = p_talonario_id
   for update of ta;
  if not found then raise exception 'TALONARIO_NO_ENCONTRADO'; end if;
  if exists (select 1 from public.sorteos where rifa_id = t.rifa_id) then
    raise exception 'RIFA_PROTEGIDA: el padrón del sorteo ya fue congelado';
  end if;

  select coalesce(array_agg(distinct x order by x), '{}') into v_vend from unnest(coalesce(p_vendidos, '{}')) x;
  select coalesce(array_agg(distinct x order by x), '{}') into v_dev from unnest(coalesce(p_devueltos, '{}')) x;
  if cardinality(v_vend) + cardinality(v_dev) = 0 then raise exception 'VALIDACION: indique números vendidos o devueltos'; end if;
  if v_vend && v_dev then raise exception 'VALIDACION: un número no puede estar vendido y devuelto a la vez'; end if;
  v_todos := v_vend || v_dev;

  select array_agg(x) into v_malos from unnest(v_todos) x where x < t.numero_desde or x > t.numero_hasta;
  if v_malos is not null then raise exception 'VALIDACION: los números % no pertenecen a este talonario', array_to_string(v_malos, ', '); end if;

  perform 1 from public.numeros where rifa_id = t.rifa_id and numero = any(v_todos) order by numero for update;
  select array_agg(numero order by numero) into v_malos
    from public.numeros where rifa_id = t.rifa_id and numero = any(v_todos) and estado <> 'asignado';
  if v_malos is not null then raise exception 'VALIDACION: los números % ya fueron rendidos', array_to_string(v_malos, ', '); end if;

  if p_monto <> cardinality(v_vend) * t.precio_numero then
    raise exception 'MONTO_NO_CUADRA: % números vendidos x % = % (ingresado: %)',
      cardinality(v_vend), t.precio_numero, cardinality(v_vend) * t.precio_numero, p_monto;
  end if;
  if cardinality(v_vend) > 0 and coalesce(p_metodo, '') not in ('efectivo','transferencia') then
    raise exception 'VALIDACION: indique si pagó en efectivo o por transferencia';
  end if;

  if cardinality(v_vend) > 0 then
    -- comprador = el vendedor (los talones de papel identifican al comprador final)
    insert into public.compradores as c (nombre, curso, origen, vendedor_id)
    values (t.vendedor_nombre, t.vendedor_curso, 'talonario', t.vendedor_id)
    on conflict (vendedor_id) where vendedor_id is not null
    do update set nombre = excluded.nombre, curso = excluded.curso
    returning id into v_comprador;

    for i in 1..5 loop
      v_codigo := interno.generar_codigo_reserva();
      begin
        insert into public.reservas (codigo, rifa_id, comprador_id, estado, cantidad, precio_unitario, monto_total, expira_at)
        values (v_codigo, t.rifa_id, v_comprador, 'reservado', cardinality(v_vend), t.precio_numero,
                cardinality(v_vend) * t.precio_numero, now() + interval '1 hour')
        returning id into v_reserva;
        exit;
      exception when unique_violation then if i = 5 then raise; end if;
      end;
    end loop;

    insert into public.detalle_reservas (reserva_id, numero_id, rifa_id, numero)
    select v_reserva, n.id, t.rifa_id, n.numero from public.numeros n where n.rifa_id = t.rifa_id and n.numero = any(v_vend);
    update public.numeros set estado = 'reservado' where rifa_id = t.rifa_id and numero = any(v_vend);
    insert into public.historial_reservas (reserva_id, estado_anterior, estado_nuevo, usuario_id, actor, detalle)
    values (v_reserva, null, 'reservado', v_uid, 'admin', 'Rendición del talonario N° ' || t.correlativo);

    insert into public.pagos (reserva_id, metodo, monto, estado, referencia_externa, validado_por, validado_at, observacion)
    values (v_reserva, p_metodo::public.metodo_pago, p_monto, 'aprobado', nullif(trim(coalesce(p_referencia, '')), ''), v_uid, now(),
            'Rendición talonario N° ' || t.correlativo || ' de ' || t.vendedor_nombre || ' (' || t.vendedor_curso || ')'
            || coalesce('. ' || nullif(trim(p_observacion), ''), ''));
    perform interno.cambiar_estado_reserva(v_reserva, 'pagado', 'Rendición del talonario N° ' || t.correlativo, false, 'vendido');
    update public.rifas set venta_iniciada = true where id = t.rifa_id and not venta_iniciada;
  end if;

  if cardinality(v_dev) > 0 then
    update public.numeros set estado = 'disponible' where rifa_id = t.rifa_id and numero = any(v_dev) and estado = 'asignado';
  end if;

  insert into public.rendiciones (talonario_id, rifa_id, reserva_id, numeros_vendidos, numeros_devueltos, monto, metodo,
                                  referencia, observacion, compradores_talon, registrado_por)
  values (t.id, t.rifa_id, v_reserva, v_vend, v_dev, p_monto, case when cardinality(v_vend) > 0 then p_metodo end,
          nullif(trim(coalesce(p_referencia, '')), ''), nullif(trim(coalesce(p_observacion, '')), ''),
          coalesce(p_compradores, '{}'::jsonb), v_uid)
  returning id into v_rend;

  v_estado := interno.recalcular_talonario(t.id);
  perform interno.auditar_accion('talonarios', t.id::text, 'RENDICION',
          jsonb_build_object('rendicion_id', v_rend, 'vendidos', v_vend, 'devueltos', v_dev, 'monto', p_monto));
  return jsonb_build_object('rendicion_id', v_rend, 'reserva_codigo', v_codigo, 'monto', p_monto, 'estado_talonario', v_estado);
end; $$;

-- Anular una rendición registrada por error: el pago queda revertido (ajuste trazable)
-- y los números vuelven al talonario.
create or replace function public.anular_rendicion(p_rendicion_id uuid, p_motivo text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := interno.exigir_permiso('pagos.validar');
  r public.rendiciones%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  if length(v_motivo) < 10 then raise exception 'VALIDACION: justifique la anulación (mínimo 10 caracteres)'; end if;
  select * into r from public.rendiciones where id = p_rendicion_id for update;
  if not found then raise exception 'RENDICION_NO_ENCONTRADA'; end if;
  if r.anulada_at is not null then raise exception 'VALIDACION: la rendición ya fue anulada'; end if;
  if exists (select 1 from public.sorteos where rifa_id = r.rifa_id) then
    raise exception 'RIFA_PROTEGIDA: el padrón del sorteo ya fue congelado';
  end if;
  if r.reserva_id is not null then
    perform public.revertir_pago(r.reserva_id, 'Anulación de rendición: ' || v_motivo, true);
  end if;
  update public.numeros set estado = 'asignado'
   where rifa_id = r.rifa_id and numero = any(r.numeros_vendidos || r.numeros_devueltos) and estado = 'disponible';
  update public.rendiciones set anulada_at = now(), anulada_por = v_uid, motivo_anulacion = v_motivo where id = r.id;
  return interno.recalcular_talonario(r.talonario_id);
end; $$;

-- ---------------------------------------------------------------------
-- Reporte de talonarios: por curso (agregado) y por vendedor
-- ---------------------------------------------------------------------
create or replace function public.reporte_talonarios(p_rifa_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_precio integer;
  v_por_vendedor jsonb;
  v_base jsonb;
begin
  perform interno.exigir_permiso('reportes.ver');
  select precio_numero into v_precio from public.rifas where id = p_rifa_id;
  if v_precio is null then raise exception 'RIFA_NO_ENCONTRADA'; end if;

  with base as (
    select t.id, t.correlativo, t.numero_desde, t.numero_hasta, t.estado,
           ve.id as vendedor_id, ve.nombre, ve.curso, ve.tipo,
           (t.numero_hasta - t.numero_desde + 1) as entregados,
           coalesce((select sum(cardinality(r.numeros_vendidos)) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as vendidos,
           coalesce((select sum(cardinality(r.numeros_devueltos)) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as devueltos,
           (select count(*) from public.numeros n where n.rifa_id = t.rifa_id and n.numero between t.numero_desde and t.numero_hasta and n.estado = 'asignado') as pendientes,
           coalesce((select sum(r.monto) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as monto_rendido,
           (select max(r.created_at) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null) as ultima_rendicion
      from public.talonarios t join public.vendedores ve on ve.id = t.vendedor_id
     where t.rifa_id = p_rifa_id
  )
  select jsonb_build_object(
    'precio', v_precio,
    'totales', (select jsonb_build_object(
        'talonarios', count(*), 'entregados', coalesce(sum(entregados),0), 'vendidos', coalesce(sum(vendidos),0),
        'devueltos', coalesce(sum(devueltos),0), 'pendientes', coalesce(sum(pendientes),0),
        'monto_rendido', coalesce(sum(monto_rendido),0), 'monto_pendiente', coalesce(sum(pendientes),0) * v_precio,
        'talonarios_cerrados', count(*) filter (where estado in ('rendido','devuelto'))) from base),
    'por_curso', coalesce((select jsonb_agg(x order by x.orden) from (
        select interno.orden_curso(curso, min(tipo)) as orden, curso, min(tipo) as tipo,
               count(*) as talonarios, sum(entregados) as entregados, sum(vendidos) as vendidos,
               sum(devueltos) as devueltos, sum(pendientes) as pendientes, sum(monto_rendido) as monto_rendido,
               sum(pendientes) * v_precio as monto_pendiente,
               count(*) filter (where estado in ('rendido','devuelto')) as talonarios_cerrados,
               round(100.0 * sum(vendidos) / nullif(sum(entregados), 0), 1) as avance_pct
          from base group by curso) x), '[]'::jsonb),
    'por_vendedor', case when public.tiene_permiso('compradores.ver') then coalesce((select jsonb_agg(jsonb_build_object(
        'talonario_id', id, 'vendedor_id', vendedor_id, 'correlativo', correlativo, 'nombre', nombre, 'curso', curso, 'tipo', tipo,
        'desde', numero_desde, 'hasta', numero_hasta, 'estado', estado, 'vendidos', vendidos, 'devueltos', devueltos,
        'pendientes', pendientes, 'monto_rendido', monto_rendido, 'ultima_rendicion', ultima_rendicion)
        order by interno.orden_curso(curso, tipo), lower(nombre)) from base), '[]'::jsonb) else null end
  ) into v_base;
  return v_base;
end; $$;

-- ---------------------------------------------------------------------
-- RLS y privilegios
-- ---------------------------------------------------------------------
alter table public.vendedores enable row level security;
alter table public.talonarios enable row level security;
alter table public.rendiciones enable row level security;

grant select on public.vendedores, public.talonarios, public.rendiciones to authenticated;
grant insert, update (nombre, curso, tipo, activo) on public.vendedores to authenticated;

-- nombres de vendedores (incluye menores): sólo con acceso a datos personales o validación de pagos
create policy vendedores_lectura on public.vendedores for select to authenticated
  using (public.tiene_permiso('compradores.ver') or public.tiene_permiso('pagos.validar') or public.tiene_permiso('rifas.gestionar'));
create policy vendedores_insertar on public.vendedores for insert to authenticated
  with check (public.tiene_permiso('rifas.gestionar'));
create policy vendedores_actualizar on public.vendedores for update to authenticated
  using (public.tiene_permiso('rifas.gestionar')) with check (public.tiene_permiso('rifas.gestionar'));
create policy talonarios_lectura on public.talonarios for select to authenticated
  using (public.tiene_permiso('reportes.ver') or public.tiene_permiso('pagos.validar') or public.tiene_permiso('rifas.gestionar'));
create policy rendiciones_lectura on public.rendiciones for select to authenticated
  using (public.tiene_permiso('pagos.ver') or public.tiene_permiso('pagos.validar'));

-- PostgreSQL otorga EXECUTE a PUBLIC por defecto en toda función nueva: se quita
-- (globalmente para el futuro y explícitamente para estas funciones).
alter default privileges revoke execute on functions from public;
revoke execute on function
  public.importar_vendedores(jsonb),
  public.asignar_talonarios(uuid, uuid[]),
  public.quitar_talonario(uuid),
  public.registrar_rendicion(uuid, integer[], integer[], integer, text, text, text, jsonb),
  public.anular_rendicion(uuid, text),
  public.reporte_talonarios(uuid)
from public, anon;

grant execute on function
  public.importar_vendedores(jsonb),
  public.asignar_talonarios(uuid, uuid[]),
  public.quitar_talonario(uuid),
  public.registrar_rendicion(uuid, integer[], integer[], integer, text, text, text, jsonb),
  public.anular_rendicion(uuid, text),
  public.reporte_talonarios(uuid)
to authenticated;
