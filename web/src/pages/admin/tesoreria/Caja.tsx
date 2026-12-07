import AddIcon from '@mui/icons-material/Add';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import RemoveIcon from '@mui/icons-material/Remove';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import {
  Alert, Autocomplete, Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Grid, InputAdornment, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha } from '../../../lib/formato';
import { exportarExcel } from '../../../lib/reportes';
import { rpc, supabase } from '../../../lib/supabase';
import { type Actividad, hoyChile, MEDIOS, type Medio, type Movimiento, subirRespaldo, verRespaldo } from '../../../lib/tesoreria';

type Modo = 'ingreso' | 'egreso' | 'aporte';
const ORIGEN: Record<Movimiento['origen'], string> = { manual: '', aporte: 'Aporte', cuota: 'Cuota', polera: 'Polera', rifa: 'Rifa', importacion: 'Historial' };

export default function Caja() {
  const auth = useAuth();
  const puede = auth.tiene('tesoreria.gestionar');
  const [mes, setMes] = useState(hoyChile().slice(0, 7));
  const [lista, setLista] = useState<Movimiento[] | null>(null);
  const [actividades, setActividades] = useState<Actividad[]>([]);
  const [filtroAct, setFiltroAct] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const [nuevo, setNuevo] = useState<Modo | null>(() => (['ingreso', 'egreso', 'aporte'].includes(params.get('nuevo') ?? '') && puede ? params.get('nuevo') as Modo : null));
  useEffect(() => { if (params.get('nuevo')) setParams({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [ver, setVer] = useState<Movimiento | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    const [y, m] = mes.split('-').map(Number);
    const hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const [mv, ac] = await Promise.all([
      supabase.from('movimientos').select('*').gte('fecha', `${mes}-01`).lte('fecha', hasta).order('fecha', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('actividades').select('*').order('nombre'),
    ]);
    if (mv.error) { setError(mensajeError(mv.error)); return; }
    setLista((mv.data ?? []) as Movimiento[]);
    setActividades((ac.data ?? []) as Actividad[]);
  }, [mes]);
  useEffect(() => { void cargar(); }, [cargar]);

  const nombreAct = useMemo(() => new Map(actividades.map((a) => [a.id, a.nombre])), [actividades]);
  const recientes = useMemo(() => [...new Set((lista ?? []).filter((m) => m.origen === 'manual' || m.origen === 'aporte')
    .map((m) => nombreAct.get(m.actividad_id)).filter((x): x is string => !!x))].slice(0, 4), [lista, nombreAct]);
  const vigentes = (lista ?? []).filter((m) => !m.anulado_at && (!filtroAct || m.actividad_id === filtroAct));
  const ing = vigentes.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
  const egr = vigentes.filter((m) => m.tipo === 'egreso').reduce((a, m) => a + m.monto, 0);
  const meses = useMemo(() => {
    const out: string[] = []; const d = new Date(`${hoyChile().slice(0, 7)}-15T12:00:00`);
    for (let i = 0; i < 36; i++) { out.push(d.toISOString().slice(0, 7)); d.setMonth(d.getMonth() - 1); }
    return out;
  }, []);
  const etiquetaMes = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });

  return (
    <>
      <Typography variant="h1" gutterBottom>Libro de caja</Typography>
      {puede && (
        <Grid container spacing={1} sx={{ mb: 2 }}>
          <Grid item xs={4}><Button fullWidth size="large" variant="contained" color="success" startIcon={<AddIcon />} onClick={() => setNuevo('ingreso')} sx={{ py: 1.5 }}>Ingreso</Button></Grid>
          <Grid item xs={4}><Button fullWidth size="large" variant="contained" color="error" startIcon={<RemoveIcon />} onClick={() => setNuevo('egreso')} sx={{ py: 1.5 }}>Egreso</Button></Grid>
          <Grid item xs={4}><Button fullWidth size="large" variant="outlined" startIcon={<VolunteerActivismIcon />} onClick={() => setNuevo('aporte')} sx={{ py: 1.5 }}>Aporte</Button></Grid>
        </Grid>
      )}
      <Stack direction="row" gap={1} sx={{ mb: 2 }} flexWrap="wrap">
        <TextField select size="small" label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} sx={{ minWidth: 180 }}>
          {meses.map((m) => <MenuItem key={m} value={m} sx={{ textTransform: 'capitalize' }}>{etiquetaMes(m)}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Actividad" value={filtroAct} onChange={(e) => setFiltroAct(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Todas</MenuItem>
          {actividades.map((a) => <MenuItem key={a.id} value={a.id}>{a.nombre}</MenuItem>)}
        </TextField>
        <Button size="small" onClick={() => exportarExcel(`CAJA_${mes}`, `Libro de caja — ${etiquetaMes(mes)}`, filtroAct ? `Actividad: ${nombreAct.get(filtroAct)}` : 'Todas las actividades', [{
          titulo: 'Movimientos',
          filas: (lista ?? []).filter((m) => !filtroAct || m.actividad_id === filtroAct).map((m) => ({
            fecha: m.fecha, tipo: m.tipo, monto: m.monto, actividad: nombreAct.get(m.actividad_id), descripcion: m.descripcion,
            persona: m.persona, medio: MEDIOS[m.medio], documento: m.documento, origen: ORIGEN[m.origen] || 'Manual',
            estado: m.anulado_at ? `Anulado: ${m.motivo_anulacion}` : 'Vigente' })),
        }])}>Excel</Button>
      </Stack>
      <Grid container spacing={1} sx={{ mb: 2 }}>
        {[['Ingresos', ing, 'success.main'], ['Egresos', egr, 'error.main'], ['Saldo del mes', ing - egr, ing - egr >= 0 ? 'text.primary' : 'error.main']].map(([t, v, c]) => (
          <Grid item xs={4} key={t as string}><Card><CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Typography variant="caption" color="text.secondary">{t}</Typography>
            <Typography fontWeight={800} color={c as string} sx={{ fontSize: { xs: 15, sm: 20 } }}>{clp(v as number)}</Typography>
          </CardContent></Card></Grid>
        ))}
      </Grid>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!lista ? <Cargando /> : (
        <Stack gap={1}>
          {lista.length === 0 && <Typography color="text.secondary">Sin movimientos este mes.</Typography>}
          {lista.filter((m) => !filtroAct || m.actividad_id === filtroAct).map((m) => (
            <Card key={m.id} variant="outlined" sx={{ opacity: m.anulado_at ? 0.5 : 1 }}>
              <CardActionArea onClick={() => setVer(m)}>
                <CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
                  <Stack direction="row" alignItems="center" gap={1}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} noWrap>{m.descripcion || nombreAct.get(m.actividad_id)}</Typography>
                      <Typography variant="body2" color="text.secondary" noWrap>
                        {fecha(m.fecha)} · {nombreAct.get(m.actividad_id)}{m.persona ? ` · ${m.persona}` : ''}{m.folio_recibo ? ` · Recibo N° ${m.folio_recibo}` : ''}
                      </Typography>
                    </Box>
                    <Stack alignItems="flex-end">
                      <Typography fontWeight={800} color={m.tipo === 'ingreso' ? 'success.main' : 'error.main'} sx={{ textDecoration: m.anulado_at ? 'line-through' : 'none' }}>
                        {m.tipo === 'ingreso' ? '+' : '−'}{clp(m.monto)}
                      </Typography>
                      <Stack direction="row" gap={0.5}>
                        {m.comprobante_path && <Chip size="small" label="📎" />}
                        {ORIGEN[m.origen] && <Chip size="small" label={ORIGEN[m.origen]} variant="outlined" />}
                        {m.anulado_at && <Chip size="small" label="Anulado" />}
                      </Stack>
                    </Stack>
                  </Stack>
                </CardContent>
              </CardActionArea>
            </Card>
          ))}
        </Stack>
      )}
      {nuevo && <FormMovimiento modo={nuevo} actividades={actividades} recientes={recientes} onCerrar={(ok) => { setNuevo(null); if (ok) void cargar(); }} />}
      {ver && <DetalleMovimiento m={ver} actividades={actividades} puede={puede} onCerrar={(ok) => { setVer(null); if (ok) void cargar(); }} />}
    </>
  );
}

