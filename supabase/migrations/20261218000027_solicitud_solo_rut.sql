-- Tesorería CCPP — 0027 Pedir acceso al portal sólo con el RUT (celular opcional).
-- Si el RUT es de un socio, la solicitud llega con su nombre y celular registrados.
-- La respuesta es siempre la misma, para no revelar quién es socio.
create or replace function public.solicitar_acceso_rut(p_rut text, p_telefono text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rut text := interno.normalizar_rut(p_rut);
  v_tel text := interno.normalizar_telefono(nullif(trim(coalesce(p_telefono, '')), ''));
  s public.socios%rowtype;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('solicitud-socio:ip:' || interno.ip_hash(), 5, 3600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas solicitudes, intente más tarde';
  end if;
  if v_rut is null then raise exception 'VALIDACION: el RUT no es válido'; end if;
  if nullif(trim(coalesce(p_telefono, '')), '') is not null and v_tel is null then raise exception 'VALIDACION: el celular no es válido'; end if;
  if exists (select 1 from public.solicitudes_acceso where rut = v_rut and estado = 'pendiente') then return; end if;
  select * into s from public.socios where rut = v_rut;
  insert into public.solicitudes_acceso (nombre, rut, telefono, mensaje)
  values (
    coalesce(s.nombre, 'RUT ' || v_rut),
    v_rut,
    coalesce(v_tel, s.telefono, ''),
    case when s.id is null then 'El RUT no está registrado como socio'
         when s.estado = 'retirado' then 'Socio retirado'
         else null end);
end; $$;

revoke execute on function public.solicitar_acceso_rut(text, text) from public;
grant execute on function public.solicitar_acceso_rut(text, text) to anon, authenticated;
