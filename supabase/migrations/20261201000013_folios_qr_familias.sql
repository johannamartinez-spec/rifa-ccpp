-- =====================================================================
-- RIFA ONLINE CCPP — 0013 Folios con QR y reporte de ventas por la familia
-- =====================================================================
-- 1. Cada lista (talonario) tiene dos enlaces secretos:
--      token_compra  → impreso como QR en la hoja: el comprador elige uno de
--                      los números del folio, deja sus datos y paga por
--                      transferencia (mismo flujo de comprobante que la venta online).
--      token_familia → se envía por WhatsApp a la familia: anota a quién vendió
--                      cada número (ventas en efectivo). Tesorería sólo confirma
--                      el dinero recibido (registrar_rendicion, sin cambios).
-- 2. Una reserva creada desde un folio que vence, se cancela o se rechaza
--    devuelve sus números al folio ('asignado'), no a 'disponible'.
-- 3. Las ventas pagadas por QR se suman al vendedor y a su curso.
-- =====================================================================

alter table public.talonarios
  add column if not exists token_compra  text not null default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists token_familia text not null default replace(gen_random_uuid()::text, '-', '');
create unique index if not exists talonarios_token_compra_uq on public.talonarios (token_compra);
create unique index if not exists talonarios_token_familia_uq on public.talonarios (token_familia);

alter table public.reservas
  add column if not exists talonario_id uuid references public.talonarios(id) on delete restrict;
create index if not exists reservas_talonario_idx on public.reservas (talonario_id) where talonario_id is not null;

-- Ventas anotadas por la familia (aún no rendidas a Tesorería)
create table public.ventas_familia (
  id                  uuid primary key default gen_random_uuid(),
  talonario_id        uuid not null references public.talonarios(id) on delete cascade,
  numero              integer not null,
  comprador_nombre    text not null check (length(comprador_nombre) between 2 and 120),
  comprador_telefono  text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (talonario_id, numero)
);
alter table public.ventas_familia enable row level security;
grant select on public.ventas_familia to authenticated;
create policy ventas_familia_lectura on public.ventas_familia for select to authenticated
  using (public.tiene_permiso('pagos.validar') or public.tiene_permiso('compradores.ver'));

-- ---------------------------------------------------------------------
-- Estado al liberar un número: vuelve a su folio si pertenece a uno
-- ---------------------------------------------------------------------
create or replace function interno.estado_libre(p_rifa_id uuid, p_numero integer)
returns public.estado_numero language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.talonarios t
                            where t.rifa_id = p_rifa_id and p_numero between t.numero_desde and t.numero_hasta)
              then 'asignado'::public.estado_numero else 'disponible'::public.estado_numero end;
$$;

