import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha, formatoTelefono } from '../../../lib/formato';
import { descargar, exportarExcel } from '../../../lib/reportes';
import { rpc, supabase } from '../../../lib/supabase';
import { type Actividad, enlaceWhatsApp, hoyChile, MEDIOS, type Movimiento, reciboAportePdf, verRespaldo } from '../../../lib/tesoreria';
import { DetalleMovimiento, FormMovimiento } from './Caja';

/** Aportes de personas que no son socias, con su N° de recibo del talonario. */
export default function Aportes() {
  const auth = useAuth();
  const avisar = useAviso();
  const puede = auth.tiene('tesoreria.gestionar');
  const anioActual = Number(hoyChile().slice(0, 4));
  const [anio, setAnio] = useState(anioActual);
  const [lista, setLista] = useState<Movimiento[] | null>(null);
  const [acts, setActs] = useState<Actividad[]>([]);
  const [q, setQ] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<Movimiento | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inst, setInst] = useState({ centro: 'Centro de Padres', colegio: '' });

  const cargar = useCallback(async () => {
    setError(null);
    const [m, a] = await Promise.all([
      supabase.from('movimientos').select('*').eq('origen', 'aporte').gte('fecha', `${anio}-01-01`).lte('fecha', `${anio}-12-31`).order('fecha', { ascending: false }),
      supabase.from('actividades').select('*').order('nombre'),
    ]);
    if (m.error) { setError(mensajeError(m.error)); return; }
    setLista((m.data ?? []) as Movimiento[]); setActs((a.data ?? []) as Actividad[]);
  }, [anio]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    void supabase.from('configuraciones').select('clave, valor').in('clave', ['institucion.centro_padres', 'institucion.colegio']).then(({ data }) => {
      const v = Object.fromEntries((data ?? []).map((x) => [x.clave, String(x.valor)]));
      setInst({ centro: v['institucion.centro_padres'] ?? 'Centro de Padres', colegio: v['institucion.colegio'] ?? '' });
    });
  }, []);

  const nombreAct = useMemo(() => new Map(acts.map((a) => [a.id, a.nombre])), [acts]);
  const visibles = (lista ?? []).filter((m) => !q.trim() || (m.persona ?? '').toLowerCase().includes(q.trim().toLowerCase()) || String(m.folio_recibo ?? '') === q.trim());
  const total = visibles.filter((m) => !m.anulado_at).reduce((a, m) => a + m.monto, 0);

  return (
    <>
      <AportesPorRevisar puede={puede} centro={inst.centro} onCambio={cargar} />
      <Stack direction="row" gap={1} sx={{ mb: 2 }} alignItems="center" flexWrap="wrap">
        {puede && <Button variant="contained" startIcon={<VolunteerActivismIcon />} onClick={() => setNuevo(true)}>Registrar aporte</Button>}
        <TextField select size="small" label="Año" value={anio} onChange={(e) => setAnio(Number(e.target.value))} sx={{ width: 110 }}>
          {Array.from({ length: anioActual - 2021 }, (_, k) => anioActual - k).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
        </TextField>
        <TextField size="small" label="Buscar nombre o N° recibo" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flex: 1, minWidth: 180 }} />
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 1 }}>
        {visibles.filter((m) => !m.anulado_at).length} aportes en {anio} · total <b>{clp(total)}</b>. Se suman solos en el libro de caja.
      </Typography>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!lista ? <Cargando /> : (
        <Stack gap={1}>
          {visibles.length === 0 && <Typography color="text.secondary">Sin aportes registrados en {anio}.</Typography>}
          {visibles.map((m) => (
            <Card key={m.id} variant="outlined" sx={{ opacity: m.anulado_at ? 0.5 : 1 }}>
              <CardActionArea onClick={() => setVer(m)}>
                <CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
                  <Stack direction="row" alignItems="center" gap={1}>
                    <Typography color="text.secondary" sx={{ minWidth: 44 }}>{m.folio_recibo ? `N° ${m.folio_recibo}` : '—'}</Typography>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={700} noWrap>{m.persona ?? 'Anónimo'}</Typography>
                      <Typography variant="body2" color="text.secondary" noWrap>{fecha(m.fecha)} · {nombreAct.get(m.actividad_id)} · {MEDIOS[m.medio]}</Typography>
                    </Box>
                    <Stack alignItems="flex-end">
                      <Typography fontWeight={800} color="success.main" sx={{ textDecoration: m.anulado_at ? 'line-through' : 'none' }}>{clp(m.monto)}</Typography>
                      {m.anulado_at && <Chip size="small" label="Anulado" />}
                    </Stack>
                  </Stack>
                </CardContent>
              </CardActionArea>
              {!m.anulado_at && m.folio_recibo && (
                <Box sx={{ px: 2, pb: 1 }}>
                  <Button size="small" onClick={async () => {
                    try { descargar(await reciboAportePdf(m, nombreAct.get(m.actividad_id) ?? 'Aportes', inst.centro, inst.colegio), `RECIBO_${m.folio_recibo}_APORTE.pdf`); }
                    catch (e) { avisar(mensajeError(e), 'error'); }
                  }}>Recibo PDF</Button>
                </Box>
              )}
            </Card>
          ))}
        </Stack>
      )}
      <Button sx={{ mt: 2 }} onClick={() => exportarExcel(`APORTES_${anio}`, `Aportes ${anio}`, '', [{
        titulo: 'Aportes', filas: visibles.map((m) => ({ recibo: m.folio_recibo, fecha: m.fecha, nombre: m.persona, monto: m.monto,
          actividad: nombreAct.get(m.actividad_id), medio: MEDIOS[m.medio], descripcion: m.descripcion, estado: m.anulado_at ? 'Anulado' : 'Vigente' })),
      }])}>Descargar Excel</Button>
      {nuevo && <FormMovimiento modo="aporte" actividades={acts} onCerrar={(ok) => { setNuevo(false); if (ok) void cargar(); }} />}
      {ver && <DetalleMovimiento m={ver} actividades={acts} puede={puede} onCerrar={(ok) => { setVer(null); if (ok) void cargar(); }} />}
    </>
  );
}

