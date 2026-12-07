/** Pruebas del modo talonarios (vendedores, asignación, rendición, anulación, reportes, sorteo). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, pool, reservar, reservaId, sql, subirComprobante, telefono, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto, auditor: Contexto;
let rifaId: string;
const T = (correlativo: number) => sql(`select * from public.talonarios where rifa_id = $1 and correlativo = $2`, [rifaId, correlativo]).then((r) => r[0]);
const estados = async (desde: number, hasta: number) =>
  (await sql(`select estado from public.numeros where rifa_id = $1 and numero between $2 and $3 order by numero`, [rifaId, desde, hasta])).map((r: any) => r.estado);
const rendir = (ctx: Contexto, talonario: string, vendidos: number[], devueltos: number[], monto: number, metodo: string | null = 'efectivo') =>
  como(ctx, `select public.registrar_rendicion($1, $2, $3, $4, $5, 'REC-1', null, '{}'::jsonb) as r`, [talonario, vendidos, devueltos, monto, metodo]).then((x) => x[0].r);

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Talonarios');
  presidenta = await crearAdmin('presidenta');
  auditor = await crearAdmin('auditor');
  const [r] = await como(tesorera, `
    insert into public.rifas (nombre, colegio, centro_padres, precio_numero, numero_inicial, numero_final, fecha_sorteo, bases, info_pago, modalidad, numeros_por_talonario)
    values ('Rifa Talonarios', 'Colegio Ficticio', 'CCPP Ficticio', 1000, 1, 10, now() + interval '20 days', 'Bases', 'Rendir a Tesorería', 'talonarios', 10)
    returning id`);
  rifaId = r.id;
});
afterAll(async () => { await pool.end(); });

describe('Vendedores', () => {
  it('importa estudiantes, profesores y funcionarios; informa filas inválidas y duplicadas', async () => {
    const filas = [
      ...Array.from({ length: 3 }, (_, i) => ({ nombre: `Estudiante Medio ${i + 1}`, curso: '1° Medio', tipo: 'Estudiante' })),
      ...Array.from({ length: 4 }, (_, i) => ({ nombre: `Estudiante Basico ${i + 1}`, curso: '2°B' })),
      ...Array.from({ length: 2 }, (_, i) => ({ nombre: `Párvulo Kinder ${i + 1}`, curso: 'Kínder A' })),
      { nombre: 'Profesora Ficticia Uno', curso: '', tipo: 'Docente' },
      { nombre: 'Funcionario Ficticio Uno', tipo: 'funcionario' },
      { nombre: 'X', curso: '1°A' },
      { nombre: 'Sin Curso Ficticio', curso: '' },
    ];
    const [r] = await como(tesorera, 'select public.importar_vendedores($1) as r', [JSON.stringify(filas)]);
    expect(r.r.nuevos).toBe(11);
    expect(r.r.errores).toHaveLength(2);
    const [r2] = await como(tesorera, 'select public.importar_vendedores($1) as r', [JSON.stringify(filas.slice(0, 3))]);
    expect(r2.r).toMatchObject({ nuevos: 0, existentes: 3 });
    const [p] = await sql(`select curso, tipo from public.vendedores where nombre = 'Profesora Ficticia Uno'`);
    expect(p).toEqual({ curso: 'Profesores', tipo: 'profesor' });
  });

  it('los nombres de vendedores no son visibles para visitantes ni para roles sin permiso', async () => {
    await esperaError(como(anon(), 'select * from public.vendedores'), 'permission denied');
    expect(await como(presidenta, 'select * from public.vendedores')).toHaveLength(0);
    await esperaError(como(presidenta, `select public.importar_vendedores('[]')`), 'SIN_PERMISO');
    await esperaError(como(anon(), `select public.importar_vendedores('[]')`), 'permission denied');
  });
});

describe('Asignación', () => {
  it('asigna 10 números correlativos por vendedor, en orden de curso, ampliando el rango', async () => {
    const [r] = await como(tesorera, 'select public.asignar_talonarios($1) as r', [rifaId]);
    expect(r.r).toMatchObject({ asignados: 11, desde: 1, hasta: 110 });
    const [rifa] = await sql('select numero_final from public.rifas where id = $1', [rifaId]);
    expect(rifa.numero_final).toBe(110);
    const orden = await sql(`select ve.curso, t.numero_desde from public.talonarios t join public.vendedores ve on ve.id = t.vendedor_id
                              where t.rifa_id = $1 order by t.correlativo`, [rifaId]);
    expect(orden.map((o: any) => o.curso)).toEqual(['Kínder A', 'Kínder A', '2°B', '2°B', '2°B', '2°B', '1° Medio', '1° Medio', '1° Medio', 'Profesores', 'Funcionarios']);
    expect(new Set(await estados(1, 110))).toEqual(new Set(['asignado']));
  });

  it('no repite asignaciones; un vendedor nuevo recibe el bloque siguiente', async () => {
    const [r] = await como(tesorera, 'select public.asignar_talonarios($1) as r', [rifaId]);
    expect(r.r.asignados).toBe(0);
    await como(tesorera, `select public.importar_vendedores('[{"nombre":"Estudiante Nuevo Ficticio","curso":"2°B"}]')`);
    const [r2] = await como(tesorera, 'select public.asignar_talonarios($1) as r', [rifaId]);
    expect(r2.r).toMatchObject({ asignados: 1, desde: 111, hasta: 120 });
  });

  it('los números de talonario no se pueden reservar online', async () => {
    await como(tesorera, `update public.rifas set estado = 'activa' where id = $1`, [rifaId]);
    await esperaError(reservar(rifaId, [5]), 'NUMEROS_NO_DISPONIBLES');
  });

  it('un talonario sin rendiciones se puede quitar (sus números quedan disponibles)', async () => {
    const t = await T(12);
    await como(tesorera, 'select public.quitar_talonario($1)', [t.id]);
    expect(new Set(await estados(111, 120))).toEqual(new Set(['disponible']));
  });
});

describe('Rendición', () => {
  it('rinde parcial: valida monto, números vendidos pasan a vendidos y pagados', async () => {
    const t = await T(3); // 2°B, números 21-30
    await esperaError(rendir(tesorera, t.id, [21, 22], [], 1500), 'MONTO_NO_CUADRA');
    await esperaError(rendir(tesorera, t.id, [21, 99], [], 2000), 'no pertenecen');
    await esperaError(rendir(tesorera, t.id, [21], [], 1000, null), 'efectivo o por transferencia');
    await esperaError(rendir(presidenta, t.id, [21], [], 1000), 'SIN_PERMISO');
    const r = await rendir(tesorera, t.id, [21, 22, 23, 24, 25, 26], [], 6000);
    expect(r.estado_talonario).toBe('rendido_parcial');
    expect(await estados(21, 30)).toEqual([...Array(6).fill('vendido'), ...Array(4).fill('asignado')]);
    const [pago] = await sql(`select p.estado, p.metodo, p.validado_por, re.estado as reserva from public.pagos p join public.reservas re on re.id = p.reserva_id where re.codigo = $1`, [r.reserva_codigo]);
    expect(pago).toMatchObject({ estado: 'aprobado', metodo: 'efectivo', validado_por: tesorera.sub, reserva: 'pagado' });
  });

  it('segunda rendición cierra el talonario; los devueltos quedan disponibles', async () => {
    const t = await T(3);
    await esperaError(rendir(tesorera, t.id, [21], [], 1000), 'ya fueron rendidos');
    await esperaError(rendir(tesorera, t.id, [27], [27], 1000), 'vendido y devuelto');
    const r = await rendir(tesorera, t.id, [27, 28, 29], [30], 3000, 'transferencia');
    expect(r.estado_talonario).toBe('rendido');
    expect(await estados(30, 30)).toEqual(['disponible']);
  });

  it('devolución total sin ventas', async () => {
    const t = await T(4);
    const r = await rendir(tesorera, t.id, [], [31, 32, 33, 34, 35, 36, 37, 38, 39, 40], 0, null);
    expect(r.estado_talonario).toBe('devuelto');
    expect(r.reserva_codigo).toBeNull();
  });

  it('anular una rendición devuelve los números al talonario y queda como ajuste', async () => {
    const t = await T(5); // 41-50
    await rendir(tesorera, t.id, [41, 42], [43], 2000);
    const [rend] = await sql('select id from public.rendiciones where talonario_id = $1', [t.id]);
    await esperaError(como(tesorera, `select public.anular_rendicion($1, 'corto')`, [rend.id]), 'mínimo 10');
    const [a] = await como(tesorera, `select public.anular_rendicion($1, 'Se registró en el talonario equivocado') as e`, [rend.id]);
    expect(a.e).toBe('entregado');
    expect(new Set(await estados(41, 50))).toEqual(new Set(['asignado']));
    await esperaError(sql('update public.rendiciones set monto = 1 where id = $1', [rend.id]), 'REGISTRO_INMUTABLE');
    await esperaError(sql('delete from public.rendiciones where id = $1', [rend.id]), 'REGISTRO_INMUTABLE');
    const [aj] = await como(tesorera, `select public.reporte('ajustes', $1) as r`, [rifaId]);
    expect(aj.r.some((x: any) => x.tipo === 'REVERSION')).toBe(true);
  });
});

describe('Reportes', () => {
  it('totales y conteo por curso cuadran; recaudación sólo con lo rendido', async () => {
    const [r] = await como(tesorera, 'select public.reporte_talonarios($1) as r', [rifaId]);
    const tot = r.r.totales;
    expect(tot).toMatchObject({ talonarios: 11, entregados: 110, vendidos: 9, devueltos: 11, monto_rendido: 9000 });
    expect(tot.pendientes).toBe(110 - 9 - 11);
    const basico = r.r.por_curso.find((c: any) => c.curso === '2°B');
    expect(basico).toMatchObject({ talonarios: 4, vendidos: 9, devueltos: 11, monto_rendido: 9000, talonarios_cerrados: 2 });
    expect(r.r.por_curso.map((c: any) => c.curso)).toEqual(['Kínder A', '2°B', '1° Medio', 'Profesores', 'Funcionarios']);
    expect(r.r.por_vendedor).toHaveLength(11);
    const [rec] = await como(tesorera, `select public.reporte('recaudacion', $1) as r`, [rifaId]);
    expect(Number(rec.r.total_confirmado)).toBe(9000);
    const [d] = await como(tesorera, 'select public.dashboard_resumen($1) as d', [rifaId]);
    expect(d.d.ventas_por_curso.find((c: any) => c.curso === '2°B').numeros).toBe(9);
  });

  it('presidenta ve el resumen por curso pero no los nombres de estudiantes', async () => {
    const [r] = await como(presidenta, 'select public.reporte_talonarios($1) as r', [rifaId]);
    expect(r.r.por_curso.length).toBeGreaterThan(0);
    expect(r.r.por_vendedor).toBeNull();
    await esperaError(como(presidenta, `select public.anular_rendicion(gen_random_uuid(), 'intento sin permiso')`), 'SIN_PERMISO');
  });
});

describe('Folios con QR y enlace de la familia', () => {
  const compra = (token: string, numeros: number[], tel = telefono()) =>
    como(anon(), `select public.reservar_desde_folio($1, $2, 'Abuela Compradora', $3) as r`, [token, numeros, tel]).then((x) => ({ ...x[0].r, telefono: tel }));

  it('el QR muestra el folio con nombre abreviado y sus números', async () => {
    const t = await T(6); // 2°B, 51-60
    const [f] = await como(anon(), 'select public.folio_compra($1) as f', [t.token_compra]);
    expect(f.f.correlativo).toBe(6);
    expect(f.f.vendedor).toMatch(/^Estudiante B\.$/);
    expect(f.f.numeros).toHaveLength(10);
    expect(f.f.numeros.every((n: any) => n.disponible)).toBe(true);
    await esperaError(como(anon(), 'select public.folio_compra($1)', ['no-existe']), 'FOLIO_NO_ENCONTRADO');
    await esperaError(como(anon(), 'select public.folio_compra($1)', [t.token_familia]), 'FOLIO_NO_ENCONTRADO');
    await esperaError(como(anon(), 'select public.folio_familia($1)', [t.token_compra]), 'FOLIO_NO_ENCONTRADO');
  });

  it('comprar desde el QR reserva sólo números del folio; si vence vuelven al folio', async () => {
    const t = await T(6);
    await esperaError(compra(t.token_compra, [61]), 'NUMEROS_NO_DISPONIBLES');
    const r = await compra(t.token_compra, [51, 52]);
    expect(r.folio).toBe(6);
    expect(await estados(51, 52)).toEqual(['reservado', 'reservado']);
    const [re] = await sql('select talonario_id from public.reservas where codigo = $1', [r.codigo]);
    expect(re.talonario_id).toBe(t.id);
    await esperaError(compra(t.token_compra, [52]), 'NUMEROS_NO_DISPONIBLES');
    await sql(`update public.reservas set expira_at = now() - interval '1 minute' where codigo = $1`, [r.codigo]);
    await sql('select interno.expirar_reservas()');
    expect(await estados(51, 52)).toEqual(['asignado', 'asignado']);
  });

  it('pago aprobado por QR suma al vendedor y a su curso', async () => {
    const t = await T(6);
    const r = await compra(t.token_compra, [51]);
    await subirComprobante(r.codigo, r.telefono);
    await como(tesorera, 'select public.aprobar_pago($1)', [await reservaId(r.codigo)]);
    expect(await estados(51, 51)).toEqual(['vendido']);
    expect((await T(6)).estado).toBe('rendido_parcial');
    const [rep] = await como(tesorera, 'select public.reporte_talonarios($1) as r', [rifaId]);
    const v = rep.r.por_vendedor.find((x: any) => x.correlativo === 6);
    expect(v).toMatchObject({ vendidos: 1, vendidos_qr: 1, monto_rendido: 1000, pendientes: 9 });
  });

  it('la familia anota ventas en efectivo; esos números ya no se ofrecen por QR', async () => {
    const t = await T(6);
    await esperaError(como(anon(), 'select public.reportar_ventas_familia($1, $2)', [t.token_familia, JSON.stringify([{ numero: 99, nombre: 'Tía Rosa' }])]), 'no pertenece');
    await esperaError(como(anon(), 'select public.reportar_ventas_familia($1, $2)', [t.token_familia, JSON.stringify([{ numero: 53, nombre: 'Tía Rosa', telefono: '123' }])]), 'teléfono');
    const [r] = await como(anon(), 'select public.reportar_ventas_familia($1, $2) as r', [t.token_familia, JSON.stringify([
      { numero: 51, nombre: 'Ya vendido' }, { numero: 53, nombre: 'Tía Rosa' }, { numero: 54, nombre: 'Vecino Juan', telefono: '9 1234 5678' },
    ])]);
    expect(r.r).toEqual({ anotados: 2, monto: 2000 });
    const [f] = await como(anon(), 'select public.folio_familia($1) as f', [t.token_familia]);
    const est = Object.fromEntries(f.f.numeros.map((n: any) => [n.numero, n.estado]));
    expect(est).toMatchObject({ 51: 'pagado_qr', 53: 'anotado', 54: 'anotado', 55: 'pendiente' });
    expect(f.f.numeros.find((n: any) => n.numero === 54).telefono).toBe('+56912345678');
    expect(f.f.token_compra).toBe(t.token_compra);
    const [q] = await como(anon(), 'select public.folio_compra($1) as f', [t.token_compra]);
    expect(q.f.numeros.filter((n: any) => n.disponible).map((n: any) => n.numero)).toEqual([52, 55, 56, 57, 58, 59, 60]);
    await esperaError(compra(t.token_compra, [53]), 'NUMEROS_NO_DISPONIBLES');
    await esperaError(como(anon(), 'select * from public.ventas_familia'), 'permission denied');
    expect(await como(tesorera, 'select numero from public.ventas_familia where talonario_id = $1 order by numero', [t.id])).toHaveLength(2);
    // corregir: la familia quita el 54
    const [r2] = await como(anon(), 'select public.reportar_ventas_familia($1, $2) as r', [t.token_familia, JSON.stringify([{ numero: 53, nombre: 'Tía Rosa' }])]);
    expect(r2.r.anotados).toBe(1);
  });

  it('Tesorería confirma lo anotado; la familia lo ve como rendido', async () => {
    const t = await T(6);
    await rendir(tesorera, t.id, [53], [], 1000);
    const [f] = await como(anon(), 'select public.folio_familia($1) as f', [t.token_familia]);
    expect(f.f.numeros.find((n: any) => n.numero === 53).estado).toBe('rendido');
    const [rep] = await como(tesorera, 'select public.reporte_talonarios($1) as r', [rifaId]);
    expect(rep.r.por_vendedor.find((x: any) => x.correlativo === 6)).toMatchObject({ vendidos: 2, vendidos_qr: 1, monto_rendido: 2000 });
  });

  it('un folio con ventas por QR no se puede quitar; regenerar enlaces invalida los anteriores', async () => {
    const t = await T(6);
    await esperaError(como(tesorera, 'select public.quitar_talonario($1)', [t.id]), 'ya tiene ventas');
    await como(tesorera, 'select public.regenerar_enlaces_folio($1)', [t.id]);
    await esperaError(como(anon(), 'select public.folio_compra($1)', [t.token_compra]), 'FOLIO_NO_ENCONTRADO');
    await esperaError(como(presidenta, 'select public.regenerar_enlaces_folio($1)', [t.id]), 'SIN_PERMISO');
  });
});

describe('Sorteo con talonarios', () => {
  it('sólo participan números rendidos; tras congelar no se aceptan rendiciones', async () => {
    await como(tesorera, 'select public.cerrar_ventas($1)', [rifaId]);
    const [p] = await como(tesorera, 'select public.congelar_padron($1, 1) as r', [rifaId]);
    expect(p.r.total_participantes).toBe(11);
    const part = await sql('select numero from public.participantes_sorteo where sorteo_id = $1 order by numero', [p.r.sorteo_id]);
    expect(part.map((x: any) => x.numero)).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 51, 53]);
    const t = await T(1);
    await esperaError(rendir(tesorera, t.id, [1], [], 1000), 'RIFA_PROTEGIDA');
  });
});
