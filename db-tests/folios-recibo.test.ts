/** Folio de recibo compartido entre cuotas de socios y aportes (como el talonario físico). */
import { beforeAll, describe, expect, it } from 'vitest';
import { como, crearAdmin, esperaError, sql, type Contexto } from './helpers';

let tesorera: Contexto;
let socio = '';
const siguiente = async () => (await como(tesorera, 'select public.siguiente_folio_recibo() as n'))[0].n as number;

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Folios');
  [{ id: socio }] = await como(tesorera, `select public.guardar_socio('{"numero":8801,"nombre":"Familia Folio","fecha_ingreso":"2025-03-01"}') as id`);
});

describe('Folio compartido', () => {
  it('cuota 1880, aporte 1881, cuota siguiente propone 1882', async () => {
    await como(tesorera, `select public.registrar_pago_cuota($1, 10000, '2025-04-01', 'efectivo', 'cuota', 2025, 1880)`, [socio]);
    const [a] = await como(tesorera, 'select public.registrar_movimiento($1) as id', [JSON.stringify({ tipo: 'ingreso', origen: 'aporte', monto: 5000, persona: 'Vecina Generosa', folio_recibo: 1881 })]);
    const [m] = await sql('select folio_recibo, documento from public.movimientos where id = $1', [a.id]);
    expect(m).toEqual({ folio_recibo: 1881, documento: 'recibo' });
    expect(await siguiente()).toBeGreaterThanOrEqual(1882);
    expect(await siguiente()).toBe(Math.max(1882, await siguiente()));
  });

  it('no se puede repetir un folio entre cuotas y aportes', async () => {
    await esperaError(como(tesorera, `select public.registrar_pago_cuota($1, 10000, '2026-04-01', 'efectivo', 'cuota', 2026, 1881)`, [socio]), 'folio de recibo 1881 ya está usado');
    await esperaError(como(tesorera, 'select public.registrar_movimiento($1)', [JSON.stringify({ tipo: 'ingreso', origen: 'aporte', monto: 1000, folio_recibo: 1880 })]), 'folio de recibo 1880 ya está usado');
  });

  it('al anular, el folio queda libre; editar un aporte permite completar su folio', async () => {
    const [a] = await como(tesorera, 'select public.registrar_movimiento($1) as id', [JSON.stringify({ tipo: 'ingreso', origen: 'aporte', monto: 2000 })]);
    expect((await sql('select folio_recibo from public.movimientos where id = $1', [a.id]))[0].folio_recibo).toBeNull();
    await como(tesorera, `select public.editar_movimiento($1, '{"folio_recibo": 1883}')`, [a.id]);
    expect((await sql('select folio_recibo from public.movimientos where id = $1', [a.id]))[0].folio_recibo).toBe(1883);
    await como(tesorera, `select public.anular_movimiento($1, 'Recibo mal emitido')`, [a.id]);
    const [b] = await como(tesorera, 'select public.registrar_movimiento($1) as id', [JSON.stringify({ tipo: 'ingreso', origen: 'aporte', monto: 2000, folio_recibo: 1883 })]);
    expect(b.id).toBeTruthy();
  });

  it('los egresos no llevan folio de recibo', async () => {
    const [e] = await como(tesorera, 'select public.registrar_movimiento($1) as id', [JSON.stringify({ tipo: 'egreso', monto: 3000, actividad: 'Gastos generales', folio_recibo: 1890 })]);
    expect((await sql('select folio_recibo from public.movimientos where id = $1', [e.id]))[0].folio_recibo).toBeNull();
  });

  it('la importación conserva el folio de los aportes del historial (aunque se repita en los datos antiguos)', async () => {
    const [r] = await como(tesorera, 'select public.importar_historial_socios($1) as r', [JSON.stringify({
      aportes: [{ nombre: 'Aportante Historial', fecha: '2024-05-02', monto: 3000, folio: 61, medio: 'efectivo', observacion: 'Aporte planilla 2024' },
                { nombre: 'Otro Historial', fecha: '2024-05-03', monto: 3000, folio: 61, medio: 'efectivo', observacion: 'Folio repetido en papel' }] })]);
    expect(r.r.aportes).toBe(2);
    expect((await sql(`select folio_recibo from public.movimientos where persona = 'Aportante Historial'`))[0].folio_recibo).toBe(61);
  });
});

