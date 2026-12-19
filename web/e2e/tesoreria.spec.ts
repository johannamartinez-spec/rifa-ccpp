/**
 * Tesorería desde el celular: importar planilla de socios (ficticia), registrar un pago de cuota
 * con recibo y WhatsApp, registrar un egreso con foto y ver el resumen.
 */
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { deflateSync } from 'node:zlib';
import pg from 'pg';

const db = new pg.Pool({ host: 'localhost', user: 'postgres', database: 'rifa_e2e' });
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const CLAVE = 'Clave-de-prueba-2026!';
const Y = new Date().getFullYear();

/** PNG válido de 2000x1500 con ruido (pesa varios MB, como una foto de celular). */
function fotoGrande(): Buffer {
  const w = 2000, h = 1500, crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const trozo = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const crudo = Buffer.alloc((w * 3 + 1) * h); let s = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; crudo[y * (w * 3 + 1) + 1 + x] = (s >> 16) & 0xff; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo, { level: 1 })), trozo('IEND', Buffer.alloc(0))]);
}

test.describe.configure({ mode: 'serial' });
test.afterAll(async () => { await db.end(); });

async function ingresar(page: Page) {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByLabel(/^Contraseña/).fill(CLAVE);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
}

async function planillaFicticia(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [anio, filas] of [
    ['2024', [[1, 'FAMILIA PRUEBA UNO', 5000, 59, new Date('2024-10-07'), 'TRANSFERENCIA', null, new Date('2019-09-12')],
              [2, 'FAMILIA PRUEBA DOS', null, null, null, null, null, new Date('2019-09-12')],
              [3, 'VECINO DONANTE', 3000, 61, new Date('2024-11-02'), 'EFECTIVO', null, null]]],
    ['2025', [[1, 'FAMILIA PRUEBA UNO', 10000, 81, new Date('2025-04-30'), 'TRANSFERENCIA', null, new Date('2019-09-12')],
              [2, 'FAMILIA PRUEBA DOS', null, null, null, null, null, new Date('2019-09-12')]]],
  ] as const) {
    const ws = wb.addWorksheet(anio);
    ws.addRow(['Registro de socios']);
    ws.addRow(['N° Socio', 'Nombre Socio', `Año ${anio}`, 'FOLIO N°', 'Fecha de Pago', ' Tipo de Pago', 'Observaciones', 'fecha de incorporacion']);
    filas.forEach((f) => ws.addRow([...f]));
  }
  const ds = wb.addWorksheet('Datos socios');
  ds.addRow(['Registro de socios']);
  ds.addRow(['N° Socio', 'Estatus Socio', 'Nombre Socio', 'Nombre Alumno(s)', 'Curso(s) Alumno(s)']);
  ds.addRow([1, 'SOCIO ACTIVO', 'FAMILIA PRUEBA UNO', null, '3 BASICO']);
  ds.addRow([2, 'SOCIO ACTIVO', 'FAMILIA PRUEBA DOS', null, '1 MEDIO']);
  ds.addRow([3, 'NO SOCIO', 'VECINO DONANTE']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test('importar la planilla de socios desde el celular', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/tesoreria/importar');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'socios.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await planillaFicticia() });
  await expect(page.getByText('• 2 socios (2 activos, 0 retirados)')).toBeVisible();
  await expect(page.getByText('• 2 pagos de cuotas por $15.000')).toBeVisible();
  await expect(page.getByText('• 1 aportes de personas no socias por $3.000')).toBeVisible();
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByText(/2 socios nuevos .* 2 pagos · 1 aportes/)).toBeVisible();
});