create or replace function interno.cambiar_estado_reserva(
  p_reserva_id uuid,
  p_nuevo public.estado_reserva,
  p_detalle text,
  p_liberar boolean,                         -- true: los números vuelven a disponible (o a su folio)
  p_estado_numeros public.estado_numero,     -- estado de números si no se liberan
  p_expira_at timestamptz default null,
  p_motivo text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ant public.estado_reserva;
  v_tal uuid;
begin
  select estado, talonario_id into v_ant, v_tal from public.reservas where id = p_reserva_id for update;
  update public.reservas
     set estado = p_nuevo,
         expira_at = case when p_nuevo in ('reservado','pendiente_pago') then p_expira_at else null end,
         motivo = coalesce(p_motivo, motivo)
   where id = p_reserva_id;

  if p_liberar then
    update public.numeros n set estado = interno.estado_libre(n.rifa_id, n.numero)
      from public.detalle_reservas d
     where d.reserva_id = p_reserva_id and d.activo and d.numero_id = n.id;
    update public.detalle_reservas set activo = false where reserva_id = p_reserva_id and activo;
  elsif p_estado_numeros is not null then
    update public.numeros n set estado = p_estado_numeros
      from public.detalle_reservas d
     where d.reserva_id = p_reserva_id and d.activo and d.numero_id = n.id;
  end if;

  insert into public.historial_reservas (reserva_id, estado_anterior, estado_nuevo, usuario_id, actor, detalle)
  values (p_reserva_id, v_ant, p_nuevo, auth.uid(), interno.actor_actual(), p_detalle);

  if v_tal is not null then
    perform interno.recalcular_talonario(v_tal);
  end if;
end; $$;

-- ---------------------------------------------------------------------
-- Estado del folio: considera ventas por QR y reservas en curso
-- ---------------------------------------------------------------------
create or replace function interno.recalcular_talonario(p_talonario_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t public.talonarios%rowtype;
  v_pend integer; v_vend integer; v_rend integer; v_online integer; v_estado text;
begin
  select * into t from public.talonarios where id = p_talonario_id for update;
  if not found then return null; end if;
  select count(*) into v_pend from public.numeros
   where rifa_id = t.rifa_id and numero between t.numero_desde and t.numero_hasta
     and estado in ('asignado','reservado','pendiente_pago');
  select coalesce(sum(cardinality(numeros_vendidos)), 0), count(*) into v_vend, v_rend
    from public.rendiciones where talonario_id = t.id and anulada_at is null;
  select count(*) into v_online
    from public.reservas re join public.detalle_reservas d on d.reserva_id = re.id and d.activo
   where re.talonario_id = t.id and re.estado = 'pagado';
  v_estado := case when v_pend = 0 and v_vend + v_online > 0 then 'rendido'
                   when v_pend = 0 then 'devuelto'
                   when v_rend + v_online > 0 then 'rendido_parcial'
                   else 'entregado' end;
  update public.talonarios set estado = v_estado,
         cerrado_at = case when v_pend = 0 then coalesce(cerrado_at, now()) else null end
   where id = t.id;
  return v_estado;
end; $$;

create or replace function public.quitar_talonario(p_talonario_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.talonarios%rowtype;
begin
  perform interno.exigir_permiso('rifas.gestionar');
  select * into t from public.talonarios where id = p_talonario_id for update;
  if not found then raise exception 'TALONARIO_NO_ENCONTRADO'; end if;
  if exists (select 1 from public.rendiciones where talonario_id = t.id)
     or exists (select 1 from public.reservas where talonario_id = t.id) then
    raise exception 'VALIDACION: el folio ya tiene ventas o rendiciones; registre la devolución en su lugar';
  end if;
  update public.numeros set estado = 'disponible'
   where rifa_id = t.rifa_id and numero between t.numero_desde and t.numero_hasta and estado = 'asignado';
  delete from public.talonarios where id = t.id;
end; $$;

-- ---------------------------------------------------------------------
-- Datos de un folio para el comprador (enlace del QR)
-- Sólo nombre de pila + inicial del apellido del vendedor (puede ser menor de edad).
-- ---------------------------------------------------------------------
create or replace function interno.nombre_corto(p_nombre text)
returns text language sql immutable set search_path = '' as $$
  select case when array_length(regexp_split_to_array(trim(p_nombre), '\s+'), 1) > 1
              then split_part(trim(p_nombre), ' ', 1) || ' ' || left((regexp_split_to_array(trim(p_nombre), '\s+'))[2], 1) || '.'
              else trim(p_nombre) end;
$$;

create or replace function public.folio_compra(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('folio:ip:' || interno.ip_hash(), 120, 600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas consultas, intente en unos minutos';
  end if;
  select ta.*, ve.nombre as vendedor, ve.curso, ri.estado as rifa_estado
    into t
    from public.talonarios ta join public.vendedores ve on ve.id = ta.vendedor_id join public.rifas ri on ri.id = ta.rifa_id
   where ta.token_compra = trim(coalesce(p_token, ''));
  if not found then raise exception 'FOLIO_NO_ENCONTRADO: el enlace no es válido'; end if;

  -- liberación perezosa de reservas vencidas de este folio
  perform interno.expirar_reservas(array(select id from public.reservas
     where talonario_id = t.id and estado in ('reservado','pendiente_pago') and expira_at <= now()));

  return jsonb_build_object(
    'rifa_id', t.rifa_id, 'correlativo', t.correlativo, 'vendedor', interno.nombre_corto(t.vendedor), 'curso', t.curso,
    'numeros', (select jsonb_agg(jsonb_build_object('numero', n.numero,
        'disponible', n.estado = 'asignado' and not exists (select 1 from public.ventas_familia v where v.talonario_id = t.id and v.numero = n.numero))
        order by n.numero)
      from public.numeros n where n.rifa_id = t.rifa_id and n.numero between t.numero_desde and t.numero_hasta));
end; $$;

-- ---------------------------------------------------------------------
-- Reserva desde el QR del folio: reutiliza reservar_numeros (validaciones,
-- límites, comprador, código) y la vincula al folio.
-- ---------------------------------------------------------------------
create or replace function public.reservar_desde_folio(
  p_token text, p_numeros integer[], p_nombre text, p_telefono text, p_email text default null, p_rut text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_numeros integer[];
  v_malos integer[];
  v_res jsonb;
  v_curso text;
begin
  perform set_config('app.actor', 'publico', true);
  select ta.*, ve.curso, ve.tipo into t
    from public.talonarios ta join public.vendedores ve on ve.id = ta.vendedor_id
   where ta.token_compra = trim(coalesce(p_token, ''));
  if not found then raise exception 'FOLIO_NO_ENCONTRADO: el enlace no es válido'; end if;
  if p_numeros is null or cardinality(p_numeros) = 0 then
    raise exception 'VALIDACION: debe seleccionar al menos un número';
  end if;
  select array_agg(distinct x order by x) into v_numeros from unnest(p_numeros) x;

  select array_agg(x) into v_malos from unnest(v_numeros) x where x < t.numero_desde or x > t.numero_hasta;
  if v_malos is not null then raise exception 'NUMEROS_NO_DISPONIBLES: %', array_to_string(v_malos, ', '); end if;

  perform interno.expirar_reservas(array(select id from public.reservas
     where talonario_id = t.id and estado in ('reservado','pendiente_pago') and expira_at <= now()));

  perform 1 from public.numeros where rifa_id = t.rifa_id and numero = any(v_numeros) order by numero for update;
  select array_agg(n.numero order by n.numero) into v_malos
    from public.numeros n
   where n.rifa_id = t.rifa_id and n.numero = any(v_numeros)
     and (n.estado <> 'asignado' or exists (select 1 from public.ventas_familia v where v.talonario_id = t.id and v.numero = n.numero));
  if v_malos is not null then raise exception 'NUMEROS_NO_DISPONIBLES: %', array_to_string(v_malos, ', '); end if;

  -- reservar_numeros exige 'disponible': se habilitan dentro de esta misma transacción
  -- (si algo falla, todo se revierte y los números siguen en el folio).
  update public.numeros set estado = 'disponible' where rifa_id = t.rifa_id and numero = any(v_numeros);
  v_curso := left(regexp_replace(coalesce(nullif(t.curso, ''), 'Folio ' || t.correlativo), '[^[:alnum:] °º.-]', '', 'g'), 40);
  if v_curso = '' then v_curso := 'Folio ' || t.correlativo; end if;
  v_res := public.reservar_numeros(t.rifa_id, v_numeros, p_nombre, v_curso, p_telefono, p_email, p_rut);

  update public.reservas set talonario_id = t.id where codigo = v_res->>'codigo';
  insert into public.historial_reservas (reserva_id, estado_anterior, estado_nuevo, actor, detalle)
  select id, 'reservado', 'reservado', 'publico', 'Compra desde el QR del folio N° ' || t.correlativo
    from public.reservas where codigo = v_res->>'codigo';
  return v_res || jsonb_build_object('folio', t.correlativo);
end; $$;

-- ---------------------------------------------------------------------
-- Enlace de la familia: ver el folio y anotar ventas en efectivo
-- ---------------------------------------------------------------------
create or replace function public.folio_familia(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('familia:ip:' || interno.ip_hash(), 120, 600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas consultas, intente en unos minutos';
  end if;
  select ta.*, ve.nombre as vendedor, ve.curso, ri.nombre as rifa, ri.precio_numero, ri.fecha_sorteo, ri.estado as rifa_estado, ri.id as rid
    into t
    from public.talonarios ta join public.vendedores ve on ve.id = ta.vendedor_id join public.rifas ri on ri.id = ta.rifa_id
   where ta.token_familia = trim(coalesce(p_token, ''));
  if not found then raise exception 'FOLIO_NO_ENCONTRADO: el enlace no es válido'; end if;

  perform interno.expirar_reservas(array(select id from public.reservas
     where talonario_id = t.id and estado in ('reservado','pendiente_pago') and expira_at <= now()));

  return jsonb_build_object(
    'rifa_id', t.rid, 'rifa', t.rifa, 'precio', t.precio_numero, 'fecha_sorteo', t.fecha_sorteo, 'rifa_estado', t.rifa_estado,
    'correlativo', t.correlativo, 'vendedor', t.vendedor, 'curso', t.curso, 'token_compra', t.token_compra,
    'numeros', (select jsonb_agg(x order by (x->>'numero')::int) from (
      select jsonb_build_object(
        'numero', n.numero,
        'estado', case
            when n.estado = 'asignado' and v.id is not null then 'anotado'
            when n.estado = 'asignado' then 'pendiente'
            when n.estado in ('reservado','pendiente_pago') and re.talonario_id = t.id then 'en_proceso_qr'
            when n.estado = 'vendido' and re.talonario_id = t.id then 'pagado_qr'
            when n.estado = 'vendido' then 'rendido'
            when n.estado = 'disponible' then 'devuelto'
            else 'otro' end,
        'comprador', case when n.estado = 'asignado' then v.comprador_nombre
                          when re.talonario_id = t.id then interno.nombre_corto(c.nombre) end,
        'telefono', case when n.estado = 'asignado' then v.comprador_telefono end) as x
        from public.numeros n
        left join public.ventas_familia v on v.talonario_id = t.id and v.numero = n.numero
        left join public.detalle_reservas d on d.numero_id = n.id and d.activo
        left join public.reservas re on re.id = d.reserva_id
        left join public.compradores c on c.id = re.comprador_id
       where n.rifa_id = t.rifa_id and n.numero between t.numero_desde and t.numero_hasta) s));
end; $$;

-- p_ventas: [{"numero": 21, "nombre": "Ana Pérez", "telefono": "+569..."}]
-- Reemplaza lo anotado para los números que siguen en el folio.
create or replace function public.reportar_ventas_familia(p_token text, p_ventas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t record;
  e jsonb;
  v_num integer; v_nom text; v_tel text;
  v_n integer := 0;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('familia-reporte:ip:' || interno.ip_hash(), 60, 3600) then
    raise exception 'LIMITE_EXCEDIDO: demasiados cambios, intente más tarde';
  end if;
  select ta.* into t from public.talonarios ta where ta.token_familia = trim(coalesce(p_token, '')) for update;
  if not found then raise exception 'FOLIO_NO_ENCONTRADO: el enlace no es válido'; end if;
  if exists (select 1 from public.sorteos where rifa_id = t.rifa_id) then
    raise exception 'RIFA_PROTEGIDA: el sorteo ya se realizó';
  end if;
  if jsonb_typeof(coalesce(p_ventas, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_ventas, '[]'::jsonb)) > 100 then
    raise exception 'VALIDACION: formato inválido';
  end if;

  -- se borran las anotaciones de números que siguen en el folio y se reescriben
  delete from public.ventas_familia v using public.numeros n
   where v.talonario_id = t.id and n.rifa_id = t.rifa_id and n.numero = v.numero and n.estado = 'asignado';

  for e in select * from jsonb_array_elements(coalesce(p_ventas, '[]'::jsonb)) loop
    v_num := (e->>'numero')::int;
    v_nom := regexp_replace(trim(coalesce(e->>'nombre', '')), '\s+', ' ', 'g');
    v_tel := nullif(trim(coalesce(e->>'telefono', '')), '');
    if v_num is null or v_num < t.numero_desde or v_num > t.numero_hasta then
      raise exception 'VALIDACION: el número % no pertenece a este folio', coalesce(v_num::text, '?');
    end if;
    if length(v_nom) < 2 or length(v_nom) > 120 then
      raise exception 'VALIDACION: anote el nombre de quien compró el número %', v_num;
    end if;
    if v_tel is not null then
      v_tel := interno.normalizar_telefono(v_tel);
      if v_tel is null then raise exception 'VALIDACION: el teléfono del número % no es válido', v_num; end if;
    end if;
    if exists (select 1 from public.numeros where rifa_id = t.rifa_id and numero = v_num and estado = 'asignado') then
      insert into public.ventas_familia (talonario_id, numero, comprador_nombre, comprador_telefono)
      values (t.id, v_num, v_nom, v_tel)
      on conflict (talonario_id, numero) do update set comprador_nombre = excluded.comprador_nombre,
             comprador_telefono = excluded.comprador_telefono, updated_at = now();
      v_n := v_n + 1;
    end if;
  end loop;
  perform interno.auditar_accion('talonarios', t.id::text, 'REPORTE_FAMILIA', jsonb_build_object('anotados', v_n));
  return jsonb_build_object('anotados', v_n, 'monto', v_n * (select precio_numero from public.rifas where id = t.rifa_id));
end; $$;

-- Nuevo par de enlaces (si uno se filtró)
create or replace function public.regenerar_enlaces_folio(p_talonario_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('rifas.gestionar');
  update public.talonarios
     set token_compra = replace(gen_random_uuid()::text, '-', ''), token_familia = replace(gen_random_uuid()::text, '-', '')
   where id = p_talonario_id;
  if not found then raise exception 'TALONARIO_NO_ENCONTRADO'; end if;
  perform interno.auditar_accion('talonarios', p_talonario_id::text, 'REGENERAR_ENLACES', '{}'::jsonb);
end; $$;

-- ---------------------------------------------------------------------
-- Reporte: suma ventas pagadas por QR
-- ---------------------------------------------------------------------
create or replace function public.reporte_talonarios(p_rifa_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_precio integer;
  v_base jsonb;
begin
  perform interno.exigir_permiso('reportes.ver');
  select precio_numero into v_precio from public.rifas where id = p_rifa_id;
  if v_precio is null then raise exception 'RIFA_NO_ENCONTRADA'; end if;

  with base0 as (
    select t.id, t.correlativo, t.numero_desde, t.numero_hasta, t.estado,
           ve.id as vendedor_id, ve.nombre, ve.curso, ve.tipo,
           (t.numero_hasta - t.numero_desde + 1) as entregados,
           coalesce((select sum(cardinality(r.numeros_vendidos)) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as vendidos_rendidos,
           coalesce((select sum(cardinality(r.numeros_devueltos)) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as devueltos,
           (select count(*) from public.numeros n where n.rifa_id = t.rifa_id and n.numero between t.numero_desde and t.numero_hasta and n.estado = 'asignado') as pendientes,
           (select count(*) from public.numeros n where n.rifa_id = t.rifa_id and n.numero between t.numero_desde and t.numero_hasta and n.estado in ('reservado','pendiente_pago')) as en_proceso,
           (select count(*) from public.ventas_familia v join public.numeros n on n.rifa_id = t.rifa_id and n.numero = v.numero and n.estado = 'asignado' where v.talonario_id = t.id) as anotados_familia,
           coalesce((select sum(r.monto) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null), 0) as monto_rendiciones,
           (select count(*) from public.reservas re join public.detalle_reservas d on d.reserva_id = re.id and d.activo where re.talonario_id = t.id and re.estado = 'pagado') as vendidos_qr,
           coalesce((select sum(re.monto_total) from public.reservas re where re.talonario_id = t.id and re.estado = 'pagado'), 0) as monto_qr,
           greatest((select max(r.created_at) from public.rendiciones r where r.talonario_id = t.id and r.anulada_at is null),
                    (select max(re.updated_at) from public.reservas re where re.talonario_id = t.id and re.estado = 'pagado')) as ultima_rendicion
      from public.talonarios t join public.vendedores ve on ve.id = t.vendedor_id
     where t.rifa_id = p_rifa_id
  ), base as (
    select *, vendidos_rendidos + vendidos_qr as vendidos, monto_rendiciones + monto_qr as monto_rendido from base0
  )
  select jsonb_build_object(
    'precio', v_precio,
    'totales', (select jsonb_build_object(
        'talonarios', count(*), 'entregados', coalesce(sum(entregados),0), 'vendidos', coalesce(sum(vendidos),0),
        'vendidos_qr', coalesce(sum(vendidos_qr),0), 'en_proceso', coalesce(sum(en_proceso),0),
        'anotados_familia', coalesce(sum(anotados_familia),0),
        'devueltos', coalesce(sum(devueltos),0), 'pendientes', coalesce(sum(pendientes),0),
        'monto_rendido', coalesce(sum(monto_rendido),0), 'monto_qr', coalesce(sum(monto_qr),0),
        'monto_pendiente', coalesce(sum(pendientes),0) * v_precio,
        'talonarios_cerrados', count(*) filter (where estado in ('rendido','devuelto'))) from base),
    'por_curso', coalesce((select jsonb_agg(x order by x.orden) from (
        select interno.orden_curso(curso, min(tipo)) as orden, curso, min(tipo) as tipo,
               count(*) as talonarios, sum(entregados) as entregados, sum(vendidos) as vendidos, sum(vendidos_qr) as vendidos_qr,
               sum(devueltos) as devueltos, sum(pendientes) as pendientes, sum(monto_rendido) as monto_rendido,
               sum(pendientes) * v_precio as monto_pendiente,
               count(*) filter (where estado in ('rendido','devuelto')) as talonarios_cerrados,
               round(100.0 * sum(vendidos) / nullif(sum(entregados), 0), 1) as avance_pct
          from base group by curso) x), '[]'::jsonb),
    'por_vendedor', case when public.tiene_permiso('compradores.ver') then coalesce((select jsonb_agg(jsonb_build_object(
        'talonario_id', id, 'vendedor_id', vendedor_id, 'correlativo', correlativo, 'nombre', nombre, 'curso', curso, 'tipo', tipo,
        'desde', numero_desde, 'hasta', numero_hasta, 'estado', estado, 'vendidos', vendidos, 'vendidos_qr', vendidos_qr,
        'en_proceso', en_proceso, 'anotados_familia', anotados_familia, 'devueltos', devueltos,
        'pendientes', pendientes, 'monto_rendido', monto_rendido, 'ultima_rendicion', ultima_rendicion)
        order by interno.orden_curso(curso, tipo), lower(nombre)) from base), '[]'::jsonb) else null end
  ) into v_base;
  return v_base;
end; $$;

-- ---------------------------------------------------------------------
-- Auditoría de la tabla nueva y privilegios
-- ---------------------------------------------------------------------
create trigger tg_auditoria after insert or update or delete on public.ventas_familia
  for each row execute function interno.tg_auditar();

revoke execute on function
  interno.estado_libre(uuid, integer),
  interno.nombre_corto(text),
  public.folio_compra(text),
  public.reservar_desde_folio(text, integer[], text, text, text, text),
  public.folio_familia(text),
  public.reportar_ventas_familia(text, jsonb),
  public.regenerar_enlaces_folio(uuid),
  public.quitar_talonario(uuid),
  public.reporte_talonarios(uuid)
from public, anon;

grant execute on function
  public.folio_compra(text),
  public.reservar_desde_folio(text, integer[], text, text, text, text),
  public.folio_familia(text),
  public.reportar_ventas_familia(text, jsonb)
to anon, authenticated;
grant execute on function public.regenerar_enlaces_folio(uuid), public.quitar_talonario(uuid), public.reporte_talonarios(uuid)
to authenticated;
