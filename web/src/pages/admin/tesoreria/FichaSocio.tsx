import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, MenuItem, Stack,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha, formatoTelefono } from '../../../lib/formato';
import { descargar } from '../../../lib/reportes';
import { rpc, supabase } from '../../../lib/supabase';
import {
  detalleImputacion, enlaceWhatsApp, type EstadoCuenta, hoyChile, MEDIOS, type Medio, mensajeReciboWhatsApp, type PagoCuota,
  reciboPdf, subirRespaldo, verRespaldo,
} from '../../../lib/tesoreria';
import { FormSocio } from './Socios';
import { urlBase } from '../../../lib/urlPublica';

const REG: Record<string, { t: string; c: 'default' | 'success' | 'warning' | 'error' }> = {
  no_aplica: { t: 'No aplica', c: 'default' }, pendiente: { t: 'Pendiente', c: 'warning' },
  pagada: { t: 'Pagada', c: 'success' }, condonada: { t: 'Condonada', c: 'success' },
};

async function datosInstitucion() {
  const { data } = await supabase.from('configuraciones').select('clave, valor').in('clave', ['institucion.centro_padres', 'institucion.colegio']);
  const v = Object.fromEntries((data ?? []).map((x) => [x.clave, String(x.valor)]));
  return { centro: v['institucion.centro_padres'] ?? 'Centro de Padres', colegio: v['institucion.colegio'] ?? '' };
}

