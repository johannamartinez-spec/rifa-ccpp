/**
 * Lectura en el navegador de las planillas de Tesorería:
 *  - Registro de socios: una hoja por año ("2022", "2023"…) con N° Socio, Nombre, monto del año,
 *    folio, fecha y tipo de pago, observaciones y fecha de incorporación; hoja "Datos socios"
 *    con el estatus; hoja "RESUMEN" con la fecha de retiro.
 *  - Movimientos: hoja con columnas Fecha, Tipo, Monto, Actividad, Descripción, Medio, Persona.
 * Los datos no salen del navegador hasta que la tesorera confirma la importación.
 */
export type Celda = string | number | boolean | Date | null;
export type Libro = Record<string, Celda[][]>;

export interface SocioImportado { numero: number; nombre: string; estado: 'activo' | 'retirado'; fecha_ingreso: string | null; fecha_retiro: string | null; cursos: string | null; observaciones: string | null }
export interface PagoImportado { numero: number; anio: number; monto: number; fecha: string | null; folio: number | null; medio: string; observacion: string | null }
export interface AporteImportado { nombre: string; fecha: string; monto: number; observacion: string; actividad: string; medio: string; folio: number | null }
export interface MovimientoImportado { fecha: string; tipo: 'ingreso' | 'egreso'; monto: number; actividad: string; descripcion: string; medio: string; persona: string }

const txt = (v: Celda) => (v === null || v === undefined ? '' : String(v)).trim();
const norm = (v: Celda) => txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
const num = (v: Celda): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = txt(v).replace(/[$\s.]/g, '').replace(',', '.');
  return s && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
};
const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

