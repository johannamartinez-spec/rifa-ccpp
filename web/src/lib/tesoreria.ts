/** Tipos y utilidades del módulo de Tesorería (socios, cuotas, libro de caja). */
import { clp, fecha, formatoTelefono } from './formato';
import { supabase } from './supabase';
import { urlBase } from './urlPublica';

export type Medio = 'efectivo' | 'transferencia' | 'tarjeta' | 'otro' | 'sin_informacion';
export const MEDIOS: Record<Medio, string> = {
  efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', otro: 'Otro', sin_informacion: 'Sin información',
};

export interface SocioResumen {
  id: string; numero: number; nombre: string; rut: string | null; telefono: string | null; estado: 'activo' | 'retirado';
  fecha_ingreso: string | null; cursos: string | null; deuda_vencida: number; anios_adeudados: number[];
  regularizacion: 'no_aplica' | 'pendiente' | 'pagada' | 'condonada'; regularizacion_saldo: number | null;
  ultimo_pago: string | null; al_dia: boolean;
}

export interface PagoCuota {
  id: string; fecha: string; monto: number; medio: Medio; folio_recibo: number | null; concepto: 'cuota' | 'regularizacion';
  observacion: string | null; estado: 'aprobado' | 'pendiente' | 'rechazado' | 'anulado'; origen: string; fecha_estimada: boolean;
  tiene_comprobante: boolean; motivo_anulacion: string | null;
  imputaciones: { anio: number | null; concepto: string; monto: number }[];
}

export interface EstadoCuenta {
  socio: {
    id: string; numero: number; nombre: string; rut: string | null; telefono: string | null; email: string | null;
    estado: 'activo' | 'retirado'; fecha_ingreso: string | null; fecha_retiro: string | null; motivo_retiro: string | null;
    cursos: string | null; observaciones: string | null;
  };
  anual: { anio: number; valor: number; pagado: number; condonado: boolean; saldo: number; vencido: boolean }[];
  antiguo: {
    desde: number; hasta: number; anios: { anio: number; pagado: number }[]; anios_sin_pago: number[];
    regularizacion: { estado: SocioResumen['regularizacion']; monto: number | null; pagado: number; saldo: number | null };
  };
  deuda_vencida: number; anios_adeudados: number[]; deuda_total: number; al_dia: boolean;
  pagos: PagoCuota[];
  condonaciones: { id: string; concepto: string; anio: number | null; motivo: string; autorizado_por: string; created_at: string; anulada: boolean }[];
}

export interface Movimiento {
  id: string; fecha: string; tipo: 'ingreso' | 'egreso'; monto: number; actividad_id: string; descripcion: string;
  medio: Medio; persona: string | null; documento: string | null; comprobante_path: string | null;
  origen: 'manual' | 'aporte' | 'cuota' | 'polera' | 'rifa' | 'importacion'; anulado_at: string | null; motivo_anulacion: string | null;
  folio_recibo: number | null;
  created_at: string;
}
export interface Actividad { id: string; nombre: string; sistema: boolean; activa: boolean }

export interface ReporteTesoreria {
  desde: string; hasta: string;
  totales: { ingresos: number; egresos: number; cuotas: number; aportes: number; movimientos: number };
  por_actividad: { actividad: string; ingresos: number; egresos: number; saldo: number; movimientos: number }[];
  por_mes: { mes: string; ingresos: number; egresos: number }[];
  cuotas_por_anio: { anio: string; monto: number; familias: number }[];
  socios: { activos: number; al_dia: number; morosos: number; deuda_vencida: number; regularizacion_pendiente: number; retirados: number };
}

export const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

/** Reduce una foto del celular (suele pesar 3-8 MB) a JPEG de máx. 1600 px. Los PDF pasan tal cual. */
export async function prepararArchivo(f: File): Promise<{ blob: Blob; ext: 'jpg' | 'png' | 'pdf' }> {
  if (f.type === 'application/pdf') {
    if (f.size > 10 * 1024 * 1024) throw new Error('El PDF supera 10 MB.');
    return { blob: f, ext: 'pdf' };
  }
  if (!f.type.startsWith('image/')) throw new Error('Adjunte una foto (JPG o PNG) o un PDF.');
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(bmp.width * escala); lienzo.height = Math.round(bmp.height * escala);
    lienzo.getContext('2d')!.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.82));
    if (blob) return { blob, ext: 'jpg' };
  } catch { /* formato no soportado por el navegador: se sube tal cual si es JPG/PNG */ }
  if (f.type === 'image/jpeg' || f.type === 'image/png') return { blob: f, ext: f.type === 'image/png' ? 'png' : 'jpg' };
  throw new Error('No se pudo leer la imagen. Pruebe con una foto JPG.');
}

