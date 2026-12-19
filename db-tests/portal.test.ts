/** Portal del socio (RUT + clave) y tienda pública de poleras. */
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, servicio, sql, type Contexto } from './helpers';

let tesorera: Contexto;
let socioId = '';
let otroId = '';
const RUT = '11.111.111-1';
const ingresar = async (rut: string, clave: string, ip = '10.9.0.1') => (await como(anon(ip), 'select public.ingresar_socio($1, $2) as r', [rut, clave]))[0].r;

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Portal');
  [{ id: socioId }] = await como(tesorera, `select public.guardar_socio('{"numero":7001,"nombre":"Familia Portal","rut":"${RUT}","fecha_ingreso":"2025-03-01","telefono":"912345678"}') as id`);
  [{ id: otroId }] = await como(tesorera, `select public.guardar_socio('{"numero":7002,"nombre":"Familia Vecina","rut":"22.222.222-2","fecha_ingreso":"2025-03-01"}') as id`);
  await como(tesorera, `select public.registrar_pago_cuota($1, 10000, '2025-04-01', 'transferencia', 'cuota', 2025)`, [socioId]);
});

describe('Portal del socio', () => {
  let clave = '';
  let token = '';
  it('Tesorería crea el acceso con clave temporal; sin RUT no se puede', async () => {
    const [{ id: sinRut }] = await como(tesorera, `select public.guardar_socio('{"numero":7003,"nombre":"Familia Sin Rut"}') as id`);
    await esperaError(como(tesorera, 'select public.crear_acceso_socio($1)', [sinRut]), 'RUT');
    const [r] = await como(tesorera, 'select public.crear_acceso_socio($1) as r', [socioId]);
    clave = r.r.clave;
    expect(r.r.rut).toBe('11111111-1');
    expect(clave).toMatch(/^[a-z2-9]{8}$/);
    const [h] = await sql('select clave_hash from public.socios_acceso where socio_id = $1', [socioId]);
    expect(h.clave_hash).toMatch(/^\$2[aby]\$/); // bcrypt, nunca la clave en claro
    expect(h.clave_hash).not.toContain(clave);
  });

  it('ingresa con RUT (con o sin puntos) y la clave; mensajes iguales si falla', async () => {
    const malo = await ingresar(RUT, 'incorrecta');
    const noExiste = await ingresar('5.126.663-3', 'loquesea');
    expect(malo).toEqual({ ok: false, error: 'RUT o clave incorrectos.' });
    expect(noExiste).toEqual(malo);
    const r = await ingresar('11111111-1', clave);
    expect(r).toMatchObject({ ok: true, debe_cambiar: true, nombre: 'Familia Portal' });
    token = r.token;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const [s] = await sql('select count(*)::int n from public.socios_sesiones where token_hash = $1', [token]);
    expect(s.n).toBe(0); // sólo se guarda el hash
  });

  it('ve SU estado de cuenta (sin observaciones internas) y nada de otros', async () => {
    const [r] = await como(anon(), 'select public.portal_estado_cuenta($1) as r', [token]);
    expect(r.r.socio.numero).toBe(7001);
    expect(r.r.socio.observaciones).toBeNull();
    expect(r.r.anual[0]).toMatchObject({ anio: 2025, pagado: 10000 });
    expect(r.r.debe_cambiar).toBe(true);
    await esperaError(como(anon(), 'select public.portal_estado_cuenta($1)', ['0'.repeat(64)]), 'SESION_VENCIDA');
    await esperaError(como(anon(), 'select public.estado_cuenta_socio($1)', [otroId]), 'permission denied');
    await esperaError(como(anon(), 'select * from public.socios_acceso'), 'permission denied');
  });

  it('cambia la clave; la temporal deja de servir', async () => {
    await esperaError(como(anon(), 'select public.cambiar_clave_socio($1, $2, $3)', [token, 'mala', 'NuevaClave2027']), 'clave actual');
    await esperaError(como(anon(), 'select public.cambiar_clave_socio($1, $2, $3)', [token, clave, 'corta']), '8 caracteres');
    await como(anon(), 'select public.cambiar_clave_socio($1, $2, $3)', [token, clave, 'NuevaClave2027']);
    expect((await ingresar(RUT, clave)).ok).toBe(false);
    const r = await ingresar(RUT, 'NuevaClave2027');
    expect(r).toMatchObject({ ok: true, debe_cambiar: false });
    token = r.token;
  });

  it('bloqueo tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 5; i++) await ingresar('22.222.222-2', 'x', '10.9.0.2');
    // 7002 no tiene acceso: no se bloquea nada ni se revela
    await como(tesorera, 'select public.crear_acceso_socio($1)', [otroId]);
    for (let i = 0; i < 5; i++) await ingresar('22.222.222-2', 'mala', '10.9.0.3');
    await esperaError(ingresar('22.222.222-2', 'mala', '10.9.0.3'), 'ACCESO_BLOQUEADO');
  });

  it('informa un pago con comprobante (vía la función de subida); Tesorería lo aprueba con folio', async () => {
    await esperaError(como(anon(), `select public.informar_pago_socio($1, 10000, current_date, 'transferencia', '', 'portal/2026/x.jpg')`, [token]), 'permission denied');
    const [r] = await como(servicio, `select public.informar_pago_socio($1, 10000, current_date, 'transferencia', 'Cuota 2026', 'portal/2026/00000000-0000-0000-0000-000000000001.jpg') as r`, [token]);
    const [e] = await como(anon(), 'select public.portal_estado_cuenta($1) as r', [token]);
    expect(e.r.pagos.find((p: any) => p.id === r.r.id)).toMatchObject({ estado: 'pendiente', origen: 'portal' });
    expect(e.r.anual.find((a: any) => a.anio === 2026).pagado).toBe(0); // en revisión no cuenta
    const [lista] = await como(tesorera, 'select public.pagos_socios_por_revisar() as r');
    expect(lista.r.map((x: any) => x.numero)).toContain(7001);
    const [ap] = await como(tesorera, `select public.aprobar_pago_socio($1) as r`, [r.r.id]);
    expect(ap.r.imputado).toBe('2026');
    const [e2] = await como(anon(), 'select public.portal_estado_cuenta($1) as r', [token]);
    expect(e2.r.anual.find((a: any) => a.anio === 2026)).toMatchObject({ pagado: 10000, saldo: 0 });
    const [d] = await sql(`select carpeta_drive from public.respaldos_drive where entidad_id = $1`, [r.r.id]);
    expect(d.carpeta_drive).toBe('CENTRO_DE_PADRES/TESORERIA/SOCIOS/7001 - Familia Portal');
  });

  it('un pago informado se puede rechazar con motivo', async () => {
    const [r] = await como(servicio, `select public.informar_pago_socio($1, 5000, current_date, 'transferencia', '', 'portal/2026/00000000-0000-0000-0000-000000000002.jpg') as r`, [token]);
    await como(tesorera, `select public.rechazar_pago_socio($1, 'No llegó la transferencia')`, [r.r.id]);
    const [e] = await como(anon(), 'select public.portal_estado_cuenta($1) as r', [token]);
    expect(e.r.pagos.find((p: any) => p.id === r.r.id)).toMatchObject({ estado: 'rechazado', motivo_anulacion: 'No llegó la transferencia' });
  });

  it('un socio retirado pierde el acceso de inmediato', async () => {
    await como(tesorera, `select public.guardar_socio($1)`, [JSON.stringify({ id: socioId, numero: 7001, nombre: 'Familia Portal', rut: RUT, estado: 'retirado', fecha_retiro: '2026-12-01', fecha_ingreso: '2025-03-01' })]);
    await esperaError(como(anon(), 'select public.portal_estado_cuenta($1)', [token]), 'SESION_VENCIDA');
    expect((await ingresar(RUT, 'NuevaClave2027')).ok).toBe(false);
  });

  it('solicitud pública de acceso: Tesorería la asocia y obtiene la clave para enviar', async () => {
    await esperaError(como(anon('10.9.0.9'), `select public.solicitar_acceso_socio('Ana Nueva', '12.345.678-0', '912345678', '3°A', null)`), 'RUT');
    await como(anon('10.9.0.9'), `select public.solicitar_acceso_socio('Ana Nueva', '15.151.515-0', '9 8888 7777', '3°A', 'Soy socia desde 2024')`);
    const [q] = await sql(`select id from public.solicitudes_acceso where rut = '15151515-0'`);
    const [{ id: nueva }] = await como(tesorera, `select public.guardar_socio('{"numero":7004,"nombre":"Ana Nueva","fecha_ingreso":"2024-03-01"}') as id`);
    const [r] = await como(tesorera, 'select public.resolver_solicitud_acceso($1, $2) as r', [q.id, nueva]);
    expect(r.r).toMatchObject({ rut: '15151515-0', telefono: '+56988887777' });
    expect((await ingresar('15151515-0', r.r.clave, '10.9.0.10')).ok).toBe(true);
  });
});