interface AporteInformado { id: string; nombre: string; telefono: string; monto: number; fecha: string; mensaje: string | null; comprobante_path: string; created_at: string }

/** Aportes que el público informó en la página "Aportar", con su comprobante. */
function AportesPorRevisar({ puede, centro, onCambio }: { puede: boolean; centro: string; onCambio: () => void }) {
  const avisar = useAviso();
  const [lista, setLista] = useState<AporteInformado[]>([]);
  const [aprobar, setAprobar] = useState<AporteInformado | null>(null);
  const [rechazar, setRechazar] = useState<AporteInformado | null>(null);
  const [folio, setFolio] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ nombre: string; telefono: string; monto: number; folio: number } | null>(null);

  const cargar = useCallback(async () => { setLista((await rpc<AporteInformado[]>('aportes_por_revisar').catch(() => null)) ?? []); }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrirAprobar = async (a: AporteInformado) => {
    setError(null); setAprobar(a);
    setFolio(String(await rpc<number>('siguiente_folio_recibo').catch(() => '')));
  };
  const confirmarAprobar = async () => {
    if (!aprobar) return;
    setGuardando(true); setError(null);
    try {
      const r = await rpc<{ folio: number }>('aprobar_aporte_informado', { p_id: aprobar.id, p_folio: folio ? Number(folio) : null });
      setListo({ nombre: aprobar.nombre, telefono: aprobar.telefono, monto: aprobar.monto, folio: r.folio });
      setAprobar(null); await cargar(); onCambio();
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  };

  if (!lista.length && !listo) return null;
  return (
    <Card sx={{ mb: 2, border: '2px solid', borderColor: 'warning.main' }}><CardContent>
      <Typography variant="h3" gutterBottom>Aportes por revisar</Typography>
      {listo && (
        <Alert severity="success" sx={{ mb: 1 }} onClose={() => setListo(null)}
          action={<Button color="inherit" size="small" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(listo.telefono, `Hola ${listo.nombre}, ${centro} confirma la recepción de su aporte de ${clp(listo.monto)} (recibo N° ${listo.folio}). ¡Muchas gracias por apoyar al colegio!`)} target="_blank" rel="noopener">Avisar</Button>}>
          Aporte de {listo.nombre} aprobado con recibo N° {listo.folio}. Ya está en el libro de caja.
        </Alert>
      )}
      {lista.map((a) => (
        <Box key={a.id} sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Typography fontWeight={700}>🙌 {a.nombre} informó un aporte de {clp(a.monto)}</Typography>
          <Typography variant="body2" color="text.secondary">{fecha(a.fecha)} · {formatoTelefono(a.telefono)}{a.mensaje ? ` · "${a.mensaje}"` : ''}</Typography>
          <Stack direction="row" gap={0.5} sx={{ mt: 0.5 }} flexWrap="wrap">
            <Button size="small" onClick={() => verRespaldo(a.comprobante_path).catch((e) => avisar(mensajeError(e), 'error'))}>Ver comprobante</Button>
            {puede && <Button size="small" variant="contained" onClick={() => void abrirAprobar(a)}>Aprobar</Button>}
            {puede && <Button size="small" color="error" onClick={() => setRechazar(a)}>Rechazar</Button>}
          </Stack>
        </Box>
      ))}
      <Dialog open={!!aprobar} onClose={guardando ? undefined : () => setAprobar(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Aprobar aporte</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>Revise que la transferencia de <b>{aprobar && clp(aprobar.monto)}</b> de <b>{aprobar?.nombre}</b> haya llegado a la cuenta. Se registrará como aporte en el libro de caja.</Typography>
          <TextField label="N° de recibo" value={folio} onChange={(e) => setFolio(e.target.value.replace(/\D/g, ''))} fullWidth helperText="Sigue la numeración del talonario" />
          {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAprobar(null)} disabled={guardando}>Cancelar</Button>
          <Button variant="contained" onClick={() => void confirmarAprobar()} disabled={guardando}>{guardando ? 'Guardando…' : 'Aprobar'}</Button>
        </DialogActions>
      </Dialog>
      <Confirmar abierto={!!rechazar} titulo="Rechazar aporte informado" peligro pedirMotivo="Motivo (para el registro)" minMotivo={5}
        mensaje={<>Use esto si la transferencia no llegó o el comprobante no corresponde.</>}
        onCancelar={() => setRechazar(null)}
        onConfirmar={async (m) => { await rpc('rechazar_aporte_informado', { p_id: rechazar!.id, p_motivo: m }); setRechazar(null); await cargar(); }} />
    </CardContent></Card>
  );
}
