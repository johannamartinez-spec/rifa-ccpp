/**
 * POST multipart/form-data. Público (quien sube no tiene cuenta del panel).
 * Valida el archivo en el servidor (tipo real por contenido, tamaño), lo guarda
 * en un bucket PRIVADO con nombre generado y lo registra en la base de datos.
 *   tipo=rifa (por defecto) { codigo, telefono, archivo }            -> bucket comprobantes
 *   tipo=socio  { token, monto, fecha, medio, observacion, archivo }  -> tesoreria/portal/…
 *   tipo=polera { codigo, telefono, archivo }                         -> tesoreria/tienda/…
 *   tipo=aporte { nombre, telefono, monto, fecha, mensaje, archivo }  -> tesoreria/caja/… (aporte por revisar)
 */
import { CODIGO_RESERVA, MAX_BYTES, normalizarTelefono, sha256Hex, validarComprobante } from '../_shared/archivos.ts';
import { clienteServicio, cors, ErrorHttp, manejarError, responder } from '../_shared/servidor.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  try {
    if (req.method !== 'POST') throw new ErrorHttp(405, 'Método no permitido');
    const largo = Number(req.headers.get('content-length') ?? '0');
    if (largo > MAX_BYTES + 64 * 1024) throw new ErrorHttp(413, 'El archivo supera el máximo de 5 MB.');

    const form = await req.formData();
    const tipo = String(form.get('tipo') ?? 'rifa');
    if (tipo === 'socio' || tipo === 'polera' || tipo === 'aporte') return await subirTesoreria(req, form, tipo);
    const codigo = String(form.get('codigo') ?? '').trim().toUpperCase();
    const telefono = normalizarTelefono(String(form.get('telefono') ?? ''));
    const archivo = form.get('archivo');
    if (!CODIGO_RESERVA.test(codigo) || !telefono) throw new ErrorHttp(400, 'Código de reserva o teléfono inválido.');
    if (!(archivo instanceof File)) throw new ErrorHttp(400, 'Debe adjuntar el comprobante.');

    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const v = validarComprobante(archivo.name, archivo.type, bytes);
    if (!v.ok) throw new ErrorHttp(422, v.error);

    const sb = clienteServicio();
    // Verificación previa (barata) antes de almacenar: reserva + teléfono + estado
    const { data: res, error: e1 } = await sb
      .from('reservas')
      .select('id, rifa_id, estado, expira_at, compradores!inner(telefono)')
      .eq('codigo', codigo)
      .eq('compradores.telefono', telefono)
      .maybeSingle();
    if (e1) throw e1;
    if (!res) throw new ErrorHttp(404, 'No encontramos una reserva con ese código y teléfono.');
    if (!['reservado', 'pendiente_pago', 'comprobante_enviado'].includes(res.estado)) {
      throw new ErrorHttp(409, 'Esta reserva ya no admite comprobantes.');
    }

    const sha = await sha256Hex(bytes);
    const ruta = `${res.rifa_id}/${codigo}/${crypto.randomUUID()}.${v.extension}`;
    const { error: e2 } = await sb.storage.from('comprobantes').upload(ruta, bytes, {
      contentType: v.mime, upsert: false, cacheControl: 'private, max-age=0',
    });
    if (e2) throw new Error(`Storage: ${e2.message}`);

    const { data, error: e3 } = await sb.rpc('registrar_comprobante', {
      p_codigo: codigo, p_telefono: telefono, p_storage_path: ruta, p_nombre_original: v.nombreVisible,
      p_mime: v.mime, p_tamano: bytes.length, p_sha256: sha,
    });
    if (e3) {
      await sb.storage.from('comprobantes').remove([ruta]); // no dejar huérfanos
      if (e3.code === '23505') throw new ErrorHttp(409, 'Este mismo archivo ya fue enviado para esta reserva.');
      throw new Error(e3.message);
    }
    return responder(req, { ok: true, ...data });
  } catch (e) {
    return manejarError(req, e);
  }
});

