import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import RemoveIcon from '@mui/icons-material/Remove';
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Grid, LinearProgress, Stack, Typography,
} from '@mui/material';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { clp, numeroCL } from '../../lib/formato';
import { rpc, supabase } from '../../lib/supabase';
import { hoyChile, type ReporteTesoreria } from '../../lib/tesoreria';

interface ResumenRifa {
  id: string; nombre: string; modalidad: string;
  d: { numeros: { total: number; vendidos: number }; comprobantes_por_revisar: number; recaudacion_confirmada: number };
}

function Tarjeta({ titulo, a, children, accion }: { titulo: string; a: string; children: ReactNode; accion?: ReactNode }) {
  const nav = useNavigate();
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardActionArea onClick={() => nav(a)} sx={{ flex: 1, alignItems: 'stretch' }}>
        <CardContent>
          <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="h3" sx={{ flex: 1 }}>{titulo}</Typography>
            <ChevronRightIcon color="action" />
          </Stack>
          {children}
        </CardContent>
      </CardActionArea>
      {accion && <Box sx={{ px: 2, pb: 2 }}>{accion}</Box>}
    </Card>
  );
}

const Dato = ({ t, v, color }: { t: string; v: string; color?: string }) => (
  <Box>
    <Typography variant="body2" color="text.secondary">{t}</Typography>
    <Typography fontWeight={800} sx={{ fontSize: { xs: 17, md: 20 } }} color={color}>{v}</Typography>
  </Box>
);

