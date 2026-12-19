/** Tesorería: socios, cuotas (sistema antiguo + anual), condonaciones, libro de caja, aportes e importación. */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, sql, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
const Y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric' }).format(new Date()));
const vencidoEsteAnio = new Date() > new Date(`${Y}-06-30T23:59:59-04:00`);
const id = async (numero: number) => (await sql('select id from public.socios where numero = $1', [numero]))[0].id as string;
const cuenta = async (numero: number, ctx: Contexto = tesorera) =>
  (await como(ctx, 'select public.estado_cuenta_socio($1) as c', [await id(numero)]))[0].c;
const pagar = (numero: number, monto: number, extra: Record<string, unknown> = {}) => id(numero).then((sid) =>
  como(tesorera, `select public.registrar_pago_cuota(p_socio_id => $1, p_monto => $2, p_fecha => $3::date, p_medio => 'transferencia',
                   p_concepto => $4, p_anio => $5::int, p_folio => $6::int) as r`,
    [sid, monto, extra.fecha ?? null, extra.concepto ?? 'cuota', extra.anio ?? null, extra.folio ?? null]).then((r) => r[0].r));

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Socios');
  presidenta = await crearAdmin('presidenta');
});

describe('Importación del historial', () => {
  it('carga socios, pagos históricos y aportes; es repetible sin duplicar', async () => {
    const datos = {
      socios: [
        { numero: 9001, nombre: 'Familia Antigua Uno', estado: 'activo', fecha_ingreso: '2019-09-12', cursos: '2 BASICO' },
        { numero: 9002, nombre: 'Familia Nueva Dos', estado: 'activo', fecha_ingreso: '2025-05-01' },
        { numero: 9003, nombre: 'Familia Retirada Tres', estado: 'retirado', fecha_ingreso: '2020-03-01', fecha_retiro: `${Y}-03-01` },
        { numero: 9004, nombre: 'Familia Al Dia Cuatro', estado: 'activo', fecha_ingreso: '2023-04-01' },
      ],
      pagos: [
        { numero: 9001, anio: 2022, monto: 5000, fecha: '2022-05-02', folio: 2, medio: 'efectivo' },
        { numero: 9001, anio: 2023, monto: 10000, fecha: '2023-12-15', folio: 38, medio: 'transferencia' },
        { numero: 9001, anio: 2025, monto: 10000, fecha: null, folio: 81 },
        { numero: 9004, anio: 2023, monto: 5000, fecha: '2023-06-01', folio: 40 },
        { numero: 9004, anio: 2024, monto: 5000, fecha: '2024-06-01', folio: 60 },
        { numero: 9999, anio: 2024, monto: 5000, fecha: '2024-06-01' },
      ],
      aportes: [{ nombre: 'Vecina Aportante', fecha: '2025-08-10', monto: 3000, actividad: 'Día del estudiante 2025', medio: 'transferencia' }],
    };
    const [r] = await como(tesorera, 'select public.importar_historial_socios($1) as r', [JSON.stringify(datos)]);
    expect(r.r).toMatchObject({ socios_nuevos: 4, pagos: 5, aportes: 1, duplicados: 0 });
    expect(r.r.errores).toHaveLength(1);
    expect(r.r.errores[0].error).toContain('9999');
    const [r2] = await como(tesorera, 'select public.importar_historial_socios($1) as r', [JSON.stringify(datos)]);
    expect(r2.r).toMatchObject({ socios_nuevos: 0, pagos: 0, aportes: 0, duplicados: 6 });
    // pago sin fecha: fin de año, marcado como estimado; el historial genera su ingreso en caja
    const [p] = await sql(`select fecha::text, fecha_estimada from public.pagos_cuota where clave_importacion like 'socio:9001:2025:%'`);
    expect(p).toEqual({ fecha: '2025-12-31', fecha_estimada: true });
    const [m] = await sql(`select count(*)::int as n, sum(monto)::int as t from public.movimientos where origen = 'cuota' and persona = 'Familia Antigua Uno'`);
    expect(m).toEqual({ n: 3, t: 25000 });
    const [a] = await sql(`select m.persona, a.nombre from public.movimientos m join public.actividades a on a.id = m.actividad_id where m.origen = 'aporte' and m.persona = 'Vecina Aportante'`);
    expect(a).toEqual({ persona: 'Vecina Aportante', nombre: 'Día del estudiante 2025' });
  });
});

