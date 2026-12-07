import LockIcon from '@mui/icons-material/Lock';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  Alert, Box, Button, Card, CardContent, Chip, Container, InputAdornment, Link, Stack, Table, TableBody, TableCell, TableHead, TableRow,
  TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Link as RLink } from 'react-router-dom';
import { Cargando } from '../../components/comunes';
import { useConfigPublica } from '../../components/Layouts';
import { mensajeError } from '../../lib/errores';
import { clp, fecha } from '../../lib/formato';
import { descargar } from '../../lib/reportes';
import { llamarFuncion, rpc } from '../../lib/supabase';
import { detalleImputacion, type EstadoCuenta, hoyChile, MEDIOS, reciboPdf } from '../../lib/tesoreria';

const CLAVE_SESION = 'ccpp_socio';
const leerToken = () => { try { return sessionStorage.getItem(CLAVE_SESION); } catch { return null; } };
const guardarToken = (t: string | null) => { try { if (t) sessionStorage.setItem(CLAVE_SESION, t); else sessionStorage.removeItem(CLAVE_SESION); } catch { /* sin almacenamiento */ } };

type Cuenta = EstadoCuenta & { debe_cambiar: boolean; cuota_actual: number };

/** Portal del socio: ingresa con RUT + clave y ve su estado de cuotas. */
export default function PortalSocio() {
  const [token, setToken] = useState<string | null>(leerToken);
  const [c, setC] = useState<Cuenta | null>(null);
  const [error, setError] = useState<string | null>(null);

  const salir = useCallback(async () => {
    if (token) await rpc('salir_socio', { p_token: token }).catch(() => {});
    guardarToken(null); setToken(null); setC(null);
  }, [token]);
  const cargar = useCallback(async () => {
    if (!token) return;
    setError(null);
    try { setC(await rpc<Cuenta>('portal_estado_cuenta', { p_token: token })); }
    catch (e) {
      const m = mensajeError(e);
      if (/sesión|ingresar/i.test(m) || /SESION_VENCIDA/.test(String((e as Error).message))) { guardarToken(null); setToken(null); setError('Su sesión terminó. Ingrese nuevamente.'); }
      else setError(m);
    }
  }, [token]);
  useEffect(() => { document.title = 'Portal del socio'; void cargar(); }, [cargar]);

  if (!token) return <Ingreso aviso={error} onIngreso={(t) => { guardarToken(t); setToken(t); }} />;
  if (!c) return error ? <Container sx={{ py: 3 }}><Alert severity="error">{error}</Alert></Container> : <Cargando />;
  if (c.debe_cambiar) return <CambiarClave token={token} obligatorio onListo={cargar} />;
  return <MiCuenta c={c} token={token} onSalir={salir} onCambio={cargar} />;
}

function Ingreso({ aviso, onIngreso }: { aviso: string | null; onIngreso: (t: string) => void }) {
  const [rut, setRut] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(aviso);
  const [g, setG] = useState(false);
  const entrar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setG(true);
    try {
      const r = await rpc<{ ok: boolean; token?: string; error?: string }>('ingresar_socio', { p_rut: rut, p_clave: clave });
      if (!r.ok || !r.token) setError(r.error ?? 'No se pudo ingresar.');
      else onIngreso(r.token);
    } catch (err) { setError(mensajeError(err)); } finally { setG(false); }
  };
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Card><CardContent component="form" onSubmit={entrar}>
        <Stack alignItems="center" sx={{ mb: 2 }}><LockIcon color="primary" fontSize="large" /></Stack>
        <Typography variant="h2" align="center" gutterBottom>Portal del socio</Typography>
        <Typography color="text.secondary" align="center" sx={{ mb: 2 }}>Revise sus cuotas, pagos y recibos.</Typography>
        <Stack gap={2}>
          <TextField label="RUT" value={rut} onChange={(e) => setRut(e.target.value)} placeholder="12.345.678-9" autoComplete="username" required />
          <TextField label="Clave" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" required />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={g}>{g ? 'Ingresando…' : 'Ingresar'}</Button>
          <Typography variant="body2" align="center">
            ¿No tiene clave o la olvidó? <Link component={RLink} to="/socios/solicitar">Solicitar acceso</Link>
          </Typography>
        </Stack>
      </CardContent></Card>
    </Container>
  );
}

