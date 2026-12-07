import { Alert, Button, Card, CardContent, Stack, Switch, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Cargando, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { rpc, supabase } from '../../../lib/supabase';
import type { Actividad } from '../../../lib/tesoreria';

export default function ConfigTesoreria() {
  const auth = useAuth();
  const avisar = useAviso();
  const puede = auth.tiene('tesoreria.gestionar');
  const [valores, setValores] = useState<{ anio: string; monto: string }[] | null>(null);
  const [regular, setRegular] = useState('');
  const [venc, setVenc] = useState('06-30');
  const [acts, setActs] = useState<Actividad[]>([]);
  const [nuevaAct, setNuevaAct] = useState('');
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [c, cfg, a] = await Promise.all([
      supabase.from('cuotas_anuales').select('anio, monto').order('anio'),
      supabase.from('configuraciones').select('clave, valor').in('clave', ['tesoreria.regularizacion_monto', 'tesoreria.vencimiento']),
      supabase.from('actividades').select('*').order('nombre'),
    ]);
    setValores((c.data ?? []).map((x) => ({ anio: String(x.anio), monto: String(x.monto) })));
    const m = Object.fromEntries((cfg.data ?? []).map((x) => [x.clave, x.valor]));
    setRegular(m['tesoreria.regularizacion_monto'] == null ? '' : String(m['tesoreria.regularizacion_monto']));
    setVenc(String(m['tesoreria.vencimiento'] ?? '06-30'));
    setActs((a.data ?? []) as Actividad[]);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = async () => {
    setError(null);
    try {
      await rpc('configurar_cuotas', {
        p_valores: valores!.filter((v) => v.anio && v.monto).map((v) => ({ anio: Number(v.anio), monto: Number(v.monto.replace(/\D/g, '')) })),
        p_regularizacion: regular.trim() ? Number(regular.replace(/\D/g, '')) : null, p_vencimiento: venc,
      });
      avisar('Configuración guardada'); await cargar();
    } catch (e) { setError(mensajeError(e)); }
  };
  if (!valores) return <Cargando />;
  const ultimo = Number(valores.at(-1)?.anio ?? new Date().getFullYear());

  return (
    <>
      <Typography variant="h1" gutterBottom>Cuotas y actividades</Typography>
      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Valor de la cuota anual por familia</Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>Desde 2025. Si un año no tiene valor, se usa el del último año definido.</Typography>
        {valores.map((v, i) => (
          <Stack key={i} direction="row" gap={1} sx={{ mb: 1 }} alignItems="center">
            <TextField size="small" label="Año" value={v.anio} disabled sx={{ width: 100 }} />
            <TextField size="small" label="Monto" value={v.monto} disabled={!puede} inputProps={{ inputMode: 'numeric' }}
              onChange={(e) => setValores(valores.map((x, j) => (j === i ? { ...x, monto: e.target.value } : x)))} />
          </Stack>
        ))}
        {puede && <Button size="small" onClick={() => setValores([...valores, { anio: String(ultimo + 1), monto: valores.at(-1)?.monto ?? '10000' }])}>+ Agregar {ultimo + 1}</Button>}

        <Typography variant="h3" sx={{ mt: 3 }} gutterBottom>Cuota de regularización (sistema antiguo 2022–2024)</Typography>
        <TextField size="small" label="Monto único" value={regular} onChange={(e) => setRegular(e.target.value)} disabled={!puede}
          inputProps={{ inputMode: 'numeric' }} helperText="Déjelo vacío mientras la directiva no lo defina" />

        <Typography variant="h3" sx={{ mt: 3 }} gutterBottom>Vencimiento de la cuota anual</Typography>
        <TextField size="small" label="Día-mes (MM-DD)" value={venc} onChange={(e) => setVenc(e.target.value)} disabled={!puede}
          helperText="Desde esta fecha, la cuota del año cuenta como deuda. Ej: 06-30 = 30 de junio" />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        {puede && <Button variant="contained" sx={{ mt: 2, display: 'block' }} onClick={guardar}>Guardar</Button>}
      </CardContent></Card>

      <Card><CardContent>
        <Typography variant="h3" gutterBottom>Actividades del libro de caja</Typography>
        {acts.map((a) => (
          <Stack key={a.id} direction="row" alignItems="center" gap={1}>
            <Typography sx={{ flex: 1 }}>{a.nombre}{a.sistema && <Typography component="span" variant="caption" color="text.secondary"> (fija)</Typography>}</Typography>
            <Switch checked={a.activa} disabled={!puede || a.sistema} onChange={async (e) => {
              try { await rpc('guardar_actividad', { p_id: a.id, p_nombre: a.nombre, p_activa: e.target.checked }); await cargar(); } catch (err) { avisar(mensajeError(err), 'error'); }
            }} inputProps={{ 'aria-label': `Actividad ${a.nombre} activa` }} />
          </Stack>
        ))}
        {puede && (
          <Stack direction="row" gap={1} sx={{ mt: 1 }}>
            <TextField size="small" label="Nueva actividad" value={nuevaAct} onChange={(e) => setNuevaAct(e.target.value)} />
            <Button onClick={async () => {
              try { await rpc('guardar_actividad', { p_id: null, p_nombre: nuevaAct, p_activa: true }); setNuevaAct(''); await cargar(); } catch (e) { avisar(mensajeError(e), 'error'); }
            }} disabled={nuevaAct.trim().length < 2}>Agregar</Button>
          </Stack>
        )}
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Las actividades inactivas no aparecen al registrar, pero conservan su historial.</Typography>
      </CardContent></Card>
    </>
  );
}
