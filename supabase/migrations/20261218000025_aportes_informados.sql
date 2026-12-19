-- Tesorería CCPP — 0025 Aportes informados desde la web (con comprobante) para que Tesorería los apruebe
create table public.aportes_informados (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null check (char_length(nombre) between 3 and 120),
  telefono         text not null check (telefono ~ '^\+569[0-9]{8}$'),
  monto            integer not null check (monto > 0 and monto <= 10000000),
  fecha            date not null,
  mensaje          text check (char_length(mensaje) <= 300),
  comprobante_path text not null,
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  movimiento_id    uuid references public.movimientos(id),
  motivo           text,
  revisado_por     uuid,
  revisado_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index aportes_informados_pendientes on public.aportes_informados (created_at) where estado = 'pendiente';
alter table public.aportes_informados enable row level security;
grant select on public.aportes_informados to authenticated;
create policy aportes_informados_lectura on public.aportes_informados for select to authenticated
  using (coalesce(public.tiene_permiso('tesoreria.ver'), false));
create trigger tg_auditoria after insert or update or delete on public.aportes_informados
  for each row execute function interno.tg_auditar();

-- La llama sólo la función de subida (service_role), después de guardar el archivo en tesoreria/caja/…
create or replace function public.informar_aporte(p_nombre text, p_telefono text, p_monto integer, p_fecha date, p_mensaje text, p_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_nombre text := left(trim(coalesce(p_nombre, '')), 120);
begin
  if char_length(v_nombre) < 3 then raise exception 'VALIDACION: escriba su nombre'; end if;
  if p_telefono !~ '^\+569[0-9]{8}$' then raise exception 'VALIDACION: el celular no es válido'; end if;
  if p_monto is null or p_monto <= 0 or p_monto > 10000000 then raise exception 'VALIDACION: el monto no es válido'; end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Santiago')::date + 1 or p_fecha < (now() at time zone 'America/Santiago')::date - 120 then
    raise exception 'VALIDACION: la fecha no es válida';
  end if;
  -- freno al abuso: pocos pendientes por celular y un tope general
  if (select count(*) from public.aportes_informados where telefono = p_telefono and estado = 'pendiente') >= 3 then
    raise exception 'VALIDACION: ya tiene aportes en revisión; espere a que Tesorería los confirme';
  end if;
  if (select count(*) from public.aportes_informados where estado = 'pendiente') >= 200 then
    raise exception 'VALIDACION: no podemos recibir más comprobantes por ahora; escríbanos por WhatsApp';
  end if;
  perform interno.validar_archivo_tesoreria(p_path, 'caja');
  insert into public.aportes_informados (nombre, telefono, monto, fecha, mensaje, comprobante_path)
  values (v_nombre, p_telefono, p_monto, p_fecha, nullif(left(trim(coalesce(p_mensaje, '')), 300), ''), p_path)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.aportes_por_revisar() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.tiene_permiso('tesoreria.ver') then coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at)
    from public.aportes_informados a where a.estado = 'pendiente'), '[]'::jsonb) end;
$$;

-- Aprobar: se registra como aporte en el libro de caja (con su folio de recibo) y el comprobante queda como respaldo
create or replace function public.aprobar_aporte_informado(p_id uuid, p_folio integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.aportes_informados%rowtype; v_mov uuid; v_folio integer;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into a from public.aportes_informados where id = p_id for update;
  if not found or a.estado <> 'pendiente' then raise exception 'VALIDACION: este aporte ya fue revisado'; end if;
  v_folio := coalesce(p_folio, public.siguiente_folio_recibo());
  v_mov := public.registrar_movimiento(jsonb_build_object(
    'tipo', 'ingreso', 'origen', 'aporte', 'monto', a.monto, 'fecha', a.fecha, 'medio', 'transferencia',
    'persona', a.nombre, 'descripcion', 'Aporte informado en la web' || coalesce(' — ' || a.mensaje, ''),
    'comprobante_path', a.comprobante_path, 'folio_recibo', v_folio));
  update public.aportes_informados set estado = 'aprobado', movimiento_id = v_mov, revisado_por = auth.uid(), revisado_at = now() where id = p_id;
  return jsonb_build_object('movimiento_id', v_mov, 'folio', v_folio, 'nombre', a.nombre, 'telefono', a.telefono, 'monto', a.monto, 'fecha', a.fecha);
end; $$;

create or replace function public.rechazar_aporte_informado(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  update public.aportes_informados set estado = 'rechazado', motivo = left(trim(coalesce(p_motivo, '')), 300), revisado_por = auth.uid(), revisado_at = now()
  where id = p_id and estado = 'pendiente';
  if not found then raise exception 'VALIDACION: este aporte ya fue revisado'; end if;
end; $$;

alter default privileges revoke execute on functions from public;
revoke execute on function public.informar_aporte(text, text, integer, date, text, text), public.aportes_por_revisar(),
  public.aprobar_aporte_informado(uuid, integer), public.rechazar_aporte_informado(uuid, text) from public, anon, authenticated;
grant execute on function public.informar_aporte(text, text, integer, date, text, text) to service_role;
grant execute on function public.aportes_por_revisar(), public.aprobar_aporte_informado(uuid, integer), public.rechazar_aporte_informado(uuid, text) to authenticated;
