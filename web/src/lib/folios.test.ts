import { describe, expect, it } from 'vitest';
import { enlaceWhatsAppTexto, mensajeCompra, mensajeFamilia, urlCompraFolio, urlFamiliaFolio } from './folios';

describe('enlaces de folios', () => {
  it('arma las URL con el origen del sitio', () => {
    expect(urlCompraFolio('abc')).toBe(`${window.location.origin}/f/abc`);
    expect(urlFamiliaFolio('xyz')).toBe(`${window.location.origin}/familia/xyz`);
  });
  it('el mensaje a la familia incluye folio, números y enlace privado', () => {
    const m = mensajeFamilia({ vendedor: 'Ana Pérez', correlativo: 7, rifa: 'Rifa Anual', desde: 61, hasta: 70, token: 'tok' });
    expect(m).toContain('folio N° 7 de Ana Pérez');
    expect(m).toContain('61 al 70');
    expect(m).toContain('/familia/tok');
    expect(m).toContain('no lo reenvíen');
  });
  it('el mensaje de compra usa el enlace del QR y no el de la familia', () => {
    const m = mensajeCompra({ vendedor: 'Ana', rifa: 'Rifa Anual', token: 'c1' });
    expect(m).toContain('/f/c1');
    expect(m).not.toContain('/familia/');
  });
  it('codifica el texto para WhatsApp', () => {
    expect(enlaceWhatsAppTexto('a b\nc')).toBe('https://wa.me/?text=a%20b%0Ac');
  });
});

describe('URL pública configurada', () => {
  it('los enlaces usan la URL de Configuración, no la dirección desde donde se abrió el panel', async () => {
    const { fijarUrlBase } = await import('./urlPublica');
    fijarUrlBase('https://tesoreria-ccpp.vercel.app/');
    expect(urlCompraFolio('abc')).toBe('https://tesoreria-ccpp.vercel.app/f/abc');
    fijarUrlBase('no es una url');
    expect(urlFamiliaFolio('x')).toBe('https://tesoreria-ccpp.vercel.app/familia/x');
    fijarUrlBase(window.location.origin);
  });
});
