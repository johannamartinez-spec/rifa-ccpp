import { describe, expect, it, vi } from 'vitest';
vi.mock('../../lib/supabase', () => ({ supabase: {} }));
import { separarDatos } from './Aportar';

describe('datos de transferencia', () => {
  it('separa cada línea en etiqueta y valor para copiarlos uno a uno', () => {
    expect(separarDatos('📌 Nombre: Centro de Padres El Sol\nBanco: BancoEstado\n\nN° de cuenta: 3607 260 5106\nRUT: 53.333.379-6\nCuenta vista')).toEqual([
      { etiqueta: 'Nombre', valor: 'Centro de Padres El Sol' },
      { etiqueta: 'Banco', valor: 'BancoEstado' },
      { etiqueta: 'N° de cuenta', valor: '3607 260 5106' },
      { etiqueta: 'RUT', valor: '53.333.379-6' },
      { etiqueta: '', valor: 'Cuenta vista' },
    ]);
  });
});