/** Página principal del panel: lo más importante de tesorería, cuotas, rifas y poleras. */
export default function Inicio() {
  const auth = useAuth();
  const verTes = auth.tiene('tesoreria.ver');
  const gestTes = auth.tiene('tesoreria.gestionar');
  const verRifas = auth.tiene('reportes.ver');
  const hoy = hoyChile();
  const y = hoy.slice(0, 4);
  const [anio, setAnio] = useState<ReporteTesoreria | null>(null);
  const [mes, setMes] = useState<ReporteTesoreria | null>(null);
  const [rifas, setRifas] = useState<ResumenRifa[] | null>(null);
  const [revisar, setRevisar] = useState<{ socios: number; solicitudes: number; poleras: number; aportes: number }>({ socios: 0, solicitudes: 0, poleras: 0, aportes: 0 });

  useEffect(() => {
    if (verTes) {
      void (async () => {
        const [p, s, v, ap] = await Promise.all([
          rpc<unknown[]>('pagos_socios_por_revisar').catch(() => []),
          supabase.from('solicitudes_acceso').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
          supabase.from('ventas_poleras').select('id', { count: 'exact', head: true }).eq('estado', 'comprobante_enviado'),
          rpc<unknown[]>('aportes_por_revisar').catch(() => []),
        ]);
        setRevisar({ socios: p?.length ?? 0, solicitudes: s.count ?? 0, poleras: v.count ?? 0, aportes: ap?.length ?? 0 });
      })();
      void rpc<ReporteTesoreria>('reporte_tesoreria', { p_desde: `${y}-01-01`, p_hasta: hoy }).then(setAnio).catch(() => setAnio(null));
      void rpc<ReporteTesoreria>('reporte_tesoreria', { p_desde: `${hoy.slice(0, 7)}-01`, p_hasta: hoy }).then(setMes).catch(() => setMes(null));
    }
    if (verRifas) {
      void (async () => {
        const { data } = await supabase.from('rifas').select('id, nombre, modalidad').in('estado', ['activa', 'cerrada']).order('created_at', { ascending: false }).limit(3);
        const out: ResumenRifa[] = [];
        for (const r of data ?? []) {
          try { out.push({ ...(r as Omit<ResumenRifa, 'd'>), d: await rpc('dashboard_resumen', { p_rifa_id: r.id }) }); } catch { /* sin permiso */ }
        }
        setRifas(out);
      })();
    }
  }, [verTes, verRifas, y, hoy]);

  const nombreMes = new Date(`${hoy.slice(0, 7)}-15T12:00:00`).toLocaleDateString('es-CL', { month: 'long' });
  return (
    <>
      <Typography variant="h1" gutterBottom>Inicio</Typography>
      {gestTes && (
        <Grid container spacing={1} sx={{ mb: 2 }}>
          <Grid item xs={6} sm={3}><Button fullWidth variant="contained" color="success" startIcon={<AddIcon />} component={Link} to="/admin/caja?nuevo=ingreso">Ingreso</Button></Grid>
          <Grid item xs={6} sm={3}><Button fullWidth variant="contained" color="error" startIcon={<RemoveIcon />} component={Link} to="/admin/caja?nuevo=egreso">Egreso</Button></Grid>
          <Grid item xs={6} sm={3}><Button fullWidth variant="outlined" component={Link} to="/admin/socios">Pago de cuota</Button></Grid>
          <Grid item xs={6} sm={3}><Button fullWidth variant="outlined" component={Link} to="/admin/poleras">Venta de polera</Button></Grid>
        </Grid>
      )}
      {(revisar.socios + revisar.solicitudes + revisar.poleras + revisar.aportes > 0 || (rifas ?? []).some((r) => r.d.comprobantes_por_revisar > 0)) && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <b>Por revisar:</b>{' '}
          {[
            revisar.socios > 0 && <Link key="s" to="/admin/socios">{revisar.socios} pago(s) informados por socios</Link>,
            revisar.solicitudes > 0 && <Link key="q" to="/admin/socios">{revisar.solicitudes} solicitud(es) de acceso</Link>,
            revisar.poleras > 0 && <Link key="p" to="/admin/poleras">{revisar.poleras} comprobante(s) de poleras</Link>,
            revisar.aportes > 0 && <Link key="a" to="/admin/socios?ver=aportes">{revisar.aportes} aporte(s) informados</Link>,
            (rifas ?? []).reduce((a, r) => a + r.d.comprobantes_por_revisar, 0) > 0 && <Link key="r" to="/admin/pagos">{(rifas ?? []).reduce((a, r) => a + r.d.comprobantes_por_revisar, 0)} comprobante(s) de rifa</Link>,
          ].filter(Boolean).reduce<React.ReactNode[]>((a, x, k) => (k ? [...a, ' · ', x] : [x]), [])}
        </Alert>
      )}
      <Grid container spacing={2}>
        {verTes && (
          <Grid item xs={12} md={6}>
            <Tarjeta titulo="Caja" a="/admin/caja">
              {!mes || !anio ? <LinearProgress /> : (
                <>
                  <Typography variant="body2" color="text.secondary" sx={{ textTransform: 'capitalize' }}>{nombreMes}</Typography>
                  <Stack direction="row" gap={2} sx={{ mb: 1.5 }} flexWrap="wrap">
                    <Dato t="Ingresos" v={clp(mes.totales.ingresos)} color="success.main" />
                    <Dato t="Egresos" v={clp(mes.totales.egresos)} color="error.main" />
                    <Dato t="Saldo" v={clp(mes.totales.ingresos - mes.totales.egresos)} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary">Año {y}: ingresos {clp(anio.totales.ingresos)} · egresos {clp(anio.totales.egresos)} · saldo <b>{clp(anio.totales.ingresos - anio.totales.egresos)}</b></Typography>
                </>
              )}
            </Tarjeta>
          </Grid>
        )}
        {verTes && (
          <Grid item xs={12} md={6}>
            <Tarjeta titulo="Socios y cuotas" a="/admin/socios">
              {!anio ? <LinearProgress /> : (
                <>
                  <Stack direction="row" gap={2} sx={{ mb: 1.5 }} flexWrap="wrap">
                    <Dato t="Activos" v={numeroCL(anio.socios.activos)} />
                    <Dato t="Al día" v={numeroCL(anio.socios.al_dia)} color="success.main" />
                    <Dato t="Con deuda" v={numeroCL(anio.socios.morosos)} color="error.main" />
                  </Stack>
                  <LinearProgress variant="determinate" color="success" sx={{ height: 8, borderRadius: 4, mb: 1 }}
                    value={anio.socios.activos ? (100 * anio.socios.al_dia) / anio.socios.activos : 0} />
                  <Typography variant="body2" color="text.secondary">
                    Cuotas cobradas en {y}: <b>{clp(anio.totales.cuotas)}</b> · deuda vencida {clp(anio.socios.deuda_vencida)}
                    {anio.socios.regularizacion_pendiente > 0 && ` · ${anio.socios.regularizacion_pendiente} por regularizar`}
                  </Typography>
                </>
              )}
            </Tarjeta>
          </Grid>
        )}
        {verRifas && (
          <Grid item xs={12} md={6}>
            <Tarjeta titulo="Rifas" a="/admin/rifas/resumen">
              {!rifas ? <LinearProgress /> : rifas.length === 0 ? <Typography color="text.secondary">No hay rifas activas.</Typography> : rifas.map((r) => (
                <Box key={r.id} sx={{ mb: 1.5 }}>
                  <Typography fontWeight={700}>{r.nombre}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {numeroCL(r.d.numeros.vendidos)} de {numeroCL(r.d.numeros.total)} números vendidos · {clp(r.d.recaudacion_confirmada)} confirmado
                  </Typography>
                  <LinearProgress variant="determinate" sx={{ height: 6, borderRadius: 3, my: 0.5 }} value={r.d.numeros.total ? (100 * r.d.numeros.vendidos) / r.d.numeros.total : 0} />
                  {r.d.comprobantes_por_revisar > 0 && <Typography variant="body2" color="warning.main" fontWeight={700}>{r.d.comprobantes_por_revisar} comprobantes por revisar</Typography>}
                </Box>
              ))}
            </Tarjeta>
          </Grid>
        )}
        {verTes && (
          <Grid item xs={12} md={6}>
            <Tarjeta titulo="Poleras" a="/admin/poleras">
              {!anio ? <LinearProgress /> : (
                <Typography color="text.secondary">
                  Ventas {y}: <b>{clp(anio.por_actividad.find((a) => a.actividad === 'Poleras')?.ingresos ?? 0)}</b> · gastos {clp(anio.por_actividad.find((a) => a.actividad === 'Poleras')?.egresos ?? 0)}
                </Typography>
              )}
            </Tarjeta>
          </Grid>
        )}
      </Grid>
    </>
  );
}