describe('Estado de cuenta', () => {
  it('socio antiguo: conserva el historial, regularización por definir y deuda anual desde 2025', async () => {
    const c = await cuenta(9001);
    expect(c.antiguo.anios).toEqual([{ anio: 2022, pagado: 5000 }, { anio: 2023, pagado: 10000 }, { anio: 2024, pagado: 0 }]);
    expect(c.antiguo.anios_sin_pago).toEqual([2024]);
    expect(c.antiguo.regularizacion).toMatchObject({ estado: 'pendiente', monto: null, saldo: null });
    expect(c.anual.map((x: any) => [x.anio, x.valor, x.pagado])).toEqual(
      Array.from({ length: Y - 2024 }, (_, k) => [2025 + k, 10000, k === 0 ? 10000 : 0]));
    if (vencidoEsteAnio) {
      expect(c.anios_adeudados).toEqual(Array.from({ length: Y - 2025 }, (_, k) => 2026 + k));
      expect(c.deuda_vencida).toBe(10000 * (Y - 2025));
    }
    expect(c.al_dia).toBe(false);
  });

  it('socio que ingresó en 2025: sin regularización; retirado: no se cobra desde su retiro', async () => {
    const n = await cuenta(9002);
    expect(n.antiguo.regularizacion.estado).toBe('no_aplica');
    expect(n.anual.map((x: any) => x.anio)[0]).toBe(2025);
    const r = await cuenta(9003);
    expect(r.anual.map((x: any) => x.anio)).toEqual(Array.from({ length: Y - 2025 }, (_, k) => 2025 + k));
    expect(r.antiguo.hasta).toBe(2024);
  });

  it('socio con todo el sistema antiguo pagado no tiene regularización', async () => {
    expect((await cuenta(9004)).antiguo.regularizacion.estado).toBe('no_aplica');
  });
});

