import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import { Box, Button, Card, CardActionArea, CardContent, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cargando, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha } from '../../../lib/formato';
import { descargar, exportarExcel } from '../../../lib/reportes';
import { supabase } from '../../../lib/supabase';
import { type Actividad, hoyChile, MEDIOS, type Movimiento, reciboAportePdf } from '../../../lib/tesoreria';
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
