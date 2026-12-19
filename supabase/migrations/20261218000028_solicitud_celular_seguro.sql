-- Tesorería CCPP — 0028 La clave se envía siempre al celular REGISTRADO del socio.
-- Si quien pide escribe otro celular, no se usa: sólo queda como advertencia para que Tesorería verifique.
create or replace function public.solicitar_acceso_rut(p_rut text, p_telefono text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rut text := interno.normalizar_rut(p_rut);
  v_tel text := interno.normalizar_telefono(nullif(trim(coalesce(p_telefono, '')), ''));
  s public.socios%rowtype;
  v_aviso text;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('solicitud-socio:ip:' || interno.ip_hash(), 5, 3600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas solicitudes, intente más tarde';
  end if;
  if v_rut is null then raise exception 'VALIDACION: el RUT no es válido'; end if;
  if nullif(trim(coalesce(p_telefono, '')), '') is not null and v_tel is null then raise exception 'VALIDACION: el celular no es válido'; end if;
  if exists (select 1 from public.solicitudes_acceso where rut = v_rut and estado = 'pendiente') then return; end if;
  select * into s from public.socios where rut = v_rut;
  v_aviso := case
    when s.id is null then 'El RUT no está registrado como socio'
    when s.estado = 'retirado' then 'Socio retirado'
    when v_tel is not null and s.telefono is not null and v_tel <> s.telefono
      then '⚠️ Pidió enviar a otro celular: ' || v_tel || '. Verifique con el socio antes de cambiarlo.'
    when v_tel is not null and s.telefono is null then '⚠️ El socio no tenía celular registrado; indicó ' || v_tel || '. Verifique antes de enviar la clave.'
    else null end;
  insert into public.solicitudes_acceso (nombre, rut, telefono, mensaje)
  values (coalesce(s.nombre, 'RUT ' || v_rut), v_rut,
          -- socio con celular registrado: se usa ése, nunca el escrito por quien pide
          case when s.id is not null and s.telefono is not null then s.telefono else coalesce(v_tel, '') end,
          v_aviso);
end; $$;

-- Al asociar, el celular de la solicitud sólo se usa si el socio no tenía uno (y nunca un texto vacío)
do $$
declare v_def text; v_nuevo text;
begin
  v_def := pg_get_functiondef('public.resolver_solicitud_acceso(uuid, uuid)'::regprocedure);
  v_nuevo := replace(v_def, 'telefono = coalesce(telefono, q.telefono)', 'telefono = coalesce(telefono, nullif(q.telefono, ''''))');
  if v_nuevo = v_def then raise exception 'No se pudo ajustar resolver_solicitud_acceso'; end if;
  execute v_nuevo;
end $$;