export default function FichaSocio() {
  const { id = '' } = useParams();
  const auth = useAuth();
  const avisar = useAviso();
  const puede = auth.tiene('tesoreria.gestionar');
  const [c, setC] = useState<EstadoCuenta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pagar, setPagar] = useState(false);
  const [editar, setEditar] = useState(false);
  const [anular, setAnular] = useState<PagoCuota | null>(null);
  const [editarPago, setEditarPago] = useState<PagoCuota | null>(null);
  const [condonar, setCondonar] = useState<{ concepto: 'cuota' | 'regularizacion'; anio: number | null } | null>(null);
  const [inst, setInst] = useState({ centro: 'Centro de Padres', colegio: '' });
  const [rutas, setRutas] = useState<Record<string, string>>({});
  const [acceso, setAcceso] = useState<{ tiene: boolean; debe_cambiar: boolean; ultimo_ingreso: string | null; bloqueado: boolean } | null>(null);
  const [claveNueva, setClaveNueva] = useState<{ rut: string; clave: string } | null>(null);
  const [quitarAcceso, setQuitarAcceso] = useState(false);
  const [aportante, setAportante] = useState(false);
  const nav = useNavigate();

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const [cta, ac, rs] = await Promise.all([
        rpc<EstadoCuenta>('estado_cuenta_socio', { p_socio_id: id }),
        rpc<{ tiene: boolean; debe_cambiar: boolean; ultimo_ingreso: string | null; bloqueado: boolean } | null>('estado_acceso_socio', { p_socio_id: id }),
        supabase.from('pagos_cuota').select('id, comprobante_path').eq('socio_id', id).not('comprobante_path', 'is', null),
      ]);
      setC(cta);
      setAcceso(ac);
      setRutas(Object.fromEntries((rs.data ?? []).map((x) => [x.id, x.comprobante_path as string])));
    } catch (e) { setError(mensajeError(e)); }
  }, [id]);
  useEffect(() => { void cargar(); void datosInstitucion().then(setInst); }, [cargar]);

  if (error) return <ErrorCaja error={error} onReintentar={cargar} />;
  if (!c) return <Cargando />;
  const s = c.socio;
  const recibo = async (p: PagoCuota) => descargar(await reciboPdf(s, p, inst.centro, inst.colegio), `RECIBO_${p.folio_recibo ?? 'SN'}_${s.nombre.replace(/\W+/g, '_')}.pdf`);
  const recordatorio = [
    `Hola ${s.nombre.split(' ')[0]}, le escribimos de Tesorería del ${inst.centro}.`,
    c.anios_adeudados.length ? `Según nuestros registros, tiene pendiente la cuota social de ${c.anios_adeudados.join(', ')} (${clp(c.deuda_vencida)}).` : '',
    c.antiguo.regularizacion.estado === 'pendiente' ? `También queda pendiente la regularización del período ${c.antiguo.desde}–${c.antiguo.hasta}${c.antiguo.regularizacion.saldo ? ` (${clp(c.antiguo.regularizacion.saldo)})` : ''}.` : '',
    'Puede pagar por transferencia y enviarnos el comprobante. ¡Gracias por apoyar al Centro de Padres!',
  ].filter(Boolean).join('\n');

  return (
    <>
      <Button component={Link} to="/admin/socios" startIcon={<ArrowBackIcon />} sx={{ mb: 1 }}>Socios</Button>
      <Card sx={{ mb: 2 }}><CardContent>
        <Stack direction="row" alignItems="flex-start" gap={1}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="caption" color="text.secondary">Socio N° {s.numero}</Typography>
            <Typography variant="h2">{s.nombre}</Typography>
            <Typography variant="body2" color="text.secondary">
              {s.rut ?? 'Sin RUT'} · {formatoTelefono(s.telefono) || 'Sin celular'}{s.email ? ` · ${s.email}` : ''}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Ingreso: {s.fecha_ingreso ? fecha(s.fecha_ingreso) : 'sin fecha'}{s.cursos ? ` · ${s.cursos}` : ''}
              {s.estado === 'retirado' && ` · Retirado el ${fecha(s.fecha_retiro)}${s.motivo_retiro ? ` (${s.motivo_retiro})` : ''}`}
            </Typography>
            {s.observaciones && <Typography variant="body2" sx={{ mt: 0.5 }}>📝 {s.observaciones}</Typography>}
          </Box>
          {s.estado === 'retirado' ? <Chip label="Retirado" /> : c.al_dia ? <Chip color="success" label="Al día" /> : <Chip color="error" label={c.deuda_total ? `Debe ${clp(c.deuda_total)}` : 'Pendiente'} />}
        </Stack>
        <Stack direction="row" gap={1} sx={{ mt: 2 }} flexWrap="wrap">
          {puede && <Button variant="contained" onClick={() => setPagar(true)}>Registrar pago</Button>}
          {puede && <Button variant="outlined" onClick={() => setEditar(true)}>Editar datos</Button>}
          {puede && <Button color="warning" onClick={() => setAportante(true)}>No es socio: pasar a aportes</Button>}
          {!c.al_dia && s.estado === 'activo' && (
            <Button variant="outlined" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(s.telefono, recordatorio)} target="_blank" rel="noopener">Recordar deuda</Button>
          )}
        </Stack>
      </CardContent></Card>

      {s.estado === 'activo' && (
        <Card variant="outlined" sx={{ mb: 2 }}><CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Box sx={{ flex: 1, minWidth: 180 }}>
              <Typography fontWeight={700}>Portal del socio</Typography>
              <Typography variant="body2" color="text.secondary">
                {!acceso ? (s.rut ? 'Sin acceso todavía' : 'Registre el RUT para darle acceso')
                  : acceso.bloqueado ? 'Bloqueado por intentos fallidos (se libera solo en 15 min o con clave nueva)'
                  : acceso.debe_cambiar ? 'Clave temporal enviada; aún no la cambia'
                  : acceso.ultimo_ingreso ? `Activo · último ingreso ${fecha(acceso.ultimo_ingreso)}` : 'Activo'}
              </Typography>
            </Box>
            {puede && s.rut && <Button size="small" variant="outlined" onClick={async () => {
              try { setClaveNueva(await rpc('crear_acceso_socio', { p_socio_id: s.id })); await cargar(); } catch (e) { avisar(mensajeError(e), 'error'); }
            }}>{acceso ? 'Nueva clave' : 'Dar acceso'}</Button>}
            {puede && acceso && <Button size="small" color="error" onClick={() => setQuitarAcceso(true)}>Quitar acceso</Button>}
          </Stack>
        </CardContent></Card>
      )}

      <Typography variant="h3" gutterBottom>Cuota anual por socio</Typography>
      <Card sx={{ mb: 2 }}>
        <Table size="small">
          <TableHead><TableRow><TableCell>Año</TableCell><TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Valor</TableCell><TableCell align="right">Pagado</TableCell><TableCell>Estado</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>
            {c.anual.map((a) => (
              <TableRow key={a.anio}>
                <TableCell><b>{a.anio}</b></TableCell>
                <TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>{clp(a.valor)}</TableCell>
                <TableCell align="right">{clp(a.pagado)}</TableCell>
                <TableCell>
                  {a.condonado ? <Chip size="small" color="success" variant="outlined" label="Condonado" />
                    : a.saldo === 0 ? <Chip size="small" color="success" label="Pagado" />
                    : <Chip size="small" color={a.vencido ? 'error' : 'warning'} label={`${a.vencido ? 'Debe' : 'Por pagar'} ${clp(a.saldo)}`} />}
                </TableCell>
                <TableCell>{puede && a.saldo > 0 && !a.condonado && <Button size="small" onClick={() => setCondonar({ concepto: 'cuota', anio: a.anio })}>Condonar</Button>}</TableCell>
              </TableRow>
            ))}
            {c.anual.length === 0 && <TableRow><TableCell colSpan={5}>Sin años por cobrar con el sistema anual.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>

      {c.antiguo.anios.length > 0 && (
        <>
          <Typography variant="h3" gutterBottom>Sistema antiguo ({c.antiguo.desde}–{c.antiguo.hasta}, por estudiante)</Typography>
          <Card sx={{ mb: 2 }}><CardContent>
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 1 }}>
              {c.antiguo.anios.map((a) => <Chip key={a.anio} variant="outlined" color={a.pagado ? 'success' : 'default'} label={`${a.anio}: ${a.pagado ? clp(a.pagado) : 'sin pago'}`} />)}
            </Stack>
            <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
              <Typography>Cuota de regularización:</Typography>
              <Chip size="small" color={REG[c.antiguo.regularizacion.estado].c} label={REG[c.antiguo.regularizacion.estado].t} />
              {c.antiguo.regularizacion.estado === 'pendiente' && (
                <Typography variant="body2" color="text.secondary">
                  {c.antiguo.regularizacion.monto == null ? 'Monto por definir por la directiva' : `Saldo ${clp(c.antiguo.regularizacion.saldo)}`}
                  {c.antiguo.regularizacion.pagado > 0 && ` · abonado ${clp(c.antiguo.regularizacion.pagado)}`}
                </Typography>
              )}
              {puede && c.antiguo.regularizacion.estado === 'pendiente' && <Button size="small" onClick={() => setCondonar({ concepto: 'regularizacion', anio: null })}>Condonar</Button>}
            </Stack>
          </CardContent></Card>
        </>
      )}

      <Typography variant="h3" gutterBottom>Pagos</Typography>
      <Stack gap={1} sx={{ mb: 2 }}>
        {c.pagos.length === 0 && <Typography color="text.secondary">Sin pagos registrados.</Typography>}
        {c.pagos.map((p) => (
          <Card key={p.id} variant="outlined" sx={{ opacity: p.estado === 'anulado' ? 0.55 : 1 }}><CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
            <Stack direction="row" alignItems="center" gap={1}>
              <Box sx={{ flex: 1 }}>
                <Typography fontWeight={700}>{clp(p.monto)} · {detalleImputacion(p)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {fecha(p.fecha)}{p.fecha_estimada ? ' (estimada)' : ''} · {MEDIOS[p.medio]} · Recibo N° {p.folio_recibo ?? '—'}{p.origen === 'importacion' ? ' · historial' : ''}
                </Typography>
                {p.observacion && <Typography variant="body2">{p.observacion}</Typography>}
                {p.estado === 'anulado' && <Typography variant="body2" color="error">Anulado: {p.motivo_anulacion}</Typography>}
              </Box>
            </Stack>
            <Stack direction="row" gap={0.5} sx={{ mt: 1 }} flexWrap="wrap">
              <Button size="small" onClick={() => recibo(p)}>Recibo PDF</Button>
              {p.estado === 'aprobado' && (
                <Button size="small" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(s.telefono, mensajeReciboWhatsApp(s, p, inst.centro, c.deuda_total))} target="_blank" rel="noopener">Enviar</Button>
              )}
              {rutas[p.id] && <Button size="small" onClick={() => verRespaldo(rutas[p.id]).catch((e) => avisar(mensajeError(e), 'error'))}>Comprobante</Button>}
              {puede && p.estado === 'aprobado' && <Button size="small" onClick={() => setEditarPago(p)}>{rutas[p.id] ? 'Editar' : 'Editar / subir comprobante'}</Button>}
              {puede && p.estado === 'aprobado' && <Button size="small" color="error" onClick={() => setAnular(p)}>Anular</Button>}
            </Stack>
          </CardContent></Card>
        ))}
      </Stack>

      {c.condonaciones.length > 0 && (
        <>
          <Typography variant="h3" gutterBottom>Condonaciones</Typography>
          {c.condonaciones.map((x) => (
            <Typography key={x.id} variant="body2" sx={{ mb: 0.5, textDecoration: x.anulada ? 'line-through' : 'none' }}>
              {x.concepto === 'cuota' ? `Cuota ${x.anio}` : 'Regularización'} · {x.motivo} · autorizó {x.autorizado_por} · {fecha(x.created_at)}
              {puede && !x.anulada && <Button size="small" onClick={async () => { await rpc('anular_condonacion', { p_id: x.id }); await cargar(); }}>Deshacer</Button>}
            </Typography>
          ))}
        </>
      )}

      {claveNueva && (
        <Dialog open onClose={() => setClaveNueva(null)} fullWidth maxWidth="xs">
          <DialogTitle>Acceso al portal</DialogTitle>
          <DialogContent>
            <Typography>RUT: <b>{claveNueva.rut}</b></Typography>
            <Typography>Clave temporal: <b style={{ fontSize: 20, letterSpacing: 2 }}>{claveNueva.clave}</b></Typography>
            <Alert severity="info" sx={{ mt: 2 }}>Envíela ahora: por seguridad no se vuelve a mostrar. Al entrar, el socio crea su propia clave.</Alert>
          </DialogContent>
          <DialogActions sx={{ p: 2 }}>
            <Button onClick={() => setClaveNueva(null)}>Cerrar</Button>
            <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(s.telefono, [
              `Hola ${s.nombre.split(' ')[0]}, le escribimos de Tesorería del ${inst.centro}.`,
              'Ya puede revisar sus cuotas, pagos y recibos en el portal del socio:',
              `${urlBase()}/socios`,
              `RUT: ${claveNueva.rut}`, `Clave temporal: ${claveNueva.clave}`,
              'Al entrar le pediremos crear su propia clave. No comparta este mensaje.',
            ].join('\n'))} target="_blank" rel="noopener">Enviar por WhatsApp</Button>
          </DialogActions>
        </Dialog>
      )}
      <Confirmar abierto={aportante} titulo="Pasar a aportes" peligro pedirMotivo="Motivo (queda en la bitácora)" minMotivo={5} textoConfirmar="Pasar a aportes"
        mensaje={<>
          <b>{s.nombre}</b> dejará de estar en la lista de socios. {c.pagos.filter((p) => p.estado === 'aprobado').length > 0
            ? <>Sus pagos ({clp(c.pagos.filter((p) => p.estado === 'aprobado').reduce((a, p) => a + p.monto, 0))}) quedarán como <b>aportes</b> en el libro de caja, con la misma fecha y N° de recibo. El total de la caja no cambia.</>
            : <>No tiene pagos registrados.</>}
        </>}
        onCancelar={() => setAportante(false)}
        onConfirmar={async (m) => {
          const r = await rpc<{ nombre: string; aportes: number }>('convertir_socio_en_aportante', { p_socio_id: s.id, p_motivo: m });
          setAportante(false);
          avisar(`${r.nombre} ahora figura en Aportes (${r.aportes} aporte${r.aportes === 1 ? '' : 's'})`);
          nav('/admin/socios?ver=aportes');
        }} />
      <Confirmar abierto={quitarAcceso} titulo="Quitar acceso al portal" peligro mensaje="El socio no podrá entrar al portal hasta que le dé acceso de nuevo."
        onCancelar={() => setQuitarAcceso(false)}
        onConfirmar={async () => { await rpc('quitar_acceso_socio', { p_socio_id: s.id }); setQuitarAcceso(false); await cargar(); }} />
      {editarPago && <DialogoEditarPago p={editarPago} onCerrar={(ok) => { setEditarPago(null); if (ok) void cargar(); }} />}
      {pagar && <DialogoPago c={c} inst={inst} onCerrar={(ok) => { setPagar(false); if (ok) void cargar(); }} />}
      {editar && <FormSocio inicial={s} onCerrar={(r) => { setEditar(false); if (r) void cargar(); }} />}
      <Confirmar abierto={!!anular} titulo="Anular pago" peligro pedirMotivo="Motivo" minMotivo={10}
        mensaje={<>El pago de {clp(anular?.monto)} (recibo N° {anular?.folio_recibo}) queda anulado y su ingreso sale del libro de caja. No se borra.</>}
        onCancelar={() => setAnular(null)}
        onConfirmar={async (m) => { await rpc('anular_pago_cuota', { p_pago_id: anular!.id, p_motivo: m }); setAnular(null); avisar('Pago anulado'); await cargar(); }} />
      {condonar && <DialogoCondonar socioId={s.id} {...condonar} onCerrar={(ok) => { setCondonar(null); if (ok) void cargar(); }} />}
    </>
  );
}

