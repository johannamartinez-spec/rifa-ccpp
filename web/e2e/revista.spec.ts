/** Revista de actividades: el público la hojea y la tesorera la edita desde el celular. */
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

const revista = (page: Page) => page.locator('[aria-roledescription="revista"]');

test('el público hojea la revista desde la portada del sitio', async ({ page }) => {
  // la revista se hojea al final del inicio, sin salir de la página
  await page.goto('/');
  await expect(revista(page)).toContainText('Centro de Padres y Madres El Sol');
  await page.getByRole('button', { name: 'Página siguiente' }).click();
  await expect(revista(page)).toContainText('Café literario');
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.goto('/revista');
  await expect(revista(page)).toContainText('Centro de Padres y Madres El Sol');
  await page.getByRole('button', { name: 'Página siguiente' }).click();
  await expect(revista(page)).toContainText('Café literario');
  await expect(page).toHaveURL(/p=2/);
  // deslizar con el dedo hacia la izquierda avanza
  const caja = (await revista(page).boundingBox())!;
  await revista(page).dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: caja.x + caja.width * 0.8, clientY: caja.y + 100 }] });
  await revista(page).dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: caja.x + caja.width * 0.2, clientY: caja.y + 100 }] });
  await expect(revista(page)).toContainText('Apoyo a cursos');
  // enlace directo a una página
  await page.goto('/revista?p=9');
  await expect(revista(page)).toContainText('Hazte socio');
  await expect(revista(page).getByRole('link', { name: 'Quiero ser socio' })).toBeVisible();
});

test('la tesorera agrega fotos a una página, crea otra y oculta una', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/revista');
  await expect(page.getByRole('heading', { name: 'Revista' })).toBeVisible();

  // editar "Apoyo en deportes": fotos y dato destacado
  await page.getByRole('button', { name: 'Editar' }).nth(4).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByLabel('Título')).toHaveValue('Apoyo en deportes');
  await dialogo.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: png(80, 60, [200, 80, 60]) },
    { name: 'b.png', mimeType: 'image/png', buffer: png(60, 60, [60, 120, 200]) },
    { name: 'c.png', mimeType: 'image/png', buffer: png(60, 80, [60, 160, 90]) },
  ]);
  await expect(dialogo.getByText('Fotos (3 de 6)')).toBeVisible();
  await dialogo.getByLabel('Dato destacado (opcional)').fill('Camisetas para 3 disciplinas');
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialogo).toBeHidden();

  // nueva página: queda antes de la contraportada
  await page.getByRole('button', { name: 'Nueva página' }).click();
  await dialogo.getByLabel('Título').fill('Kermesse 2026');
  await dialogo.getByLabel('Texto').fill('Una tarde de juegos y comida.\n\n- Juegos para todas las edades\n- Venta de completos');
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialogo).toBeHidden();

  // ocultar "Venta de uniformes"
  await page.getByRole('checkbox', { name: 'Mostrar Venta de uniformes en la revista' }).uncheck();

  await page.goto('/revista?p=4');
  await expect(revista(page)).toContainText('Apoyo en deportes');
  await expect(revista(page).locator('img')).toHaveCount(3);
  await expect(revista(page)).toContainText('Camisetas para 3 disciplinas');
  await page.goto('/revista?p=8');
  await expect(revista(page)).toContainText('Kermesse 2026');
  await page.goto('/revista?p=9');
  await expect(revista(page)).toContainText('Hazte socio');
  await expect(page.getByText('Página 9 de 9')).toBeVisible();
});

/** Imagen apaisada con tres franjas de colores (una "cara" de tríptico). */
function cara(colores: [number, number, number][]): Buffer {
  const ancho = 300, alto = 140;
  const crcTabla = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTabla[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const trozo = (tipo: string, datos: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo), datos]);
    const l = Buffer.alloc(4); l.writeUInt32BE(datos.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([l, t, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  const fila = Buffer.alloc(1 + ancho * 3);
  for (let x = 0; x < ancho; x++) { const c = colores[Math.min(2, Math.floor(x / (ancho / 3)))]; fila.set(c, 1 + x * 3); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo('IHDR', ihdr),
    trozo('IDAT', deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)))), trozo('IEND', Buffer.alloc(0))]);
}

test('la tesorera sube el tríptico y queda como 6 páginas para hojear y ampliar', async ({ page }) => {
  await ingresar(page);
  await page.goto('/admin/revista');
  await page.getByRole('button', { name: 'Subir tríptico' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.locator('input[type=file]').setInputFiles([
    { name: 'exterior.png', mimeType: 'image/png', buffer: cara([[200, 0, 0], [0, 200, 0], [0, 0, 200]]) },
    { name: 'interior.png', mimeType: 'image/png', buffer: cara([[250, 250, 0], [0, 250, 250], [250, 0, 250]]) },
  ]);
  await expect(dialogo.getByText('Así quedarán las páginas (6)')).toBeVisible();
  await dialogo.getByLabel(/Ocultar las demás páginas/).check();
  await dialogo.getByRole('button', { name: 'Agregar a la revista' }).click();
  await expect(dialogo).toBeHidden();

  await page.goto('/revista');
  await expect(page.getByText('Página 1 de 6')).toBeVisible();
  // la primera página es la portada: el tercio derecho de la cara exterior (azul)
  const src = await page.locator('[aria-roledescription="revista"] img').first().getAttribute('src');
  const azul = await page.evaluate(async (u) => {
    const b = await createImageBitmap(await (await fetch(u!)).blob());
    const c = new OffscreenCanvas(b.width, b.height); const x = c.getContext('2d')!; x.drawImage(b, 0, 0);
    const d = x.getImageData(Math.floor(b.width / 2), Math.floor(b.height / 2), 1, 1).data; return [d[0], d[1], d[2]];
  }, src);
  expect(azul[2]).toBeGreaterThan(150);
  expect(azul[0]).toBeLessThan(60);
  await page.getByRole('button', { name: 'Ampliar para leer' }).click();
  await expect(page.getByRole('img', { name: 'Página ampliada' })).toBeVisible();
  await page.getByRole('button', { name: 'Acercar' }).click();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Página siguiente' }).click();
  await expect(page.getByText('Página 2 de 6')).toBeVisible();
  // ver el tríptico completo: las dos caras unidas como se imprimieron
  await page.getByRole('button', { name: 'Ver tríptico completo' }).click();
  await expect(page.getByRole('img', { name: 'Tríptico por fuera' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Tríptico por dentro' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
});
