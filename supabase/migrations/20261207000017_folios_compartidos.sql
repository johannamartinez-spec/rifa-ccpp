-- =====================================================================
-- RIFA ONLINE CCPP — 0017 Folio de recibo compartido entre cuotas y aportes
-- =====================================================================
-- El talonario físico de Tesorería usa UNA numeración para cuotas de socios
-- y aportes (ej.: 80 = cuota de un socio, 81 = aporte). Ahora:
--   * Los ingresos del libro de caja (aportes y otros ingresos) pueden llevar
--     N° de recibo.
--   * El "siguiente folio" considera cuotas y movimientos.
--   * Un folio no puede repetirse entre ambos (salvo datos históricos importados).
--   * La importación de la planilla de socios conserva el folio de los aportes.
-- =====================================================================

alter table public.movimientos add column if not exists folio_recibo integer check (folio_recibo > 0);
create index if not exists movimientos_folio_idx on public.movimientos (folio_recibo) where folio_recibo is not null;

create or replace function public.siguiente_folio_recibo() returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(
    coalesce((select max(folio_recibo) from public.pagos_cuota where estado <> 'anulado'), 0),
    coalesce((select max(folio_recibo) from public.movimientos where anulado_at is null), 0)) + 1;
$$;

-- ¿Ya está usado ese folio en una cuota o en un movimiento vigente?
create or replace function interno.folio_ocupado(p_folio integer, p_pago uuid, p_mov uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pagos_cuota where folio_recibo = p_folio and estado <> 'anulado' and id is distinct from p_pago)
      or exists (select 1 from public.movimientos where folio_recibo = p_folio and anulado_at is null and id is distinct from p_mov);
$$;

-- Valida folios nuevos (lo importado del historial se respeta tal cual, aunque tenga repetidos)
create or replace function interno.tg_folio_unico() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.folio_recibo is null or new.clave_importacion is not null then return new; end if;
  if tg_op = 'UPDATE' and new.folio_recibo is not distinct from old.folio_recibo then return new; end if;
  -- (campos distintos por tabla: se leen sólo en su rama)
  if tg_table_name = 'pagos_cuota' then
    if new.estado = 'anulado' then return new; end if;
  elsif new.anulado_at is not null then
    return new;
  end if;
  if interno.folio_ocupado(new.folio_recibo,
       case when tg_table_name = 'pagos_cuota' then new.id end,
       case when tg_table_name = 'movimientos' then new.id end) then
    raise exception 'VALIDACION: el folio de recibo % ya está usado', new.folio_recibo;
  end if;
  return new;
end; $$;
create trigger tg_folio_unico before insert or update of folio_recibo on public.pagos_cuota
  for each row execute function interno.tg_folio_unico();
create trigger tg_folio_unico before insert or update of folio_recibo on public.movimientos
  for each row execute function interno.tg_folio_unico();

-- registrar_movimiento / editar_movimiento / importación: agregan el folio
do $$
declare v_def text; v_nuevo text;
begin
  v_def := pg_get_functiondef('public.registrar_movimiento(jsonb)'::regprocedure);
  v_nuevo := replace(v_def,
    'insert into public.movimientos (id, fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, comprobante_path, origen, registrado_por)
  values (m.id, m.fecha, m.tipo, m.monto, m.actividad_id, m.descripcion, m.medio, m.persona, m.documento, m.comprobante_path, m.origen, m.registrado_por);',
    'insert into public.movimientos (id, fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, comprobante_path, origen, registrado_por, folio_recibo)
  values (m.id, m.fecha, m.tipo, m.monto, m.actividad_id, m.descripcion, m.medio, m.persona,
          case when nullif(p->>''folio_recibo'', '''') is not null and m.documento is null then ''recibo'' else m.documento end,
          m.comprobante_path, m.origen, m.registrado_por,
          case when m.tipo = ''ingreso'' then nullif(p->>''folio_recibo'', '''')::int end);');
  if v_nuevo = v_def then raise exception 'No se pudo agregar el folio a registrar_movimiento'; end if;
  execute v_nuevo;

  v_def := pg_get_functiondef('public.editar_movimiento(uuid, jsonb)'::regprocedure);
  v_nuevo := replace(v_def, 'comprobante_path = m.comprobante_path, updated_at = now()',
    'comprobante_path = m.comprobante_path,
         folio_recibo = case when p ? ''folio_recibo'' and m.tipo = ''ingreso'' then nullif(p->>''folio_recibo'', '''')::int
                             when m.tipo = ''egreso'' then null else folio_recibo end,
         updated_at = now()');
  if v_nuevo = v_def then raise exception 'No se pudo agregar el folio a editar_movimiento'; end if;
  execute v_nuevo;

  v_def := pg_get_functiondef('public.importar_historial_socios(jsonb)'::regprocedure);
  v_nuevo := replace(v_def,
    'insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, origen, clave_importacion, registrado_por)
      values (v_fecha, ''ingreso'', (e->>''monto'')::int, v_act_aporte,',
    'insert into public.movimientos (folio_recibo, documento, fecha, tipo, monto, actividad_id, descripcion, medio, persona, origen, clave_importacion, registrado_por)
      values (nullif(e->>''folio'', '''')::int, case when nullif(e->>''folio'', '''') is not null then ''recibo'' end,
              v_fecha, ''ingreso'', (e->>''monto'')::int, v_act_aporte,');
  if v_nuevo = v_def then raise exception 'No se pudo agregar el folio a importar_historial_socios'; end if;
  execute v_nuevo;
end $$;

-- Si la planilla de socios ya se importó antes de esta versión, el folio de esos aportes
-- se puede completar editando el aporte en el libro de caja.

alter default privileges revoke execute on functions from public;
revoke execute on function interno.folio_ocupado(integer, uuid, uuid), interno.tg_folio_unico(), public.siguiente_folio_recibo() from public, anon;
grant execute on function public.siguiente_folio_recibo() to authenticated;
