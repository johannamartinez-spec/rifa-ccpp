/**
 * PDF imprimible de talonarios: una hoja carta por vendedor con sus números
 * (2 columnas x 5 filas). Cada boleto tiene un talón para registrar al comprador
 * y la parte que se entrega al comprador.
 */
import { clp, fechaLarga } from './formato';
import type { FilaTalonario, Premio, Rifa } from './tipos';

export async function generarTalonariosPdf(rifa: Rifa, premios: Premio[], talonarios: FilaTalonario[], centroPadres: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const anchoPag = 215.9;
  const margen = 8;
  const cols = 2;
  const filas = 5;
  const anchoB = (anchoPag - margen * 2) / cols;
  const altoB = 48;
  const ancho = String(rifa.numero_final).length;
  const fmt = (n: number) => String(n).padStart(Math.max(3, ancho), '0');
  const textoPremios = premios.slice(0, 3).map((p) => `${p.posicion}° ${p.nombre}`).join(' · ');
  let primera = true;

  for (const t of talonarios) {
    const numeros = Array.from({ length: t.hasta - t.desde + 1 }, (_, i) => t.desde + i);
    for (let i = 0; i < numeros.length; i += cols * filas) {
      if (!primera) doc.addPage();
      primera = false;
      // Encabezado de la hoja (para repartir sin confundir)
      doc.setFont('helvetica', 'bold').setFontSize(11);
      doc.text(`${t.nombre} — ${t.curso}`, margen, 9);
      doc.setFont('helvetica', 'normal').setFontSize(8);
      doc.text(`Talonario N° ${t.correlativo} · Números ${fmt(t.desde)} al ${fmt(t.hasta)} · ${rifa.nombre}`, anchoPag - margen, 9, { align: 'right' });

      numeros.slice(i, i + cols * filas).forEach((n, k) => {
        const x = margen + (k % cols) * anchoB;
        const y = 14 + Math.floor(k / cols) * (altoB + 3);
        const talon = 30;
        doc.setLineDashPattern([], 0).setDrawColor(27, 94, 59).setLineWidth(0.4);
        doc.roundedRect(x + 1, y, anchoB - 2, altoB, 2, 2);
        doc.setLineDashPattern([1.5, 1.5], 0).setDrawColor(120);
        doc.line(x + 1 + talon, y + 2, x + 1 + talon, y + altoB - 2);

        // Talón (queda en el talonario)
        doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(27, 94, 59);
        doc.text(`N° ${fmt(n)}`, x + 3, y + 7);
        doc.setFont('helvetica', 'normal').setFontSize(6.5).setTextColor(60);
        doc.text('Comprador:', x + 3, y + 14);
        doc.line(x + 3, y + 21, x + talon - 1, y + 21);
        doc.text('Teléfono:', x + 3, y + 27);
        doc.line(x + 3, y + 34, x + talon - 1, y + 34);
        doc.text(t.curso, x + 3, y + 41);
        doc.text(`Tal. ${t.correlativo}`, x + 3, y + 46);

        // Boleto (se entrega al comprador)
        const bx = x + talon + 4;
        const bw = anchoB - talon - 8;
        doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(60);
        doc.text(doc.splitTextToSize(centroPadres, bw), bx, y + 5);
        doc.setFontSize(9.5).setTextColor(20);
        doc.text(doc.splitTextToSize(rifa.nombre, bw - 26), bx, y + 11);
        doc.setFontSize(20).setTextColor(27, 94, 59);
        doc.text(fmt(n), x + anchoB - 4, y + 12, { align: 'right' });
        doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(40);
        let ty = y + 20;
        doc.text(`Valor: ${clp(rifa.precio_numero)}`, bx, ty); ty += 4;
        if (rifa.fecha_sorteo) { doc.text(doc.splitTextToSize(`Sorteo: ${fechaLarga(rifa.fecha_sorteo)}`, bw), bx, ty); ty += 7; }
        if (textoPremios) { doc.text(doc.splitTextToSize(`Premios: ${textoPremios}`, bw).slice(0, 3), bx, ty); ty += 10; }
        doc.setFontSize(6.5).setTextColor(90);
        doc.text(`Vendedor: ${t.nombre} (${t.curso})`.slice(0, 70), bx, y + altoB - 4);
      });
      doc.setTextColor(0);
    }
  }
  return doc.output('blob');
}

