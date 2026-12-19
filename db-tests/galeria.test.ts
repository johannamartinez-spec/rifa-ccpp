/** Galería de fotos por álbum. */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Galería');
  presidenta = await crearAdmin('presidenta');
});

describe('Galería', () => {
  it('la tesorera crea álbumes con fotos; el público ve sólo los visibles y sus fotos', async () => {
    const [a] = await como(tesorera, `insert into public.galeria_albumes (titulo, fecha) values ('Kermesse 2026', '2026-11-20') returning id`);
    const [b] = await como(tesorera, `insert into public.galeria_albumes (titulo, activa) values ('Borrador', false) returning id`);
    await como(tesorera, `insert into public.galeria_fotos (album_id, path) values ($1, $2), ($3, $4)`, [a.id, `galeria/${randomUUID()}.jpg`, b.id, `galeria/${randomUUID()}.jpg`]);
    const albumes = (await como(anon(), 'select id from public.galeria_albumes')).map((r) => r.id);
    expect(albumes).toContain(a.id);
    expect(albumes).not.toContain(b.id);
    expect((await como(anon(), 'select id from public.galeria_fotos where album_id = $1', [b.id])).length).toBe(0);
    expect((await como(anon(), 'select id from public.galeria_fotos where album_id = $1', [a.id])).length).toBe(1);
    // al borrar el álbum se borran sus fotos
    await como(tesorera, 'delete from public.galeria_albumes where id = $1', [b.id]);
    expect((await como(tesorera, 'select id from public.galeria_fotos where album_id = $1', [b.id])).length).toBe(0);
  });

  it('el público y quien no tiene permiso no editan; las rutas deben estar en galeria/', async () => {
    await esperaError(como(anon(), `insert into public.galeria_albumes (titulo) values ('x y')`), /permission|row-level/);
    await esperaError(como(presidenta, `insert into public.galeria_albumes (titulo) values ('x y')`), /row-level/);
    const [a] = await como(tesorera, `insert into public.galeria_albumes (titulo) values ('Prueba ruta') returning id`);
    await esperaError(como(tesorera, `insert into public.galeria_fotos (album_id, path) values ($1, 'comprobantes/a.jpg')`, [a.id]), /check/);
    // cada foto puede llevar título y leyenda, que el público ve
    const [f] = await como(tesorera, `insert into public.galeria_fotos (album_id, path, titulo, leyenda) values ($1, $2, 'Juegos', 'Los cursos compitiendo en la tarde') returning id`, [a.id, `galeria/${randomUUID()}.jpg`]);
    const [v] = await como(anon(), 'select titulo, leyenda from public.galeria_fotos where id = $1', [f.id]);
    expect(v).toEqual({ titulo: 'Juegos', leyenda: 'Los cursos compitiendo en la tarde' });
    await esperaError(como(tesorera, `update public.galeria_fotos set leyenda = repeat('x', 301) where id = $1`, [f.id]), /check/);
  });
});
