-- =====================================================================
-- RIFA ONLINE CCPP — 0018 Corregir pagos ya registrados
-- =====================================================================
-- * Pago de cuota: se pueden corregir fecha, medio, N° de recibo y observación,
--   y subir o reemplazar el comprobante (se respalda en Drive). El monto y los
--   años NO se editan (cambian deuda y caja): para eso se anula y se registra
--   de nuevo. El ingreso asociado en el libro de caja se actualiza igual.
-- * Venta de poleras: se puede adjuntar o reemplazar el comprobante y corregir
--   la forma de pago y la observación.
-- Todo queda en la bitácora (triggers de auditoría existentes).
-- =====================================================================

create or replace function public.editar_pago_cuota(p_pago_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.pagos_cuota%rowtype; s public.socios%rowtype;
  v_fecha date; v_medio text; v_folio integer; v_obs text; v_path text; v_det text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into x from public.pagos_cuota where id = p_pago_id for update;
  if not found then raise exception 'PAGO_NO_ENCONTRADO'; end if;
  if x.estado <> 'aprobado' then raise exception 'VALIDACION: sólo se corrigen pagos vigentes'; end if;
  select * into s from public.socios where id = x.socio_id;

  v_fecha := coalesce(nullif(p->>'fecha', '')::date, x.fecha);
  if v_fecha > (now() at time zone 'America/Santiago')::date + 1 or v_fecha < date '2015-01-01' then raise exception 'VALIDACION: la fecha no es válida'; end if;
  v_medio := coalesce(nullif(p->>'medio', ''), x.medio);
  if v_medio not in ('efectivo','transferencia','tarjeta','otro','sin_informacion') then raise exception 'VALIDACION: forma de pago inválida'; end if;
  v_folio := case when p ? 'folio_recibo' then nullif(p->>'folio_recibo', '')::int else x.folio_recibo end;
  v_obs := case when p ? 'observacion' then nullif(left(trim(coalesce(p->>'observacion', '')), 300), '') else x.observacion end;
  v_path := case when nullif(p->>'comprobante_path', '') is not null and p->>'comprobante_path' is distinct from x.comprobante_path
                 then interno.validar_archivo_tesoreria(p->>'comprobante_path', 'cuotas') end;

  update public.pagos_cuota set fecha = v_fecha, medio = v_medio, folio_recibo = v_folio, observacion = v_obs,
         fecha_estimada = case when p ? 'fecha' then false else fecha_estimada end,
         comprobante_path = coalesce(v_path, comprobante_path), updated_at = now()
   where id = x.id;

  select string_agg(coalesce(i.anio::text, 'regularización'), ', ' order by i.anio nulls first) into v_det
    from public.imputaciones_cuota i where i.pago_id = x.id;
  update public.movimientos set fecha = v_fecha, medio = v_medio, comprobante_path = coalesce(v_path, comprobante_path),
         descripcion = 'Cuota ' || coalesce(v_det, '') || coalesce(' · recibo N° ' || v_folio, '') || case when x.origen = 'importacion' then ' (historial)' else '' end,
         updated_at = now()
   where id = x.movimiento_id;

  if v_path is not null then
    perform interno.respaldar_archivo_tesoreria(x.id, v_path, interno.carpeta_socio(s.numero, s.nombre),
      to_char(v_fecha, 'YYYY-MM-DD') || ' - Cuota ' || coalesce(v_det, '') || ' - $' || x.monto || coalesce(' - Recibo ' || v_folio, ''));
  end if;
end; $$;

create or replace function public.editar_venta_polera(p_venta_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype; v_path text; v_medio text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into v from public.ventas_poleras where id = p_venta_id for update;
  if not found or v.estado = 'anulada' then raise exception 'VALIDACION: venta no encontrada o anulada'; end if;
  v_path := case when nullif(p->>'comprobante_path', '') is not null and p->>'comprobante_path' is distinct from v.comprobante_path
                 then interno.validar_archivo_tesoreria(p->>'comprobante_path', 'poleras') end;
  v_medio := case when v.estado = 'pagada' then coalesce(nullif(p->>'medio', ''), v.medio) else v.medio end;
  if v_medio is not null and v_medio not in ('efectivo','transferencia','tarjeta','otro') then raise exception 'VALIDACION: forma de pago inválida'; end if;
  update public.ventas_poleras set comprobante_path = coalesce(v_path, comprobante_path), medio = v_medio,
         observacion = case when p ? 'observacion' then nullif(left(trim(coalesce(p->>'observacion', '')), 300), '') else observacion end,
         updated_at = now()
   where id = v.id;
  if v.movimiento_id is not null then
    update public.movimientos set medio = coalesce(v_medio, medio), comprobante_path = coalesce(v_path, comprobante_path), updated_at = now()
     where id = v.movimiento_id;
  end if;
  if v_path is not null then
    perform interno.respaldar_archivo_tesoreria(v.id, v_path,
      'CENTRO_DE_PADRES/TESORERIA/VENTAS POLERAS/' || extract(year from v.fecha) || '/' || interno.mes_es(extract(month from v.fecha)::int),
      to_char(v.fecha, 'YYYY-MM-DD') || ' - Venta ' || v.numero || ' - ' || v.comprador_nombre || ' - $' || v.total);
  end if;
end; $$;

alter default privileges revoke execute on functions from public;
revoke execute on function public.editar_pago_cuota(uuid, jsonb), public.editar_venta_polera(uuid, jsonb) from public, anon;
grant execute on function public.editar_pago_cuota(uuid, jsonb), public.editar_venta_polera(uuid, jsonb) to authenticated;
