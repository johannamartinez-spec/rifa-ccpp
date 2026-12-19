-- Tesorería CCPP — 0032 Título y leyenda para cada foto de la galería
alter table public.galeria_fotos
  add column if not exists titulo  text check (char_length(titulo) <= 80),
  add column if not exists leyenda text check (char_length(leyenda) <= 300);