/** Comprobantes de socios (portal) y de pedidos de poleras (tienda). */
async function subirTesoreria(req: Request, form: FormData, tipo: 'socio' | 'polera' | 'aporte'): Promise<Response> {
  const archivo = form.get('archivo');
  if (!(archivo instanceof File)) throw new ErrorHttp(400, 'Debe adjuntar el comprobante.');
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const v = validarComprobante(archivo.name, archivo.type, bytes);
  if (!v.ok) throw new ErrorHttp(422, v.error);
  const sb = clienteServicio();

  // Verificación barata antes de almacenar
  if (tipo === 'socio') {
    const token = String(form.get('token') ?? '');
    if (!/^[0-9a-f]{64}$/.test(token)) throw new ErrorHttp(401, 'Su sesión venció. Vuelva a ingresar.');
  } else if (tipo === 'aporte') {
    const monto = Number(form.get('monto') ?? 0);
    if (String(form.get('nombre') ?? '').trim().length < 3) throw new ErrorHttp(400, 'Escriba su nombre.');
    if (!normalizarTelefono(String(form.get('telefono') ?? ''))) throw new ErrorHttp(400, 'Escriba un celular válido.');
    if (!Number.isInteger(monto) || monto <= 0 || monto > 10_000_000) throw new ErrorHttp(400, 'Escriba el monto aportado.');
  } else {
    const codigo = String(form.get('codigo') ?? '').trim().toUpperCase();
    if (!/^POL-[A-Z0-9]{6}$/.test(codigo) || !normalizarTelefono(String(form.get('telefono') ?? ''))) {
      throw new ErrorHttp(400, 'Código de pedido o celular inválido.');
    }
  }

  const anio = new Date().getUTCFullYear();
  const ext = v.extension === 'jpeg' ? 'jpg' : v.extension;
  const ruta = `${tipo === 'socio' ? 'portal' : tipo === 'aporte' ? 'caja' : 'tienda'}/${anio}/${crypto.randomUUID()}.${ext}`;
  const { error: e1 } = await sb.storage.from('tesoreria').upload(ruta, bytes, { contentType: v.mime, upsert: false, cacheControl: 'private, max-age=0' });
  if (e1) throw new Error(`Storage: ${e1.message}`);

  const { data, error } = tipo === 'aporte'
    ? await sb.rpc('informar_aporte', {
      p_nombre: String(form.get('nombre') ?? ''), p_telefono: normalizarTelefono(String(form.get('telefono') ?? '')),
      p_monto: Number(form.get('monto')), p_fecha: String(form.get('fecha') ?? '') || new Date().toISOString().slice(0, 10),
      p_mensaje: String(form.get('mensaje') ?? ''), p_path: ruta,
    })
    : tipo === 'socio'
    ? await sb.rpc('informar_pago_socio', {
      p_token: String(form.get('token')), p_monto: Number(form.get('monto') ?? 0), p_fecha: String(form.get('fecha') ?? ''),
      p_medio: String(form.get('medio') ?? 'transferencia'), p_observacion: String(form.get('observacion') ?? ''), p_path: ruta,
    })
    : await sb.rpc('registrar_comprobante_polera', {
      p_codigo: String(form.get('codigo')).trim().toUpperCase(), p_telefono: normalizarTelefono(String(form.get('telefono'))), p_path: ruta,
    });
  if (error) {
    await sb.storage.from('tesoreria').remove([ruta]);
    const m = error.message ?? '';
    if (m.startsWith('SESION_VENCIDA')) throw new ErrorHttp(401, 'Su sesión venció. Vuelva a ingresar.');
    if (m.startsWith('PEDIDO_NO_ENCONTRADO')) throw new ErrorHttp(404, 'No encontramos un pedido con ese código y celular.');
    if (m.startsWith('VALIDACION:')) throw new ErrorHttp(409, m.replace('VALIDACION:', '').trim());
    throw new Error(m);
  }
  return responder(req, { ok: true, ...(data as Record<string, unknown>) });
}
