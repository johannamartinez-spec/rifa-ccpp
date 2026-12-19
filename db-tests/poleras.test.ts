/** Poleras (stock, ventas, entregas, compras) y pagos de rifas en el libro de caja. */
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, crearRifaActiva, esperaError, reservaId, reservar, sql, subirComprobante, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
const v = async (talla: string, producto = 'Polera piqué') =>
  (await sql(`select v.id, v.stock, v.precio from public.variantes v join public.productos p on p.id = v.producto_id
              where p.nombre = $1 and v.talla = $2`, [producto, talla]))[0] as { id: string; stock: number; precio: number };

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Poleras');
  presidenta = await crearAdmin('presidenta');
});

describe('Catálogo y stock', () => {
  it('crea las tallas de un modelo con precio por talla', async () => {
    const tallas = [['4', 8000], ['6', 8000], ['8', 8500], ['10', 8500], ['12', 9000], ['14', 9000], ['16', 9500], ['S', 10000], ['M', 10000], ['L', 10000], ['XL', 10500], ['XXL', 11000]]
      .map(([talla, precio]) => ({ talla, precio }));
    const [r] = await como(tesorera, `select public.crear_tallas('Polera piqué', $1) as n`, [JSON.stringify(tallas)]);
    expect(r.n).toBe(12);
    const [r2] = await como(tesorera, `select public.crear_tallas('Polera piqué', $1) as n`, [JSON.stringify(tallas)]);
    expect(r2.n).toBe(0); // repetir no duplica
    await como(tesorera, `select public.crear_tallas('Polera polo', '[{"talla":"m","precio":12000}]')`);
    expect(await v('M', 'Polera polo')).toMatchObject({ precio: 12000, stock: 0 });
    await esperaError(como(tesorera, `select public.guardar_variante('{"producto":"Polera polo","talla":"M","precio":1}')`), 'ya existe');
  });

  it('una compra al proveedor suma stock y registra el egreso en la caja', async () => {
    const [r] = await como(tesorera, 'select public.registrar_compra_poleras($1) as r', [JSON.stringify({
      items: [{ variante_id: (await v('8')).id, cantidad: 10 }, { variante_id: (await v('M')).id, cantidad: 5 }, { variante_id: (await v('M', 'Polera polo')).id, cantidad: 3 }],
      costo: 120000, proveedor: 'Confecciones Ficticias', fecha: '2026-11-20', medio: 'transferencia' })]);
    expect(r.r.unidades).toBe(18);
    expect((await v('8')).stock).toBe(10);
    const [m] = await sql(`select m.tipo, m.monto, m.persona, a.nombre from public.movimientos m join public.actividades a on a.id = m.actividad_id where m.id = $1`, [r.r.movimiento_id]);
    expect(m).toEqual({ tipo: 'egreso', monto: 120000, persona: 'Confecciones Ficticias', nombre: 'Poleras' });
  });

  it('ajuste de inventario con motivo queda en el historial', async () => {
    const id = (await v('8')).id;
    await esperaError(como(tesorera, `select public.ajustar_stock($1, 9, '')`, [id]), 'motivo');
    await como(tesorera, `select public.ajustar_stock($1, 9, 'Conteo: una polera con falla')`, [id]);
    const [h] = await sql(`select cantidad, tipo, stock_final from public.movimientos_stock where variante_id = $1 order by id desc limit 1`, [id]);
    expect(h).toEqual({ cantidad: -1, tipo: 'ajuste', stock_final: 9 });
  });
});

