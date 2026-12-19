import PersonAddIcon from '@mui/icons-material/PersonAdd';
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs,
  TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Cargando, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha } from '../../../lib/formato';
import { exportarExcel } from '../../../lib/reportes';
import { rpc } from '../../../lib/supabase';
import type { EstadoCuenta, SocioResumen } from '../../../lib/tesoreria';
import Aportes from './Aportes';
import PorRevisarSocios from './PorRevisarSocios';

type Filtro = 'activos' | 'morosos' | 'al_dia' | 'regularizar' | 'retirados' | 'todos';

export default function Socios() {
  const auth = useAuth();
  const nav = useNavigate();
  const [lista, setLista] = useState<SocioResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('activos');
  const [nuevo, setNuevo] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab = params.get('ver') === 'aportes' ? 1 : 0;
  const [aportesPendientes, setAportesPendientes] = useState(0);
  useEffect(() => { void rpc<unknown[]>('aportes_por_revisar').then((l) => setAportesPendientes(l?.length ?? 0)).catch(() => {}); }, [tab]);

  const cargar = useCallback(async () => {
    setError(null);
    try { setLista(await rpc<SocioResumen[]>('socios_resumen')); } catch (e) { setError(mensajeError(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const cuenta = useMemo(() => {
    const l = lista ?? []; const act = l.filter((s) => s.estado === 'activo');
    return { activos: act.length, morosos: act.filter((s) => !s.al_dia).length, al_dia: act.filter((s) => s.al_dia).length,
      regularizar: act.filter((s) => s.regularizacion === 'pendiente').length, retirados: l.length - act.length, todos: l.length,
      deuda: act.reduce((a, s) => a + s.deuda_vencida, 0) };
  }, [lista]);
  const visibles = (lista ?? []).filter((s) => {
    const okF = filtro === 'todos' || (filtro === 'retirados' ? s.estado === 'retirado' : s.estado === 'activo' && (
      filtro === 'activos' || (filtro === 'morosos' && !s.al_dia) || (filtro === 'al_dia' && s.al_dia) || (filtro === 'regularizar' && s.regularizacion === 'pendiente')));
    const t = q.trim().toLowerCase();
    return okF && (!t || s.nombre.toLowerCase().includes(t) || String(s.numero) === t || (s.rut ?? '').replace(/\D/g, '').startsWith(t.replace(/\D/g, '') || '§'));
  });

  return (
    <>
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="h1" sx={{ flex: 1 }}>Socios y aportes</Typography>
        {tab === 0 && auth.tiene('tesoreria.gestionar') && <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setNuevo(true)}>Nuevo socio</Button>}
      </Stack>
      <Tabs value={tab} onChange={(_, v) => setParams(v ? { ver: 'aportes' } : {}, { replace: true })} sx={{ mb: 2 }}>
        <Tab label="Socios y cuotas" /><Tab label={<Stack direction="row" gap={0.75} alignItems="center">Aportes{aportesPendientes > 0 && <Chip size="small" color="warning" label={aportesPendientes} />}</Stack>} />
      </Tabs>
      {tab === 1 ? <Aportes /> : <>
      {lista && (
        <Typography color="text.secondary" sx={{ mb: 1 }}>
          {cuenta.activos} activos · {cuenta.al_dia} al día · {cuenta.morosos} con deuda ({clp(cuenta.deuda)} en cuotas vencidas)
        </Typography>
      )}
      {lista && <PorRevisarSocios socios={lista} onCambio={cargar} />}
      <TextField size="small" fullWidth label="Buscar por nombre, N° o RUT" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 1 }} />
      <Box sx={{ overflowX: 'auto', mb: 2 }}>
        <ToggleButtonGroup exclusive size="small" value={filtro} onChange={(_, v) => v && setFiltro(v)}>
          {([['activos', 'Activos'], ['morosos', 'Con deuda'], ['al_dia', 'Al día'], ['regularizar', 'Por regularizar'], ['retirados', 'Retirados'], ['todos', 'Todos']] as [Filtro, string][]).map(([k, t]) => (
            <ToggleButton key={k} value={k} sx={{ whiteSpace: 'nowrap' }}>{t} ({cuenta[k]})</ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!lista ? <Cargando /> : (
        <>
          <Stack gap={1}>
            {visibles.map((s) => (
              <Card key={s.id} variant="outlined">
                <CardActionArea onClick={() => nav(`/admin/socios/${s.id}`)}>
                  <CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
                    <Stack direction="row" alignItems="center" gap={1}>
                      <Typography color="text.secondary" sx={{ minWidth: 34 }}>{s.numero}</Typography>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography fontWeight={700} noWrap>{s.nombre}</Typography>
                        <Typography variant="body2" color="text.secondary" noWrap>
                          {s.estado === 'retirado' ? 'Retirado' : s.ultimo_pago ? `Último pago: ${fecha(s.ultimo_pago)}` : 'Sin pagos registrados'}
                          {s.cursos ? ` · ${s.cursos}` : ''}
                        </Typography>
                      </Box>
                      <Stack alignItems="flex-end" gap={0.5}>
                        {s.estado === 'retirado' ? <Chip size="small" label="Retirado" />
                          : s.al_dia ? <Chip size="small" color="success" label="Al día" />
                          : <Chip size="small" color={s.deuda_vencida ? 'error' : 'warning'} label={s.deuda_vencida ? `Debe ${clp(s.deuda_vencida)}` : 'Al día · falta período antiguo'} />}
                        {s.estado === 'activo' && s.regularizacion === 'pendiente' && s.deuda_vencida > 0 && <Chip size="small" variant="outlined" color="warning" label="+ regularización" />}
                        {!s.rut && s.estado === 'activo' && <Typography variant="caption" color="text.secondary">sin RUT</Typography>}
                      </Stack>
                    </Stack>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
            {visibles.length === 0 && <Typography color="text.secondary">No hay socios con ese filtro.</Typography>}
          </Stack>
          <Button sx={{ mt: 2 }} onClick={() => exportarExcel('SOCIOS_ESTADO', 'Socios y estado de cuotas', `Filtro: ${filtro}`, [{
            titulo: 'Socios', filas: visibles.map((s) => ({ numero: s.numero, nombre: s.nombre, rut: s.rut, estado: s.estado, cursos: s.cursos,
              fecha_ingreso: s.fecha_ingreso, al_dia: s.al_dia ? 'Sí' : 'No', deuda_cuotas: s.deuda_vencida, anios_adeudados: s.anios_adeudados.join(', '),
              regularizacion: s.regularizacion, ultimo_pago: s.ultimo_pago })),
          }])}>Descargar Excel</Button>
        </>
      )}
      </>}
      {nuevo && <FormSocio onCerrar={(id) => { setNuevo(false); if (id) nav(`/admin/socios/${id}`); }} />}
    </>
  );
}

// ---------------------------------------------------------------------------
export function FormSocio({ inicial, onCerrar }: { inicial?: EstadoCuenta['socio']; onCerrar: (id: string | null) => void }) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const avisar = useAviso();
  const [f, setF] = useState({
    numero: inicial?.numero ? String(inicial.numero) : '', nombre: inicial?.nombre ?? '', rut: inicial?.rut ?? '', telefono: inicial?.telefono ?? '',
    email: inicial?.email ?? '', estado: inicial?.estado ?? 'activo', fecha_ingreso: inicial?.fecha_ingreso ?? new Date().toISOString().slice(0, 10),
    fecha_retiro: inicial?.fecha_retiro ?? '', motivo_retiro: inicial?.motivo_retiro ?? '', cursos: inicial?.cursos ?? '', observaciones: inicial?.observaciones ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const guardar = async () => {
    setError(null); setGuardando(true);
    try {
      const id = await rpc<string>('guardar_socio', { p: { ...f, id: inicial?.id ?? null } });
      avisar(inicial ? 'Socio actualizado' : 'Socio creado');
      onCerrar(id);
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  };
  return (
    <Dialog open onClose={() => !guardando && onCerrar(null)} fullScreen={movil} fullWidth maxWidth="sm">
      <DialogTitle>{inicial ? 'Editar socio' : 'Nuevo socio'}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <Stack direction="row" gap={1}>
            <TextField label="N° socio" value={f.numero} onChange={set('numero')} sx={{ width: 110 }} inputProps={{ inputMode: 'numeric' }} helperText={inicial ? '' : 'Vacío = siguiente'} />
            <TextField label="Nombre (apoderado/a titular)" value={f.nombre} onChange={set('nombre')} sx={{ flex: 1 }} required />
          </Stack>
          <TextField label="RUT" value={f.rut} onChange={set('rut')} helperText="Necesario para que el socio entre al portal" />
          <Stack direction="row" gap={1}>
            <TextField label="Celular" value={f.telefono} onChange={set('telefono')} inputProps={{ inputMode: 'tel' }} sx={{ flex: 1 }} />
            <TextField label="Correo" value={f.email} onChange={set('email')} inputProps={{ inputMode: 'email' }} sx={{ flex: 1 }} />
          </Stack>
          <TextField label="Curso(s) de los estudiantes" value={f.cursos} onChange={set('cursos')} placeholder="Ej: 2° básico, 8° básico" />
          <Stack direction="row" gap={1}>
            <TextField type="date" label="Fecha de ingreso al CCPP" value={f.fecha_ingreso} onChange={set('fecha_ingreso')} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
            <TextField select label="Estado" value={f.estado} onChange={set('estado')} sx={{ flex: 1 }}>
              <MenuItem value="activo">Activo</MenuItem><MenuItem value="retirado">Retirado</MenuItem>
            </TextField>
          </Stack>
          {f.estado === 'retirado' && (
            <>
              <TextField type="date" label="Fecha de retiro" value={f.fecha_retiro} onChange={set('fecha_retiro')} InputLabelProps={{ shrink: true }} required />
              <TextField label="Motivo del retiro" value={f.motivo_retiro} onChange={set('motivo_retiro')} />
              <Alert severity="info">Un socio retirado no puede entrar al portal y no se le cobran cuotas desde el año de su retiro.</Alert>
            </>
          )}
          <TextField label="Observaciones (sólo Tesorería)" value={f.observaciones} onChange={set('observaciones')} multiline minRows={2} />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(null)} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
      </DialogActions>
    </Dialog>
  );
}