test('registrar un pago de cuota con recibo y aviso por WhatsApp', async ({ page }) => {
  await q(`update public.socios set telefono = '+56911112222' where numero = 2`);
  await ingresar(page);
  await page.goto('/admin/socios');
  await page.getByRole('button', { name: /Con deuda/ }).click();
  await page.getByText('FAMILIA PRUEBA DOS').click();
  await expect(page.getByRole('heading', { name: 'FAMILIA PRUEBA DOS' })).toBeVisible();
  await expect(page.getByText('Pendiente', { exact: true })).toBeVisible(); // regularización 2022–2024 (sin pago en 2024)
  await expect(page.getByRole('link', { name: 'Recordar deuda' })).toHaveAttribute('href', /wa\.me\/56911112222\?text=/);
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  const deuda = 10000 * (Y - 2024);
  await expect(page.getByLabel('Monto')).toHaveValue(deuda.toLocaleString('es-CL'));
  await expect(page.getByLabel('N° recibo')).toHaveValue('82');
  await page.getByRole('button', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText('Pago registrado ✓')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute('href', /wa\.me\/56911112222\?text=.*Recibo%20N%C2%B0%2082.*portal%20del%20socio.*%2Fsocios/);
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Recibo PDF' }).click();
  expect((await descarga).suggestedFilename()).toBe('RECIBO_82.pdf');
  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByText(`${'$' + deuda.toLocaleString('es-CL')} · ${Array.from({ length: Y - 2024 }, (_, k) => `Cuota ${2025 + k}`).join(', ')}`)).toBeVisible();
  const [m] = await q(`select m.tipo, m.monto, m.medio from movimientos m join pagos_cuota p on p.movimiento_id = m.id where p.folio_recibo = 82`);
  expect(m).toEqual({ tipo: 'ingreso', monto: deuda, medio: 'efectivo' });
});

