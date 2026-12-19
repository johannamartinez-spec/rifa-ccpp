/** Inicio, menú por secciones y poleras desde el celular: tallas, compra, venta, entrega y caja. */
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';

const db = new pg.Pool({ host: 'localhost', user: 'postgres', database: 'rifa_e2e' });
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
test.describe.configure({ mode: 'serial' });
test.afterAll(async () => { await db.end(); });

async function ingresar(page: Page) {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByLabel(/^Contraseña/).fill('Clave-de-prueba-2026!');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
}

test('inicio con resumen general y menú ordenado por secciones', async ({ page }) => {
  await ingresar(page);
  for (const t of ['Caja', 'Socios y cuotas', 'Rifas', 'Poleras']) await expect(page.getByRole('heading', { name: t, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  for (const g of ['Tesorería', 'Poleras', 'Rifas', 'Administración']) await expect(page.getByRole('button', { name: g, exact: true })).toBeVisible();
  // Tesorería abierta; las demás secciones plegadas hasta tocarlas
  await expect(page.getByRole('link', { name: 'Libro de caja' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ventas y stock' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Poleras', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ventas y stock' })).toBeVisible();
  await page.getByRole('button', { name: 'Tesorería', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Libro de caja' })).toHaveCount(0);
  // se recuerda al volver
  await page.reload();
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await expect(page.getByRole('link', { name: 'Ventas y stock' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Libro de caja' })).toHaveCount(0);
});

test('crear tallas, recibir stock, vender, entregar y ver el ingreso en la caja', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/poleras');
  await page.getByRole('tab', { name: 'Stock y precios' }).click();
  await page.getByRole('button', { name: 'Agregar modelo o tallas' }).click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Tallas (separadas por coma)').fill('6, 8, M');
  await dlg.getByLabel('Mismo precio para todas').fill('9000');
  await dlg.getByRole('button', { name: 'Aplicar' }).click();
  await dlg.getByLabel('Talla M').fill('10000');
  await dlg.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByRole('heading', { name: 'Polera piqué · 0 en stock' })).toBeVisible();

  await page.getByRole('button', { name: 'Llegaron poleras (compra)' }).click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('8', { exact: true }).fill('5');
  await dlg.getByLabel('M', { exact: true }).fill('2');
  await dlg.getByLabel('Costo total (egreso)').fill('42000');
  await dlg.getByLabel('Proveedor').fill('Taller Ficticio');
  await dlg.getByRole('button', { name: 'Sumar al stock' }).click();
  await expect(page.getByRole('heading', { name: 'Polera piqué · 7 en stock' })).toBeVisible();

  await page.getByRole('button', { name: 'Venta' }).click();
  dlg = page.getByRole('dialog');
  await expect(dlg.getByText('agotada')).toBeVisible(); // talla 6 sin stock
  await dlg.getByRole('button', { name: 'Agregar Polera piqué 8' }).click();
  await dlg.getByRole('button', { name: 'Agregar Polera piqué 8' }).click();
  await dlg.getByRole('button', { name: 'Agregar Polera piqué M' }).click();
  await expect(dlg.getByText('Total: $28.000')).toBeVisible();
  await dlg.getByLabel('Nombre del comprador').fill('Apoderado Ficticio');
  await dlg.getByLabel('Celular (para WhatsApp)').fill('9 4444 3333');
  await dlg.getByRole('button', { name: 'Efectivo' }).click();
  await dlg.getByRole('button', { name: 'Registrar $28.000' }).click();
  await expect(page.getByText(/Venta N° \d+ registrada ✓/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute('href', /wa\.me\/56944443333\?text=.*talla%208/);
  await page.getByRole('button', { name: 'Listo' }).click();

  await page.getByRole('button', { name: /Por entregar \(1\)/ }).click();
  await page.getByRole('button', { name: 'Entregada', exact: true }).click();
  await expect(page.getByText('Marcada como entregada')).toBeVisible();
  await expect(page.getByRole('button', { name: /Por entregar \(0\)/ })).toBeVisible();

  const movs = await q(`select tipo, monto, origen from movimientos m join actividades a on a.id = m.actividad_id where a.nombre = 'Poleras' and m.anulado_at is null order by tipo`);
  expect(movs).toEqual([{ tipo: 'egreso', monto: 42000, origen: 'manual' }, { tipo: 'ingreso', monto: 28000, origen: 'polera' }]);

  await page.goto('/admin');
  await expect(page.getByText('Ventas', { exact: false }).filter({ hasText: '$28.000' })).toBeVisible();
});

test('la tesorera pone la tienda en mantención y la vuelve a abrir', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/poleras');
  await page.getByRole('checkbox', { name: 'Tienda web abierta' }).click();
  await expect(page.getByText('Tienda en mantención: no recibe pedidos nuevos')).toBeVisible();
  await page.goto('/tienda');
  await expect(page.getByRole('heading', { name: 'Tienda en mantención' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ya hice un pedido/ })).toBeVisible();
  await page.goto('/admin/poleras');
  await page.getByRole('checkbox', { name: 'Tienda en mantención' }).click();
  await expect(page.getByText('La tienda web vuelve a recibir pedidos')).toBeVisible();
  await page.goto('/tienda');
  await expect(page.getByRole('heading', { name: 'Poleras del colegio' })).toBeVisible();
});
