import {
  Box, Button, Card, CardContent, Grid, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Cargando, ErrorCaja } from '../../../components/comunes';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha } from '../../../lib/formato';
import { exportarExcel } from '../../../lib/reportes';
import { rpc, supabase } from '../../../lib/supabase';
import { hoyChile, MEDIOS, type Movimiento, type ReporteTesoreria } from '../../../lib/tesoreria';

type Rango = 'anio' | 'anterior' | 'todo' | 'otro';

export default function ResumenTesoreria() {
  const hoy = hoyChile();
  const y = Number(hoy.slice(0, 4));
  const [rango, setRango] = useState<Rango>('anio');
  const [desde, setDesde] = useState(`${y}-01-01`);
  const [hasta, setHasta] = useState(hoy);
  const [r, setR] = useState<ReporteTesoreria | null>(null);
  const [error, setError] = useState<string | null>(null);

  const elegir = (v: Rango) => {
    setRango(v);
    if (v === 'anio') { setDesde(`${y}-01-01`); setHasta(hoy); }
    if (v === 'anterior') { setDesde(`${y - 1}-01-01`); setHasta(`${y - 1}-12-31`); }
    if (v === 'todo') { setDesde('2019-01-01'); setHasta(hoy); }
  };
  const cargar = useCallback(async () => {
    setError(null);
    try { setR(await rpc<ReporteTesoreria>('reporte_tesoreria', { p_desde: desde, p_hasta: hasta })); } catch (e) { setError(mensajeError(e)); }
  }, [desde, hasta]);
  useEffect(() => { if (desde && hasta) void cargar(); }, [cargar, desde, hasta]);

  const excel = async () => {
    if (!r) return;
    const { data } = await supabase.from('movimientos').select('*, actividad:actividades(nombre)').is('anulado_at', null)
      .gte('fecha', desde).lte('fecha', hasta).order('fecha');
    const movs = (data ?? []) as (Movimiento & { actividad: { nombre: string } })[];
    await exportarExcel(`TESORERIA_${desde}_${hasta}`, 'Resumen de tesorería', `Del ${fecha(desde)} al ${fecha(hasta)}`, [
      { titulo: 'Resumen', filas: [{ ingresos: r.totales.ingresos, egresos: r.totales.egresos, saldo: r.totales.ingresos - r.totales.egresos, cuotas: r.totales.cuotas, aportes: r.totales.aportes }] },
      { titulo: 'Por actividad', filas: r.por_actividad.map((a) => ({ actividad: a.actividad, ingresos: a.ingresos, egresos: a.egresos, saldo: a.saldo, movimientos: a.movimientos })) },
      { titulo: 'Por mes', filas: r.por_mes.map((m) => ({ mes: m.mes, ingresos: m.ingresos, egresos: m.egresos, saldo: m.ingresos - m.egresos })) },
      { titulo: 'Cuotas por año', filas: r.cuotas_por_anio.map((c) => ({ anio_cuota: c.anio, monto: c.monto, familias: c.familias })) },
      { titulo: 'Movimientos', filas: movs.map((m) => ({ fecha: m.fecha, tipo: m.tipo, monto: m.monto, actividad: m.actividad?.nombre, descripcion: m.descripcion, persona: m.persona, medio: MEDIOS[m.medio] })) },
    ]);
  };

  return (
    <>
      <Typography variant="h1" gutterBottom>Resumen de tesorería</Typography>
      <Box sx={{ overflowX: 'auto', mb: 1 }}>
        <ToggleButtonGroup exclusive size="small" value={rango} onChange={(_, v) => v && elegir(v)}>
          <ToggleButton value="anio">{y}</ToggleButton><ToggleButton value="anterior">{y - 1}</ToggleButton>
          <ToggleButton value="todo">Todo</ToggleButton><ToggleButton value="otro">Elegir fechas</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Stack direction="row" gap={1} sx={{ mb: 2 }} alignItems="center" flexWrap="wrap">
        <TextField type="date" size="small" label="Desde" value={desde} onChange={(e) => { setRango('otro'); setDesde(e.target.value); }} InputLabelProps={{ shrink: true }} />
        <TextField type="date" size="small" label="Hasta" value={hasta} onChange={(e) => { setRango('otro'); setHasta(e.target.value); }} InputLabelProps={{ shrink: true }} />
        <Button onClick={excel} disabled={!r}>Excel</Button>
      </Stack>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!r ? <Cargando /> : (
        <>
          <Grid container spacing={1.5} sx={{ mb: 2 }}>
            {([
              ['Ingresos', r.totales.ingresos, 'success.main'], ['Egresos', r.totales.egresos, 'error.main'],
              ['Saldo', r.totales.ingresos - r.totales.egresos, r.totales.ingresos >= r.totales.egresos ? 'text.primary' : 'error.main'],
              ['Cuotas', r.totales.cuotas, 'primary.main'], ['Aportes', r.totales.aportes, 'primary.main'],
              ['Deuda en cuotas (socios activos)', r.socios.deuda_vencida, 'error.main'],
            ] as [string, number, string][]).map(([t, v, col]) => (
              <Grid item xs={6} md={4} key={t}><Card sx={{ height: '100%' }}><CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Typography variant="body2" color="text.secondary">{t}</Typography>
                <Typography fontWeight={800} color={col} sx={{ fontSize: { xs: 18, md: 24 } }}>{clp(v)}</Typography>
              </CardContent></Card></Grid>
            ))}
          </Grid>
          <Card sx={{ mb: 2 }}><CardContent>
            <Typography fontWeight={700} gutterBottom>Socios</Typography>
            <Typography>{r.socios.activos} activos · <b style={{ color: '#1b5e3b' }}>{r.socios.al_dia} al día</b> · <b style={{ color: '#c62828' }}>{r.socios.morosos} con deuda</b> · {r.socios.regularizacion_pendiente} con regularización pendiente · {r.socios.retirados} retirados</Typography>
          </CardContent></Card>

          {r.por_mes.length > 0 && (
            <Card sx={{ mb: 2 }}><CardContent>
              <Typography fontWeight={700} gutterBottom>Ingresos y egresos por mes</Typography>
              <Box sx={{ height: 260 }}>
                <ResponsiveContainer>
                  <BarChart data={r.por_mes.map((m) => ({ ...m, mes: m.mes.slice(2).split('-').reverse().join('/') }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="mes" fontSize={11} />
                    <YAxis fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} width={40} />
                    <Tooltip formatter={(v: number) => clp(v)} />
                    <Legend />
                    <Bar dataKey="ingresos" name="Ingresos" fill="#2e7d32" />
                    <Bar dataKey="egresos" name="Egresos" fill="#c62828" />
                  </BarChart>
                </ResponsiveContainer>
              </Box>
            </CardContent></Card>
          )}

          <Typography variant="h3" gutterBottom>Por actividad</Typography>
          <Card sx={{ mb: 2, overflowX: 'auto' }}>
            <Table size="small">
              <TableHead><TableRow><TableCell>Actividad</TableCell><TableCell align="right">Ingresos</TableCell><TableCell align="right">Egresos</TableCell><TableCell align="right">Saldo</TableCell></TableRow></TableHead>
              <TableBody>
                {r.por_actividad.map((a) => (
                  <TableRow key={a.actividad}>
                    <TableCell>{a.actividad}</TableCell><TableCell align="right">{clp(a.ingresos)}</TableCell><TableCell align="right">{clp(a.egresos)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: a.saldo < 0 ? 'error.main' : undefined }}>{clp(a.saldo)}</TableCell>
                  </TableRow>
                ))}
                {r.por_actividad.length === 0 && <TableRow><TableCell colSpan={4}>Sin movimientos en el período.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>

          <Typography variant="h3" gutterBottom>Cuotas recibidas en el período, por año de cuota</Typography>
          <Card sx={{ mb: 2 }}>
            <Table size="small">
              <TableHead><TableRow><TableCell>Año de la cuota</TableCell><TableCell align="right">Monto</TableCell><TableCell align="right">Familias</TableCell></TableRow></TableHead>
              <TableBody>
                {r.cuotas_por_anio.map((c) => <TableRow key={c.anio}><TableCell>{c.anio}</TableCell><TableCell align="right">{clp(c.monto)}</TableCell><TableCell align="right">{c.familias}</TableCell></TableRow>)}
                {r.cuotas_por_anio.length === 0 && <TableRow><TableCell colSpan={3}>Sin pagos de cuotas en el período.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
