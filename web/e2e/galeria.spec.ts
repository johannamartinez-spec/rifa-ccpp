/** Galería de fotos por álbum: la tesorera crea un álbum y sube fotos; el público lo recorre. */
import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

test.describe.configure({ mode: 'serial' });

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

test('la tesorera arma un álbum y el público lo recorre a pantalla completa', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/galeria');
  await page.getByRole('button', { name: 'Nuevo álbum' }).click();
  await page.getByLabel(/^Título/).fill('Kermesse 2026');
  await page.getByLabel('Fecha de la actividad').fill('2026-11-20');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Kermesse 2026' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: png(80, 60, [200, 80, 60]) },
    { name: 'b.png', mimeType: 'image/png', buffer: png(60, 90, [60, 120, 200]) },
    { name: 'c.png', mimeType: 'image/png', buffer: png(90, 60, [60, 160, 90]) },
  ]);
  await expect(page.getByText('3 fotos agregadas')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Foto \d$/ })).toHaveCount(3);
  await page.getByRole('button', { name: 'Usar foto 2 como portada' }).click();

  // título y leyenda de cada foto, avanzando con "Guardar y seguir"
  await page.getByRole('button', { name: 'Escribir título y leyenda de la foto 1' }).click();
  await page.getByRole('dialog').getByLabel('Título').fill('Juegos en el patio');
  await page.getByRole('dialog').getByLabel('Leyenda').fill('Los cursos de básica compitiendo en la tarde de juegos.');
  await page.getByRole('button', { name: 'Guardar y seguir' }).click();
  await expect(page.getByRole('dialog').getByText('Foto 2 de 3')).toBeVisible();
  await page.getByRole('dialog').getByLabel('Título').fill('Stand de comida');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Juegos en el patio')).toBeVisible();

  // el público: inicio → galería → álbum → visor
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Galería de fotos' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver toda la galería' }).click();
  await page.getByRole('link', { name: /Kermesse 2026/ }).click();
  await expect(page.getByText('3 fotos')).toBeVisible();
  await expect(page.getByText('Juegos en el patio')).toBeVisible();
  await page.getByRole('button', { name: /^Ver foto 1 de 3/ }).click();
  await expect(page.getByText('1 / 3')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Los cursos de básica compitiendo en la tarde de juegos.')).toBeVisible();
  await page.getByRole('button', { name: 'Foto siguiente' }).click();
  await expect(page.getByText('2 / 3')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();

  // ocultar el álbum: deja de verse en la galería pública
  await page.goto('/admin/galeria');
  await page.getByRole('link', { name: /Kermesse 2026/ }).click();
  await page.getByRole('button', { name: 'Editar datos' }).click();
  await page.getByLabel('Visible en la galería pública').uncheck();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.goto('/galeria');
  await expect(page.getByText('Pronto publicaremos las fotos')).toBeVisible();
});
