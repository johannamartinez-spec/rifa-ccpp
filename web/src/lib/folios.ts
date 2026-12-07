/** Enlaces y mensajes de los folios (QR de compra y enlace de la familia). */
import { urlBase } from './urlPublica';
export const urlCompraFolio = (token: string) => `${urlBase()}/f/${token}`;
export const urlFamiliaFolio = (token: string) => `${urlBase()}/familia/${token}`;

export function mensajeFamilia(p: { vendedor: string; correlativo: number; rifa: string; desde: number; hasta: number; token: string }): string {
  return [
    `Hola, este es el folio N° ${p.correlativo} de ${p.vendedor} para la ${p.rifa} (números ${p.desde} al ${p.hasta}).`,
    '',
    'En este enlace pueden anotar a quién vendieron cada número y compartir el enlace de compra por transferencia:',
    urlFamiliaFolio(p.token),
    '',
    'Es personal: por favor no lo reenvíen a grupos.',
  ].join('\n');
}

export function mensajeCompra(p: { vendedor: string; rifa: string; token: string }): string {
  return `¡Hola! Estoy vendiendo números de la ${p.rifa} para ${p.vendedor}. Puedes elegir tu número y pagar por transferencia aquí: ${urlCompraFolio(p.token)}`;
}

export const enlaceWhatsAppTexto = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
