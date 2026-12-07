import { describe, expect, it } from 'vitest';
import { filasDesdeTabla, parsearCsv } from './importarVendedores';

describe('importar vendedores', () => {
  it('lee CSV con punto y coma, comillas y tildes', () => {
    const t = parsearCsv('Nombre;Curso;Tipo\n"Pérez, Ana";1°A;Estudiante\nJuan Soto;;Profesor\n');
    expect(t).toEqual([['Nombre', 'Curso', 'Tipo'], ['Pérez, Ana', '1°A', 'Estudiante'], ['Juan Soto', '', 'Profesor']]);
  });
  it('lee CSV con coma', () => {
    expect(parsearCsv('nombre,curso\nAna,2°B')[1]).toEqual(['Ana', '2°B']);
  });
  it('une Nombres + Apellidos y normaliza tipo', () => {
    const r = filasDesdeTabla([['Nombres', 'Apellidos', 'Curso'], ['Ana María', 'Pérez Soto', '3°A'], ['', '', '']]);
    expect(r.filas).toEqual([{ nombre: 'Ana María Pérez Soto', curso: '3°A', tipo: 'estudiante' }]);
  });
  it('reconoce profesores y funcionarios', () => {
    const r = filasDesdeTabla([['Nombre', 'Curso', 'Tipo'], ['Luis Rojas', '', 'Profesora'], ['Eva Díaz', '', 'funcionario']]);
    expect(r.filas.map((f) => f.tipo)).toEqual(['profesor', 'funcionario']);
  });
});
