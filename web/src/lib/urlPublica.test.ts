import { describe, expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { fijarUrlBase, urlBase } from './urlPublica';

describe('URL pública de los enlaces enviados', () => {
  it('reemplaza el dominio antiguo de la rifa por el de tesorería', () => {
    fijarUrlBase('https://rifa-ccpp.vercel.app/');
    expect(urlBase()).toBe('https://tesoreria-ccpp.vercel.app');
  });
  it('respeta otro dominio configurado', () => {
    fijarUrlBase('https://ccpp.ejemplo.cl');
    expect(urlBase()).toBe('https://ccpp.ejemplo.cl');
  });
});
