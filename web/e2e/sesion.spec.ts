/** La sesión de la tesorera no se pierde por fallas momentáneas de conexión al consultar sus permisos. */
import { expect, test } from '@playwright/test';

test('una falla de conexión al revisar permisos no saca a la tesorera del panel', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByLabel(/^Contraseña/).fill('Clave-de-prueba-2026!');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();

  // las dos primeras consultas fallan (como al volver a la app con mala señal): se reintenta solo
  let fallas = 2;
  await page.route('**/rest/v1/rpc/mis_permisos', (r) => (fallas-- > 0 ? r.fulfill({ status: 503, body: '{}' }) : r.fallback()));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await expect(page).not.toHaveURL(/sin-acceso/);

  // sin conexión persistente: no dice "sin rol", ofrece reintentar y la sesión sigue abierta
  await page.unroute('**/rest/v1/rpc/mis_permisos');
  await page.route('**/rest/v1/rpc/mis_permisos', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.reload();
  await expect(page.getByText('No pudimos comprobar su acceso')).toBeVisible({ timeout: 15000 });
  await expect(page).not.toHaveURL(/sin-acceso/);
  await page.unroute('**/rest/v1/rpc/mis_permisos');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
});

test('la contraseña se puede mostrar para revisar si el navegador completó una antigua', async ({ page }) => {
  await page.goto('/admin/ingresar');
  const campo = page.getByLabel(/^Contraseña/);
  await campo.fill('clave-vieja');
  await expect(campo).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(campo).toHaveAttribute('type', 'text');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByText(/toque el ojo para revisarla/)).toBeVisible();
});
