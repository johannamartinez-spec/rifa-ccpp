/**
 * Lectura de la lista de vendedores desde Excel (.xlsx) o CSV.
 * Reconoce encabezados habituales: "Nombre", "Nombre completo", "Estudiante", "Alumno",
 * o "Nombres" + "Apellidos" por separado; "Curso"; "Tipo" (estudiante/profesor/funcionario).
 */

export interface FilaVendedor {
  nombre: string;
  curso: string;
  tipo: string;
}

const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function indices(cabecera: string[]) {
  const h = cabecera.map(norm);
  const buscar = (...claves: string[]) => h.findIndex((c) => claves.some((k) => c === k || c.startsWith(k)));
  return {
    nombre: buscar('nombre completo', 'nombre', 'estudiante', 'alumno', 'alumna', 'vendedor'),
    nombres: h.findIndex((c) => c === 'nombres'),
    apellidos: buscar('apellidos', 'apellido'),
    curso: buscar('curso', 'nivel', 'grado'),
    tipo: buscar('tipo', 'rol', 'cargo'),
  };
}

/** "Profesora", "DOCENTE", "Asistente" → profesor / funcionario / estudiante. */
export function normalizarTipo(t: string): string {
  const x = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (/^(profe|docente|educador)/.test(x)) return 'profesor';
  if (/^(funcion|asistente|administrativ|auxiliar|inspector|personal)/.test(x)) return 'funcionario';
  return 'estudiante';
}

/** Convierte una tabla (primera fila = encabezados) en filas de vendedores. */
export function filasDesdeTabla(tabla: unknown[][]): { filas: FilaVendedor[]; aviso: string | null } {
  const conDatos = tabla.filter((f) => f.some((c) => String(c ?? '').trim() !== ''));
  if (conDatos.length < 2) return { filas: [], aviso: 'El archivo no tiene filas de datos.' };
  const cab = conDatos[0].map((c) => String(c ?? ''));
  const ix = indices(cab);
  const usaNombresApellidos = ix.nombres >= 0 && ix.apellidos >= 0;
  if (ix.nombre < 0 && !usaNombresApellidos) {
    return { filas: [], aviso: 'No encontré una columna "Nombre" (o "Nombres" y "Apellidos").' };
  }
  const filas: FilaVendedor[] = conDatos.slice(1).map((f) => {
    const celda = (i: number) => (i >= 0 ? String(f[i] ?? '').trim() : '');
    const nombre = usaNombresApellidos && (ix.nombre < 0 || ix.nombre === ix.nombres)
      ? `${celda(ix.nombres)} ${celda(ix.apellidos)}`.trim()
      : celda(ix.nombre);
    return { nombre: nombre.replace(/\s+/g, ' '), curso: celda(ix.curso), tipo: normalizarTipo(celda(ix.tipo)) };
  }).filter((f) => f.nombre !== '');
  return { filas, aviso: ix.curso < 0 ? 'No encontré la columna "Curso": revise que la primera fila tenga los encabezados.' : null };
}

/** CSV con coma o punto y coma (Excel en español suele usar ";"). Soporta comillas. */
export function parsearCsv(texto: string): string[][] {
  const limpio = texto.replace(/^﻿/, '');
  const primera = limpio.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ';' : ',';
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpio[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

export async function leerArchivoVendedores(archivo: File): Promise<{ filas: FilaVendedor[]; aviso: string | null }> {
  const ext = archivo.name.toLowerCase().split('.').pop();
  if (ext === 'csv' || ext === 'txt') return filasDesdeTabla(parsearCsv(await archivo.text()));
  if (ext === 'xlsx') {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await archivo.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) return { filas: [], aviso: 'El Excel no tiene hojas.' };
    const tabla: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const valores = (row.values as unknown[]).slice(1).map((v) => {
        if (v && typeof v === 'object' && 'text' in (v as object)) return (v as { text: string }).text;
        if (v && typeof v === 'object' && 'result' in (v as object)) return (v as { result: unknown }).result;
        return v;
      });
      tabla.push(valores);
    });
    return filasDesdeTabla(tabla);
  }
  return { filas: [], aviso: 'Formato no soportado. Use Excel (.xlsx) o CSV. Si tiene .xls, ábralo y guárdelo como .xlsx.' };
}