// ---------------------------------------------------------------------------
function DialogoPago({ c, inst, onCerrar }: { c: EstadoCuenta; inst: { centro: string; colegio: string }; onCerrar: (ok: boolean) => void }) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const regPend = c.antiguo.regularizacion.estado === 'pendiente';
  const pendientesAnual = c.anual.filter((a) => a.saldo > 0 && !a.condonado);
  const [concepto, setConcepto] = useState<'cuota' | 'regularizacion'>(pendientesAnual.length || !regPend ? 'cuota' : 'regularizacion');
  const sugerido = concepto === 'regularizacion' ? c.antiguo.regularizacion.saldo ?? 0 : pendientesAnual.reduce((a, x) => a + x.saldo, 0) || (c.anual.at(-1)?.valor ?? 10000);
  const [monto, setMonto] = useState(String(sugerido || ''));
  const [anio, setAnio] = useState<string>('');
  const [fechaPago, setFechaPago] = useState(hoyChile());
  const [medio, setMedio] = useState<Medio>('transferencia');
  const [folio, setFolio] = useState('');
  const [obs, setObs] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [hecho, setHecho] = useState<{ folio: number; imputado: string; pago: PagoCuota; deuda: number } | null>(null);
  useEffect(() => { void rpc<number>('siguiente_folio_recibo').then((n) => setFolio(String(n))); }, []);
  useEffect(() => { setMonto(String(sugerido || '')); }, [concepto]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async () => {
    setError(null); setGuardando(true);
    try {
      const montoNum = Number(monto.replace(/\D/g, ''));
      if (!montoNum) throw new Error('Ingrese el monto.');
      const path = archivo ? await subirRespaldo('cuotas', archivo) : null;
      const r = await rpc<{ id: string; folio: number; imputado: string }>('registrar_pago_cuota', {
        p_socio_id: c.socio.id, p_monto: montoNum, p_fecha: fechaPago, p_medio: medio, p_concepto: concepto,
        p_anio: concepto === 'cuota' && anio ? Number(anio) : null, p_folio: folio ? Number(folio) : null,
        p_observacion: obs || null, p_comprobante_path: path,
      });
      const nueva = await rpc<EstadoCuenta>('estado_cuenta_socio', { p_socio_id: c.socio.id });
      setHecho({ ...r, pago: nueva.pagos.find((p) => p.id === r.id)!, deuda: nueva.deuda_total });
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  };

  if (hecho) {
    return (
      <Dialog open onClose={() => onCerrar(true)} fullWidth maxWidth="sm">
        <DialogTitle>Pago registrado ✓</DialogTitle>
        <DialogContent>
          <Typography>Recibo N° <b>{hecho.folio}</b> · {clp(hecho.pago.monto)} · {hecho.imputado.replace(/(^|, )(\d{4})/g, '$1Cuota $2').replace('regularización', 'Regularización')}</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>{hecho.deuda > 0 ? `Saldo pendiente: ${clp(hecho.deuda)}` : 'El socio quedó al día.'}</Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={async () => descargar(await reciboPdf(c.socio, hecho.pago, inst.centro, inst.colegio), `RECIBO_${hecho.folio}.pdf`)}>Recibo PDF</Button>
          <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(c.socio.telefono, mensajeReciboWhatsApp(c.socio, hecho.pago, inst.centro, hecho.deuda))} target="_blank" rel="noopener">
            Enviar por WhatsApp
          </Button>
          <Button onClick={() => onCerrar(true)}>Listo</Button>
        </DialogActions>
      </Dialog>
    );
  }
  return (
    <Dialog open onClose={() => !guardando && onCerrar(false)} fullScreen={movil} fullWidth maxWidth="sm">
      <DialogTitle>Registrar pago · {c.socio.nombre}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          {regPend && (
            <ToggleButtonGroup exclusive fullWidth value={concepto} onChange={(_, v) => v && setConcepto(v)} color="primary">
              <ToggleButton value="cuota">Cuota anual</ToggleButton>
              <ToggleButton value="regularizacion">Regularización {c.antiguo.desde}–{c.antiguo.hasta}</ToggleButton>
            </ToggleButtonGroup>
          )}
          {concepto === 'regularizacion' && c.antiguo.regularizacion.monto == null && (
            <Alert severity="info">La directiva aún no define el monto de la regularización. Puede registrar el abono igual.</Alert>
          )}
          <TextField label="Monto" value={Number(monto.replace(/\D/g, '')) ? Number(monto.replace(/\D/g, '')).toLocaleString('es-CL') : ''} onChange={(e) => setMonto(e.target.value)}
            inputProps={{ inputMode: 'numeric', style: { fontSize: 26, fontWeight: 800 } }} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
            helperText={concepto === 'cuota' ? (pendientesAnual.length ? `Pendiente: ${pendientesAnual.map((a) => `${a.anio} (${clp(a.saldo)})`).join(', ')}` : 'Sin deuda: el pago se adelanta al próximo año') : ''} />
          {concepto === 'cuota' && (
            <TextField select label="Aplicar a" value={anio} onChange={(e) => setAnio(e.target.value)}>
              <MenuItem value="">Automático (el año más antiguo pendiente)</MenuItem>
              {[...c.anual.map((a) => a.anio), (c.anual.at(-1)?.anio ?? new Date().getFullYear()) + 1].map((y) => <MenuItem key={y} value={String(y)}>Desde {y}</MenuItem>)}
            </TextField>
          )}
          <ToggleButtonGroup exclusive fullWidth value={medio} onChange={(_, v) => v && setMedio(v)} color="primary">
            <ToggleButton value="efectivo">Efectivo</ToggleButton><ToggleButton value="transferencia">Transferencia</ToggleButton>
          </ToggleButtonGroup>
          <Stack direction="row" gap={1}>
            <TextField type="date" label="Fecha" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
            <TextField label="N° recibo" value={folio} onChange={(e) => setFolio(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }} sx={{ width: 120 }} />
          </Stack>
          <TextField label="Observación (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
          <Button variant="outlined" component="label" startIcon={<CameraAltIcon />}>
            {archivo ? `📎 ${archivo.name.slice(0, 30)}` : 'Comprobante de transferencia (opcional)'}
            <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Button>
          <Typography variant="caption" color="text.secondary">El comprobante se guarda en Drive en Tesorería/Socios/{String(c.socio.numero).padStart(3, '0')} - {c.socio.nombre}.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" size="large" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Registrar'}</Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoCondonar({ socioId, concepto, anio, onCerrar }: { socioId: string; concepto: 'cuota' | 'regularizacion'; anio: number | null; onCerrar: (ok: boolean) => void }) {
  const [motivo, setMotivo] = useState('');
  const [autorizo, setAutorizo] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="sm">
      <DialogTitle>Condonar {concepto === 'cuota' ? `cuota ${anio}` : 'regularización'}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <Alert severity="info">Queda registrado quién autorizó y por qué. Se puede deshacer.</Alert>
          <TextField label="Motivo (ej: acuerdo de directiva, acta N°…)" value={motivo} onChange={(e) => setMotivo(e.target.value)} multiline minRows={2} />
          <TextField label="Autorizado por" value={autorizo} onChange={(e) => setAutorizo(e.target.value)} placeholder="Directiva / Presidenta" />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" disabled={motivo.trim().length < 10 || autorizo.trim().length < 3} onClick={async () => {
          try { await rpc('condonar', { p_socio_id: socioId, p_concepto: concepto, p_anio: anio, p_motivo: motivo, p_autorizado_por: autorizo }); onCerrar(true); }
          catch (e) { setError(mensajeError(e)); }
        }}>Condonar</Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoEditarPago({ p, onCerrar }: { p: PagoCuota; onCerrar: (ok: boolean) => void }) {
  const [fechaP, setFechaP] = useState(p.fecha);
  const [medio, setMedio] = useState<Medio>(p.medio);
  const [folio, setFolio] = useState(p.folio_recibo ? String(p.folio_recibo) : '');
  const [obs, setObs] = useState(p.observacion ?? '');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  return (
    <Dialog open onClose={() => !g && onCerrar(false)} fullWidth maxWidth="sm">
      <DialogTitle>Corregir pago de {clp(p.monto)}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">{detalleImputacion(p)}. Si el monto o el año están mal, anule el pago y regístrelo de nuevo.</Typography>
          <Button variant="outlined" component="label" startIcon={<CameraAltIcon />} size="large">
            {archivo ? `📎 ${archivo.name.slice(0, 30)}` : p.tiene_comprobante ? 'Reemplazar comprobante' : 'Subir comprobante'}
            <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Button>
          <ToggleButtonGroup exclusive fullWidth value={medio} onChange={(_, v) => v && setMedio(v)} color="primary">
            <ToggleButton value="efectivo">Efectivo</ToggleButton><ToggleButton value="transferencia">Transferencia</ToggleButton>
          </ToggleButtonGroup>
          <Stack direction="row" gap={1}>
            <TextField type="date" label="Fecha" value={fechaP} onChange={(e) => setFechaP(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
            <TextField label="N° recibo" value={folio} onChange={(e) => setFolio(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }} sx={{ width: 120 }} />
          </Stack>
          <TextField label="Observación" value={obs} onChange={(e) => setObs(e.target.value)} />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)} disabled={g}>Cancelar</Button>
        <Button variant="contained" disabled={g} onClick={async () => {
          setG(true); setError(null);
          try {
            const path = archivo ? await subirRespaldo('cuotas', archivo) : null;
            await rpc('editar_pago_cuota', { p_pago_id: p.id, p: { fecha: fechaP, medio, folio_recibo: folio, observacion: obs, ...(path ? { comprobante_path: path } : {}) } });
            onCerrar(true);
          } catch (e) { setError(mensajeError(e)); } finally { setG(false); }
        }}>{g ? 'Guardando…' : 'Guardar'}</Button>
      </DialogActions>
    </Dialog>
  );
}