describe('Ventas', () => {
  let ventaPend = '';
  let base: { ventas: number; unidades: number; recaudado: number; por_cobrar: number; por_entregar: number };
  beforeAll(async () => {
    const [r] = await como(tesorera, 'select public.resumen_poleras() as r');
    base = r.r.totales;
  });
  it('venta pagada: descuenta stock, usa el precio de cada talla y anota el ingreso', async () => {
    const [r] = await como(tesorera, 'select public.registrar_venta_polera($1) as r', [JSON.stringify({
      comprador: 'Apoderada Ficticia', telefono: '9 5555 4444', curso: '3°A', medio: 'efectivo', fecha: '2026-12-01',
      items: [{ variante_id: (await v('8')).id, cantidad: 2 }, { variante_id: (await v('M')).id, cantidad: 1 }] })]);
    expect(r.r.total).toBe(2 * 8500 + 10000);
    expect((await v('8')).stock).toBe(7);
    expect((await v('M')).stock).toBe(4);
    const [m] = await sql(`select m.tipo, m.monto, m.medio, m.origen, m.descripcion from public.movimientos m
                           join public.ventas_poleras x on x.movimiento_id = m.id where x.id = $1`, [r.r.id]);
    expect(m).toMatchObject({ tipo: 'ingreso', monto: 27000, medio: 'efectivo', origen: 'polera' });
    expect(m.descripcion).toContain('2 Polera piqué 8');
    await esperaError(como(tesorera, `select public.editar_movimiento((select movimiento_id from public.ventas_poleras where id = $1), '{"monto": 1}')`, [r.r.id]), 'pantalla');
  });

  it('sin stock suficiente no vende nada (ni descuenta otras tallas)', async () => {
    await esperaError(como(tesorera, 'select public.registrar_venta_polera($1)', [JSON.stringify({
      comprador: 'Otro Comprador', medio: 'efectivo',
      items: [{ variante_id: (await v('M')).id, cantidad: 1 }, { variante_id: (await v('8')).id, cantidad: 50 }] })]), /SIN_STOCK.*piqué talla 8.*quedan 7/);
    expect((await v('M')).stock).toBe(4);
  });

  it('venta por pagar: no entra a caja hasta que paga; luego se entrega', async () => {
    const [r] = await como(tesorera, 'select public.registrar_venta_polera($1) as r', [JSON.stringify({
      comprador: 'Pedido WhatsApp', pagada: false, items: [{ variante_id: (await v('M', 'Polera polo')).id, cantidad: 1 }] })]);
    ventaPend = r.r.id;
    expect((await sql('select movimiento_id, estado from public.ventas_poleras where id = $1', [ventaPend]))[0]).toEqual({ movimiento_id: null, estado: 'pendiente_pago' });
    await esperaError(como(tesorera, `select public.pagar_venta_polera($1, null)`, [ventaPend]), 'cómo pagó');
    await como(tesorera, `select public.pagar_venta_polera($1, 'transferencia')`, [ventaPend]);
    await como(tesorera, `select public.entregar_venta_polera($1, true)`, [ventaPend]);
    const [x] = await sql('select estado, entregada, movimiento_id is not null as caja from public.ventas_poleras where id = $1', [ventaPend]);
    expect(x).toEqual({ estado: 'pagada', entregada: true, caja: true });
  });

  it('anular devuelve el stock y anula el ingreso; no se borra', async () => {
    await como(tesorera, `select public.anular_venta_polera($1, 'Cambio de talla, se registra de nuevo')`, [ventaPend]);
    expect((await v('M', 'Polera polo')).stock).toBe(3);
    const [m] = await sql(`select m.anulado_at is not null as anulado from public.movimientos m join public.ventas_poleras x on x.movimiento_id = m.id where x.id = $1`, [ventaPend]);
    expect(m.anulado).toBe(true);
    await esperaError(sql('delete from public.ventas_poleras where id = $1', [ventaPend]), 'no se eliminan');
  });

  it('resumen: stock, vendidas, recaudado y por entregar', async () => {
    const [r] = await como(presidenta, 'select public.resumen_poleras() as r');
    const t = r.r.totales;
    expect({ ventas: t.ventas - base.ventas, unidades: t.unidades - base.unidades, recaudado: t.recaudado - base.recaudado,
      por_cobrar: t.por_cobrar - base.por_cobrar, por_entregar: t.por_entregar - base.por_entregar })
      .toEqual({ ventas: 1, unidades: 3, recaudado: 27000, por_cobrar: 0, por_entregar: 1 });
    expect(r.r.stock.find((s: any) => s.producto === 'Polera piqué' && s.talla === '8')).toMatchObject({ stock: 7, vendidas: 2 });
    expect(r.r.stock.filter((s: any) => ['Polera piqué', 'Polera polo'].includes(s.producto)).reduce((a: number, s: any) => a + s.stock, 0)).toBe(14);
  });

  it('permisos: la presidenta ve pero no vende; visitantes nada', async () => {
    await esperaError(como(presidenta, `select public.registrar_venta_polera('{"comprador":"X","items":[]}')`), 'SIN_PERMISO');
    await esperaError(como(anon(), 'select public.resumen_poleras()'), 'permission denied');
    await esperaError(como(anon(), 'select * from public.variantes'), 'permission denied');
  });
});

describe('Pagos de rifas en el libro de caja', () => {
  it('un pago aprobado anota el ingreso en la actividad de la rifa; revertirlo lo anula', async () => {
    const r = await crearRifaActiva(tesorera, { hasta: 10, precio: 2000 });
    const a = await reservar(r.id, [3, 4], undefined, { nombre: 'Compradora Rifa' });
    await subirComprobante(a.codigo, a.telefono);
    const id = await reservaId(a.codigo);
    await como(tesorera, 'select public.aprobar_pago($1)', [id]);
    const q = () => sql(`select m.monto, m.medio, m.persona, m.descripcion, m.anulado_at is not null as anulado, a.nombre as act
                         from public.movimientos m join public.actividades a on a.id = m.actividad_id
                         join public.pagos p on p.id = m.referencia_id where m.origen = 'rifa' and p.reserva_id = $1`, [id]);
    const [m] = await q();
    expect(m).toMatchObject({ monto: 4000, medio: 'transferencia', persona: 'Compradora Rifa', anulado: false, act: 'Rifa: Rifa de prueba' });
    expect(m.descripcion).toBe(`Reserva ${a.codigo} · N° 3, 4`);
    await esperaError(como(tesorera, `select public.anular_movimiento((select m.id from public.movimientos m join public.pagos p on p.id = m.referencia_id where p.reserva_id = $1), 'prueba')`, [id]), 'pantalla');
    await como(tesorera, `select public.revertir_pago($1, 'Transferencia devuelta por el banco', true)`, [id]);
    expect((await q())[0].anulado).toBe(true);
  });
});

describe('Tienda en mantención', () => {
  it('cerrada no acepta pedidos nuevos; abierta sí', async () => {
    await sql(`update public.configuraciones set valor = 'false' where clave = 'poleras.tienda_abierta'`);
    try {
      await esperaError(como(anon('10.7.7.1'), `select public.pedir_poleras('[]'::jsonb, 'Ana Pérez', '+56912340000', null)`), 'mantención');
    } finally {
      await sql(`update public.configuraciones set valor = 'true' where clave = 'poleras.tienda_abierta'`);
    }
    await esperaError(como(anon('10.7.7.2'), `select public.pedir_poleras('[]'::jsonb, 'Ana Pérez', '+56912340000', null)`), /^(?!.*mantención)/);
  });
});
