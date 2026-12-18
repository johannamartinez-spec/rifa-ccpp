/** Convierte las imágenes de un tríptico o folleto en páginas de la revista (en el navegador, sin subir originales). */

/** Lado máximo de cada página: alto suficiente para leer la letra chica al ampliar. */
const MAXIMO = 2400;

async function aJpeg(fuente: CanvasImageSource, sx: number, sy: number, sw: number, sh: number): Promise<Blob> {
  const escala = Math.min(1, MAXIMO / Math.max(sw, sh));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(sw * escala); lienzo.height = Math.round(sh * escala);
  const ctx = lienzo.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(fuente, sx, sy, sw, sh, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new Error('No se pudo preparar la imagen.');
  return blob;
}

/**
 * Orden de lectura de un tríptico impreso por las dos caras:
 * cara exterior = [solapa interior, contratapa, portada]; cara interior = [1, 2, 3].
 * Se lee: portada → interior 1, 2, 3 → solapa → contratapa.
 */
export function ordenTriptico<T>(exterior: T[], interior: T[]): T[] {
  return [exterior[2], interior[0], interior[1], interior[2], exterior[0], exterior[1]];
}

/**
 * Prepara las páginas: si `cortar`, cada imagen se divide en 3 partes verticales iguales.
 * Con exactamente 2 imágenes cortadas se usa el orden de lectura del tríptico (la primera es la cara con la portada).
 */
export async function paginasDeFolleto(archivos: File[], cortar: boolean): Promise<Blob[]> {
  const partes: Blob[][] = [];
  for (const f of archivos) {
    if (!f.type.startsWith('image/')) throw new Error(`"${f.name}" no es una imagen. Si su tríptico está en PDF, expórtelo como imagen (PNG o JPG).`);
    let bmp: ImageBitmap;
    try { bmp = await createImageBitmap(f); } catch { throw new Error(`No se pudo leer "${f.name}". Pruebe con PNG o JPG.`); }
    if (!cortar) { partes.push([await aJpeg(bmp, 0, 0, bmp.width, bmp.height)]); continue; }
    const ancho = Math.floor(bmp.width / 3);
    const tres: Blob[] = [];
    for (let k = 0; k < 3; k++) tres.push(await aJpeg(bmp, k * ancho, 0, ancho, bmp.height));
    partes.push(tres);
  }
  if (cortar && partes.length === 2) return ordenTriptico(partes[0], partes[1]);
  return partes.flat();
}
