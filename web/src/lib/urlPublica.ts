/**
 * Dirección pública del sitio para los enlaces que se envían (WhatsApp, QR, correos).
 * Se toma de Configuración → "URL pública de la aplicación", no de la dirección
 * desde la que se abrió el panel (así un enlace nunca sale con un dominio antiguo).
 */
import { supabase } from './supabase';

let base = typeof window !== 'undefined' ? window.location.origin : '';
let carga: Promise<void> | null = null;

export const urlBase = () => base;

export function fijarUrlBase(u: unknown) {
  if (typeof u === 'string' && /^https?:\/\/[^\s/]+/.test(u.trim())) base = u.trim().replace(/\/+$/, '');
}

export function cargarUrlBase(): Promise<void> {
  carga ??= Promise.resolve(supabase.from('configuraciones').select('valor').eq('clave', 'institucion.url_publica').maybeSingle())
    .then(({ data }) => fijarUrlBase(data?.valor))
    .catch(() => undefined);
  return carga;
}
