-- Tesorería CCPP — 0031 Pasar a aportes a alguien que se registró como socio por error.
-- Sus pagos se convierten en aportes del libro de caja (misma fecha, monto y N° de recibo) y se quita de socios.

-- El borrado de registros de tesorería sigue prohibido, salvo dentro de esta conversión controlada
create or replace function interno.tg_tesoreria_sin_borrado() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('app.convirtiendo_socio', true) = 'si' then return old; end if;
  raise exception 'VALIDACION: los registros de tesorería no se eliminan; anúlelos';
end; $$;

create or replace function public.convertir_socio_en_aportante(p_socio_id uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.socios%rowtype; p record; v_act uuid; v_n integer := 0; v_total integer := 0; v_detalle jsonb := '[]'::jsonb;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if char_length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'VALIDACION: indique el motivo'; end if;
  select * into s from public.socios where id = p_socio_id for update;
  if not found then raise exception 'VALIDACION: socio no encontrado'; end if;
  v_act := interno.actividad_por_nombre('Aportes');
  perform set_config('app.convirtiendo_socio', 'si', true);

  for p in select * from public.pagos_cuota where socio_id = p_socio_id order by fecha loop
    if p.movimiento_id is not null then
      -- el ingreso de la caja pasa a ser un aporte, con el mismo N° de recibo
      update public.movimientos set origen = 'aporte', actividad_id = v_act, persona = s.nombre, referencia_id = null,
             descripcion = 'Aporte (antes registrado como cuota de socio)'
       where id = p.movimiento_id;
    end if;
    v_detalle := v_detalle || jsonb_build_object('fecha', p.fecha, 'monto', p.monto, 'folio', p.folio_recibo, 'estado', p.estado, 'movimiento_id', p.movimiento_id);
    delete from public.pagos_cuota where id = p.id;   -- sus imputaciones se borran en cascada
    if p.movimiento_id is not null and p.folio_recibo is not null then
      update public.movimientos set folio_recibo = p.folio_recibo where id = p.movimiento_id and folio_recibo is null;
    end if;
    if p.estado = 'aprobado' then v_n := v_n + 1; v_total := v_total + p.monto; end if;
  end loop;

  delete from public.condonaciones where socio_id = p_socio_id;
  update public.solicitudes_acceso set socio_id = null where socio_id = p_socio_id;
  delete from public.socios where id = p_socio_id;   -- acceso y sesiones del portal se borran en cascada
  perform set_config('app.convirtiendo_socio', '', true);

  perform interno.auditar_accion('socios', p_socio_id::text, 'CONVERTIR_EN_APORTANTE',
    jsonb_build_object('numero', s.numero, 'nombre', s.nombre, 'rut', s.rut, 'motivo', trim(p_motivo), 'pagos', v_detalle));
  return jsonb_build_object('nombre', s.nombre, 'aportes', v_n, 'total', v_total);
end; $$;

revoke execute on function public.convertir_socio_en_aportante(uuid, text) from public, anon;
grant execute on function public.convertir_socio_en_aportante(uuid, text) to authenticated;
