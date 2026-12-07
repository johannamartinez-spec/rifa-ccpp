-- =====================================================================
-- RIFA ONLINE CCPP — 0015 Poleras (stock, ventas, entregas) y rifas en el libro de caja
-- =====================================================================
-- * Poleras: modelos (piqué, polo…) con variantes por talla (y color opcional),
--   precio y stock por variante. El stock sólo cambia con compras al proveedor,
--   ventas, anulaciones y ajustes de inventario (todo queda registrado).
-- * Cada venta pagada genera su ingreso en el libro de caja (actividad Poleras);
--   cada compra al proveedor, su egreso. Comprobantes a Drive en
--   TESORERIA/VENTAS POLERAS/año/mes.
-- * Los pagos de rifas aprobados (de aquí en adelante) generan su ingreso en
--   el libro de caja, en una actividad por rifa; si el pago se revierte, el
--   ingreso queda anulado.
-- =====================================================================

alter table public.movimientos drop constraint if exists movimientos_origen_check;
alter table public.movimientos add constraint movimientos_origen_check
  check (origen in ('manual','aporte','cuota','polera','rifa','importacion'));

-- Archivos: se agrega la carpeta poleras/ al bucket de tesorería
drop policy if exists "tesoreria_escritura" on storage.objects;
create policy "tesoreria_escritura" on storage.objects for insert to authenticated
  with check (bucket_id = 'tesoreria'
              and name ~ '^(caja|cuotas|poleras)/[0-9]{4}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$'
              and public.tiene_permiso('tesoreria.gestionar'));

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------
create table public.productos (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (length(nombre) between 2 and 80),
  activo      boolean not null default true,
  orden       integer not null default 0,
  created_at  timestamptz not null default now()
);
create unique index productos_nombre_uq on public.productos (lower(nombre));