describe('Pagos de cuotas', () => {
  it('un pago se aplica al año más antiguo con saldo y puede adelantar el próximo; folio correlativo e ingreso en caja', async () => {
    const r = await pagar(9001, 10000 * (Y - 2025) + 5000);
    expect(r.folio).toBe(82);
    expect(r.imputado).toBe([...Array.from({ length: Y - 2025 }, (_, k) => 2026 + k), Y + 1].join(', '));
    const c = await cuenta(9001);
    expect(c.deuda_vencida).toBe(0);
    expect(c.al_dia).toBe(false); // falta la regularización
    const [m] = await sql(`select m.tipo, m.monto, a.nombre from public.movimientos m join public.actividades a on a.id = m.actividad_id
                           join public.pagos_cuota p on p.movimiento_id = m.id where p.id = $1`, [r.id]);
    expect(m).toEqual({ tipo: 'ingreso', monto: 10000 * (Y - 2025) + 5000, nombre: 'Cuotas sociales' });
  });

  it('no acepta más de lo adeudado ni años antiguos ni folios repetidos', async () => {
    await esperaError(pagar(9001, 20000), 'supera lo adeudado');
    await esperaError(pagar(9002, 5000, { anio: 2024 }), 'regularización');
    await esperaError(pagar(9002, 5000, { folio: 82 }), 'folio de recibo 82');
    await esperaError(pagar(9002, 5000, { concepto: 'regularizacion' }), 'no tiene años del sistema antiguo');
  });

  it('regularización: se define el monto, se paga y el socio queda al día', async () => {
    await como(tesorera, `select public.configurar_cuotas('[]'::jsonb, 10000, null)`);
    expect((await cuenta(9001)).antiguo.regularizacion).toMatchObject({ estado: 'pendiente', monto: 10000, saldo: 10000 });
    expect((await cuenta(9001)).deuda_total).toBe(10000);
    await pagar(9001, 4000, { concepto: 'regularizacion' });
    expect((await cuenta(9001)).antiguo.regularizacion).toMatchObject({ estado: 'pendiente', saldo: 6000 });
    await pagar(9001, 6000, { concepto: 'regularizacion' });
    const c = await cuenta(9001);
    expect(c.antiguo.regularizacion.estado).toBe('pagada');
    expect(c.al_dia).toBe(true);
  });

  it('anular un pago revierte la deuda y su ingreso en caja', async () => {
    const r = await pagar(9002, 10000, { anio: 2025 });
    expect((await cuenta(9002)).anual[0]).toMatchObject({ anio: 2025, pagado: 10000, saldo: 0 });
    await esperaError(como(tesorera, 'select public.anular_pago_cuota($1, $2)', [r.id, 'corto']), 'motivo');
    await como(tesorera, 'select public.anular_pago_cuota($1, $2)', [r.id, 'Transferencia rebotada por el banco']);
    expect((await cuenta(9002)).anual[0]).toMatchObject({ anio: 2025, pagado: 0, saldo: 10000 });
    const [m] = await sql('select m.anulado_at is not null as anulado from public.movimientos m join public.pagos_cuota p on p.movimiento_id = m.id where p.id = $1', [r.id]);
    expect(m.anulado).toBe(true);
    await esperaError(sql('delete from public.pagos_cuota where id = $1', [r.id]), 'no se eliminan');
  });

  it('condonar un año lo saca de la deuda; anular la condonación lo devuelve', async () => {
    const sid = await id(9002);
    await esperaError(como(tesorera, `select public.condonar($1, 'cuota', 2025, 'corto', 'Directiva')`, [sid]), 'motivo');
    const [c] = await como(tesorera, `select public.condonar($1, 'cuota', 2025, 'Acuerdo de directiva, acta 12', 'Directiva CCPP') as id`, [sid]);
    const cta = await cuenta(9002);
    expect(cta.anual[0]).toMatchObject({ anio: 2025, condonado: true, saldo: 0 });
    expect(cta.anios_adeudados).not.toContain(2025);
    await esperaError(como(tesorera, `select public.condonar($1, 'cuota', 2025, 'Acuerdo de directiva, acta 12', 'Directiva CCPP')`, [sid]), 'ya está condonado');
    await como(tesorera, 'select public.anular_condonacion($1)', [c.id]);
    expect((await cuenta(9002)).anual[0].condonado).toBe(false);
  });

  it('el resumen de socios muestra morosos y al día', async () => {
    const [r] = await como(presidenta, 'select public.socios_resumen() as r');
    const s = Object.fromEntries(r.r.filter((x: any) => x.numero >= 9001).map((x: any) => [x.numero, x]));
    expect(s[9001].al_dia).toBe(true);
    expect(s[9002].al_dia).toBe(false);
    expect(s[9002].anios_adeudados).toContain(2025);
    expect(s[9003].estado).toBe('retirado');
  });
});

