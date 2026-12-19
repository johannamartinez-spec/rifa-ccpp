import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/** Configuración pública (nombre del colegio, contacto, textos de la portada…). */
export function useConfigPublica() {
  const [cfg, setCfg] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from('configuraciones').select('clave, valor').eq('publica', true).then(({ data }) => {
      setCfg(Object.fromEntries((data ?? []).map((c) => [c.clave, c.valor == null ? '' : String(c.valor)])));
    });
  }, []);
  return cfg;
}
