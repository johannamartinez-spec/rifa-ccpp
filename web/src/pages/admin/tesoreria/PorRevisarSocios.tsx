import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  Alert, Autocomplete, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Confirmar, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha, formatoTelefono } from '../../../lib/formato';
import { rpc, supabase } from '../../../lib/supabase';
import { enlaceWhatsApp, MEDIOS, type Medio, type SocioResumen, verRespaldo } from '../../../lib/tesoreria';
import { urlBase } from '../../../lib/urlPublica';

interface PagoInformado { id: string; socio_id: string; numero: number; nombre: string; fecha: string; monto: number; medio: Medio; observacion: string | null; comprobante_path: string | null; created_at: string }
interface Solicitud { id: string; nombre: string; rut: string; telefono: string; cursos: string | null; mensaje: string | null; created_at: string }

/** Pagos que informan los socios desde el portal y solicitudes de acceso. */
export default function PorRevisarSocios({ socios, onCambio }: { socios: SocioResumen[]; onCambio: () => void }) {
  const auth = useAuth();
  const avisar = useAviso();
  const puede = auth.tiene('tesoreria.gestionar');
  const [pagos, setPagos] = useState<PagoInformado[]>([]);
  const [sols, setSols] = useState<Solicitud[]>([]);
  const [aprobar, setAprobar] = useState<PagoInformado | null>(null);
  const [rechazar, setRechazar] = useState<PagoInformado | null>(null);
  const [asociar, setAsociar] = useState<Solicitud | null>(null);

  const cargar = useCallback(async () => {
    const [p, s] = await Promise.all([
      rpc<PagoInformado[]>('pagos_socios_por_revisar').catch(() => []),
      supabase.from('solicitudes_acceso').select('*').eq('estado', 'pendiente').order('created_at'),
    ]);
    setPagos(p ?? []); setSols((s.data ?? []) as Solicitud[]);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  if (!pagos.length && !sols.length) return null;
  const listo = () => { void cargar(); onCambio(); };

  return (
    <Card sx={{ mb: 2, border: '2px solid', borderColor: 'warning.main' }}><CardContent>
      <Typography variant="h3" gutterBottom>Por revisar</Typography>
      {pagos.map((p) => (
        <Box key={p.id} sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Typography fontWeight={700}>💳 {p.nombre} (N° {p.numero}) informó {clp(p.monto)}</Typography>
          <Typography variant="body2" color="text.secondary">{fecha(p.fecha)} · {MEDIOS[p.medio]}{p.observacion ? ` · "${p.observacion}"` : ''}</Typography>
          <Stack direction="row" gap={0.5} sx={{ mt: 0.5 }} flexWrap="wrap">
            {p.comprobante_path && <Button size="small" onClick={() => verRespaldo(p.comprobante_path!).catch((e) => avisar(mensajeError(e), 'error'))}>Ver comprobante</Button>}
            {puede && <Button size="small" variant="contained" onClick={() => setAprobar(p)}>Aprobar</Button>}
            {puede && <Button size="small" color="error" onClick={() => setRechazar(p)}>Rechazar</Button>}
          </Stack>
        </Box>
      ))}
      {sols.map((q) => (
        <Box key={q.id} sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Typography fontWeight={700}>🔑 {q.nombre} pide acceso al portal</Typography>
          <Typography variant="body2" color="text.secondary">RUT {q.rut} · {q.telefono ? formatoTelefono(q.telefono) : 'sin celular'}{q.cursos ? ` · ${q.cursos}` : ''} · {fecha(q.created_at)}</Typography>
          {q.mensaje && (/^⚠️|no está registrado|retirado/.test(q.mensaje)
            ? <Alert severity="warning" sx={{ mt: 0.5, py: 0 }}>{q.mensaje}</Alert>
            : <Typography variant="body2">"{q.mensaje}"</Typography>)}
          {puede && (
            <Stack direction="row" gap={0.5} sx={{ mt: 0.5 }}>
              <Button size="small" variant="contained" onClick={() => setAsociar(q)}>Asociar a un socio</Button>
              <Button size="small" onClick={async () => { await rpc('resolver_solicitud_acceso', { p_id: q.id, p_socio_id: null }); listo(); }}>Descartar</Button>
            </Stack>
          )}
        </Box>
      ))}
      {aprobar && <DialogoAprobar p={aprobar} onCerrar={(ok) => { setAprobar(null); if (ok) listo(); }} />}
      <Confirmar abierto={!!rechazar} titulo="Rechazar pago informado" peligro pedirMotivo="Motivo (lo verá el socio)" minMotivo={5}
        mensaje={<>El socio verá el pago como rechazado con el motivo que escriba.</>}
        onCancelar={() => setRechazar(null)}
        onConfirmar={async (m) => { await rpc('rechazar_pago_socio', { p_pago_id: rechazar!.id, p_motivo: m }); setRechazar(null); listo(); }} />
      {asociar && <DialogoAsociar q={asociar} socios={socios} onCerrar={(ok) => { setAsociar(null); if (ok) listo(); }} />}
    </CardContent></Card>
  );
}

function DialogoAprobar({ p, onCerrar }: { p: PagoInformado; onCerrar: (ok: boolean) => void }) {
  const [concepto, setConcepto] = useState('cuota');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="xs">
      <DialogTitle>Aprobar {clp(p.monto)} de {p.nombre}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Antes de aprobar, verifique en la cartola del banco que el dinero llegó.</Typography>
        <TextField select fullWidth label="Aplicar a" value={concepto} onChange={(e) => setConcepto(e.target.value)}>
          <MenuItem value="cuota">Cuota anual (año más antiguo pendiente)</MenuItem>
          <MenuItem value="regularizacion">Regularización del sistema antiguo</MenuItem>
        </TextField>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" onClick={async () => {
          try { await rpc('aprobar_pago_socio', { p_pago_id: p.id, p_concepto: concepto }); onCerrar(true); } catch (e) { setError(mensajeError(e)); }
        }}>Aprobar y emitir recibo</Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoAsociar({ q, socios, onCerrar }: { q: Solicitud; socios: SocioResumen[]; onCerrar: (ok: boolean) => void }) {
  const activos = socios.filter((s) => s.estado === 'activo');
  const parecido = activos.find((s) => s.nombre.toLowerCase().includes(q.nombre.split(' ')[0].toLowerCase()) && q.nombre.split(' ').slice(1).some((w) => w.length > 2 && s.nombre.toLowerCase().includes(w.toLowerCase())));
  const [socio, setSocio] = useState<SocioResumen | null>(parecido ?? null);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ rut: string; clave: string; telefono: string } | null>(null);
  if (res) {
    return (
      <Dialog open onClose={() => onCerrar(true)} fullWidth maxWidth="xs">
        <DialogTitle>Acceso creado</DialogTitle>
        <DialogContent>
          <Typography>RUT: <b>{res.rut}</b> · Clave temporal: <b style={{ fontSize: 20, letterSpacing: 2 }}>{res.clave}</b></Typography>
          <Alert severity="info" sx={{ mt: 2 }}>Envíela ahora; no se vuelve a mostrar.</Alert>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => onCerrar(true)}>Cerrar</Button>
          <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(res.telefono, [
            `Hola ${q.nombre.split(' ')[0]}, recibimos su solicitud. Ya puede entrar al portal del socio:`,
            `${urlBase()}/socios`, `RUT: ${res.rut}`, `Clave temporal: ${res.clave}`, 'Al entrar le pediremos crear su propia clave.',
          ].join('\n'))} target="_blank" rel="noopener">Enviar por WhatsApp</Button>
        </DialogActions>
      </Dialog>
    );
  }
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="sm">
      <DialogTitle>¿Qué socio es {q.nombre}?</DialogTitle>
      <DialogContent>
        <Autocomplete sx={{ mt: 1 }} options={activos} value={socio} onChange={(_, v) => setSocio(v)}
          getOptionLabel={(s) => `${s.numero} · ${s.nombre}${s.rut ? ` (${s.rut})` : ''}`}
          renderInput={(p) => <TextField {...p} label="Buscar socio" />} />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Se guardará el RUT {q.rut} en su ficha y se creará su clave.</Typography>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" disabled={!socio} onClick={async () => {
          try { setRes(await rpc('resolver_solicitud_acceso', { p_id: q.id, p_socio_id: socio!.id })); } catch (e) { setError(mensajeError(e)); }
        }}>Asociar y crear acceso</Button>
      </DialogActions>
    </Dialog>
  );
}