export function CambiarClave({ token, obligatorio = false, onListo }: { token: string; obligatorio?: boolean; onListo: () => void }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repite, setRepite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const guardar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (nueva !== repite) { setError('Las claves nuevas no coinciden.'); return; }
    try { await rpc('cambiar_clave_socio', { p_token: token, p_actual: actual, p_nueva: nueva }); onListo(); } catch (err) { setError(mensajeError(err)); }
  };
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Card><CardContent component="form" onSubmit={guardar}>
        <Typography variant="h2" gutterBottom>{obligatorio ? 'Cree su clave personal' : 'Cambiar clave'}</Typography>
        {obligatorio && <Typography color="text.secondary" sx={{ mb: 2 }}>La clave que le enviamos es temporal. Elija una nueva de al menos 8 caracteres.</Typography>}
        <Stack gap={2}>
          <TextField label={obligatorio ? 'Clave temporal' : 'Clave actual'} type="password" value={actual} onChange={(e) => setActual(e.target.value)} autoComplete="current-password" required />
          <TextField label="Clave nueva" type="password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoComplete="new-password" required helperText="Mínimo 8 caracteres" />
          <TextField label="Repita la clave nueva" type="password" value={repite} onChange={(e) => setRepite(e.target.value)} autoComplete="new-password" required />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large">Guardar clave</Button>
        </Stack>
      </CardContent></Card>
    </Container>
  );
}

const ESTADO_PAGO: Record<string, { t: string; c: 'success' | 'warning' | 'error' | 'default' }> = {
  aprobado: { t: 'Confirmado', c: 'success' }, pendiente: { t: 'En revisión', c: 'warning' }, rechazado: { t: 'Rechazado', c: 'error' }, anulado: { t: 'Anulado', c: 'default' },
};