describe('Libro de caja', () => {
  it('registra un egreso con actividad nueva y respalda la foto en Drive por año y mes', async () => {
    const path = `caja/${Y}/${randomUUID()}.jpg`;
    await esperaError(como(tesorera, `select public.registrar_movimiento($1)`, [JSON.stringify({ tipo: 'egreso', monto: 8000, actividad: 'Huerto', comprobante_path: path })]), 'no se encontró');
    await sql(`insert into storage.objects (bucket_id, name) values ('tesoreria', $1)`, [path]);
    const [r] = await como(tesorera, `select public.registrar_movimiento($1) as id`, [JSON.stringify({
      tipo: 'egreso', monto: 8000, fecha: `${Y}-12-03`, actividad: 'Huerto escolar', descripcion: 'Tierra de hojas', medio: 'efectivo', documento: 'boleta', comprobante_path: path })]);
    const [d] = await sql(`select carpeta_drive, nombre_archivo, tipo_evidencia from public.respaldos_drive where storage_path = $1`, [path]);
    expect(d).toEqual({ carpeta_drive: `CENTRO_DE_PADRES/TESORERIA/CAJA/${Y}/12-Diciembre`,
      nombre_archivo: `${Y}-12-03 - EGRESO - $8000 - Huerto escolar - Tierra de hojas.jpg`, tipo_evidencia: 'TESORERIA' });
    await como(tesorera, `select public.editar_movimiento($1, $2)`, [r.id, JSON.stringify({ monto: 8500, descripcion: 'Tierra de hojas x2' })]);
    expect((await sql('select monto from public.movimientos where id = $1', [r.id]))[0].monto).toBe(8500);
    await como(tesorera, `select public.anular_movimiento($1, 'Registrado dos veces')`, [r.id]);
    await esperaError(como(tesorera, `select public.editar_movimiento($1, '{"monto": 1}')`, [r.id]), 'anulado');
  });

  it('un aporte es un ingreso con nombre o anónimo; los ingresos de cuotas no se editan directo', async () => {
    const [a] = await como(tesorera, `select public.registrar_movimiento($1) as id`, [JSON.stringify({ tipo: 'ingreso', origen: 'aporte', monto: 2000 })]);
    const [m] = await sql(`select m.persona, a.nombre from public.movimientos m join public.actividades a on a.id = m.actividad_id where m.id = $1`, [a.id]);
    expect(m).toEqual({ persona: 'Anónimo', nombre: 'Aportes' });
    await esperaError(como(tesorera, `select public.registrar_movimiento($1)`, [JSON.stringify({ tipo: 'egreso', origen: 'aporte', monto: 2000 })]), 'un aporte es un ingreso');
    const [c] = await sql(`select id from public.movimientos where origen = 'cuota' limit 1`);
    await esperaError(como(tesorera, `select public.editar_movimiento($1, '{"monto": 1}')`, [c.id]), 'viene de un pago');
  });

  it('importa movimientos de una planilla sin duplicar', async () => {
    const filas = [
      { fecha: '2025-07-03', tipo: 'egreso', monto: 8000, actividad: 'Huerto escolar', descripcion: 'Tierra' },
      { fecha: '2025-07-09', tipo: 'egreso', monto: 79500, actividad: 'Deportes', descripcion: 'Malla vóley' },
      { fecha: '', tipo: 'egreso', monto: 1, actividad: 'X' },
      { fecha: '2025-07-03', tipo: 'egreso', monto: 8000, actividad: 'Huerto escolar', descripcion: 'Tierra' }, // segunda compra idéntica: es otro gasto
    ];
    const [r] = await como(tesorera, 'select public.importar_movimientos($1) as r', [JSON.stringify(filas)]);
    expect(r.r).toMatchObject({ importados: 3, duplicados: 0 });
    expect(r.r.errores).toEqual([{ fila: 3, error: 'falta la fecha' }]);
    const [r2] = await como(tesorera, 'select public.importar_movimientos($1) as r', [JSON.stringify(filas)]);
    expect(r2.r).toMatchObject({ importados: 0, duplicados: 3 });
    // agregar una tercera fila igual en una planilla actualizada: sólo entra la nueva
    const [r3] = await como(tesorera, 'select public.importar_movimientos($1) as r', [JSON.stringify([...filas, filas[0]])]);
    expect(r3.r).toMatchObject({ importados: 1, duplicados: 3 });
  });

  it('reporte por rango de fechas: ingresos, egresos, cuotas y saldo por actividad', async () => {
    const [r] = await como(presidenta, `select public.reporte_tesoreria('2025-07-01', '2025-07-31') as r`);
    expect(r.r.totales).toMatchObject({ ingresos: 0, egresos: 103500 });
    expect(r.r.por_actividad.map((x: any) => x.actividad).sort()).toEqual(['Deportes', 'Huerto escolar']);
    const [h] = await como(tesorera, `select public.reporte_tesoreria('2022-01-01', '2023-12-31') as r`);
    expect(h.r.totales.cuotas).toBe(20000); // 5000 + 10000 + 5000 del historial
    expect(h.r.cuotas_por_anio).toEqual([{ anio: '2022', monto: 5000, familias: 1 }, { anio: '2023', monto: 15000, familias: 2 }]);
    expect(h.r.socios.activos).toBeGreaterThanOrEqual(3);
  });
});

