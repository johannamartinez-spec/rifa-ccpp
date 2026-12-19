/** Aportes informados desde la web con comprobante: Tesorería los aprueba (pasan a la caja con folio) o rechaza. */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { anon, como, crearAdmin, esperaError, servicio, sql, telefono, type Contexto } from './helpers';

let tesorera: Contexto, presidenta: Contexto;
const archivo = async () => {
  const path = `caja/2026/${randomUUID()}.jpg`;
  await sql(`insert into storage.objects (bucket_id, name) values ('tesoreria', $1)`, [path]);
  return path;
};
const hoy = () => new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  tesorera = await crearAdmin('tesorera', 'Tesorera Aportes');
  presidenta = await crearAdmin('presidenta');
});

describe('Aportes informados en la web', () => {
  it('sólo la función de subida (service_role) puede informar; el público no', async () => {
    await esperaError(como(anon(), `select public.informar_aporte('Ana Pérez', '+56911112222', 5000, current_date, null, 'caja/2026/x.jpg')`), /permission/);
    await esperaError(como(tesorera, `select public.informar_aporte('Ana Pérez', '+56911112222', 5000, current_date, null, 'caja/2026/x.jpg')`), /permission/);
  });

  it('valida datos y exige que el archivo exista', async () => {
    const tel = telefono();
    await esperaError(como(servicio, `select public.informar_aporte('A', $1, 5000, current_date, null, $2)`, [tel, await archivo()]), 'nombre');
    await esperaError(como(servicio, `select public.informar_aporte('Ana Pérez', '123', 5000, current_date, null, $1)`, [await archivo()]), 'celular');
    await esperaError(como(servicio, `select public.informar_aporte('Ana Pérez', $1, 0, current_date, null, $2)`, [tel, await archivo()]), 'monto');
    await esperaError(como(servicio, `select public.informar_aporte('Ana Pérez', $1, 5000, current_date, null, $2)`, [tel, `caja/2026/${randomUUID()}.jpg`]), 'no se encontró');
  });

  it('la tesorera lo ve, lo aprueba y queda como aporte en la caja con folio y comprobante', async () => {
    const tel = telefono();
    const path = await archivo();
    const [{ informar_aporte: r }] = await como(servicio, `select public.informar_aporte('Juana Díaz', $1, 15000, $2::date, 'Para el patio', $3)`, [tel, hoy(), path]);
    const [{ aportes_por_revisar: lista }] = await como(tesorera, `select public.aportes_por_revisar()`);
    expect(lista.some((a: { id: string }) => a.id === r.id)).toBe(true);
    await esperaError(como(anon(), `select public.aportes_por_revisar()`), /permission/);

    await esperaError(como(presidenta, `select public.aprobar_aporte_informado($1)`, [r.id]), /permiso/i);
    const [{ aprobar_aporte_informado: ok }] = await como(tesorera, `select public.aprobar_aporte_informado($1)`, [r.id]);
    const [m] = await sql(`select origen, tipo, monto, persona, folio_recibo, comprobante_path from public.movimientos where id = $1`, [ok.movimiento_id]);
    expect(m).toMatchObject({ origen: 'aporte', tipo: 'ingreso', monto: 15000, persona: 'Juana Díaz', folio_recibo: ok.folio, comprobante_path: path });
    await esperaError(como(tesorera, `select public.aprobar_aporte_informado($1)`, [r.id]), 'ya fue revisado');
  });

  it('se puede rechazar con motivo, y frena el abuso desde un mismo celular', async () => {
    const tel = telefono();
    const ids: string[] = [];
    for (let k = 0; k < 3; k++) {
      const [{ informar_aporte: r }] = await como(servicio, `select public.informar_aporte('Pedro Soto', $1, 1000, current_date, null, $2)`, [tel, await archivo()]);
      ids.push(r.id);
    }
    await esperaError(como(servicio, `select public.informar_aporte('Pedro Soto', $1, 1000, current_date, null, $2)`, [tel, await archivo()]), 'en revisión');
    await como(tesorera, `select public.rechazar_aporte_informado($1, 'No llegó la transferencia')`, [ids[0]]);
    const [a] = await sql(`select estado, motivo from public.aportes_informados where id = $1`, [ids[0]]);
    expect(a).toEqual({ estado: 'rechazado', motivo: 'No llegó la transferencia' });
  });
});