function MiCuenta({ c, token, onSalir, onCambio }: { c: Cuenta; token: string; onSalir: () => void; onCambio: () => void }) {
  const cfg = useConfigPublica();
  const [informar, setInformar] = useState(false);
  const [clave, setClave] = useState(false);
  const s = c.socio;
  const reg = c.antiguo.regularizacion;
  if (clave) return <CambiarClave token={token} onListo={() => { setClave(false); onCambio(); }} />;
  return (
    <Container maxWidth="sm" sx={{ py: 2, pb: 4 }}>
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="h1" sx={{ flex: 1 }}>Hola, {s.nombre.split(' ')[0]}</Typography>
        <Button onClick={onSalir}>Salir</Button>
      </Stack>
      <Card sx={{ mb: 2, borderLeft: 6, borderColor: c.al_dia ? 'success.main' : 'error.main' }}><CardContent>
        <Typography variant="h2">{c.al_dia ? '¡Está al día! 🎉' : `Saldo pendiente: ${clp(c.deuda_total)}`}</Typography>
        <Typography color="text.secondary">
          Socio N° {s.numero}{s.fecha_ingreso ? ` · socio desde ${fecha(s.fecha_ingreso)}` : ''}
        </Typography>
        {!c.al_dia && c.anios_adeudados.length > 0 && <Typography sx={{ mt: 1 }}>Cuotas pendientes: <b>{c.anios_adeudados.join(', ')}</b></Typography>}
        {reg.estado === 'pendiente' && (
          <Typography sx={{ mt: 1 }}>Regularización {c.antiguo.desde}–{c.antiguo.hasta}: {reg.monto == null ? 'monto por definir por la directiva' : <b>{clp(reg.saldo)}</b>}</Typography>
        )}
        <Button variant="contained" startIcon={<UploadFileIcon />} sx={{ mt: 2 }} onClick={() => setInformar(true)}>Informar un pago</Button>
      </CardContent></Card>

      {informar && <InformarPago token={token} sugerido={c.deuda_total || c.cuota_actual} onCerrar={(ok) => { setInformar(false); if (ok) onCambio(); }} />}

      <Typography variant="h3" gutterBottom>Cuota anual por familia</Typography>
      <Card sx={{ mb: 2 }}>
        <Table size="small">
          <TableHead><TableRow><TableCell>Año</TableCell><TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>Valor</TableCell><TableCell align="right">Pagado</TableCell><TableCell>Estado</TableCell></TableRow></TableHead>
          <TableBody>
            {c.anual.map((a) => (
              <TableRow key={a.anio}>
                <TableCell><b>{a.anio}</b></TableCell><TableCell align="right" sx={{ display: { xs: 'none', sm: 'table-cell' } }}>{clp(a.valor)}</TableCell><TableCell align="right">{clp(a.pagado)}</TableCell>
                <TableCell>{a.condonado ? <Chip size="small" label="Condonada" color="success" variant="outlined" /> : a.saldo === 0 ? <Chip size="small" label="Pagada" color="success" />
                  : <Chip size="small" color={a.vencido ? 'error' : 'warning'} label={`${a.vencido ? 'Pendiente' : 'Por pagar'} ${clp(a.saldo)}`} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {c.antiguo.anios.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Sistema anterior ({c.antiguo.desde}–{c.antiguo.hasta}, por estudiante): {c.antiguo.anios.map((a) => `${a.anio}: ${a.pagado ? clp(a.pagado) : 'sin pago'}`).join(' · ')}
        </Typography>
      )}

      <Typography variant="h3" gutterBottom>Mis pagos</Typography>
      <Stack gap={1} sx={{ mb: 2 }}>
        {c.pagos.length === 0 && <Typography color="text.secondary">Aún no hay pagos registrados.</Typography>}
        {c.pagos.map((p) => (
          <Card key={p.id} variant="outlined"><CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
            <Stack direction="row" alignItems="center" gap={1}>
              <Box sx={{ flex: 1 }}>
                <Typography fontWeight={700}>{clp(p.monto)}{p.estado === 'aprobado' ? ` · ${detalleImputacion(p)}` : ''}</Typography>
                <Typography variant="body2" color="text.secondary">{fecha(p.fecha)} · {MEDIOS[p.medio]}{p.folio_recibo ? ` · Recibo N° ${p.folio_recibo}` : ''}</Typography>
                {p.estado === 'rechazado' && p.motivo_anulacion && <Typography variant="body2" color="error">Motivo: {p.motivo_anulacion}</Typography>}
              </Box>
              <Stack alignItems="flex-end" gap={0.5}>
                <Chip size="small" color={ESTADO_PAGO[p.estado].c} label={ESTADO_PAGO[p.estado].t} />
                {p.estado === 'aprobado' && p.folio_recibo && (
                  <Button size="small" onClick={async () => descargar(await reciboPdf(s, p, cfg['institucion.centro_padres'] || 'Centro de Padres', cfg['institucion.colegio'] || ''), `RECIBO_${p.folio_recibo}.pdf`)}>Recibo</Button>
                )}
              </Stack>
            </Stack>
          </CardContent></Card>
        ))}
      </Stack>
      <Button size="small" onClick={() => setClave(true)}>Cambiar mi clave</Button>
    </Container>
  );
}

function InformarPago({ token, sugerido, onCerrar }: { token: string; sugerido: number; onCerrar: (ok: boolean) => void }) {
  const [monto, setMonto] = useState(String(sugerido || ''));
  const [fechaP, setFechaP] = useState(hoyChile());
  const [medio, setMedio] = useState('transferencia');
  const [obs, setObs] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  const [listo, setListo] = useState(false);
  const enviar = async () => {
    setError(null);
    if (!archivo) { setError('Adjunte la foto o PDF del comprobante.'); return; }
    setG(true);
    try {
      const f = new FormData();
      f.set('tipo', 'socio'); f.set('token', token); f.set('monto', String(Number(monto.replace(/\D/g, '')))); f.set('fecha', fechaP);
      f.set('medio', medio); f.set('observacion', obs); f.set('archivo', archivo);
      await llamarFuncion('subir-comprobante', f);
      setListo(true);
    } catch (e) { setError(mensajeError(e)); } finally { setG(false); }
  };
  if (listo) {
    return (
      <Alert severity="success" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => onCerrar(true)}>OK</Button>}>
        Recibimos su comprobante. Tesorería lo revisará y verá aquí su recibo cuando esté confirmado.
      </Alert>
    );
  }
  return (
    <Card sx={{ mb: 2 }}><CardContent>
      <Typography variant="h3" gutterBottom>Informar un pago</Typography>
      <Stack gap={2}>
        <TextField label="Monto pagado" value={Number(monto.replace(/\D/g, '')) ? Number(monto.replace(/\D/g, '')).toLocaleString('es-CL') : ''} onChange={(e) => setMonto(e.target.value)}
          inputProps={{ inputMode: 'numeric' }} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} />
        <Stack direction="row" gap={1}>
          <TextField type="date" label="Fecha del pago" value={fechaP} onChange={(e) => setFechaP(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
          <ToggleButtonGroup exclusive value={medio} onChange={(_, v) => v && setMedio(v)} size="small">
            <ToggleButton value="transferencia">Transferencia</ToggleButton><ToggleButton value="efectivo">Efectivo</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <TextField label="Comentario (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej: cuota 2026" inputProps={{ maxLength: 300 }} />
        <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}>{archivo ? `📎 ${archivo.name.slice(0, 30)}` : 'Adjuntar comprobante (foto o PDF)'}
          <input hidden type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </Button>
        {error && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" gap={1}>
          <Button onClick={() => onCerrar(false)} disabled={g}>Cancelar</Button>
          <Button variant="contained" onClick={enviar} disabled={g}>{g ? 'Enviando…' : 'Enviar'}</Button>
        </Stack>
      </Stack>
    </CardContent></Card>
  );
}