export function fechaIso(v: Celda): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getUTCFullYear();
    return y >= 2000 && y <= 2100 ? iso(v) : null;
  }
  const s = txt(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

export function medioDesde(v: Celda): string {
  const s = norm(v);
  if (!s || s.startsWith('sin')) return 'sin_informacion';
  if (s.startsWith('trans') || s === 't') return 'transferencia';
  if (s.startsWith('efec') || s === 'e') return 'efectivo';
  if (s.startsWith('tarj') || s.includes('debito') || s.includes('credito')) return 'tarjeta';
  return 'otro';
}

/** Busca la fila de encabezado y devuelve el índice de cada columna pedida. */
function encabezados(filas: Celda[][], buscar: Record<string, (h: string) => boolean>, maxFila = 10) {
  for (let i = 0; i < Math.min(maxFila, filas.length); i++) {
    const h = (filas[i] ?? []).map(norm);
    const idx: Record<string, number> = {};
    for (const [k, f] of Object.entries(buscar)) { const j = h.findIndex((x) => x && f(x)); if (j >= 0) idx[k] = j; }
    if (Object.keys(idx).length >= Math.min(2, Object.keys(buscar).length)) return { fila: i, idx };
  }
  return null;
}

export interface ResultadoSocios {
  socios: SocioImportado[]; pagos: PagoImportado[]; aportes: AporteImportado[];
  anios: number[]; avisos: string[];
}

export function leerLibroSocios(libro: Libro): ResultadoSocios {
  const avisos: string[] = [];
  const hojasAnio = Object.keys(libro).filter((n) => /^\s*\d{4}\s*$/.test(n)).sort();
  if (hojasAnio.length === 0) throw new Error('No se encontraron hojas por año (por ejemplo "2024").');

  // Estatus y datos generales
  const estatus = new Map<number, { estado: string; nombre: string; cursos: string; obs: string; ingreso: string | null }>();
  const datos = Object.entries(libro).find(([n]) => norm(n) === 'datos socios')?.[1];
  if (datos) {
    const e = encabezados(datos, {
      numero: (h) => h.startsWith('n° socio') || h.startsWith('n socio'), estado: (h) => h.startsWith('estatus'),
      nombre: (h) => h.startsWith('nombre socio'), cursos: (h) => h.startsWith('curso'), ingreso: (h) => h.includes('incorporacion'),
      obs: (h) => h.startsWith('observ'),
    });
    if (e) for (const f of datos.slice(e.fila + 1)) {
      const n = num(f[e.idx.numero]);
      if (n) estatus.set(n, { estado: norm(f[e.idx.estado]), nombre: txt(f[e.idx.nombre]), cursos: txt(f[e.idx.cursos]), obs: txt(f[e.idx.obs]), ingreso: fechaIso(f[e.idx.ingreso]) });
    }
  } else avisos.push('No se encontró la hoja "Datos socios": todos quedan como activos.');

  const retiros = new Map<number, string>();
  const resumen = Object.entries(libro).find(([n]) => norm(n) === 'resumen')?.[1];
  if (resumen) {
    const e = encabezados(resumen, { numero: (h) => h.startsWith('n° socio') || h.startsWith('n socio'), retiro: (h) => h.includes('retiro'), ingreso: (h) => h.includes('incorporacion') });
    if (e && e.idx.retiro !== undefined) for (const f of resumen.slice(e.fila + 1)) {
      const n = num(f[e.idx.numero]); const r = fechaIso(f[e.idx.retiro]);
      if (n && r) retiros.set(n, r);
    }
  }

  const personas = new Map<number, { nombre: string; ingreso: string | null }>();
  const pagos: (PagoImportado & { nombre: string })[] = [];
  const anios: number[] = [];
  for (const hoja of hojasAnio) {
    const anio = Number(hoja.trim()); anios.push(anio);
    const filas = libro[hoja];
    const e = encabezados(filas, {
      numero: (h) => h.startsWith('n° socio') || h.startsWith('n socio'), nombre: (h) => h.startsWith('nombre'),
      monto: (h) => h.startsWith('ano') || h.startsWith('año') || h.startsWith('monto'), folio: (h) => h.startsWith('folio'),
      fecha: (h) => h.startsWith('fecha de pago') || h === 'fecha', medio: (h) => h.includes('tipo de pago') || h.startsWith('medio'),
      obs: (h) => h.startsWith('observ'), ingreso: (h) => h.includes('incorporacion'),
    });
    if (!e || e.idx.numero === undefined || e.idx.monto === undefined) { avisos.push(`Hoja ${hoja}: no se reconocieron las columnas.`); continue; }
    for (const f of filas.slice(e.fila + 1)) {
      const n = num(f[e.idx.numero]);
      if (!n || !txt(f[e.idx.nombre])) continue;
      const p = personas.get(n);
      personas.set(n, { nombre: p?.nombre || txt(f[e.idx.nombre]), ingreso: p?.ingreso ?? fechaIso(f[e.idx.ingreso]) });
      const monto = num(f[e.idx.monto]);
      if (!monto || monto <= 0) continue;
      const fechaPago = fechaIso(f[e.idx.fecha]);
      if (fechaPago && Number(fechaPago.slice(0, 4)) > anio + 1) avisos.push(`Hoja ${hoja}, socio N° ${n}: fecha de pago ${fechaPago} parece errada; revísela después.`);
      pagos.push({
        numero: n, nombre: txt(f[e.idx.nombre]), anio, monto: Math.round(monto), fecha: fechaPago,
        folio: num(f[e.idx.folio]), medio: medioDesde(f[e.idx.medio]), observacion: txt(f[e.idx.obs]) || null,
      });
    }
  }

  const socios: SocioImportado[] = [];
  const noSocios = new Set<number>();
  for (const [n, p] of [...personas].sort((a, b) => a[0] - b[0])) {
    const est = estatus.get(n);
    const e = est?.estado ?? 'socio activo';
    if (e.startsWith('no socio')) { noSocios.add(n); continue; }
    const retirado = e.startsWith('retirad');
    socios.push({
      numero: n, nombre: (est?.nombre || p.nombre).replace(/\s+/g, ' ').trim(), estado: retirado ? 'retirado' : 'activo',
      fecha_ingreso: est?.ingreso ?? p.ingreso, fecha_retiro: retirado ? retiros.get(n) ?? null : null,
      cursos: est?.cursos || null, observaciones: est?.obs || null,
    });
    if (!est && datos) avisos.push(`Socio N° ${n} no está en "Datos socios": se importa como activo.`);
  }
  const aportes: AporteImportado[] = pagos.filter((p) => noSocios.has(p.numero)).map((p) => ({
    nombre: p.nombre.replace(/\s+/g, ' ').trim(), fecha: p.fecha ?? `${p.anio}-12-31`, monto: p.monto, medio: p.medio, folio: p.folio,
    actividad: 'Aportes', observacion: `Aporte registrado en la planilla de socios ${p.anio}${p.fecha ? '' : ' (fecha estimada)'}`,
  }));
  return {
    socios, aportes, anios, avisos,
    pagos: pagos.filter((p) => !noSocios.has(p.numero)).map(({ nombre: _n, ...p }) => p),
  };
}

export function leerLibroMovimientos(libro: Libro): { filas: MovimientoImportado[]; errores: string[] } {
  const errores: string[] = [];
  for (const filas of Object.values(libro)) {
    const e = encabezados(filas, {
      fecha: (h) => h === 'fecha', tipo: (h) => h === 'tipo', monto: (h) => h === 'monto', actividad: (h) => h.startsWith('actividad'),
      descripcion: (h) => h.startsWith('descrip') || h.startsWith('detalle'), medio: (h) => h.startsWith('medio'), persona: (h) => h.startsWith('persona'),
    });
    if (!e || e.idx.fecha === undefined || e.idx.monto === undefined || e.idx.tipo === undefined) continue;
    const out: MovimientoImportado[] = [];
    filas.slice(e.fila + 1).forEach((f, i) => {
      if (f.every((c) => txt(c) === '')) return;
      const tipo = norm(f[e.idx.tipo]);
      const monto = num(f[e.idx.monto]);
      const fe = fechaIso(f[e.idx.fecha]);
      const fila = e.fila + i + 2;
      if (!fe) { errores.push(`Fila ${fila}: falta la fecha o no es válida.`); return; }
      if (!monto || monto <= 0) { errores.push(`Fila ${fila}: monto inválido.`); return; }
      if (!tipo.startsWith('ing') && !tipo.startsWith('egr') && !tipo.startsWith('gas')) { errores.push(`Fila ${fila}: el tipo debe ser Ingreso o Egreso.`); return; }
      out.push({
        fecha: fe, tipo: tipo.startsWith('ing') ? 'ingreso' : 'egreso', monto: Math.round(monto),
        actividad: txt(f[e.idx.actividad]) || 'Gastos generales', descripcion: txt(f[e.idx.descripcion]).slice(0, 300),
        medio: e.idx.medio !== undefined ? medioDesde(f[e.idx.medio]) : 'sin_informacion', persona: txt(f[e.idx.persona]).slice(0, 120),
      });
    });
    return { filas: out, errores };
  }
  throw new Error('No se encontró una hoja con las columnas Fecha, Tipo y Monto.');
}

/** Lee un .xlsx en el navegador y lo deja como matriz de valores por hoja. */
export async function leerXlsx(f: File): Promise<Libro> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await f.arrayBuffer());
  const libro: Libro = {};
  wb.eachSheet((ws) => {
    const filas: Celda[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals = (row.values as unknown[]).slice(1).map((v): Celda => {
        if (v === null || v === undefined) return null;
        if (v instanceof Date || typeof v !== 'object') return v as Celda;
        const o = v as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string };
        if (o.richText) return o.richText.map((r) => r.text).join('');
        if ('result' in o) return (o.result instanceof Date || typeof o.result !== 'object' ? o.result : null) as Celda;
        if (o.text) return o.text;
        return null;
      });
      filas[n - 1] = vals;
    });
    libro[ws.name] = Array.from(filas, (x) => x ?? []);
  });
  return libro;
}