describe('Tienda pública de poleras', () => {
  let varM = '';
  beforeAll(async () => {
    await como(tesorera, `select public.crear_tallas('Polera tienda', '[{"talla":"M","precio":10000},{"talla":"L","precio":11000}]')`);
    [{ id: varM }] = await sql(`select v.id from public.variantes v join public.productos p on p.id = v.producto_id where p.nombre = 'Polera tienda' and v.talla = 'M'`);
    await como(tesorera, 'select public.registrar_compra_poleras($1)', [JSON.stringify({ items: [{ variante_id: varM, cantidad: 3 }] })]);
  });

  it('catálogo público muestra disponibilidad (máx. 10) sin datos internos', async () => {
    const [r] = await como(anon(), 'select public.catalogo_poleras() as r');
    const p = r.r.productos.find((x: any) => x.nombre === 'Polera tienda');
    expect(p.variantes).toEqual([
      { id: varM, talla: 'M', color: '', precio: 10000, disponible: 3 },
      expect.objectContaining({ talla: 'L', disponible: 0 }),
    ]);
    await esperaError(como(anon(), 'select * from public.ventas_poleras'), 'permission denied');
  });

  it('pedido aparta stock; comprobante por código + celular; Tesorería aprueba y entra a caja', async () => {
    await esperaError(como(anon('10.8.0.1'), `select public.pedir_poleras($1, 'Comprador Web', '912', null)`, [JSON.stringify([{ variante_id: varM, cantidad: 1 }])]), 'celular');
    await esperaError(como(anon('10.8.0.1'), `select public.pedir_poleras($1, 'Comprador Web', '987654321', null)`, [JSON.stringify([{ variante_id: varM, cantidad: 4 }])]), 'SIN_STOCK');
    const [r] = await como(anon('10.8.0.1'), `select public.pedir_poleras($1, 'Comprador Web', '987654321', '2°B') as r`, [JSON.stringify([{ variante_id: varM, cantidad: 2 }])]);
    expect(r.r.codigo).toMatch(/^POL-[A-Z0-9]{6}$/);
    expect(r.r.total).toBe(20000);
    expect((await sql('select stock from public.variantes where id = $1', [varM]))[0].stock).toBe(1);
    await esperaError(como(anon(), `select public.consultar_pedido_polera($1, '911111111')`, [r.r.codigo]), 'PEDIDO_NO_ENCONTRADO');
    const [c] = await como(anon(), `select public.consultar_pedido_polera($1, '+56987654321') as r`, [r.r.codigo]);
    expect(c.r).toMatchObject({ estado: 'pendiente_pago', total: 20000 });
    await esperaError(como(anon(), `select public.registrar_comprobante_polera($1, '987654321', 'tienda/2026/x.jpg')`, [r.r.codigo]), 'permission denied');
    await como(servicio, `select public.registrar_comprobante_polera($1, '987654321', 'tienda/2026/00000000-0000-0000-0000-000000000003.jpg')`, [r.r.codigo]);
    const [v] = await sql('select id, estado, expira_at from public.ventas_poleras where codigo = $1', [r.r.codigo]);
    expect(v).toMatchObject({ estado: 'comprobante_enviado', expira_at: null });
    const [res] = await como(tesorera, 'select public.resumen_poleras() as r');
    expect(res.r.totales.por_revisar).toBe(1);
    await como(tesorera, 'select public.aprobar_pedido_polera($1)', [v.id]);
    const [m] = await sql(`select m.monto, m.origen from public.movimientos m join public.ventas_poleras x on x.movimiento_id = m.id where x.id = $1`, [v.id]);
    expect(m).toEqual({ monto: 20000, origen: 'polera' });
  });

  it('un pedido que vence sin comprobante devuelve el stock', async () => {
    const [r] = await como(anon('10.8.0.2'), `select public.pedir_poleras($1, 'Otro Comprador', '976543210', null) as r`, [JSON.stringify([{ variante_id: varM, cantidad: 1 }])]);
    expect((await sql('select stock from public.variantes where id = $1', [varM]))[0].stock).toBe(0);
    await sql(`update public.ventas_poleras set expira_at = now() - interval '1 minute' where codigo = $1`, [r.r.codigo]);
    await como(anon(), 'select public.catalogo_poleras()');
    expect((await sql('select stock from public.variantes where id = $1', [varM]))[0].stock).toBe(1);
    expect((await sql('select estado from public.ventas_poleras where codigo = $1', [r.r.codigo]))[0].estado).toBe('anulada');
  });
});

