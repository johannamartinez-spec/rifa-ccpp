/** Carrusel de fotos de la portada. */
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Portada');
  presidenta = await crearAdmin('presidenta');
});

describe('Fotos de la portada', () => {
  it('la tesorera agrega fotos; el público ve sólo las visibles', async () => {
    const id = crypto.randomUUID();
    const [a] = await como(tesorera, `insert into public.fotos_portada (path, titulo, orden) values ($1, 'Kermesse', 1) returning id`, [`portada/${id}.jpg`]);
    const [b] = await como(tesorera, `insert into public.fotos_portada (path, orden, activa) values ($1, 2, false) returning id`, [`portada/${id}-b.jpg`]);
    const publicas = (await como(anon(), 'select id from public.fotos_portada')).map((r) => r.id);
    expect(publicas).toContain(a.id);
    expect(publicas).not.toContain(b.id);
    expect((await como(tesorera, 'select id from public.fotos_portada where id = $1', [b.id])).length).toBe(1);
  });

  it('el público y quien no tiene permiso no pueden agregar ni cambiar fotos', async () => {
    await esperaError(como(anon(), `insert into public.fotos_portada (path) values ('portada/x.jpg')`), /permission|row-level/);
    await esperaError(como(presidenta, `insert into public.fotos_portada (path) values ('portada/y.jpg')`), /row-level/);
    const n = await como(presidenta, `update public.fotos_portada set activa = false returning id`);
    expect(n.length).toBe(0);
  });

  it('sólo acepta archivos de la carpeta portada', async () => {
    await esperaError(como(tesorera, `insert into public.fotos_portada (path) values ('comprobantes/x.jpg')`), /check/);
  });
});