describe('Corregir pagos ya registrados', () => {
  it('a un pago de cuota se le agrega el comprobante después y se corrigen fecha, medio y folio', async () => {
    const [{ r }] = await como(tesorera, `select public.registrar_pago_cuota($1, 10000, '2026-05-01', 'efectivo', 'cuota', 2026, 1950) as r`, [socio]);
    const path = `cuotas/2026/${'00000000-0000-0000-0000-0000000019' + '50'}.jpg`;
    await esperaError(como(tesorera, 'select public.editar_pago_cuota($1, $2)', [r.id, JSON.stringify({ comprobante_path: path })]), 'no se encontró');
    await sql(`insert into storage.objects (bucket_id, name) values ('tesoreria', $1)`, [path]);
    await como(tesorera, 'select public.editar_pago_cuota($1, $2)', [r.id, JSON.stringify({ comprobante_path: path, fecha: '2026-05-03', medio: 'transferencia', folio_recibo: 1951, observacion: 'Transferencia BancoEstado' })]);
    const [p] = await sql('select fecha::text, medio, folio_recibo, observacion, comprobante_path, monto from public.pagos_cuota where id = $1', [r.id]);
    expect(p).toEqual({ fecha: '2026-05-03', medio: 'transferencia', folio_recibo: 1951, observacion: 'Transferencia BancoEstado', comprobante_path: path, monto: 10000 });
    const [m] = await sql('select m.fecha::text, m.medio, m.comprobante_path, m.descripcion from public.movimientos m join public.pagos_cuota p on p.movimiento_id = m.id where p.id = $1', [r.id]);
    expect(m).toEqual({ fecha: '2026-05-03', medio: 'transferencia', comprobante_path: path, descripcion: 'Cuota 2026 · recibo N° 1951' });
    const [d] = await sql('select carpeta_drive, nombre_archivo from public.respaldos_drive where storage_path = $1', [path]);
    expect(d).toEqual({ carpeta_drive: 'CENTRO_DE_PADRES/TESORERIA/SOCIOS/8801 - Familia Folio', nombre_archivo: '2026-05-03 - Cuota 2026 - $10000 - Recibo 1951.jpg' });
    await esperaError(como(tesorera, 'select public.editar_pago_cuota($1, $2)', [r.id, JSON.stringify({ folio_recibo: 1881 })]), 'ya está usado');
  });

  it('a una venta de poleras pagada se le adjunta el comprobante', async () => {
    await como(tesorera, `select public.crear_tallas('Polera folio', '[{"talla":"S","precio":5000}]')`);
    const [{ id: vid }] = await sql(`select v.id from public.variantes v join public.productos p on p.id = v.producto_id where p.nombre = 'Polera folio'`);
    await como(tesorera, 'select public.registrar_compra_poleras($1)', [JSON.stringify({ items: [{ variante_id: vid, cantidad: 1 }] })]);
    const [{ r }] = await como(tesorera, 'select public.registrar_venta_polera($1) as r', [JSON.stringify({ comprador: 'Compradora Folio', medio: 'efectivo', items: [{ variante_id: vid, cantidad: 1 }] })]);
    const path = 'poleras/2026/00000000-0000-0000-0000-000000001960.png';
    await sql(`insert into storage.objects (bucket_id, name) values ('tesoreria', $1)`, [path]);
    await como(tesorera, 'select public.editar_venta_polera($1, $2)', [r.id, JSON.stringify({ comprobante_path: path, medio: 'transferencia' })]);
    const [v] = await sql('select v.medio, v.comprobante_path, m.medio as medio_caja, m.comprobante_path as path_caja from public.ventas_poleras v join public.movimientos m on m.id = v.movimiento_id where v.id = $1', [r.id]);
    expect(v).toEqual({ medio: 'transferencia', comprobante_path: path, medio_caja: 'transferencia', path_caja: path });
  });
});
