/**
 * Rifa anual por listas: compra con el QR del folio, anotación de la familia y
 * confirmación de Tesorería. Mismo entorno local que flujo-completo.spec.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';

const db = new pg.Pool({ host: 'localhost', user: 'postgres', database: 'rifa_e2e' });
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const RIFA = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const CLAVE = 'Clave-de-prueba-2026!';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
let tokenCompra = '';
let tokenFamilia = '';

test.beforeAll(async () => {
  const previo = await q(`select token_compra, token_familia from public.talonarios where rifa_id = $1`, [RIFA]);
  if (previo.length) { tokenCompra = previo[0].token_compra; tokenFamilia = previo[0].token_familia; return; }
  await q(`insert into public.rifas (id, nombre, colegio, centro_padres, precio_numero, numero_inicial, numero_final, fecha_sorteo,
             bases, info_pago, minutos_reserva, modalidad, numeros_por_talonario, created_by)
           values ($1, 'Rifa Anual Ficticia', 'Colegio Ficticio E2E', 'CCPP Ficticio', 1000, 1, 20, now() + interval '30 days',
             'Bases ficticias.', 'Banco Ficticio cuenta 123', 30, 'talonarios', 10, '11111111-1111-1111-1111-111111111111')
           on conflict do nothing`, [RIFA]);
  const [v] = await q(`insert into public.vendedores (nombre, curso, tipo) values ('Martina Rojas Ficticia', '5°A', 'estudiante') returning id`);
  const [t] = await q(`insert into public.talonarios (rifa_id, vendedor_id, correlativo, numero_desde, numero_hasta)
                       values ($1, $2, 1, 1, 10) returning token_compra, token_familia`, [RIFA, v.id]);
  tokenCompra = t.token_compra; tokenFamilia = t.token_familia;
  await q(`update public.numeros set estado = 'asignado' where rifa_id = $1 and numero between 1 and 10`, [RIFA]);
  await q(`update public.rifas set estado = 'activa' where id = $1`, [RIFA]);
});
test.afterAll(async () => { await db.end(); });

async function ingresar(page: Page, email: string) {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel(/^Contraseña/).fill(CLAVE);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

test.describe.configure({ mode: 'serial' });

test('QR del folio: el comprador elige, reserva y sube comprobante', async ({ page }) => {
  await page.goto(`/f/${tokenCompra}`);
  await expect(page.getByRole('heading', { name: 'Rifa Anual Ficticia' })).toBeVisible();
  await expect(page.getByText('Martina R.')).toBeVisible();
  await expect(page.getByText('Rojas Ficticia')).toHaveCount(0); // no expone el apellido completo de la estudiante
  await page.getByRole('button', { name: 'Número 3', exact: true }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Nombre y apellido').fill('Rosa Tía Ficticia');
  await page.getByLabel('Celular').fill('9 5555 1111');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Reservar y pagar' }).click();
  await expect(page.getByText('¡Números reservados!')).toBeVisible();
  const codigo = (await page.getByTestId('codigo-reserva').textContent())!.trim();
  await page.locator('input[type=file]').setInputFiles({ name: 'comprobante.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Enviar comprobante' }).click();
  await expect(page.getByText(/Comprobante recibido|recibimos/i).first()).toBeVisible();
  const [r] = await q(`select re.estado, t.correlativo from reservas re join talonarios t on t.id = re.talonario_id where re.codigo = $1`, [codigo]);
  expect(r).toEqual({ estado: 'comprobante_enviado', correlativo: 1 });

  // el número ya no se ofrece en el folio
  await page.goto(`/f/${tokenCompra}`);
  await expect(page.getByRole('button', { name: 'Número 3, no disponible' })).toBeDisabled();
});

test('enlace de la familia: anota ventas en efectivo', async ({ page }) => {
  await page.goto(`/familia/${tokenFamilia}`);
  await expect(page.getByRole('heading', { name: 'Folio N° 1' })).toBeVisible();
  await expect(page.getByText('Martina Rojas Ficticia')).toBeVisible();
  await expect(page.getByText('Comprando por transferencia')).toBeVisible(); // el 3 del test anterior
  for (const [i, nombre] of [[1, 'Vecino Juan'], [2, 'Abuelo Pedro']] as const) {
    const fila = page.locator('.MuiCard-root').filter({ has: page.getByText(String(i), { exact: true }) });
    await fila.getByRole('button', { name: 'Vendido' }).click();
    await fila.getByLabel('Nombre del comprador').fill(nombre);
  }
  await page.getByRole('button', { name: /Guardar \(2 vendidos · \$2\.000\)/ }).click();
  await expect(page.getByText('Deben entregar $2.000 a Tesorería')).toBeVisible();
  expect((await q(`select numero from ventas_familia order by numero`)).map((x) => x.numero)).toEqual([1, 2]);
});

test('Tesorería aprueba el pago del QR y confirma el dinero de la familia', async ({ page }) => {
  await ingresar(page, 'tesorera@e2e.test');
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();

  // aprobar el comprobante del QR (flujo de pagos de siempre)
  await page.goto('/admin/pagos');
  await page.getByRole('row', { name: /Rosa Tía Ficticia/ }).click();
  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
  await expect(page.getByText('Pago aprobado', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // confirmar lo anotado por la familia
  await page.goto('/admin/talonarios');
  await page.getByLabel('Rifa').click();
  await page.getByRole('option', { name: /Rifa Anual Ficticia/ }).click();
  await page.getByLabel('Curso').first().click();
  await page.getByRole('option', { name: /5°A/ }).click();
  const fila = page.getByRole('row', { name: /Martina Rojas Ficticia/ });
  await expect(fila.getByText('2 anotados')).toBeVisible();
  await expect(fila.getByText('1 por QR')).toBeVisible();
  await expect(fila.getByRole('link', { name: 'Enviar enlace a la familia por WhatsApp' })).toHaveAttribute('href', new RegExp(`wa\\.me.*familia%2F${tokenFamilia}`));
  await fila.getByRole('button', { name: 'Rendir' }).click();
  await expect(page.getByText(/La familia anotó/)).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar dinero recibido' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirmar rendición' })).toContainText('$2.000');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText(/Rendición registrada: 2 vendidos/)).toBeVisible();

  expect((await q(`select numero, estado from numeros where rifa_id = $1 and numero <= 3 order by numero`, [RIFA])).map((x) => x.estado))
    .toEqual(['vendido', 'vendido', 'vendido']);
  const [rep] = await q(`select public.reporte_talonarios($1) as r`, [RIFA]).catch(() => [{ r: null }]);
  if (rep.r) expect(rep.r.totales.vendidos).toBe(3);
});