// ---------------------------------------------------------------------------
const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Actividad: se escribe y va sugiriendo las existentes (sin importar tildes); si no existe, se crea al guardar. */
export function CampoActividad({ actividades, valor, onCambio, recientes }: {
  actividades: Actividad[]; valor: string; onCambio: (v: string) => void; recientes: string[];
}) {
  const nombres = actividades.filter((a) => a.activa).map((a) => a.nombre);
  const existe = nombres.some((n) => sinTildes(n) === sinTildes(valor));
  return (
    <Box>
      <Autocomplete freeSolo autoHighlight options={nombres} inputValue={valor} value={existe ? nombres.find((n) => sinTildes(n) === sinTildes(valor)) ?? null : null}
        onInputChange={(_, v) => onCambio(v)} onChange={(_, v) => onCambio(typeof v === 'string' ? v : '')}
        filterOptions={(ops, { inputValue }) => {
          const t = sinTildes(inputValue);
          return t ? ops.filter((o) => sinTildes(o).includes(t)) : ops;
        }}
        renderInput={(p) => (
          <TextField {...p} label="Actividad" placeholder="Escriba para buscar o crear"
            helperText={valor.trim().length >= 2 && !existe ? `Se creará la actividad nueva «${valor.trim()}»` : 'Escriba unas letras y elija, o escriba una nueva'} />
        )} />
      {recientes.length > 0 && (
        <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ mt: 0.5 }}>
          {recientes.map((r) => <Chip key={r} size="small" label={r} onClick={() => onCambio(r)} color={sinTildes(r) === sinTildes(valor) ? 'primary' : 'default'} />)}
        </Stack>
      )}
    </Box>
  );
}

