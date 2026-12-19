-- Tesorería CCPP — 0026 Logo del Centro de Padres (lo sube la tesorera; se guarda en rifas-publico/portada/)
insert into public.configuraciones (clave, valor, publica, descripcion) values
  ('institucion.logo', 'null', true, 'Logo del Centro de Padres (ruta en el almacenamiento público)')
on conflict (clave) do nothing;