/** Sube un respaldo al bucket privado de tesorería y devuelve su ruta. */
export async function subirRespaldo(prefijo: 'caja' | 'cuotas' | 'poleras', f: File): Promise<string> {
  const { blob, ext } = await prepararArchivo(f);
  const ruta = `${prefijo}/${hoyChile().slice(0, 4)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('tesoreria').upload(ruta, blob, {
    contentType: ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false,
  });
  if (error) throw new Error(`No se pudo subir el archivo: ${error.message}`);
  return ruta;
}

export async function verRespaldo(ruta: string) {
  const { data, error } = await supabase.storage.from('tesoreria').createSignedUrl(ruta, 300);
  if (error || !data) throw new Error('No se pudo abrir el archivo.');
  window.open(data.signedUrl, '_blank', 'noopener');
}

export const detalleImputacion = (p: Pick<PagoCuota, 'imputaciones' | 'concepto'>) =>
  p.imputaciones.length === 0 ? (p.concepto === 'regularizacion' ? 'Regularización' : 'Cuota')
    : p.imputaciones.map((i) => (i.concepto === 'regularizacion' ? 'Regularización 2022–2024' : i.concepto === 'cuota' ? `Cuota ${i.anio}` : i.concepto)).join(', ');

/** Mensaje de confirmación de pago para enviar por WhatsApp (gratis: lo envía la tesorera). */
export function mensajeReciboWhatsApp(socio: EstadoCuenta['socio'], p: PagoCuota, centro: string, deuda: number): string {
  return [
    `Hola ${socio.nombre.split(' ')[0]}, ${centro} confirma la recepción de su pago:`,
    `• Recibo N° ${p.folio_recibo ?? '—'} del ${fecha(p.fecha)}`,
    `• ${detalleImputacion(p)}: ${clp(p.monto)} (${MEDIOS[p.medio]})`,
    deuda > 0 ? `Saldo pendiente: ${clp(deuda)}.` : '¡Su cuota está al día! Gracias por apoyar al Centro de Padres.',
    `Puede ver y descargar su recibo en el portal del socio (con su RUT y clave): ${urlBase()}/socios`,
  ].join('\n');
}

export function enlaceWhatsApp(telefono: string | null, texto: string): string {
  const num = (telefono ?? '').replace(/\D/g, '');
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

/** Recibo en PDF (carta, media hoja) para descargar o enviar. */
export async function reciboPdf(socio: EstadoCuenta['socio'], p: PagoCuota, centro: string, colegio: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const x = 20; let y = 22;
  doc.setDrawColor(27, 94, 59).setLineWidth(0.6).roundedRect(12, 12, 191.9, 120, 3, 3);
  doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(27, 94, 59).text(centro, x, y);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(80).text(colegio, x, y + 6);
  doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(30).text(`RECIBO N° ${p.folio_recibo ?? '—'}`, 196, y, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(10).text(`Fecha: ${fecha(p.fecha)}`, 196, y + 6, { align: 'right' });
  y += 20;
  const fila = (a: string, b: string) => {
    doc.setFont('helvetica', 'bold').text(a, x, y);
    doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(b, 130), x + 45, y);
    y += 8;
  };
  doc.setFontSize(11).setTextColor(30);
  fila('Recibimos de:', socio.numero ? `${socio.nombre} (socio N° ${socio.numero})` : socio.nombre);
  if (socio.rut) fila('RUT:', socio.rut);
  fila('La suma de:', clp(p.monto));
  fila('Por concepto de:', detalleImputacion(p));
  fila('Forma de pago:', MEDIOS[p.medio]);
  if (p.observacion) fila('Observación:', p.observacion);
  if (p.estado === 'anulado') {
    doc.setTextColor(200, 0, 0).setFont('helvetica', 'bold').setFontSize(28).text('ANULADO', 108, 80, { align: 'center', angle: 15 });
    doc.setTextColor(30);
  }
  doc.setDrawColor(120).setLineWidth(0.3).line(130, 118, 190, 118);
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(80).text('Tesorería', 160, 123, { align: 'center' });
  if (socio.numero && socio.telefono) doc.text(`Teléfono socio: ${formatoTelefono(socio.telefono)}`, x, 123);
  return doc.output('blob');
}

/** Recibo PDF de un aporte (u otro ingreso con N° de recibo del talonario). */
export async function reciboAportePdf(m: Movimiento, actividad: string, centro: string, colegio: string): Promise<Blob> {
  const socio = { id: '', numero: 0, nombre: m.persona || 'Anónimo', rut: null, telefono: null, email: null, estado: 'activo' as const,
    fecha_ingreso: null, fecha_retiro: null, motivo_retiro: null, cursos: null, observaciones: null };
  const pago: PagoCuota = { id: m.id, fecha: m.fecha, monto: m.monto, medio: m.medio, folio_recibo: m.folio_recibo, concepto: 'cuota',
    observacion: m.descripcion || null, estado: m.anulado_at ? 'anulado' : 'aprobado', origen: m.origen, fecha_estimada: false,
    tiene_comprobante: false, motivo_anulacion: null, imputaciones: [] };
  const blob = await reciboPdf({ ...socio, numero: 0 }, { ...pago, imputaciones: [{ anio: null, concepto: `Aporte · ${actividad}`, monto: m.monto }] }, centro, colegio);
  return blob;
}