describe('Permisos', () => {
  it('presidenta consulta pero no modifica; visitantes no ven nada', async () => {
    await esperaError(como(presidenta, `select public.registrar_movimiento('{"tipo":"ingreso","monto":1000,"actividad":"X"}')`), 'SIN_PERMISO');
    await esperaError(como(presidenta, `select public.guardar_socio('{"nombre":"Hackeo"}')`), 'SIN_PERMISO');
    await esperaError(como(anon(), 'select public.socios_resumen()'), 'permission denied');
    await esperaError(como(anon(), 'select * from public.socios'), 'permission denied');
    expect(await como(presidenta, 'select id from public.movimientos limit 1')).toHaveLength(1);
  });

  it('un socio con cuenta ve sólo su ficha; si se retira, pierde el acceso', async () => {
    const uid = randomUUID();
    await sql('insert into auth.users (id, email) values ($1, $2)', [uid, `socio.${uid.slice(0, 6)}@socios.test`]);
    await sql('update public.socios set user_id = $1 where numero = 9002', [uid]);
    const socio: Contexto = { rol: 'authenticated', sub: uid, email: 'socio@socios.test', aal: 'aal1' };
    expect((await cuenta(9002, socio)).socio.numero).toBe(9002);
    expect((await cuenta(9002, socio)).socio.observaciones).toBeNull();
    await esperaError(cuenta(9001, socio), 'SIN_PERMISO');
    expect(await como(socio, 'select numero from public.socios')).toEqual([{ numero: 9002 }]);
    const pagos = await como(socio, 'select distinct socio_id from public.pagos_cuota');
    expect(pagos).toEqual([{ socio_id: await id(9002) }]);
    expect(await como(socio, 'select id from public.movimientos')).toEqual([]);
    await esperaError(como(socio, 'select public.socios_resumen()'), 'SIN_PERMISO');
    await como(tesorera, `select public.guardar_socio($1)`, [JSON.stringify({ id: await id(9002), numero: 9002, nombre: 'Familia Nueva Dos', estado: 'retirado', fecha_retiro: `${Y}-11-30`, fecha_ingreso: '2025-05-01' })]);
    await esperaError(cuenta(9002, socio), 'SIN_PERMISO');
    expect(await como(socio, 'select numero from public.socios')).toEqual([]);
  });

  it('guardar socio valida RUT, teléfono y número único', async () => {
    await esperaError(como(tesorera, `select public.guardar_socio('{"nombre":"Familia Rut Malo","rut":"12.345.678-0"}')`), 'RUT no es válido');
    const [r] = await como(tesorera, `select public.guardar_socio('{"nombre":"Familia Nueva Cinco","rut":"12.345.678-5","telefono":"9 8765 4321"}') as id`);
    const [s] = await sql('select numero, rut, telefono, estado from public.socios where id = $1', [r.id]);
    expect(s).toMatchObject({ rut: '12345678-5', telefono: '+56987654321', estado: 'activo' });
    expect(s.numero).toBeGreaterThan(9004);
    await esperaError(como(tesorera, `select public.guardar_socio('{"nombre":"Otra familia","rut":"12345678-5"}')`), 'ya existe');
  });
});

describe('Pasar a aportes a quien no es socio', () => {
  it('sus pagos quedan como aportes con el mismo recibo, la caja no cambia y sale de socios', async () => {
    const t = await crearAdmin('tesorera', 'Tesorera Conversión');
    const [{ guardar_socio: sid }] = await como(t, `select public.guardar_socio($1)`, [JSON.stringify({ nombre: 'Aportante Por Error', fecha_ingreso: '2026-03-01' })]);
    const folio = Number((await sql('select public.siguiente_folio_recibo() as n'))[0].n);
    await como(t, `select public.registrar_pago_cuota($1, 10000, '2026-04-21', 'transferencia', 'cuota', null, $2)`, [sid, folio]);
    const [antes] = await sql(`select coalesce(sum(monto), 0)::int s from public.movimientos where anulado_at is null and tipo = 'ingreso'`);

    await esperaError(como(t, `select public.convertir_socio_en_aportante($1, '')`, [sid]), 'motivo');
    const [{ convertir_socio_en_aportante: r }] = await como(t, `select public.convertir_socio_en_aportante($1, 'Es aportante, no socia')`, [sid]);
    expect(r).toMatchObject({ nombre: 'Aportante Por Error', aportes: 1, total: 10000 });

    const [m] = await sql(`select origen, persona, monto, folio_recibo, fecha::text from public.movimientos where persona = 'Aportante Por Error'`);
    expect(m).toEqual({ origen: 'aporte', persona: 'Aportante Por Error', monto: 10000, folio_recibo: folio, fecha: '2026-04-21' });
    const [despues] = await sql(`select coalesce(sum(monto), 0)::int s from public.movimientos where anulado_at is null and tipo = 'ingreso'`);
    expect(despues.s).toBe(antes.s);
    expect((await sql('select id from public.socios where id = $1', [sid])).length).toBe(0);
    // el borrado sigue prohibido fuera de la conversión
    await esperaError(sql(`delete from public.movimientos where persona = 'Aportante Por Error'`), 'no se eliminan');
  });
});
