-- Tesorería CCPP — 0029 Tienda de poleras en mantención (cerrada para pedidos nuevos)
insert into public.configuraciones (clave, valor, publica, descripcion) values
  ('poleras.tienda_abierta', 'true', true, 'Si la tienda web de poleras recibe pedidos nuevos'),
  ('poleras.mensaje_cerrada', '"Estamos actualizando la tienda. Vuelve pronto o escríbenos para hacer tu pedido."', true, 'Mensaje que se muestra con la tienda en mantención')
on conflict (clave) do nothing;

-- Con la tienda cerrada no se aceptan pedidos nuevos (los ya hechos pueden subir su comprobante)
do $$
declare v_def text; v_nuevo text;
begin
  v_def := pg_get_functiondef('public.pedir_poleras(jsonb, text, text, text)'::regprocedure);
  v_nuevo := replace(v_def, $q$begin
  perform set_config('app.actor', 'publico', true);$q$, $q$begin
  perform set_config('app.actor', 'publico', true);
  if coalesce((select valor = 'false'::jsonb from public.configuraciones where clave = 'poleras.tienda_abierta'), false) then
    raise exception 'VALIDACION: la tienda está en mantención; no recibe pedidos por ahora';
  end if;$q$);
  if v_nuevo = v_def then raise exception 'No se pudo agregar la mantención a pedir_poleras'; end if;
  execute v_nuevo;
end $$;
