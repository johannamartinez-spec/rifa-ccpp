-- =====================================================================
-- RIFA ONLINE CCPP — 0010 Nombre legible de los comprobantes en Drive
-- Formato:  N 5-12 - Ana Pérez Soto - CCPP-LS37-U6XT - RIFA_002 - 2026-11-13 13.59.jpg
-- (números comprados, nombre del comprador, código de reserva, rifa, fecha y hora de envío)
-- =====================================================================

create or replace function interno.nombre_archivo_comprobante(p_comprobante_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select
    'N ' ||
    coalesce((
      select case when count(*) > 15
                  then string_agg(numero::text, '-' order by numero) filter (where rn <= 15) || ' (+' || (count(*) - 15) || ')'
                  else string_agg(numero::text, '-' order by numero) end
        from (select d.numero, row_number() over (order by d.numero) rn
                from public.detalle_reservas d where d.reserva_id = co.reserva_id) x
    ), 'sin numeros')
    || ' - ' ||
    -- nombre sin caracteres no permitidos en archivos
    left(trim(regexp_replace(regexp_replace(c.nombre, '[\\/:*?"<>|[:cntrl:]]', '', 'g'), '\s+', ' ', 'g')), 60)
    || ' - ' || re.codigo
    || ' - ' || ri.codigo
    || ' - ' || to_char(co.created_at at time zone 'America/Santiago', 'YYYY-MM-DD HH24.MI')
    || case co.mime when 'application/pdf' then '.pdf' when 'image/png' then '.png' else '.jpg' end
  from public.comprobantes co
  join public.reservas re on re.id = co.reserva_id
  join public.compradores c on c.id = co.comprador_id
  join public.rifas ri on ri.id = co.rifa_id
  where co.id = p_comprobante_id;
$$;

-- Al encolar un comprobante para Drive, se usa el nombre legible
create or replace function interno.tg_respaldo_nombre_comprobante()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_nombre text;
begin
  if new.entidad = 'comprobante' then
    v_nombre := interno.nombre_archivo_comprobante(new.entidad_id);
    if v_nombre is not null then new.nombre_archivo := v_nombre; end if;
  end if;
  return new;
end; $$;

drop trigger if exists tg_respaldo_nombre_comprobante on public.respaldos_drive;
create trigger tg_respaldo_nombre_comprobante before insert on public.respaldos_drive
  for each row execute function interno.tg_respaldo_nombre_comprobante();

-- Renombrar los comprobantes que aún no se han subido a Drive
update public.respaldos_drive r
   set nombre_archivo = interno.nombre_archivo_comprobante(r.entidad_id)
 where r.entidad = 'comprobante' and r.estado <> 'enviado'
   and interno.nombre_archivo_comprobante(r.entidad_id) is not null;
