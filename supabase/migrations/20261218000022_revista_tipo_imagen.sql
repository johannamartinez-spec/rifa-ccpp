-- Tesorería CCPP — 0022 Asegura el tipo de página 'imagen' (tríptico) aunque 0021 se haya aplicado en su versión anterior
alter table public.revista_paginas drop constraint if exists revista_paginas_tipo_check;
alter table public.revista_paginas add constraint revista_paginas_tipo_check
  check (tipo in ('portada', 'actividad', 'contraportada', 'imagen'));