export function FormMovimiento({ modo, actividades, inicial, recientes = [], onCerrar }: {
  modo: Modo; actividades: Actividad[]; inicial?: Movimiento; recientes?: string[]; onCerrar: (ok: boolean) => void;
}) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const avisar = useAviso();
  const nombreAct = (id?: string) => actividades.find((a) => a.id === id)?.nombre ?? '';
  const [monto, setMonto] = useState(inicial ? String(inicial.monto) : '');
  const [actividad, setActividad] = useState(inicial ? nombreAct(inicial.actividad_id) : modo === 'aporte' ? 'Aportes' : '');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [fechaMov, setFechaMov] = useState(inicial?.fecha ?? hoyChile());
  const [medio, setMedio] = useState<Medio>(inicial?.medio ?? 'transferencia');
  const [persona, setPersona] = useState(inicial?.persona ?? '');
  const [folio, setFolio] = useState(inicial?.folio_recibo ? String(inicial.folio_recibo) : '');
  useEffect(() => {
    if (!inicial && modo === 'aporte') void rpc<number>('siguiente_folio_recibo').then((n) => setFolio(String(n))).catch(() => {});
  }, [inicial, modo]);
  const [documento, setDocumento] = useState(inicial?.documento ?? (modo === 'egreso' ? 'boleta' : ''));
  const [archivo, setArchivo] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titulo = inicial ? 'Editar movimiento' : modo === 'ingreso' ? 'Nuevo ingreso' : modo === 'egreso' ? 'Nuevo egreso' : 'Nuevo aporte';
  const montoNum = Number(monto.replace(/\D/g, ''));

  const guardar = async () => {
    setError(null);
    if (!montoNum) { setError('Ingrese el monto.'); return; }
    if (actividad.trim().length < 2) { setError('Elija o escriba la actividad.'); return; }
    setGuardando(true);
    try {
      const path = archivo ? await subirRespaldo('caja', archivo) : undefined;
      const existente = actividades.find((a) => sinTildes(a.nombre) === sinTildes(actividad));
      const datos = { monto: montoNum, actividad: existente?.nombre ?? actividad.trim(), descripcion, fecha: fechaMov, medio, persona, documento: documento || null, comprobante_path: path, folio_recibo: modo === 'egreso' ? null : folio ? Number(folio) : null };
      if (inicial) await rpc('editar_movimiento', { p_id: inicial.id, p: datos });
      else await rpc('registrar_movimiento', { p: { ...datos, tipo: modo === 'egreso' ? 'egreso' : 'ingreso', origen: modo === 'aporte' ? 'aporte' : 'manual' } });
      avisar(inicial ? 'Movimiento actualizado' : `${modo === 'egreso' ? 'Egreso' : modo === 'aporte' ? 'Aporte' : 'Ingreso'} de ${clp(montoNum)} registrado`);
      onCerrar(true);
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  };

  return (
    <Dialog open onClose={() => !guardando && onCerrar(false)} fullScreen={movil} fullWidth maxWidth="sm">
      <DialogTitle sx={{ bgcolor: modo === 'egreso' ? 'error.main' : modo === 'ingreso' ? 'success.main' : 'primary.main', color: '#fff' }}>{titulo}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 2 }}>
          <TextField label="Monto" value={montoNum ? montoNum.toLocaleString('es-CL') : ''} onChange={(e) => setMonto(e.target.value)} autoFocus
            inputProps={{ inputMode: 'numeric', style: { fontSize: 28, fontWeight: 800 } }} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} />
          <CampoActividad actividades={actividades} valor={actividad} onCambio={setActividad} recientes={recientes} />
          <TextField label={modo === 'egreso' ? '¿En qué se gastó?' : 'Descripción'} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} inputProps={{ maxLength: 300 }} />
          {modo !== 'egreso' && (
            <Stack direction="row" gap={1}>
              <TextField label={modo === 'aporte' ? 'Nombre de quien aporta (vacío = anónimo)' : 'De quién (opcional)'} value={persona} onChange={(e) => setPersona(e.target.value)} inputProps={{ maxLength: 120 }} sx={{ flex: 1 }} />
              <TextField label="N° recibo" value={folio} onChange={(e) => setFolio(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }} sx={{ width: 110 }}
                helperText={modo === 'aporte' ? 'Del talonario' : 'Opcional'} />
            </Stack>
          )}
          {modo === 'egreso' && <TextField label="Proveedor / a quién se pagó (opcional)" value={persona} onChange={(e) => setPersona(e.target.value)} inputProps={{ maxLength: 120 }} />}
          <ToggleButtonGroup exclusive fullWidth value={medio} onChange={(_, v) => v && setMedio(v)} color="primary">
            <ToggleButton value="efectivo">Efectivo</ToggleButton>
            <ToggleButton value="transferencia">Transferencia</ToggleButton>
            <ToggleButton value="tarjeta">Tarjeta</ToggleButton>
          </ToggleButtonGroup>
          <Stack direction="row" gap={1}>
            <TextField type="date" label="Fecha" value={fechaMov} onChange={(e) => setFechaMov(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
            <TextField select label="Documento" value={documento} onChange={(e) => setDocumento(e.target.value)} sx={{ flex: 1 }}>
              <MenuItem value="">Ninguno</MenuItem><MenuItem value="boleta">Boleta</MenuItem><MenuItem value="factura">Factura</MenuItem>
              <MenuItem value="comprobante">Comprobante</MenuItem><MenuItem value="recibo">Recibo</MenuItem><MenuItem value="otro">Otro</MenuItem>
            </TextField>
          </Stack>
          <Button variant="outlined" component="label" startIcon={<CameraAltIcon />} size="large">
            {archivo ? `📎 ${archivo.name.slice(0, 30)}` : inicial?.comprobante_path ? 'Reemplazar foto o PDF' : 'Foto de la boleta o comprobante'}
            <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Button>
          <Typography variant="caption" color="text.secondary">La foto se guarda en Drive en Tesorería/Caja/año/mes.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" size="large" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function DetalleMovimiento({ m, actividades, puede, onCerrar }: { m: Movimiento; actividades: Actividad[]; puede: boolean; onCerrar: (ok: boolean) => void }) {
  const avisar = useAviso();
  const [editar, setEditar] = useState(false);
  const [anular, setAnular] = useState(false);
  const act = actividades.find((a) => a.id === m.actividad_id)?.nombre;
  const editable = puede && !m.anulado_at && !['cuota', 'polera', 'rifa'].includes(m.origen);
  if (editar) return <FormMovimiento modo={m.origen === 'aporte' ? 'aporte' : m.tipo} actividades={actividades} inicial={m} onCerrar={onCerrar} />;
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="sm">
      <DialogTitle>{m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'} de {clp(m.monto)}</DialogTitle>
      <DialogContent>
        <Stack gap={0.5}>
          <Typography><b>Fecha:</b> {fecha(m.fecha)}</Typography>
          <Typography><b>Actividad:</b> {act}</Typography>
          {m.descripcion && <Typography><b>Descripción:</b> {m.descripcion}</Typography>}
          {m.persona && <Typography><b>{m.tipo === 'ingreso' ? 'De' : 'A'}:</b> {m.persona}</Typography>}
          <Typography><b>Medio:</b> {MEDIOS[m.medio]}{m.documento ? ` · ${m.documento}` : ''}{m.folio_recibo ? ` · N° ${m.folio_recibo}` : ''}</Typography>
          {['cuota', 'polera', 'rifa'].includes(m.origen) && <Alert severity="info" sx={{ mt: 1 }}>Ingreso generado automáticamente {m.origen === 'cuota' ? 'por un pago de cuota (se corrige en la ficha del socio)' : m.origen === 'polera' ? 'por una venta de poleras (se corrige en Poleras)' : 'por un pago de rifa (se corrige en Pagos y comprobantes)'}.</Alert>}
          {m.anulado_at && <Alert severity="warning" sx={{ mt: 1 }}>Anulado: {m.motivo_anulacion}</Alert>}
          {m.comprobante_path && <Button sx={{ mt: 1, alignSelf: 'flex-start' }} variant="outlined" onClick={() => verRespaldo(m.comprobante_path!).catch((e) => avisar(mensajeError(e), 'error'))}>Ver foto o PDF</Button>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        {editable && <Button color="error" onClick={() => setAnular(true)}>Anular</Button>}
        <Box sx={{ flex: 1 }} />
        <Button onClick={() => onCerrar(false)}>Cerrar</Button>
        {editable && <Button variant="contained" onClick={() => setEditar(true)}>Editar</Button>}
      </DialogActions>
      <Confirmar abierto={anular} titulo="Anular movimiento" peligro pedirMotivo="Motivo" minMotivo={5}
        mensaje="El movimiento queda registrado como anulado (no se borra) y deja de sumar en los totales."
        onCancelar={() => setAnular(false)}
        onConfirmar={async (motivo) => { await rpc('anular_movimiento', { p_id: m.id, p_motivo: motivo }); avisar('Movimiento anulado'); onCerrar(true); }} />
    </Dialog>
  );
}
