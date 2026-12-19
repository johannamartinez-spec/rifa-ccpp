/** Carrusel de fotos en la página de inicio: la tesorera sube fotos desde el celular y el público las ve. */
import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

test.describe.configure({ mode: 'serial' });

/** PNG sólido mínimo (sin dependencias). */
function png(ancho: number, alto: number, [r, g, b]: [number, number, number]): Buffer {
  const crcTabla = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTabla[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const trozo = (tipo: string, datos: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo), datos]);
    const l = Buffer.alloc(4); l.writeUInt32BE(datos.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([l, t, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(ancho * 3).map((_, k) => [r, g, b][k % 3])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo('IHDR', ihdr),
    trozo('IDAT', deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)))), trozo('IEND', Buffer.alloc(0))]);
}

async function ingresar(page: Page) {
  await page.goto('/admin');
  await page.getByLabel('Correo').fill('tesorera@e2e.test');
  await page.getByLabel(/^Contraseña/).fill('Clave-de-prueba-2026!');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
}

test('la tesorera sube fotos para la portada y el público las ve en un carrusel', async ({ page }) => {
  // sin fotos, la portada no muestra carrusel
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Rifas solidarias' })).toBeVisible();
  await expect(page.locator('section[aria-roledescription="carrusel"]')).toHaveCount(0);

  await ingresar(page);
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await page.getByRole('button', { name: 'Administración', exact: true }).click();
  await page.getByRole('link', { name: 'Fotos de la portada' }).click();
  await expect(page.getByRole('heading', { name: 'Fotos de la portada' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles([
    { name: 'kermesse.png', mimeType: 'image/png', buffer: png(64, 36, [200, 60, 60]) },
    { name: 'acto.png', mimeType: 'image/png', buffer: png(64, 36, [60, 60, 200]) },
  ]);
  const textos = page.getByLabel('Texto sobre la foto (opcional)');
  await expect(textos).toHaveCount(2);
  await textos.first().fill('Kermesse 2026');
  await textos.first().blur();
  await page.waitForResponse((r) => r.url().includes('/rest/v1/fotos_portada') && r.request().method() === 'GET');

  // portada pública
  await page.goto('/');
  const carrusel = page.locator('section[aria-roledescription="carrusel"]');
  await expect(carrusel).toBeVisible();
  await expect(carrusel.getByText('Kermesse 2026')).toBeVisible();
  await expect(carrusel.locator('img')).toHaveCount(2);
  // en el celular la portada se pasa deslizando o con los puntos (las flechas sólo en computador)
  await carrusel.getByRole('button', { name: 'Ver foto 2 de 2' }).click();
  await expect(carrusel.getByRole('button', { name: 'Ver foto 2 de 2' })).toHaveAttribute('aria-current', 'true');

  // ocultar una foto: el público ve sólo la otra
  await page.goto('/admin/portada');
  await page.getByRole('checkbox', { name: 'Mostrar en la portada' }).nth(1).uncheck();
  await expect(page.getByText('Oculta', { exact: true })).toBeVisible();
  await page.goto('/');
  await expect(carrusel.locator('img')).toHaveCount(1);
  await expect(carrusel.getByRole('button', { name: /Ver foto/ })).toHaveCount(0);
});

test('la tesorera sube el logo del Centro de Padres y aparece arriba en la página', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/configuracion');
  await page.locator('input[type=file][accept^="image/png"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png(120, 120, [30, 90, 60]) });
  await expect(page.getByRole('img', { name: 'Logo actual' })).toBeVisible();
  await page.goto('/');
  const logo = page.locator('header img').first();
  await expect(logo).toHaveAttribute('src', /portada\/logo-/);
  await expect(logo).toBeVisible();
});