/**
 * Formato "lista": cada vendedor recibe una hoja con sus números en una tabla
 * para anotar comprador, teléfono y pago. Dos vendedores por hoja carta.
 */
export async function generarListasPdf(rifa: Rifa, talonarios: FilaTalonario[], centroPadres: string,
  urlsCompra?: Map<string, string>): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const QRCode = (await import('qrcode')).default;
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const anchoPag = 215.9;
  const altoPag = 279.4;
  const margen = 12;
  const ancho = String(rifa.numero_final).length;
  const fmt = (n: number) => String(n).padStart(Math.max(3, ancho), '0');
  const porHoja = rifa.numeros_por_talonario <= 12 ? 2 : 1;
  const altoBloque = (altoPag - margen * 2) / porHoja;

  for (const [i, t] of talonarios.entries()) {
    const pos = i % porHoja;
    if (i > 0 && pos === 0) doc.addPage();
    const y0 = margen + pos * altoBloque;
    if (pos > 0) {
      doc.setLineDashPattern([2, 2], 0).setDrawColor(150).line(margen, y0 - 3, anchoPag - margen, y0 - 3);
      doc.setLineDashPattern([], 0);
    }
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90);
    doc.text(`${centroPadres} · ${rifa.nombre}`, margen, y0 + 3);
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(27, 94, 59).text(`FOLIO N° ${t.correlativo}`, anchoPag - margen, y0 + 10, { align: "right" });
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(27, 94, 59);
    doc.text(`${t.nombre}`, margen, y0 + 10);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(30);
    doc.text(`Curso: ${t.curso}   ·   Números ${fmt(t.desde)} al ${fmt(t.hasta)}   ·   Valor por número: ${clp(rifa.precio_numero)}`, margen, y0 + 16);
    const numeros = Array.from({ length: t.hasta - t.desde + 1 }, (_, k) => t.desde + k);
    const url = urlsCompra?.get(t.talonario_id);
    const anchoQr = url ? 34 : 0;
    if (url) {
      const img = await QRCode.toDataURL(url, { margin: 0, width: 360, errorCorrectionLevel: 'M' });
      const xq = anchoPag - margen - 30;
      doc.addImage(img, 'PNG', xq, y0 + 20, 30, 30);
      doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(27, 94, 59);
      doc.text(doc.splitTextToSize('Escanea para comprar y pagar por transferencia', 30), xq + 15, y0 + 54, { align: 'center' });
      doc.setFont('helvetica', 'normal');
    }
    autoTable(doc, {
      startY: y0 + 19,
      head: [['N°', 'Nombre del comprador', 'Teléfono', 'Pagado']],
      body: numeros.map((n) => [fmt(n), '', '', '']),
      theme: 'grid',
      styles: { fontSize: 10, cellPadding: 1.8, minCellHeight: 7.4, lineColor: [170, 170, 170] },
      headStyles: { fillColor: [27, 94, 59], textColor: 255 },
      columnStyles: { 0: { cellWidth: 18, fontStyle: 'bold', halign: 'center' }, 2: { cellWidth: 42 }, 3: { cellWidth: 20 } },
      margin: { left: margen, right: margen + anchoQr },
    });
    const yFin = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    doc.setFontSize(8).setTextColor(70);
    const sorteo = rifa.fecha_sorteo ? `Sorteo: ${fechaLarga(rifa.fecha_sorteo)}. ` : '';
    doc.text(doc.splitTextToSize(`${sorteo}Total a rendir: N° vendidos x ${clp(rifa.precio_numero)}. Devuelva esta hoja a Tesorería junto con el dinero; los números no vendidos se marcan como devueltos.`, anchoPag - margen * 2), margen, yFin + 5);
    doc.text('Total rendido: $ ____________      Firma apoderado/a: ______________________', margen, yFin + 12);
  }
  return doc.output('blob');
}