describe('Pedir acceso sólo con el RUT', () => {
  it('si el RUT es de un socio, la solicitud llega con su nombre y celular; si no, igual se registra para revisión', async () => {
    const t = await crearAdmin('tesorera', 'Tesorera Solicitud RUT');
    const rut = '9.876.543-3';
    await sql(`delete from public.socios where rut = '9876543-3'`);
    await como(t, `select public.guardar_socio($1)`, [JSON.stringify({ nombre: 'Socia Por Rut', rut, telefono: '+56988887777', fecha_ingreso: '2024-03-01' })]);
    await como(anon('10.9.9.1'), `select public.solicitar_acceso_rut($1, null)`, [rut]);
    const [q] = await sql(`select nombre, telefono, mensaje from public.solicitudes_acceso where rut = '9876543-3' and estado = 'pendiente'`);
    expect(q).toEqual({ nombre: 'Socia Por Rut', telefono: '+56988887777', mensaje: null });

    await como(anon('10.9.9.2'), `select public.solicitar_acceso_rut('11.222.333-9', '9 1111 2222')`);
    const [r] = await sql(`select nombre, telefono, mensaje from public.solicitudes_acceso where rut = '11222333-9' and estado = 'pendiente'`);
    expect(r).toMatchObject({ telefono: '+56911112222', mensaje: 'El RUT no está registrado como socio' });

    // un extraño escribe el RUT de la socia y SU celular: la solicitud conserva el celular registrado y avisa
    await sql(`update public.solicitudes_acceso set estado = 'descartada' where rut = '9876543-3'`);
    await como(anon('10.9.9.4'), `select public.solicitar_acceso_rut($1, '9 5555 4444')`, [rut]);
    const [x] = await sql(`select id, telefono, mensaje from public.solicitudes_acceso where rut = '9876543-3' and estado = 'pendiente'`);
    expect(x.telefono).toBe('+56988887777');
    expect(x.mensaje).toMatch(/otro celular: \+56955554444/);
    await esperaError(como(anon('10.9.9.3'), `select public.solicitar_acceso_rut('123', null)`), 'RUT no es válido');
  });
});
