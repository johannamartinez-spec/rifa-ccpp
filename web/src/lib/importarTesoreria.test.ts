import { describe, expect, it } from 'vitest';
import { fechaIso, leerLibroMovimientos, leerLibroSocios, medioDesde, type Libro } from './importarTesoreria';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
// Mismo formato que la planilla real del CCPP, con datos ficticios
const libro: Libro = {
  '2023': [
    ['Registro de socios ', null],
    ['N° Socio', 'Nombre Socio', 'Año 2023 ', 'FOLIO', 'Fecha de Pago', ' Tipo de Pago', 'Observaciones', 'fecha de incorporacion'],
    [null, null, null, 'N°', null, null, null, null],
    [1, 'ANA FICTICIA', null, null, null, null, null, d('2019-09-12')],
    [2, 'LUIS  INVENTADO ', 10000, 38, d('2023-12-15'), 'TRANSFERENCIA', null, d('2019-09-12')],
    [3, 'DONANTE EJEMPLO', 5000, 40, null, 'EFECTIVO', 'aporte', null],
  ],
  '2024': [
    ['Registro de socios '],
    ['N° Socio', 'Nombre Socio', 'Año 2024', 'FOLIO N°', 'Fecha de Pago', ' Tipo de Pago', 'Observaciones', 'FECHA DE INCORPORACIÓN'],
    [1, 'ANA FICTICIA', 5000, 59, d('2024-10-07'), 'SIN INFORMACIÓN', '2 hijos', d('2019-09-12')],
    [2, 'LUIS  INVENTADO ', null, null, null, null, null, d('2019-09-12')],
    [4, 'NUEVA SIN DATOS', 5000, 60, d('2027-01-01'), 'transferencia', null, null],
  ],
  'Datos socios': [
    ['Registro de socios ', null, 'Fecha de actualización:', d('2025-08-02')],
    ['N° Socio', 'Estatus Socio', 'Nombre Socio', 'Nombre Alumno(s)', 'Curso(s) Alumno(s)', 'Fecha de incorporación', 'Teléfono', 'Mail', 'Observaciones'],
    [1, 'SOCIO ACTIVO', 'ANA FICTICIA', null, '2 BASICO 8 BASICO', null, null, null, null],
    [2, 'RETIRADO ', 'LUIS INVENTADO', null, '4 MEDIO', null, null, null, null],
    [3, 'NO SOCIO', 'DONANTE EJEMPLO', null, null, null, null, null, null],
  ],
  RESUMEN: [
    ['Registro de socios '],
    ['N° Socio', 'Estatus Socio', 'Nombre Socio', 'Año 2023', 'Año 2024', 'Al dia?', 'Fecha incorporación socio', 'FECHA RETIRO'],
    [2, 'RETIRADO', 'LUIS INVENTADO', 10000, null, false, d('2019-09-12'), d('2025-03-01')],
  ],
};

describe('leerLibroSocios', () => {
  const r = leerLibroSocios(libro);
  it('reconoce socios, estado, fechas y cursos', () => {
    expect(r.anios).toEqual([2023, 2024]);
    expect(r.socios).toEqual([
      { numero: 1, nombre: 'ANA FICTICIA', estado: 'activo', fecha_ingreso: '2019-09-12', fecha_retiro: null, cursos: '2 BASICO 8 BASICO', observaciones: null },
      { numero: 2, nombre: 'LUIS INVENTADO', estado: 'retirado', fecha_ingreso: '2019-09-12', fecha_retiro: '2025-03-01', cursos: '4 MEDIO', observaciones: null },
      { numero: 4, nombre: 'NUEVA SIN DATOS', estado: 'activo', fecha_ingreso: null, fecha_retiro: null, cursos: null, observaciones: null },
    ]);
  });
  it('lee los pagos por año con folio, fecha y medio', () => {
    expect(r.pagos).toEqual([
      { numero: 2, anio: 2023, monto: 10000, fecha: '2023-12-15', folio: 38, medio: 'transferencia', observacion: null },
      { numero: 1, anio: 2024, monto: 5000, fecha: '2024-10-07', folio: 59, medio: 'sin_informacion', observacion: '2 hijos' },
      { numero: 4, anio: 2024, monto: 5000, fecha: '2027-01-01', folio: 60, medio: 'transferencia', observacion: null },
    ]);
  });
  it('los "NO SOCIO" pasan a aportes y se avisan fechas raras y socios sin estatus', () => {
    expect(r.aportes).toEqual([{ nombre: 'DONANTE EJEMPLO', fecha: '2023-12-31', monto: 5000, medio: 'efectivo', folio: 40, actividad: 'Aportes', observacion: 'Aporte registrado en la planilla de socios 2023 (fecha estimada)' }]);
    expect(r.avisos.some((a) => a.includes('2027-01-01'))).toBe(true);
    expect(r.avisos.some((a) => a.includes('N° 4') && a.includes('Datos socios'))).toBe(true);
  });
  it('sin hojas por año, error claro', () => {
    expect(() => leerLibroSocios({ Hoja1: [] })).toThrow(/hojas por año/);
  });
});

describe('leerLibroMovimientos', () => {
  it('lee la plantilla y reporta filas malas', () => {
    const r = leerLibroMovimientos({
      Movimientos: [
        ['Fecha', 'Tipo', 'Monto', 'Actividad', 'Descripción', 'Medio', 'Persona', 'Revisar'],
        [d('2025-07-03'), 'Egreso', 8000, 'Huerto', 'Tierra de hojas', 'Efectivo', 'Vivero', null],
        ['15-03-2026', 'ingreso', '$12.500', 'Café', '', 'T', '', null],
        [null, 'Egreso', 100, 'X', '', '', '', null],
        [d('2025-07-03'), 'Otro', 100, 'X', '', '', '', null],
        [null, null, null, null, null, null, null, null],
      ],
    });
    expect(r.filas).toEqual([
      { fecha: '2025-07-03', tipo: 'egreso', monto: 8000, actividad: 'Huerto', descripcion: 'Tierra de hojas', medio: 'efectivo', persona: 'Vivero' },
      { fecha: '2026-03-15', tipo: 'ingreso', monto: 12500, actividad: 'Café', descripcion: '', medio: 'transferencia', persona: '' },
    ]);
    expect(r.errores).toEqual(['Fila 4: falta la fecha o no es válida.', 'Fila 5: el tipo debe ser Ingreso o Egreso.']);
  });
  it('fechas y medios en distintos formatos', () => {
    expect(fechaIso('2/7/2025')).toBe('2025-07-02');
    expect(fechaIso(d('1800-01-01'))).toBeNull();
    expect(medioDesde('SIN INFORMACIÓN')).toBe('sin_informacion');
    expect(medioDesde('Tarjeta débito')).toBe('tarjeta');
  });
});
