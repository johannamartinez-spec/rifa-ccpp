-- =====================================================================
-- RIFA ONLINE CCPP — 0016 Portal del socio y tienda pública de poleras
-- =====================================================================
-- Portal del socio (sin cuentas de correo): el socio entra con RUT + clave.
--   * Tesorería crea el acceso y entrega una clave temporal (por WhatsApp);
--     el socio la cambia al primer ingreso. La clave se guarda con bcrypt.
--   * La sesión es un token aleatorio (se guarda sólo su SHA-256), dura 8 h.
--   * Bloqueo tras 5 intentos fallidos (15 min) y límite por IP.
--   * Sólo socios ACTIVOS entran; un retirado pierde el acceso al instante.
--   * El socio ve su estado de cuenta y puede informar un pago con comprobante
--     (queda "en revisión" hasta que Tesorería lo aprueba).
--   * Formulario público "Solicitar acceso" para reunir RUT y celular.
-- Tienda de poleras (cualquier persona):
--   * Catálogo con disponibilidad; el pedido aparta el stock por 60 minutos;
--     el comprador sube el comprobante con su código de pedido y celular;
--     Tesorería aprueba (ingreso a caja) o rechaza (vuelve el stock).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Portal del socio
-- ---------------------------------------------------------------------
create table public.socios_acceso (
  socio_id          uuid primary key references public.socios(id) on delete cascade,
  clave_hash        text not null,
  debe_cambiar      boolean not null default true,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta   timestamptz,
  ultimo_ingreso    timestamptz,
  creado_por        uuid references public.usuarios(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create table public.socios_sesiones (
  token_hash  text primary key,
  socio_id    uuid not null references public.socios(id) on delete cascade,
  expira_at   timestamptz not null,
  created_at  timestamptz not null default now()
);
create index socios_sesiones_socio_idx on public.socios_sesiones (socio_id);

create table public.solicitudes_acceso (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (length(nombre) between 3 and 120),
  rut         text not null,
  telefono    text not null,
  cursos      text check (length(cursos) <= 120),
  mensaje     text check (length(mensaje) <= 300),
  estado      text not null default 'pendiente' check (estado in ('pendiente','asociada','descartada')),
  socio_id    uuid references public.socios(id),
  resuelta_por uuid references public.usuarios(id),
  resuelta_at timestamptz,
  created_at  timestamptz not null default now()
);

-- Ninguna de estas tablas se lee directamente (sólo por funciones)
alter table public.socios_acceso enable row level security;
alter table public.socios_sesiones enable row level security;
alter table public.solicitudes_acceso enable row level security;
grant select on public.solicitudes_acceso to authenticated;
create policy solicitudes_lectura on public.solicitudes_acceso for select to authenticated using (public.tiene_permiso('tesoreria.ver'));
create trigger tg_auditoria after insert or update or delete on public.solicitudes_acceso for each row execute function interno.tg_auditar();

create or replace function interno.hash_token(p text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex');
$$;

-- Socio dueño de una sesión vigente (null si no vale)
create or replace function interno.socio_de_token(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.socios_sesiones x join public.socios s on s.id = x.socio_id
   where x.token_hash = interno.hash_token(p_token) and x.expira_at > now() and s.estado = 'activo';
$$;

-- El estado de cuenta también lo puede ver el socio con sesión del portal
-- coalesce(…, false): nunca devuelve NULL (un NULL haría pasar el "if not puede_ver_socio")
create or replace function public.puede_ver_socio(p_socio_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.tiene_permiso('tesoreria.ver'), false)
      or exists (select 1 from public.socios where id = p_socio_id and user_id = auth.uid() and estado = 'activo')
      or (coalesce(current_setting('app.socio_portal', true), '') = p_socio_id::text
          and exists (select 1 from public.socios where id = p_socio_id and estado = 'activo'));
$$;

create or replace function interno.clave_temporal() returns text language sql volatile set search_path = '' as $$
  -- 8 caracteres sin letras/números confundibles (0/O, 1/l/I)
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', (get_byte(b, i) % 31) + 1, 1), '')
    from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;

create or replace function public.crear_acceso_socio(p_socio_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.socios%rowtype; v_clave text := interno.clave_temporal();
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into s from public.socios where id = p_socio_id;
  if not found then raise exception 'SOCIO_NO_ENCONTRADO'; end if;
  if s.estado <> 'activo' then raise exception 'VALIDACION: el socio está retirado'; end if;
  if s.rut is null then raise exception 'VALIDACION: primero registre el RUT del socio'; end if;
  insert into public.socios_acceso (socio_id, clave_hash, debe_cambiar, creado_por)
  values (s.id, extensions.crypt(v_clave, extensions.gen_salt('bf', 10)), true, auth.uid())
  on conflict (socio_id) do update set clave_hash = excluded.clave_hash, debe_cambiar = true, intentos_fallidos = 0,
         bloqueado_hasta = null, updated_at = now(), creado_por = auth.uid();
  delete from public.socios_sesiones where socio_id = s.id;
  perform interno.auditar_accion('socios', s.id::text, 'CREAR_ACCESO_PORTAL', '{}'::jsonb);
  return jsonb_build_object('rut', s.rut, 'clave', v_clave);
end; $$;

create or replace function public.quitar_acceso_socio(p_socio_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  delete from public.socios_sesiones where socio_id = p_socio_id;
  delete from public.socios_acceso where socio_id = p_socio_id;
  perform interno.auditar_accion('socios', p_socio_id::text, 'QUITAR_ACCESO_PORTAL', '{}'::jsonb);
end; $$;

create or replace function public.estado_acceso_socio(p_socio_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.tiene_permiso('tesoreria.ver') then
    (select jsonb_build_object('tiene', true, 'debe_cambiar', debe_cambiar, 'ultimo_ingreso', ultimo_ingreso, 'bloqueado', bloqueado_hasta > now())
       from public.socios_acceso where socio_id = p_socio_id) end;
$$;

create or replace function public.ingresar_socio(p_rut text, p_clave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_rut text := interno.normalizar_rut(p_rut);
  s public.socios%rowtype; a public.socios_acceso%rowtype;
  v_token text;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('socio-login:ip:' || interno.ip_hash(), 30, 900) then
    raise exception 'LIMITE_EXCEDIDO: demasiados intentos, espere unos minutos';
  end if;
  select * into s from public.socios where rut = v_rut;
  if found then select * into a from public.socios_acceso where socio_id = s.id for update; end if;
  if a.socio_id is not null and a.bloqueado_hasta > now() then
    raise exception 'ACCESO_BLOQUEADO: por seguridad, el acceso quedó bloqueado unos minutos. Intente más tarde o pida una clave nueva a Tesorería';
  end if;
  if s.id is null or a.socio_id is null or a.clave_hash <> extensions.crypt(coalesce(p_clave, ''), a.clave_hash) then
    if a.socio_id is not null then
      update public.socios_acceso set intentos_fallidos = intentos_fallidos + 1,
             bloqueado_hasta = case when intentos_fallidos + 1 >= 5 then now() + interval '15 minutes' end,
             updated_at = now()
       where socio_id = a.socio_id;
    end if;
    -- mismo mensaje en todos los casos: no revela si el RUT existe
    return jsonb_build_object('ok', false, 'error', 'RUT o clave incorrectos.');
  end if;
  if s.estado <> 'activo' then return jsonb_build_object('ok', false, 'error', 'Su cuenta de socio no está activa. Comuníquese con Tesorería.'); end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.socios_sesiones (token_hash, socio_id, expira_at) values (interno.hash_token(v_token), s.id, now() + interval '8 hours');
  delete from public.socios_sesiones where socio_id = s.id and expira_at < now();
  update public.socios_acceso set intentos_fallidos = 0, bloqueado_hasta = null, ultimo_ingreso = now() where socio_id = s.id;
  return jsonb_build_object('ok', true, 'token', v_token, 'debe_cambiar', a.debe_cambiar, 'nombre', s.nombre);
end; $$;

create or replace function public.cambiar_clave_socio(p_token text, p_actual text, p_nueva text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_socio uuid := interno.socio_de_token(p_token); a public.socios_acceso%rowtype;
begin
  if v_socio is null then raise exception 'SESION_VENCIDA: vuelva a ingresar'; end if;
  select * into a from public.socios_acceso where socio_id = v_socio for update;
  if a.clave_hash <> extensions.crypt(coalesce(p_actual, ''), a.clave_hash) then raise exception 'VALIDACION: la clave actual no es correcta'; end if;
  if length(coalesce(p_nueva, '')) < 8 then raise exception 'VALIDACION: la clave nueva debe tener al menos 8 caracteres'; end if;
  if p_nueva = p_actual then raise exception 'VALIDACION: la clave nueva debe ser distinta'; end if;
  update public.socios_acceso set clave_hash = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)), debe_cambiar = false, updated_at = now()
   where socio_id = v_socio;
  -- cierra otras sesiones abiertas
  delete from public.socios_sesiones where socio_id = v_socio and token_hash <> interno.hash_token(p_token);
end; $$;

create or replace function public.salir_socio(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.socios_sesiones where token_hash = interno.hash_token(p_token);
$$;

create or replace function public.portal_estado_cuenta(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_socio uuid := interno.socio_de_token(p_token); v jsonb;
begin
  if v_socio is null then raise exception 'SESION_VENCIDA: vuelva a ingresar'; end if;
  perform set_config('app.socio_portal', v_socio::text, true);
  v := public.estado_cuenta_socio(v_socio);
  perform set_config('app.socio_portal', '', true);
  return v || jsonb_build_object('debe_cambiar', (select debe_cambiar from public.socios_acceso where socio_id = v_socio),
    'cuota_actual', interno.valor_cuota(extract(year from now() at time zone 'America/Santiago')::int));
end; $$;

-- Lo llama la función de subida (service_role) tras validar el archivo
create or replace function public.informar_pago_socio(p_token text, p_monto integer, p_fecha date, p_medio text, p_observacion text, p_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_socio uuid := interno.socio_de_token(p_token); v_id uuid;
begin
  if v_socio is null then raise exception 'SESION_VENCIDA: vuelva a ingresar'; end if;
  if p_monto is null or p_monto <= 0 or p_monto > 1000000 then raise exception 'VALIDACION: monto inválido'; end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Santiago')::date + 1 or p_fecha < date '2020-01-01' then raise exception 'VALIDACION: fecha inválida'; end if;
  if (select count(*) from public.pagos_cuota where socio_id = v_socio and estado = 'pendiente') >= 3 then
    raise exception 'VALIDACION: ya tiene pagos en revisión; espere a que Tesorería los confirme';
  end if;
  insert into public.pagos_cuota (socio_id, fecha, monto, medio, observacion, origen, estado, comprobante_path)
  values (v_socio, p_fecha, p_monto, case when p_medio in ('efectivo','transferencia') then p_medio else 'transferencia' end,
          nullif(left(trim(coalesce(p_observacion, '')), 300), ''), 'portal', 'pendiente', p_path)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end; $$;

-- Carpeta de Drive del socio: "007 - Nombre" (lpad cortaría números de 4+ dígitos)
create or replace function interno.carpeta_socio(p_numero integer, p_nombre text) returns text
language sql immutable set search_path = '' as $$
  select 'CENTRO_DE_PADRES/TESORERIA/SOCIOS/' || interno.limpiar_nombre_archivo(
    case when length(p_numero::text) >= 3 then p_numero::text else lpad(p_numero::text, 3, '0') end || ' - ' || p_nombre);
$$;
do $$ begin
  execute replace(pg_get_functiondef('public.registrar_pago_cuota(uuid, integer, date, text, text, integer, integer, text, text)'::regprocedure),
    $q$'CENTRO_DE_PADRES/TESORERIA/SOCIOS/' || interno.limpiar_nombre_archivo(lpad(s.numero::text, 3, '0') || ' - ' || s.nombre)$q$,
    'interno.carpeta_socio(s.numero, s.nombre)');
end $$;

-- Tesorería: pagos informados por socios
create or replace function public.pagos_socios_por_revisar() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.tiene_permiso('tesoreria.ver') then coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'socio_id', s.id, 'numero', s.numero, 'nombre', s.nombre, 'fecha', p.fecha, 'monto', p.monto, 'medio', p.medio,
      'observacion', p.observacion, 'comprobante_path', p.comprobante_path, 'created_at', p.created_at) order by p.created_at)
    from public.pagos_cuota p join public.socios s on s.id = p.socio_id where p.estado = 'pendiente'), '[]'::jsonb) end;
$$;

create or replace function public.aprobar_pago_socio(p_pago_id uuid, p_concepto text default 'cuota', p_anio integer default null, p_folio integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.pagos_cuota%rowtype; s public.socios%rowtype; v_folio integer; v_det text; v_mov uuid;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into p from public.pagos_cuota where id = p_pago_id for update;
  if not found or p.estado <> 'pendiente' then raise exception 'VALIDACION: el pago no está en revisión'; end if;
  select * into s from public.socios where id = p.socio_id for update;
  if p_concepto = 'regularizacion' and (interno.estado_antiguo(s.id) #>> '{regularizacion,estado}') = 'no_aplica' then
    raise exception 'VALIDACION: este socio no tiene años del sistema antiguo por regularizar';
  end if;
  v_folio := coalesce(p_folio, public.siguiente_folio_recibo());
  update public.pagos_cuota set estado = 'aprobado', concepto = coalesce(p_concepto, 'cuota'), folio_recibo = v_folio,
         registrado_por = auth.uid(), updated_at = now() where id = p.id;
  perform interno.imputar_pago_cuota(p.id, p_anio);
  select string_agg(coalesce(i.anio::text, 'regularización'), ', ' order by i.anio nulls first) into v_det from public.imputaciones_cuota i where i.pago_id = p.id;
  insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, origen, referencia_id, comprobante_path, registrado_por)
  values (p.fecha, 'ingreso', p.monto, interno.actividad_por_nombre('Cuotas sociales'), 'Cuota ' || v_det || ' · recibo N° ' || v_folio || ' (informado por el socio)',
          p.medio, s.nombre, 'recibo', 'cuota', p.id, p.comprobante_path, auth.uid())
  returning id into v_mov;
  update public.pagos_cuota set movimiento_id = v_mov where id = p.id;
  perform interno.respaldar_archivo_tesoreria(p.id, p.comprobante_path,
    interno.carpeta_socio(s.numero, s.nombre),
    to_char(p.fecha, 'YYYY-MM-DD') || ' - Cuota ' || v_det || ' - $' || p.monto || ' - Recibo ' || v_folio);
  return jsonb_build_object('folio', v_folio, 'imputado', v_det);
exception when unique_violation then raise exception 'VALIDACION: el folio de recibo % ya está usado', v_folio;
end; $$;

create or replace function public.rechazar_pago_socio(p_pago_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'VALIDACION: indique el motivo'; end if;
  update public.pagos_cuota set estado = 'rechazado', motivo_anulacion = trim(p_motivo), anulado_por = auth.uid(), anulado_at = now(), updated_at = now()
   where id = p_pago_id and estado = 'pendiente';
  if not found then raise exception 'VALIDACION: el pago no está en revisión'; end if;
end; $$;

-- Solicitud pública de acceso (para reunir RUT y celular)
create or replace function public.solicitar_acceso_socio(p_nombre text, p_rut text, p_telefono text, p_cursos text, p_mensaje text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_rut text := interno.normalizar_rut(p_rut); v_tel text := interno.normalizar_telefono(p_telefono);
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('solicitud-socio:ip:' || interno.ip_hash(), 5, 3600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas solicitudes, intente más tarde';
  end if;
  if length(trim(coalesce(p_nombre, ''))) < 3 then raise exception 'VALIDACION: escriba su nombre'; end if;
  if v_rut is null then raise exception 'VALIDACION: el RUT no es válido'; end if;
  if v_tel is null then raise exception 'VALIDACION: el celular no es válido'; end if;
  if exists (select 1 from public.solicitudes_acceso where rut = v_rut and estado = 'pendiente') then return; end if;
  insert into public.solicitudes_acceso (nombre, rut, telefono, cursos, mensaje)
  values (regexp_replace(trim(p_nombre), '\s+', ' ', 'g'), v_rut, v_tel, nullif(left(trim(coalesce(p_cursos, '')), 120), ''),
          nullif(left(trim(coalesce(p_mensaje, '')), 300), ''));
end; $$;

-- Asocia la solicitud a un socio: copia RUT/celular y crea el acceso
create or replace function public.resolver_solicitud_acceso(p_id uuid, p_socio_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.solicitudes_acceso%rowtype; v jsonb;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into q from public.solicitudes_acceso where id = p_id and estado = 'pendiente' for update;
  if not found then raise exception 'VALIDACION: solicitud no encontrada'; end if;
  if p_socio_id is null then
    update public.solicitudes_acceso set estado = 'descartada', resuelta_por = auth.uid(), resuelta_at = now() where id = p_id;
    return null;
  end if;
  if exists (select 1 from public.socios where rut = q.rut and id <> p_socio_id) then
    raise exception 'VALIDACION: ese RUT ya está registrado en otro socio';
  end if;
  update public.socios set rut = q.rut, telefono = coalesce(telefono, q.telefono), cursos = coalesce(cursos, q.cursos), updated_at = now()
   where id = p_socio_id;
  update public.solicitudes_acceso set estado = 'asociada', socio_id = p_socio_id, resuelta_por = auth.uid(), resuelta_at = now() where id = p_id;
  v := public.crear_acceso_socio(p_socio_id);
  return v || jsonb_build_object('telefono', (select telefono from public.socios where id = p_socio_id));
end; $$;

-- ---------------------------------------------------------------------
-- Tienda pública de poleras
-- ---------------------------------------------------------------------
alter table public.ventas_poleras drop constraint if exists ventas_poleras_estado_check;
alter table public.ventas_poleras add constraint ventas_poleras_estado_check
  check (estado in ('pagada','pendiente_pago','comprobante_enviado','anulada'));
alter table public.ventas_poleras
  add column if not exists codigo text unique,
  add column if not exists expira_at timestamptz;

insert into public.configuraciones (clave, valor, descripcion) values
  ('poleras.minutos_pedido', '60', 'Minutos que se aparta el stock de un pedido web mientras se sube el comprobante'),
  ('poleras.info_pago', 'null', 'Datos de transferencia para la tienda de poleras (si es null se usan los de la rifa)'),
  ('poleras.retiro', '"Se entregan en el colegio; Tesorería te avisará por WhatsApp."', 'Cómo se entregan las poleras compradas en la tienda')
on conflict (clave) do nothing;

-- Pedidos web vencidos sin comprobante: se anulan y vuelve el stock
create or replace function interno.expirar_pedidos_poleras() returns integer
language plpgsql security definer set search_path = '' as $$
declare v record; n integer := 0; i record;
begin
  for v in select id from public.ventas_poleras where origen = 'tienda' and estado = 'pendiente_pago' and expira_at < now() for update skip locked loop
    for i in select variante_id, cantidad from public.ventas_poleras_items where venta_id = v.id loop
      perform interno.mover_stock(i.variante_id, i.cantidad, 'anulacion', v.id, 'Pedido web vencido sin comprobante');
    end loop;
    update public.ventas_poleras set estado = 'anulada', anulada_at = now(), motivo_anulacion = 'Venció sin comprobante', updated_at = now() where id = v.id;
    n := n + 1;
  end loop;
  return n;
end; $$;

create or replace function public.expirar_pedidos_poleras() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.ver');
  return interno.expirar_pedidos_poleras();
end; $$;

create or replace function public.catalogo_poleras() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.expirar_pedidos_poleras();
  return jsonb_build_object(
    'productos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre,
        'variantes', (select jsonb_agg(jsonb_build_object('id', v.id, 'talla', v.talla, 'color', v.color, 'precio', v.precio,
                       'disponible', least(v.stock, 10)) order by v.orden, v.talla)
                      from public.variantes v where v.producto_id = p.id and v.activo)) order by p.orden, p.nombre)
      from public.productos p where p.activo and exists (select 1 from public.variantes v where v.producto_id = p.id and v.activo)), '[]'::jsonb),
    'minutos', interno.config_int('poleras.minutos_pedido', 60),
    'retiro', (select valor #>> '{}' from public.configuraciones where clave = 'poleras.retiro'));
end; $$;

create or replace function interno.codigo_pedido() returns text language sql volatile set search_path = '' as $$
  select 'POL-' || string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 31) + 1, 1), '')
    from (select extensions.gen_random_bytes(6) as b) r, generate_series(0, 5) i;
$$;

-- items: [{variante_id, cantidad}]
create or replace function public.pedir_poleras(p_items jsonb, p_nombre text, p_telefono text, p_curso text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := interno.normalizar_telefono(p_telefono);
  v_id uuid := gen_random_uuid(); v_codigo text := interno.codigo_pedido();
  e jsonb; v_precio integer; v_total integer := 0; v_unid integer := 0; v_num integer;
  v_exp timestamptz := now() + make_interval(mins => interno.config_int('poleras.minutos_pedido', 60));
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('poleras:ip:' || interno.ip_hash(), 10, 3600) then
    raise exception 'LIMITE_EXCEDIDO: demasiados pedidos, intente más tarde';
  end if;
  perform interno.expirar_pedidos_poleras();
  if length(trim(coalesce(p_nombre, ''))) < 3 then raise exception 'VALIDACION: escriba su nombre'; end if;
  if v_tel is null then raise exception 'VALIDACION: el celular no es válido'; end if;
  if (select count(*) from public.ventas_poleras where comprador_telefono = v_tel and origen = 'tienda' and estado = 'pendiente_pago') >= 2 then
    raise exception 'VALIDACION: ya tiene pedidos esperando comprobante; súbalo o espere a que venzan';
  end if;
  insert into public.ventas_poleras (id, fecha, comprador_nombre, comprador_telefono, curso, total, estado, origen, codigo, expira_at)
  values (v_id, (now() at time zone 'America/Santiago')::date, regexp_replace(trim(p_nombre), '\s+', ' ', 'g'), v_tel,
          nullif(left(trim(coalesce(p_curso, '')), 60), ''), 1, 'pendiente_pago', 'tienda', v_codigo, v_exp);
  for e in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce((e->>'cantidad')::int, 0) <= 0 then continue; end if;
    if (e->>'cantidad')::int > 10 then raise exception 'VALIDACION: máximo 10 por talla'; end if;
    select v.precio into v_precio from public.variantes v join public.productos p on p.id = v.producto_id
     where v.id = (e->>'variante_id')::uuid and v.activo and p.activo;
    if v_precio is null then raise exception 'VALIDACION: un producto ya no está disponible'; end if;
    perform interno.mover_stock((e->>'variante_id')::uuid, -(e->>'cantidad')::int, 'venta', v_id, 'Pedido web ' || v_codigo);
    insert into public.ventas_poleras_items (venta_id, variante_id, cantidad, precio_unitario) values (v_id, (e->>'variante_id')::uuid, (e->>'cantidad')::int, v_precio);
    v_total := v_total + v_precio * (e->>'cantidad')::int; v_unid := v_unid + (e->>'cantidad')::int;
  end loop;
  if v_total = 0 then raise exception 'VALIDACION: elija al menos una polera'; end if;
  if v_unid > 20 then raise exception 'VALIDACION: máximo 20 poleras por pedido'; end if;
  update public.ventas_poleras set total = v_total where id = v_id returning numero into v_num;
  return jsonb_build_object('codigo', v_codigo, 'numero', v_num, 'total', v_total, 'expira_at', v_exp,
    'info_pago', coalesce((select nullif(trim(valor #>> '{}'), '') from public.configuraciones where clave = 'poleras.info_pago' and jsonb_typeof(valor) = 'string'),
                          (select info_pago from public.rifas order by created_at desc limit 1)));
end; $$;

create or replace function public.consultar_pedido_polera(p_codigo text, p_telefono text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype;
begin
  perform set_config('app.actor', 'publico', true);
  if not interno.consumir_limite('poleras-consulta:ip:' || interno.ip_hash(), 30, 600) then
    raise exception 'LIMITE_EXCEDIDO: demasiadas consultas, intente en unos minutos';
  end if;
  perform interno.expirar_pedidos_poleras();
  select * into v from public.ventas_poleras where codigo = upper(trim(coalesce(p_codigo, ''))) and comprador_telefono = interno.normalizar_telefono(p_telefono);
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO: revise el código y el celular'; end if;
  return jsonb_build_object('codigo', v.codigo, 'numero', v.numero, 'estado', v.estado, 'total', v.total, 'entregada', v.entregada,
    'expira_at', v.expira_at, 'nombre', v.comprador_nombre, 'motivo', v.motivo_anulacion,
    'items', (select jsonb_agg(jsonb_build_object('producto', p.nombre, 'talla', va.talla, 'color', va.color, 'cantidad', i.cantidad, 'precio', i.precio_unitario))
                from public.ventas_poleras_items i join public.variantes va on va.id = i.variante_id join public.productos p on p.id = va.producto_id where i.venta_id = v.id),
    'info_pago', coalesce((select nullif(trim(valor #>> '{}'), '') from public.configuraciones where clave = 'poleras.info_pago' and jsonb_typeof(valor) = 'string'),
                          (select info_pago from public.rifas order by created_at desc limit 1)),
    'retiro', (select valor #>> '{}' from public.configuraciones where clave = 'poleras.retiro'));
end; $$;

-- Lo llama la función de subida (service_role)
create or replace function public.registrar_comprobante_polera(p_codigo text, p_telefono text, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype;
begin
  perform interno.expirar_pedidos_poleras();
  select * into v from public.ventas_poleras where codigo = upper(trim(p_codigo)) and comprador_telefono = interno.normalizar_telefono(p_telefono) for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO: revise el código y el celular'; end if;
  if v.estado not in ('pendiente_pago','comprobante_enviado') then raise exception 'VALIDACION: este pedido ya no admite comprobantes'; end if;
  update public.ventas_poleras set estado = 'comprobante_enviado', comprobante_path = p_path, expira_at = null, medio = 'transferencia', updated_at = now()
   where id = v.id;
  return jsonb_build_object('codigo', v.codigo, 'estado', 'comprobante_enviado');
end; $$;

create or replace function public.aprobar_pedido_polera(p_venta_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into v from public.ventas_poleras where id = p_venta_id for update;
  if not found or v.estado <> 'comprobante_enviado' then raise exception 'VALIDACION: el pedido no tiene un comprobante por revisar'; end if;
  update public.ventas_poleras set estado = 'pagada', medio = 'transferencia', registrado_por = auth.uid(), updated_at = now() where id = v.id;
  perform interno.ingreso_venta_polera(v.id);
end; $$;

-- Un pedido con comprobante también se puede pagar en efectivo/aprobar desde "Registrar pago"
create or replace function public.pagar_venta_polera(p_venta_id uuid, p_medio text, p_comprobante_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into v from public.ventas_poleras where id = p_venta_id for update;
  if not found then raise exception 'VALIDACION: venta no encontrada'; end if;
  if v.estado not in ('pendiente_pago','comprobante_enviado') then raise exception 'VALIDACION: la venta no está pendiente de pago'; end if;
  if coalesce(p_medio, '') not in ('efectivo','transferencia','tarjeta','otro') then raise exception 'VALIDACION: indique cómo pagó'; end if;
  update public.ventas_poleras set estado = 'pagada', medio = p_medio, expira_at = null, updated_at = now(),
         comprobante_path = coalesce(interno.validar_archivo_tesoreria(p_comprobante_path, 'poleras'), comprobante_path)
   where id = v.id;
  perform interno.ingreso_venta_polera(v.id);
end; $$;

-- resumen_poleras: los pedidos con comprobante cuentan como "por cobrar"
create or replace function public.resumen_poleras(p_desde date default null, p_hasta date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_desde, date '2000-01-01'); h date := coalesce(p_hasta, date '2100-01-01');
begin
  perform interno.exigir_permiso('tesoreria.ver');
  return jsonb_build_object(
    'stock', coalesce((select jsonb_agg(jsonb_build_object('variante_id', v.id, 'producto_id', p.id, 'producto', p.nombre, 'talla', v.talla, 'color', v.color,
        'precio', v.precio, 'stock', v.stock, 'activo', v.activo,
        'vendidas', coalesce((select sum(i.cantidad) from public.ventas_poleras_items i join public.ventas_poleras x on x.id = i.venta_id
                               where i.variante_id = v.id and x.estado <> 'anulada' and x.fecha between d and h), 0))
        order by p.orden, p.nombre, v.orden, v.talla)
      from public.variantes v join public.productos p on p.id = v.producto_id where p.activo), '[]'::jsonb),
    'productos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by orden, nombre) from public.productos where activo), '[]'::jsonb),
    'totales', (select jsonb_build_object(
        'ventas', count(*) filter (where estado <> 'anulada'),
        'unidades', coalesce((select sum(i.cantidad) from public.ventas_poleras_items i join public.ventas_poleras x on x.id = i.venta_id
                               where x.estado <> 'anulada' and x.fecha between d and h), 0),
        'recaudado', coalesce(sum(total) filter (where estado = 'pagada'), 0),
        'por_cobrar', coalesce(sum(total) filter (where estado in ('pendiente_pago','comprobante_enviado')), 0),
        'por_revisar', count(*) filter (where estado = 'comprobante_enviado'),
        'por_entregar', count(*) filter (where estado <> 'anulada' and not entregada))
      from public.ventas_poleras where fecha between d and h),
    'stock_total', (select coalesce(sum(stock), 0) from public.variantes v join public.productos p on p.id = v.producto_id where p.activo and v.activo));
end; $$;

-- Archivos: comprobantes que suben socios y compradores (los sube la función con service_role)
-- Rutas: portal/AAAA/uuid.ext y tienda/AAAA/uuid.ext dentro del bucket tesoreria.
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

-- ---------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------
alter default privileges revoke execute on functions from public;
revoke execute on function
  interno.hash_token(text), interno.socio_de_token(text), interno.carpeta_socio(integer, text), interno.clave_temporal(), interno.expirar_pedidos_poleras(), interno.codigo_pedido(),
  public.crear_acceso_socio(uuid), public.quitar_acceso_socio(uuid), public.estado_acceso_socio(uuid), public.ingresar_socio(text, text),
  public.cambiar_clave_socio(text, text, text), public.salir_socio(text), public.portal_estado_cuenta(text),
  public.informar_pago_socio(text, integer, date, text, text, text), public.pagos_socios_por_revisar(), public.aprobar_pago_socio(uuid, text, integer, integer),
  public.rechazar_pago_socio(uuid, text), public.solicitar_acceso_socio(text, text, text, text, text), public.resolver_solicitud_acceso(uuid, uuid),
  public.expirar_pedidos_poleras(), public.catalogo_poleras(), public.pedir_poleras(jsonb, text, text, text), public.consultar_pedido_polera(text, text),
  public.registrar_comprobante_polera(text, text, text), public.aprobar_pedido_polera(uuid), public.pagar_venta_polera(uuid, text, text),
  public.resumen_poleras(date, date), public.puede_ver_socio(uuid)
from public, anon;
-- Públicas (visitantes y socios del portal)
grant execute on function public.ingresar_socio(text, text), public.cambiar_clave_socio(text, text, text), public.salir_socio(text),
  public.portal_estado_cuenta(text), public.solicitar_acceso_socio(text, text, text, text, text), public.catalogo_poleras(),
  public.pedir_poleras(jsonb, text, text, text), public.consultar_pedido_polera(text, text)
to anon, authenticated;
-- Sólo la función de subida (service_role)
grant execute on function public.informar_pago_socio(text, integer, date, text, text, text), public.registrar_comprobante_polera(text, text, text) to service_role;
-- Panel
grant execute on function public.crear_acceso_socio(uuid), public.quitar_acceso_socio(uuid), public.estado_acceso_socio(uuid),
  public.pagos_socios_por_revisar(), public.aprobar_pago_socio(uuid, text, integer, integer), public.rechazar_pago_socio(uuid, text),
  public.resolver_solicitud_acceso(uuid, uuid), public.expirar_pedidos_poleras(), public.aprobar_pedido_polera(uuid),
  public.pagar_venta_polera(uuid, text, text), public.resumen_poleras(date, date), public.puede_ver_socio(uuid)
to authenticated;
