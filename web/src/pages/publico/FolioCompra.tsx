import {
  Alert, Box, Button, Card, CardContent, Checkbox, Container, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, Stack,
  TextField, Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Link as RLink, useParams } from 'react-router-dom';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { clp, fechaLarga, normalizarRut, normalizarTelefono } from '../../lib/formato';
import { rpc, supabase } from '../../lib/supabase';
import type { FolioCompra, Premio, ResultadoReserva, Rifa } from '../../lib/tipos';
import { erroresPorCampo, esquemaComprador } from '../../lib/validacion';
import { ConfirmacionReserva } from './Reserva';

const VACIO = { nombre: '', telefono: '', email: '', rut: '', acepta: false };

/** Página que abre el QR impreso en la lista de un vendedor. */
export default function PaginaFolioCompra() {
  const { token = '' } = useParams();
  const [folio, setFolio] = useState<FolioCompra | null>(null);
  const [rifa, setRifa] = useState<Rifa | null>(null);
  const [premios, setPremios] = useState<Premio[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [form, setForm] = useState(VACIO);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [abierto, setAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [resultado, setResultado] = useState<(ResultadoReserva & { telefono: string }) | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const f = await rpc<FolioCompra>('folio_compra', { p_token: token });
      setFolio(f);
      setSel((s) => new Set([...s].filter((n) => f.numeros.find((x) => x.numero === n)?.disponible)));
      const [{ data: r }, { data: p }] = await Promise.all([
        supabase.from('rifas').select('*').eq('id', f.rifa_id).maybeSingle(),
        supabase.from('premios').select('*').eq('rifa_id', f.rifa_id).order('posicion'),
      ]);
      if (!r) throw new Error('Esta rifa no está disponible.');
      setRifa(r as Rifa); setPremios((p ?? []) as Premio[]);
      document.title = `${r.nombre} — Folio N° ${f.correlativo}`;
    } catch (e) { setError(mensajeError(e)); }
  }, [token]);
  useEffect(() => { void cargar(); }, [cargar]);

  if (error) return <Container sx={{ py: 3 }}><ErrorCaja error={error} /></Container>;
  if (!folio || !rifa) return <Cargando />;
  if (resultado) return <ConfirmacionReserva r={resultado} telefono={resultado.telefono} onNueva={() => { setResultado(null); setSel(new Set()); void cargar(); }} />;

  const abierta = rifa.estado === 'activa' && (!rifa.cierre_ventas_at || new Date(rifa.cierre_ventas_at) > new Date());
  const lista = [...sel].sort((a, b) => a - b);
  const total = lista.length * rifa.precio_numero;
  const disponibles = folio.numeros.filter((n) => n.disponible).length;
  const set = (k: keyof typeof VACIO) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const reservar = async () => {
    const v = esquemaComprador(rifa.pedir_rut).safeParse({ ...form, curso: folio.curso || 'Folio' });
    if (!v.success) { setErrores(erroresPorCampo(v.error)); return; }
    setErrores({}); setEnviando(true); setErrorEnvio(null);
    try {
      const tel = normalizarTelefono(form.telefono)!;
      const r = await rpc<ResultadoReserva>('reservar_desde_folio', {
        p_token: token, p_numeros: lista, p_nombre: form.nombre.trim(), p_telefono: tel,
        p_email: form.email.trim() || null, p_rut: form.rut ? normalizarRut(form.rut) : null,
      });
      try { localStorage.setItem('ccpp_ultima_reserva', JSON.stringify({ codigo: r.codigo, telefono: tel })); } catch { /* modo privado */ }
      setResultado({ ...r, telefono: tel }); setAbierto(false); setForm(VACIO);
    } catch (e) {
      setErrorEnvio(mensajeError(e)); void cargar();
    } finally { setEnviando(false); }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 2, pb: 4 }}>
      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Typography variant="caption" color="text.secondary">{rifa.centro_padres} · {rifa.colegio}</Typography>
          <Typography variant="h1">{rifa.nombre}</Typography>
          <Typography sx={{ mt: 1 }}>
            Estás comprando a <b>{folio.vendedor}</b>{folio.curso ? <> ({folio.curso})</> : null} · Folio N° {folio.correlativo}
          </Typography>
          <Typography color="text.secondary">Valor por número: <b>{clp(rifa.precio_numero)}</b>{rifa.fecha_sorteo && <> · Sorteo: {fechaLarga(rifa.fecha_sorteo)}</>}</Typography>
          {premios.length > 0 && (
            <Box sx={{ mt: 1.5 }}>
              {premios.map((p) => <Typography key={p.id} variant="body2">🎁 <b>{p.posicion}° premio:</b> {p.nombre}</Typography>)}
            </Box>
          )}
        </CardContent>
      </Card>

      <Typography variant="h2" gutterBottom>Elige tu número</Typography>
      {!abierta && <Alert severity="info" sx={{ mb: 1 }}>La venta de esta rifa no está abierta.</Alert>}
      {abierta && disponibles === 0 && <Alert severity="success" sx={{ mb: 1 }}>¡Todos los números de este folio ya fueron vendidos! Gracias por apoyar.</Alert>}
      {errorEnvio && !abierto && <Alert severity="warning" sx={{ mb: 1 }}>{errorEnvio}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 1, mb: 2 }}>
        {folio.numeros.map((n) => {
          const marcado = sel.has(n.numero);
          return (
            <button key={n.numero} type="button" disabled={!n.disponible || !abierta}
              aria-pressed={marcado} aria-label={`Número ${n.numero}${n.disponible ? '' : ', no disponible'}`}
              onClick={() => setSel((s) => { const x = new Set(s); if (x.has(n.numero)) x.delete(n.numero); else x.add(n.numero); return x; })}
              style={{
                minHeight: 56, borderRadius: 12, fontSize: 18, fontWeight: 800, cursor: n.disponible && abierta ? 'pointer' : 'default',
                border: marcado ? '3px solid #c58b00' : '2px solid #9fc3ac',
                background: !n.disponible ? '#e6e6e6' : marcado ? '#ffd54f' : '#fff', color: n.disponible ? '#1b3d2a' : '#999',
                textDecoration: n.disponible ? 'none' : 'line-through',
              }}>
              {n.numero}
            </button>
          );
        })}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Los números tachados ya fueron vendidos.</Typography>

      {lista.length > 0 && abierta && (
        <Card sx={{ mb: 2, border: '2px solid', borderColor: 'secondary.main' }}><CardContent>
          <Typography fontWeight={800}>{lista.length === 1 ? 'Número' : 'Números'} {lista.join(', ')} · Total {clp(total)}</Typography>
          <Button variant="contained" color="secondary" size="large" fullWidth sx={{ mt: 1 }} onClick={() => { setErrorEnvio(null); setAbierto(true); }}>Continuar</Button>
        </CardContent></Card>
      )}

      <Alert severity="info" icon={false}>
        Pagas por transferencia y subes el comprobante en el paso siguiente. Cuando Tesorería lo confirme, tu número queda vendido a tu nombre.
        Si prefieres pagar en efectivo, págale directamente a {folio.vendedor.split(' ')[0]}.
      </Alert>

      <Dialog open={abierto} onClose={() => !enviando && setAbierto(false)} fullWidth maxWidth="sm" scroll="body">
        <DialogTitle>Tus datos</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Números <b>{lista.join(', ')}</b> · Total <b>{clp(total)}</b>. Tendrás {rifa.minutos_reserva} minutos para transferir y subir el comprobante.</Typography>
          <Stack gap={2}>
            <TextField label="Nombre y apellido" value={form.nombre} onChange={set('nombre')} error={!!errores.nombre} helperText={errores.nombre} autoComplete="name" required />
            <TextField label="Celular" placeholder="9 1234 5678" value={form.telefono} onChange={set('telefono')} error={!!errores.telefono}
              helperText={errores.telefono ?? 'Te avisaremos por WhatsApp cuando se confirme el pago'} inputMode="tel" autoComplete="tel" required />
            <TextField label="Correo electrónico (opcional)" value={form.email} onChange={set('email')} error={!!errores.email} helperText={errores.email} inputMode="email" autoComplete="email" />
            {rifa.pedir_rut && <TextField label="RUT" value={form.rut} onChange={set('rut')} error={!!errores.rut} helperText={errores.rut} required />}
            <FormControlLabel control={<Checkbox checked={form.acepta} onChange={set('acepta')} />}
              label={<span>Acepto las bases y la <Link component={RLink} to="/privacidad" target="_blank">política de privacidad</Link></span>} />
            {errores.acepta && <Typography color="error" variant="body2">{errores.acepta}</Typography>}
            {errorEnvio && <Alert severity="error">{errorEnvio}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setAbierto(false)} disabled={enviando}>Volver</Button>
          <Button variant="contained" color="secondary" size="large" onClick={reservar} disabled={enviando}>{enviando ? 'Reservando…' : 'Reservar y pagar'}</Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
}
