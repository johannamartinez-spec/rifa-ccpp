/**
 * Sitio público con tres puertas: rifa, tienda de poleras y portal del socio.
 * Compra de poleras con comprobante, socio que entra con RUT + clave e informa un pago,
 * y Tesorería que revisa todo desde el panel.
 */
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';

const db = new pg.Pool({ host: 'localhost', user: 'postgres', database: 'rifa_e2e' });
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
let clave = '';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  const [p] = await q(`insert into productos (nombre, orden) values ('Polera web', 9) on conflict do nothing returning id`);
  if (p) {
    await q(`insert into variantes (producto_id, talla, precio, stock, orden) values ($1, 'M', 12000, 4, 1), ($1, 'L', 12000, 0, 2)`, [p.id]);
    await q(`insert into socios (numero, nombre, rut, telefono, estado, fecha_ingreso) values (501, 'Familia Portal Ficticia', '11111111-1', '+56933332222', 'activo', '2025-03-01')`);
  }
});
test.afterAll(async () => { await db.end(); });

async function ingresar(page: Page) {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByLabel(/^Contraseña/).fill('Clave-de-prueba-2026!');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
}

test('portada pública con tres opciones; cualquiera compra poleras y sube el comprobante', async ({ page }) => {
  await page.goto('/');
  // inicio: quiénes somos (misión, visión, valores), rifas, uniformes, aportes y socios
  await expect(page.getByRole('heading', { name: 'Nuestro Centro de Padres' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Misión, visión y valores' })).toBeVisible();
  await expect(page.getByText('Trabajo en equipo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rifas solidarias' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Portal de socios/ })).toBeVisible();
  await page.getByRole('link', { name: /El monto que quieras/ }).click();
  await expect(page.getByRole('heading', { name: 'Aporta al Centro de Padres' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: /Poleras piqué y polo/ }).click();
  await expect(page.getByRole('heading', { name: 'Poleras del colegio' })).toBeVisible();
  await expect(page.getByText('Agotada').first()).toBeVisible();
  await page.getByRole('button', { name: 'Agregar Polera web M' }).click();
  await page.getByRole('button', { name: 'Agregar Polera web M' }).click();
  await expect(page.getByText('Total $24.000')).toBeVisible();
  await page.getByLabel('Nombre y apellido').fill('Vecina Compradora');
  await page.getByLabel('Celular').fill('9 7777 6666');
  await page.getByRole('button', { name: 'Confirmar pedido' }).click();
  const codigo = (await page.getByTestId('codigo-pedido').textContent())!.trim();
  expect(codigo).toMatch(/^POL-[A-Z0-9]{6}$/);
  await expect(page.getByText('Esperando comprobante')).toBeVisible();
  expect((await q(`select stock from variantes where talla = 'M' and precio = 12000`))[0].stock).toBe(2); // apartadas
  await page.locator('input[type=file]').setInputFiles({ name: 'transferencia.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Enviar comprobante' }).click();
  await expect(page.getByText('Comprobante en revisión')).toBeVisible();

  // vuelve a consultar con código + celular
  await page.goto('/tienda/pedido');
  await page.getByLabel('Código del pedido').fill(codigo);
  await page.getByLabel('Celular').fill('977776666');
  await page.getByRole('button', { name: 'Ver pedido' }).click();
  await expect(page.getByText('Recibimos su comprobante')).toBeVisible();
});

test('Tesorería ve lo pendiente en Inicio, aprueba el pedido web y da acceso al socio', async ({ page }) => {
  await ingresar(page);
  await expect(page.getByText('1 comprobante(s) de poleras')).toBeVisible();
  await page.goto('/admin/poleras');
  await expect(page.getByRole('button', { name: /Comprobantes por revisar \(1\)/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await expect(page.getByText('Pago aprobado: ingreso anotado en la caja')).toBeVisible();
  expect((await q(`select m.monto from movimientos m join ventas_poleras v on v.movimiento_id = m.id where v.origen = 'tienda'`))[0].monto).toBe(24000);

  const [s] = await q(`select id from socios where numero = 501`);
  await page.goto(`/admin/socios/${s.id}`);
  await expect(page.getByText('Sin acceso todavía')).toBeVisible();
  await page.getByRole('button', { name: 'Dar acceso' }).click();
  const dlg = page.getByRole('dialog');
  clave = (await dlg.locator('b').nth(1).textContent())!.trim();
  expect(clave).toMatch(/^[a-z2-9]{8}$/);
  await expect(dlg.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute('href', new RegExp(`wa\\.me/56933332222\\?text=.*${clave}`));
});

test('el socio entra con RUT y clave, crea su clave e informa un pago con comprobante', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Portal de socios/ }).click();
  await page.getByLabel('RUT').fill('11.111.111-1');
  await page.getByLabel('Clave').fill('equivocada');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText('RUT o clave incorrectos.')).toBeVisible();
  await page.getByLabel('Clave').fill(clave);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Cree su clave personal' })).toBeVisible();
  await page.getByLabel('Clave temporal').fill(clave);
  await page.getByLabel(/^Clave nueva/).fill('MiClaveSegura2027');
  await page.getByLabel('Repita la clave nueva').fill('MiClaveSegura2027');
  await page.getByRole('button', { name: 'Guardar clave' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Familia' })).toBeVisible();
  await expect(page.getByText(/Saldo pendiente: \$/)).toBeVisible();
  await page.getByRole('button', { name: 'Informar un pago' }).click();
  await page.getByLabel('Monto pagado').fill('10000');
  await page.locator('input[type=file]').setInputFiles({ name: 'cuota.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Recibimos su comprobante')).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('En revisión')).toBeVisible();
});

test('Tesorería aprueba el pago informado y el socio ve su recibo', async ({ page, browser }) => {
  await ingresar(page);
  await page.goto('/admin/socios');
  await expect(page.getByText('Familia Portal Ficticia (N° 501) informó $10.000')).toBeVisible();
  await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
  await page.getByRole('button', { name: 'Aprobar y emitir recibo' }).click();
  await expect(page.getByText('informó $10.000')).toHaveCount(0);

  const socio = await (await browser.newContext()).newPage();
  await socio.goto('/socios');
  await socio.getByLabel('RUT').fill('111111111');
  await socio.getByLabel('Clave').fill('MiClaveSegura2027');
  await socio.getByRole('button', { name: 'Ingresar' }).click();
  await expect(socio.getByText('Confirmado')).toBeVisible();
  const descarga = socio.waitForEvent('download');
  await socio.getByRole('button', { name: 'Recibo' }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^RECIBO_\d+\.pdf$/);

  // solicitud pública de acceso
  await socio.getByRole('button', { name: 'Salir' }).click();
  await socio.getByRole('link', { name: 'Solicitar acceso' }).click();
  // sólo con el RUT (el celular es opcional)
  await expect(socio.getByLabel(/^Nombre/)).toHaveCount(0);
  await socio.getByLabel(/^RUT/).fill('15.151.515-0');
  await socio.getByRole('button', { name: 'Pedir mi clave' }).click();
  await expect(socio.getByText('Tesorería revisará su solicitud')).toBeVisible();
  await page.reload();
  await expect(page.getByText('RUT 15151515-0 pide acceso al portal')).toBeVisible();
  await expect(page.getByText(/El RUT no está registrado como socio/)).toBeVisible();
});

test('cualquiera sube el comprobante de su aporte y la tesorera lo aprueba con recibo', async ({ page }) => {
  await q(`update configuraciones set valor = '"56911112222"' where clave = 'institucion.whatsapp'`);
  await page.goto('/aportar');
  await expect(page.getByRole('heading', { name: 'Aporta al Centro de Padres' })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar comprobante' }).click();
  await expect(page.getByText('Escribe tu nombre.')).toBeVisible();
  await page.getByLabel(/^Tu nombre/).fill('Vecino Generoso');
  await page.getByLabel(/^Tu celular/).fill('9 8765 4321');
  await page.getByLabel(/^Monto aportado/).fill('12000');
  await page.getByLabel('Mensaje (opcional)').fill('Para la kermesse');
  await page.locator('input[type=file]').setInputFiles({ name: 'aporte.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Enviar comprobante' }).click();
  await expect(page.getByText(/Gracias, Vecino Generoso! Recibimos tu comprobante/)).toBeVisible();
  // aviso a Tesorería por WhatsApp con el mensaje listo
  await expect(page.getByRole('link', { name: 'Avisar a Tesorería por WhatsApp' })).toHaveAttribute('href', /wa\.me\/56911112222\?text=.*Vecino%20Generoso/);

  await ingresar(page);
  await expect(page.getByRole('link', { name: /aporte\(s\) informados/ })).toBeVisible();
  await page.getByRole('link', { name: /aporte\(s\) informados/ }).click();
  await expect(page.getByText('Vecino Generoso informó un aporte de $12.000')).toBeVisible();
  await page.getByRole('button', { name: 'Aprobar' }).first().click();
  const folio = await page.getByLabel('N° de recibo').inputValue();
  await page.getByRole('dialog').getByRole('button', { name: 'Aprobar' }).click();
  await expect(page.getByText(`Aporte de Vecino Generoso aprobado con recibo N° ${folio}`)).toBeVisible();
  const [m] = await q(`select monto, persona, folio_recibo, comprobante_path from movimientos where origen = 'aporte' and persona = 'Vecino Generoso'`);
  expect(m).toMatchObject({ monto: 12000, folio_recibo: Number(folio) });
  expect(m.comprobante_path).toMatch(/^caja\//);
});