create table public.variantes (
  id           uuid primary key default gen_random_uuid(),
  producto_id  uuid not null references public.productos(id) on delete restrict,
  talla        text not null check (length(talla) between 1 and 20),
  color        text not null default '' check (length(color) <= 40),
  precio       integer not null check (precio > 0),
  stock        integer not null default 0 check (stock >= 0),
  orden        integer not null default 0,
  activo       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index variantes_uq on public.variantes (producto_id, lower(talla), lower(color));

create table public.ventas_poleras (
  id                  uuid primary key default gen_random_uuid(),
  numero              integer generated always as identity unique,
  fecha               date not null,
  comprador_nombre    text not null check (length(comprador_nombre) between 2 and 120),
  comprador_telefono  text,
  curso               text check (length(curso) <= 60),
  total               integer not null check (total > 0),
  medio               text check (medio in ('efectivo','transferencia','tarjeta','otro')),
  estado              text not null default 'pagada' check (estado in ('pagada','pendiente_pago','anulada')),
  entregada           boolean not null default false,
  entregada_at        timestamptz,
  observacion         text check (length(observacion) <= 300),
  comprobante_path    text,
  movimiento_id       uuid references public.movimientos(id),
  origen              text not null default 'panel' check (origen in ('panel','tienda')),
  registrado_por      uuid references public.usuarios(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  anulada_at          timestamptz,
  anulada_por         uuid references public.usuarios(id),
  motivo_anulacion    text
);
create index ventas_poleras_fecha_idx on public.ventas_poleras (fecha);

create table public.ventas_poleras_items (
  id               bigint generated always as identity primary key,
  venta_id         uuid not null references public.ventas_poleras(id) on delete cascade,
  variante_id      uuid not null references public.variantes(id),
  cantidad         integer not null check (cantidad between 1 and 200),
  precio_unitario  integer not null check (precio_unitario > 0)
);
create index ventas_items_venta_idx on public.ventas_poleras_items (venta_id);

-- Historial de stock: compras, ventas, anulaciones y ajustes
create table public.movimientos_stock (
  id             bigint generated always as identity primary key,
  variante_id    uuid not null references public.variantes(id),
  cantidad       integer not null check (cantidad <> 0),   -- + entra, - sale
  tipo           text not null check (tipo in ('compra','venta','anulacion','ajuste')),
  referencia_id  uuid,
  motivo         text check (length(motivo) <= 300),
  stock_final    integer not null,
  registrado_por uuid references public.usuarios(id),
  created_at     timestamptz not null default now()
);
create index movimientos_stock_variante_idx on public.movimientos_stock (variante_id, created_at desc);

-- Datos iniciales: los dos modelos actuales con tallas 4 a XXL (precios y stock los define Tesorería)
insert into public.productos (nombre, orden) values ('Polera piqué', 1), ('Polera polo', 2) on conflict do nothing;

-- ---------------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------------
create or replace function interno.mover_stock(p_variante uuid, p_cantidad integer, p_tipo text, p_ref uuid, p_motivo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_stock integer; v_nombre text;
begin
  select v.stock + p_cantidad, p.nombre || ' talla ' || v.talla || case when v.color <> '' then ' ' || v.color else '' end
    into v_stock, v_nombre
    from public.variantes v join public.productos p on p.id = v.producto_id where v.id = p_variante for update of v;
  if v_stock is null then raise exception 'VALIDACION: producto no encontrado'; end if;
  if v_stock < 0 then raise exception 'SIN_STOCK: no hay stock suficiente de % (quedan %)', v_nombre, v_stock - p_cantidad; end if;
  update public.variantes set stock = v_stock, updated_at = now() where id = p_variante;
  insert into public.movimientos_stock (variante_id, cantidad, tipo, referencia_id, motivo, stock_final, registrado_por)
  values (p_variante, p_cantidad, p_tipo, p_ref, p_motivo, v_stock, auth.uid());
  return v_stock;
end; $$;

-- p: {id?, producto_id | producto, talla, color, precio, activo, orden}
create or replace function public.guardar_variante(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_prod uuid := nullif(p->>'producto_id', '')::uuid; v_nom text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if v_prod is null then
    v_nom := regexp_replace(trim(coalesce(p->>'producto', '')), '\s+', ' ', 'g');
    if length(v_nom) < 2 then raise exception 'VALIDACION: indique el modelo'; end if;
    select id into v_prod from public.productos where lower(nombre) = lower(v_nom);
    if v_prod is null then insert into public.productos (nombre) values (v_nom) returning id into v_prod; end if;
  end if;
  if coalesce((p->>'precio')::int, 0) <= 0 then raise exception 'VALIDACION: indique el precio'; end if;
  if length(trim(coalesce(p->>'talla', ''))) = 0 then raise exception 'VALIDACION: indique la talla'; end if;
  if v_id is null then
    insert into public.variantes (producto_id, talla, color, precio, orden, activo)
    values (v_prod, upper(trim(p->>'talla')), trim(coalesce(p->>'color', '')), (p->>'precio')::int,
            coalesce((p->>'orden')::int, 0), coalesce((p->>'activo')::boolean, true))
    returning id into v_id;
  else
    update public.variantes set talla = upper(trim(p->>'talla')), color = trim(coalesce(p->>'color', '')), precio = (p->>'precio')::int,
           orden = coalesce((p->>'orden')::int, orden), activo = coalesce((p->>'activo')::boolean, activo), updated_at = now()
     where id = v_id;
    if not found then raise exception 'VALIDACION: variante no encontrada'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'VALIDACION: esa talla ya existe en el modelo';
end; $$;

-- Crea de una vez las tallas de un modelo con sus precios: p_tallas [{talla, precio}]
create or replace function public.crear_tallas(p_producto text, p_tallas jsonb, p_color text default '')
returns integer language plpgsql security definer set search_path = '' as $$
declare e jsonb; v_n integer := 0; v_orden integer := 0;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  for e in select * from jsonb_array_elements(coalesce(p_tallas, '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    begin
      perform public.guardar_variante(jsonb_build_object('producto', p_producto, 'talla', e->>'talla', 'precio', e->>'precio',
                                                         'color', coalesce(p_color, ''), 'orden', v_orden));
      v_n := v_n + 1;
    exception when others then
      if sqlerrm not like '%ya existe%' then raise; end if;
    end;
  end loop;
  return v_n;
end; $$;

-- Compra al proveedor: suma stock y (si se indica costo) registra el egreso
-- p: {items:[{variante_id, cantidad}], costo, proveedor, fecha, medio, descripcion, comprobante_path}
create or replace function public.registrar_compra_poleras(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e jsonb; v_id uuid := gen_random_uuid(); v_mov uuid; v_n integer := 0; v_fecha date;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'VALIDACION: indique las cantidades'; end if;
  v_fecha := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Santiago')::date);
  for e in select * from jsonb_array_elements(p->'items') loop
    if coalesce((e->>'cantidad')::int, 0) <= 0 then continue; end if;
    perform interno.mover_stock((e->>'variante_id')::uuid, (e->>'cantidad')::int, 'compra', v_id, nullif(p->>'proveedor', ''));
    v_n := v_n + (e->>'cantidad')::int;
  end loop;
  if v_n = 0 then raise exception 'VALIDACION: indique las cantidades'; end if;
  if coalesce((p->>'costo')::int, 0) > 0 then
    v_mov := public.registrar_movimiento(jsonb_build_object('tipo', 'egreso', 'monto', (p->>'costo')::int, 'actividad', 'Poleras',
      'fecha', v_fecha, 'medio', coalesce(nullif(p->>'medio', ''), 'transferencia'), 'persona', p->>'proveedor',
      'documento', coalesce(nullif(p->>'documento', ''), 'factura'),
      'descripcion', coalesce(nullif(trim(p->>'descripcion'), ''), 'Compra de ' || v_n || ' poleras'), 'comprobante_path', p->>'comprobante_path'));
  end if;
  return jsonb_build_object('unidades', v_n, 'movimiento_id', v_mov);
end; $$;

create or replace function public.ajustar_stock(p_variante_id uuid, p_stock_real integer, p_motivo text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_actual integer;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if p_stock_real is null or p_stock_real < 0 then raise exception 'VALIDACION: stock inválido'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'VALIDACION: indique el motivo del ajuste'; end if;
  select stock into v_actual from public.variantes where id = p_variante_id for update;
  if v_actual is null then raise exception 'VALIDACION: variante no encontrada'; end if;
  if p_stock_real = v_actual then return v_actual; end if;
  return interno.mover_stock(p_variante_id, p_stock_real - v_actual, 'ajuste', null, trim(p_motivo));
end; $$;

create or replace function interno.ingreso_venta_polera(p_venta_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype; v_mov uuid; v_det text;
begin
  select * into v from public.ventas_poleras where id = p_venta_id;
  select string_agg(i.cantidad || ' ' || pr.nombre || ' ' || va.talla || case when va.color <> '' then ' ' || va.color else '' end, ', ')
    into v_det
    from public.ventas_poleras_items i join public.variantes va on va.id = i.variante_id join public.productos pr on pr.id = va.producto_id
   where i.venta_id = v.id;
  insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, origen, referencia_id, comprobante_path, registrado_por)
  values (v.fecha, 'ingreso', v.total, interno.actividad_por_nombre('Poleras'), left('Venta N° ' || v.numero || ': ' || v_det, 300),
          coalesce(v.medio, 'transferencia'), v.comprador_nombre, 'comprobante', 'polera', v.id, v.comprobante_path, auth.uid())
  returning id into v_mov;
  update public.ventas_poleras set movimiento_id = v_mov where id = v.id;
  perform interno.respaldar_archivo_tesoreria(v.id, v.comprobante_path,
    'CENTRO_DE_PADRES/TESORERIA/VENTAS POLERAS/' || extract(year from v.fecha) || '/' || interno.mes_es(extract(month from v.fecha)::int),
    to_char(v.fecha, 'YYYY-MM-DD') || ' - Venta ' || v.numero || ' - ' || v.comprador_nombre || ' - $' || v.total);
  return v_mov;
end; $$;

-- Venta desde el panel (WhatsApp, en persona). p: {items:[{variante_id,cantidad}], comprador, telefono, curso,
--   fecha, medio, pagada (bool), entregada (bool), observacion, comprobante_path}
create or replace function public.registrar_venta_polera(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e jsonb; v_id uuid := gen_random_uuid(); v_total integer := 0; v_precio integer; v_tel text; v_num integer;
  v_pagada boolean := coalesce((p->>'pagada')::boolean, true);
  v_path text;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p->>'comprador', ''))) < 2 then raise exception 'VALIDACION: indique el nombre del comprador'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'VALIDACION: agregue al menos una polera'; end if;
  if nullif(trim(coalesce(p->>'telefono', '')), '') is not null then
    v_tel := interno.normalizar_telefono(p->>'telefono');
    if v_tel is null then raise exception 'VALIDACION: el teléfono no es válido'; end if;
  end if;
  if v_pagada and coalesce(p->>'medio', '') not in ('efectivo','transferencia','tarjeta','otro') then
    raise exception 'VALIDACION: indique cómo pagó';
  end if;
  v_path := interno.validar_archivo_tesoreria(p->>'comprobante_path', 'poleras');
  insert into public.ventas_poleras (id, fecha, comprador_nombre, comprador_telefono, curso, total, medio, estado, entregada, entregada_at,
                                     observacion, comprobante_path, registrado_por)
  values (v_id, coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Santiago')::date),
          regexp_replace(trim(p->>'comprador'), '\s+', ' ', 'g'), v_tel, nullif(trim(coalesce(p->>'curso', '')), ''), 1,
          case when v_pagada then p->>'medio' end, case when v_pagada then 'pagada' else 'pendiente_pago' end,
          coalesce((p->>'entregada')::boolean, false), case when coalesce((p->>'entregada')::boolean, false) then now() end,
          nullif(left(trim(coalesce(p->>'observacion', '')), 300), ''), v_path, auth.uid());
  for e in select * from jsonb_array_elements(p->'items') loop
    if coalesce((e->>'cantidad')::int, 0) <= 0 then continue; end if;
    select precio into v_precio from public.variantes where id = (e->>'variante_id')::uuid and activo;
    if v_precio is null then raise exception 'VALIDACION: producto no disponible'; end if;
    perform interno.mover_stock((e->>'variante_id')::uuid, -(e->>'cantidad')::int, 'venta', v_id, null);
    insert into public.ventas_poleras_items (venta_id, variante_id, cantidad, precio_unitario) values (v_id, (e->>'variante_id')::uuid, (e->>'cantidad')::int, v_precio);
    v_total := v_total + v_precio * (e->>'cantidad')::int;
  end loop;
  if v_total = 0 then raise exception 'VALIDACION: agregue al menos una polera'; end if;
  update public.ventas_poleras set total = v_total where id = v_id returning numero into v_num;
  if v_pagada then perform interno.ingreso_venta_polera(v_id); end if;
  return jsonb_build_object('id', v_id, 'numero', v_num, 'total', v_total);
end; $$;

create or replace function public.pagar_venta_polera(p_venta_id uuid, p_medio text, p_comprobante_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  select * into v from public.ventas_poleras where id = p_venta_id for update;
  if not found then raise exception 'VALIDACION: venta no encontrada'; end if;
  if v.estado <> 'pendiente_pago' then raise exception 'VALIDACION: la venta no está pendiente de pago'; end if;
  if coalesce(p_medio, '') not in ('efectivo','transferencia','tarjeta','otro') then raise exception 'VALIDACION: indique cómo pagó'; end if;
  update public.ventas_poleras set estado = 'pagada', medio = p_medio, updated_at = now(),
         comprobante_path = coalesce(interno.validar_archivo_tesoreria(p_comprobante_path, 'poleras'), comprobante_path)
   where id = v.id;
  perform interno.ingreso_venta_polera(v.id);
end; $$;

create or replace function public.entregar_venta_polera(p_venta_id uuid, p_entregada boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  update public.ventas_poleras set entregada = p_entregada, entregada_at = case when p_entregada then now() end, updated_at = now()
   where id = p_venta_id and estado <> 'anulada';
  if not found then raise exception 'VALIDACION: venta no encontrada o anulada'; end if;
end; $$;

create or replace function public.anular_venta_polera(p_venta_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.ventas_poleras%rowtype; i record;
begin
  perform interno.exigir_permiso('tesoreria.gestionar');
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'VALIDACION: indique el motivo'; end if;
  select * into v from public.ventas_poleras where id = p_venta_id for update;
  if not found then raise exception 'VALIDACION: venta no encontrada'; end if;
  if v.estado = 'anulada' then raise exception 'VALIDACION: la venta ya está anulada'; end if;
  for i in select variante_id, cantidad from public.ventas_poleras_items where venta_id = v.id loop
    perform interno.mover_stock(i.variante_id, i.cantidad, 'anulacion', v.id, trim(p_motivo));
  end loop;
  update public.ventas_poleras set estado = 'anulada', anulada_at = now(), anulada_por = auth.uid(), motivo_anulacion = trim(p_motivo), updated_at = now()
   where id = v.id;
  update public.movimientos set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = 'Venta de poleras anulada: ' || trim(p_motivo)
   where id = v.movimiento_id and anulado_at is null;
end; $$;

-- Lo que hay, lo vendido y lo pendiente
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
        'por_cobrar', coalesce(sum(total) filter (where estado = 'pendiente_pago'), 0),
        'por_entregar', count(*) filter (where estado <> 'anulada' and not entregada))
      from public.ventas_poleras where fecha between d and h),
    'stock_total', (select coalesce(sum(stock), 0) from public.variantes v join public.productos p on p.id = v.producto_id where p.activo and v.activo));
end; $$;

-- ---------------------------------------------------------------------
-- Pagos de rifas → libro de caja
-- ---------------------------------------------------------------------
create or replace function interno.tg_pago_rifa_a_caja() returns trigger
language plpgsql security definer set search_path = '' as $$
declare re record; v_act uuid;
begin
  if new.estado = 'aprobado' and (tg_op = 'INSERT' or old.estado is distinct from 'aprobado') then
    select r.codigo, ri.nombre as rifa, c.nombre as comprador,
           (select string_agg(n.numero::text, ', ' order by n.numero) from public.detalle_reservas d join public.numeros n on n.id = d.numero_id
             where d.reserva_id = r.id and d.activo) as numeros
      into re
      from public.reservas r join public.rifas ri on ri.id = r.rifa_id left join public.compradores c on c.id = r.comprador_id
     where r.id = new.reserva_id;
    v_act := interno.actividad_por_nombre(left('Rifa: ' || re.rifa, 80));
    insert into public.movimientos (fecha, tipo, monto, actividad_id, descripcion, medio, persona, documento, origen, referencia_id, registrado_por)
    values (coalesce(new.validado_at, now()) at time zone 'America/Santiago', 'ingreso', new.monto, v_act,
            left('Reserva ' || re.codigo || coalesce(' · N° ' || re.numeros, ''), 300),
            case new.metodo when 'efectivo' then 'efectivo' when 'webpay' then 'tarjeta' else 'transferencia' end,
            re.comprador, 'comprobante', 'rifa', new.id, new.validado_por);
  elsif tg_op = 'UPDATE' and old.estado = 'aprobado' and new.estado <> 'aprobado' then
    update public.movimientos set anulado_at = now(), anulado_por = coalesce(new.revertido_por, auth.uid()),
           motivo_anulacion = 'Pago de rifa ' || new.estado || coalesce(': ' || new.motivo, '')
     where origen = 'rifa' and referencia_id = new.id and anulado_at is null;
  end if;
  return new;
end; $$;
create trigger tg_pago_rifa_a_caja after insert or update of estado on public.pagos
  for each row execute function interno.tg_pago_rifa_a_caja();

-- Los ingresos de rifas sólo se corrigen desde Pagos (no se editan en la caja)
do $$ begin
  -- editar_movimiento / anular_movimiento ya rechazan origen 'cuota' y 'polera'; se agrega 'rifa'
  execute replace(replace(pg_get_functiondef('public.editar_movimiento(uuid, jsonb)'::regprocedure),
    $q$if m.origen in ('cuota','polera') then$q$, $q$if m.origen in ('cuota','polera','rifa') then$q$),
    'este ingreso viene de un pago; corrija o anule el pago', 'este ingreso viene de un pago (cuota, polera o rifa); corríjalo desde su pantalla');
  execute replace(replace(pg_get_functiondef('public.anular_movimiento(uuid, text)'::regprocedure),
    $q$if m.origen in ('cuota','polera') then$q$, $q$if m.origen in ('cuota','polera','rifa') then$q$),
    'este ingreso viene de un pago; anule el pago', 'este ingreso viene de un pago (cuota, polera o rifa); anúlelo desde su pantalla');
end $$;

-- ---------------------------------------------------------------------
-- Auditoría, RLS y privilegios
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['productos','variantes','ventas_poleras'] loop
    execute format('create trigger tg_auditoria after insert or update or delete on public.%I for each row execute function interno.tg_auditar()', t);
  end loop;
  foreach t in array array['productos','variantes','ventas_poleras','ventas_poleras_items','movimientos_stock'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.tiene_permiso(''tesoreria.ver''))', t || '_lectura', t);
  end loop;
end $$;
create trigger tg_sin_borrado before delete on public.ventas_poleras for each row execute function interno.tg_tesoreria_sin_borrado();

alter default privileges revoke execute on functions from public;
revoke execute on function
  interno.mover_stock(uuid, integer, text, uuid, text), interno.ingreso_venta_polera(uuid), interno.tg_pago_rifa_a_caja(),
  public.guardar_variante(jsonb), public.crear_tallas(text, jsonb, text), public.registrar_compra_poleras(jsonb),
  public.ajustar_stock(uuid, integer, text), public.registrar_venta_polera(jsonb), public.pagar_venta_polera(uuid, text, text),
  public.entregar_venta_polera(uuid, boolean), public.anular_venta_polera(uuid, text), public.resumen_poleras(date, date)
from public, anon;
grant execute on function
  public.guardar_variante(jsonb), public.crear_tallas(text, jsonb, text), public.registrar_compra_poleras(jsonb),
  public.ajustar_stock(uuid, integer, text), public.registrar_venta_polera(jsonb), public.pagar_venta_polera(uuid, text, text),
  public.entregar_venta_polera(uuid, boolean), public.anular_venta_polera(uuid, text), public.resumen_poleras(date, date)
to authenticated;