test('subir después el comprobante de un pago ya registrado', async ({ page }) => {
  await ingresar(page);
  const [s] = await q(`select id from socios where numero = 2`);
  await page.goto(`/admin/socios/${s.id}`);
  await page.getByRole('button', { name: 'Editar / subir comprobante' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('input[type=file]').setInputFiles({ name: 'transferencia.png', mimeType: 'image/png', buffer: fotoGrande() });
  await dlg.getByLabel('Observación').fill('Comprobante llegó después');
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('button', { name: 'Comprobante', exact: true })).toBeVisible();
  await expect(page.getByText('Comprobante llegó después')).toBeVisible();
  const [r] = await q(`select d.carpeta_drive from respaldos_drive d join pagos_cuota p on p.id = d.entidad_id where p.folio_recibo = 82`);
  expect(r.carpeta_drive).toBe('CENTRO_DE_PADRES/TESORERIA/SOCIOS/002 - FAMILIA PRUEBA DOS');
});

test('registrar un aporte en Socios y aportes con el folio siguiente del talonario', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/socios');
  await page.getByRole('tab', { name: 'Aportes' }).click();
  // numeración compartida con las cuotas: el aporte toma el siguiente folio libre
  const sig = Number((await q('select public.siguiente_folio_recibo() as n'))[0].n);
  await page.getByRole('button', { name: 'Registrar aporte' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel('N° recibo')).toHaveValue(String(sig));
  await dlg.getByLabel('Monto').fill('5000');
  await dlg.getByLabel('Nombre de quien aporta (vacío = anónimo)').fill('Vecina Aportante');
  await dlg.getByRole('button', { name: 'Efectivo' }).click();
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Aporte de $5.000 registrado')).toBeVisible();
  await expect(page.getByText(`N° ${sig}`)).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.locator('.MuiCard-root').filter({ hasText: 'Vecina Aportante' }).getByRole('button', { name: 'Recibo PDF' }).first().click();
  expect((await descarga).suggestedFilename()).toBe(`RECIBO_${sig}_APORTE.pdf`);
  // la próxima cuota sigue en el número siguiente
  expect(Number((await q('select public.siguiente_folio_recibo() as n'))[0].n)).toBe(sig + 1);
});

test('registrar un egreso con foto de la boleta', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/caja');
  await page.getByRole('button', { name: 'Egreso' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Monto').fill('12500');
  await dlg.getByLabel('Actividad').fill('Café literario 2026');
  await dlg.getByLabel('¿En qué se gastó?').fill('Vasos y servilletas');
  await dlg.getByRole('button', { name: 'Efectivo' }).click();
  const foto = fotoGrande();
  await dlg.locator('input[type=file]').setInputFiles({ name: 'boleta.png', mimeType: 'image/png', buffer: foto });
  await dlg.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Egreso de $12.500 registrado')).toBeVisible();
  await expect(page.getByText('Vasos y servilletas')).toBeVisible();
  // la actividad se busca escribiendo (sin tildes) y no se duplica
  await page.getByRole('button', { name: 'Egreso' }).click();
  const dlg2 = page.getByRole('dialog');
  await expect(dlg2.getByRole('button', { name: 'Café literario 2026' })).toBeVisible(); // usada recientemente
  await dlg2.getByLabel('Monto').fill('3000');
  await dlg2.getByLabel('Actividad').fill('cafe lit');
  await expect(page.getByRole('option', { name: 'Café literario 2026' })).toBeVisible();
  await dlg2.getByLabel('Actividad').fill('cafe literario 2026');
  await expect(dlg2.getByText('Se creará la actividad nueva')).toHaveCount(0);
  await dlg2.getByLabel('¿En qué se gastó?').fill('Azúcar');
  await dlg2.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Egreso de $3.000 registrado')).toBeVisible();
  expect((await q(`select count(*)::int n from actividades where lower(nombre) like 'caf%literario 2026'`))[0].n).toBe(1);
  await page.getByRole('button', { name: 'Egreso' }).click();
  await page.getByRole('dialog').getByLabel('Actividad').fill('Bingo 2027');
  await expect(page.getByRole('dialog').getByText('Se creará la actividad nueva «Bingo 2027»')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  const [r] = await q(`select d.carpeta_drive, d.nombre_archivo from respaldos_drive d join movimientos m on m.id = d.entidad_id where m.descripcion = 'Vasos y servilletas'`);
  const mes = new Date().toLocaleDateString('es-CL', { month: 'long', timeZone: 'America/Santiago' });
  expect(r.carpeta_drive.toLowerCase()).toBe(`centro_de_padres/tesoreria/caja/${Y}/${String(new Date().getMonth() + 1).padStart(2, '0')}-${mes}`);
  expect(r.nombre_archivo).toMatch(/EGRESO - \$12500 - Café literario 2026 - Vasos y servilletas\.jpg$/); // la foto se convirtió a JPEG
  const [mv] = await q(`select comprobante_path from movimientos where descripcion = 'Vasos y servilletas'`);
  const ruta = `tesoreria/${mv.comprobante_path}`;
  const archivo = await page.request.get(`http://localhost:54321/storage/v1/object/${ruta}`);
  const jpg = await archivo.body();
  expect([jpg[0], jpg[1]]).toEqual([0xff, 0xd8]); // JPEG
  let i = 2; while (i < jpg.length && !(jpg[i] === 0xff && jpg[i + 1] >= 0xc0 && jpg[i + 1] <= 0xc2)) i += 2 + jpg.readUInt16BE(i + 2);
  expect({ alto: jpg.readUInt16BE(i + 5), ancho: jpg.readUInt16BE(i + 7) }).toEqual({ alto: 1200, ancho: 1600 }); // reducida desde 2000x1500
});

test('resumen de tesorería con cuotas y saldo por actividad', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/tesoreria');
  await page.getByRole('button', { name: 'Todo' }).click();
  await expect(page.getByRole('cell', { name: 'Café literario 2026' })).toBeVisible();
  await expect(page.getByText(/\d+ activos · \d+ al día · \d+ con deuda · 2 con regularización pendiente · 0 retirados/)).toBeVisible();
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^TESORERIA_2019-01-01_\d{4}-\d{2}-\d{2}\.xlsx$/);
});

test('pasar a aportes a alguien que no es socio: sus pagos quedan como aportes con el mismo recibo', async ({ page }) => {
  const [s] = await q(`insert into socios (numero, nombre, fecha_ingreso) values ((select coalesce(max(numero), 0) + 1 from socios), 'Masnia Aportante', '2026-01-10') returning id`);
  await ingresar(page);
  await page.goto(`/admin/socios/${s.id}`);
  await page.getByRole('button', { name: 'Registrar pago' }).click();
  const dlg = page.getByRole('dialog');
  const folio = await dlg.getByLabel(/N° recibo/).inputValue();
  await dlg.getByLabel(/^Monto/).fill('10000');
  await dlg.getByRole('button', { name: /^Registrar/ }).click();
  await expect(page.getByText('Pago registrado')).toBeVisible();
  await page.getByRole('button', { name: 'Listo' }).click();

  await page.getByRole('button', { name: 'No es socio: pasar a aportes' }).click();
  await page.getByLabel('Motivo (queda en la bitácora)').fill('Es aportante, no socia');
  await page.getByRole('button', { name: 'Pasar a aportes' }).click();
  await expect(page.getByText('Masnia Aportante ahora figura en Aportes (1 aporte)')).toBeVisible();
  await expect(page.locator('.MuiCard-root').filter({ hasText: 'Masnia Aportante' }).first()).toBeVisible();
  const [m] = await q(`select origen, folio_recibo from movimientos where persona = 'Masnia Aportante'`);
  expect(m).toMatchObject({ origen: 'aporte', folio_recibo: Number(folio) });
  expect((await q(`select id from socios where id = $1`, [s.id])).length).toBe(0);
});
