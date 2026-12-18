/** Revista de actividades y aportes. */
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Revista');
  presidenta = await crearAdmin('presidenta');
});

describe('Revista', () => {
  it('trae las páginas del tríptico y el público ve sólo las visibles', async () => {
    const todas = await como(anon(), `select tipo, titulo from public.revista_paginas order by orden`);
    expect(todas.length).toBeGreaterThanOrEqual(9);
    expect(todas.some((p) => p.tipo === 'portada')).toBe(true);
    const id = crypto.randomUUID();
    const [p] = await como(tesorera, `insert into public.revista_paginas (titulo, activa, fotos) values ('Borrador', false, $1) returning id`, [[`revista/${id}.jpg`]]);
    expect((await como(anon(), 'select id from public.revista_paginas where id = $1', [p.id])).length).toBe(0);
    expect((await como(tesorera, 'select id from public.revista_paginas where id = $1', [p.id])).length).toBe(1);
  });

  it('sólo quien gestiona la configuración puede editar', async () => {
    await esperaError(como(anon(), `insert into public.revista_paginas (titulo) values ('x')`), /permission|row-level/);
    await esperaError(como(presidenta, `insert into public.revista_paginas (titulo) values ('x')`), /row-level/);
    expect((await como(presidenta, `update public.revista_paginas set titulo = 'x' returning id`)).length).toBe(0);
  });

  it('valida fotos, color y tipo', async () => {
    await esperaError(como(tesorera, `insert into public.revista_paginas (titulo, fotos) values ('x', array['comprobantes/a.jpg'])`), 'no válida');
    await esperaError(como(tesorera, `insert into public.revista_paginas (titulo, color) values ('x', 'negro')`), /check/);
    await esperaError(como(tesorera, `insert into public.revista_paginas (titulo, tipo) values ('x', 'otro')`), /check/);
  });
});
