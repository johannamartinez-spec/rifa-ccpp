import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  Alert, Box, Button, Card, CardContent, Chip, Container, Stack, TextField, Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { enlaceWhatsAppTexto, mensajeCompra, urlCompraFolio } from '../../lib/folios';
import { clp, fechaLarga, formatoTelefono, normalizarTelefono } from '../../lib/formato';
import { rpc } from '../../lib/supabase';
import type { EstadoNumeroFolio, FolioFamilia } from '../../lib/tipos';

const ETIQUETA: Record<EstadoNumeroFolio, { t: string; c: 'default' | 'success' | 'warning' | 'info' }> = {
  pendiente: { t: 'Sin vender', c: 'default' },
  anotado: { t: 'Vendido · por entregar dinero', c: 'warning' },
  en_proceso_qr: { t: 'Comprando por transferencia', c: 'info' },
  pagado_qr: { t: 'Pagado por transferencia ✓', c: 'success' },
  rendido: { t: 'Entregado a Tesorería ✓', c: 'success' },
  devuelto: { t: 'Devuelto', c: 'default' },
  otro: { t: '—', c: 'default' },
};

interface Fila { nombre: string; telefono: string }

/** Enlace personal de la familia: anotar las ventas en efectivo del folio. */
export default function PaginaFolioFamilia() {
  const { token = '' } = useParams();
  const [f, setF] = useState<FolioFamilia | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filas, setFilas] = useState<Record<number, Fila>>({});
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await rpc<FolioFamilia>('folio_familia', { p_token: token });
      setF(d);
      setFilas(Object.fromEntries(d.numeros.filter((n) => n.estado === 'anotado')
        .map((n) => [n.numero, { nombre: n.comprador ?? '', telefono: n.telefono ? formatoTelefono(n.telefono) : '' }])));
      document.title = `Folio N° ${d.correlativo} — ${d.rifa}`;
    } catch (e) { setError(mensajeError(e)); }
  }, [token]);
  useEffect(() => { void cargar(); }, [cargar]);

  const anotados = useMemo(() => Object.entries(filas).filter(([, v]) => v.nombre.trim().length >= 2), [filas]);
  if (error) return <Container sx={{ py: 3 }}><ErrorCaja error={error} /></Container>;
  if (!f) return <Cargando />;

  const editable = (e: EstadoNumeroFolio) => e === 'pendiente' || e === 'anotado';
  const cerrado = f.rifa_estado !== 'activa';
  const qr = f.numeros.filter((n) => n.estado === 'pagado_qr').length;
  const rendidos = f.numeros.filter((n) => n.estado === 'rendido').length;
  const yaGuardados = f.numeros.filter((n) => n.estado === 'anotado').length;
  const cambiar = (n: number, k: keyof Fila, v: string) => setFilas((x) => ({ ...x, [n]: { ...(x[n] ?? { nombre: '', telefono: '' }), [k]: v } }));
  const quitar = (n: number) => setFilas((x) => { const y = { ...x }; delete y[n]; return y; });

  const guardar = async () => {
    setMsg(null);
    for (const [n, v] of anotados) {
      if (v.telefono.trim() && !normalizarTelefono(v.telefono)) { setMsg({ ok: false, t: `El teléfono del número ${n} no es válido (ej: 9 1234 5678).` }); return; }
    }
    setGuardando(true);
    try {
      const ventas = anotados.map(([n, v]) => ({ numero: Number(n), nombre: v.nombre.trim(), telefono: v.telefono.trim() ? normalizarTelefono(v.telefono) : null }));
      const r = await rpc<{ anotados: number; monto: number }>('reportar_ventas_familia', { p_token: token, p_ventas: ventas });
      setMsg({ ok: true, t: `Guardado: ${r.anotados} ${r.anotados === 1 ? 'número vendido' : 'números vendidos'}. Deben entregar ${clp(r.monto)} a Tesorería.` });
      await cargar();
    } catch (e) { setMsg({ ok: false, t: mensajeError(e) }); } finally { setGuardando(false); }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 2, pb: 4 }}>
      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="caption" color="text.secondary">{f.rifa}</Typography>
        <Typography variant="h1">Folio N° {f.correlativo}</Typography>
        <Typography><b>{f.vendedor}</b>{f.curso ? ` · ${f.curso}` : ''}</Typography>
        <Typography color="text.secondary">Valor por número: {clp(f.precio)}{f.fecha_sorteo && ` · Sorteo: ${fechaLarga(f.fecha_sorteo)}`}</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1.5 }}>
          <Chip color="warning" label={`Por entregar: ${clp(yaGuardados * f.precio)}`} />
          {qr > 0 && <Chip color="success" label={`Pagados por transferencia: ${qr}`} />}
          {rendidos > 0 && <Chip color="success" label={`Entregados: ${rendidos}`} />}
        </Stack>
      </CardContent></Card>

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Vender por transferencia</Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          Comparta este enlace con familiares y conocidos. Eligen uno de sus números, pagan por transferencia y queda registrado solo, sin entregar dinero.
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}>
          <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsAppTexto(mensajeCompra({ vendedor: f.vendedor.split(' ')[0], rifa: f.rifa, token: f.token_compra }))} target="_blank" rel="noopener">
            Compartir por WhatsApp
          </Button>
          <Button variant="outlined" onClick={() => { void navigator.clipboard?.writeText(urlCompraFolio(f.token_compra)); setMsg({ ok: true, t: 'Enlace de compra copiado.' }); }}>Copiar enlace</Button>
        </Stack>
      </CardContent></Card>

      <Typography variant="h2" gutterBottom>Ventas en efectivo</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Anote el nombre de quien compró cada número (el teléfono es opcional). Luego entregue el dinero a Tesorería; ellos solo confirman lo que ustedes anotaron.
      </Typography>
      {cerrado && <Alert severity="info" sx={{ mb: 1 }}>La venta de esta rifa está cerrada.</Alert>}

      <Stack gap={1}>
        {f.numeros.map((n) => {
          const fila = filas[n.numero];
          const puede = editable(n.estado) && !cerrado;
          return (
            <Card key={n.numero} variant="outlined" sx={{ borderColor: fila ? 'warning.main' : undefined }}>
              <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Stack direction="row" alignItems="center" gap={1}>
                  <Typography sx={{ fontSize: 22, fontWeight: 900, minWidth: 52 }}>{n.numero}</Typography>
                  <Box sx={{ flex: 1 }}>
                    {!puede || !fila ? (
                      <>
                        <Chip size="small" color={ETIQUETA[n.estado].c} label={ETIQUETA[n.estado].t} />
                        {n.comprador && !puede && <Typography variant="body2" sx={{ mt: 0.5 }}>{n.comprador}</Typography>}
                      </>
                    ) : (
                      <Stack gap={1}>
                        <TextField size="small" label="Nombre del comprador" value={fila.nombre} onChange={(e) => cambiar(n.numero, 'nombre', e.target.value)} inputProps={{ maxLength: 120 }} />
                        <TextField size="small" label="Teléfono (opcional)" value={fila.telefono} onChange={(e) => cambiar(n.numero, 'telefono', e.target.value)} inputMode="tel" />
                      </Stack>
                    )}
                  </Box>
                  {puede && (fila
                    ? <Button size="small" color="inherit" onClick={() => quitar(n.numero)}>Quitar</Button>
                    : <Button size="small" variant="outlined" onClick={() => cambiar(n.numero, 'nombre', '')}>Vendido</Button>)}
                </Stack>
              </CardContent>
            </Card>
          );
        })}
      </Stack>

      {msg && <Alert severity={msg.ok ? 'success' : 'error'} sx={{ mt: 2 }}>{msg.t}</Alert>}
      {!cerrado && f.numeros.some((n) => editable(n.estado)) && (
        <Button variant="contained" size="large" fullWidth sx={{ mt: 2 }} onClick={guardar} disabled={guardando}>
          {guardando ? "Guardando…" : `Guardar (${anotados.length} ${anotados.length === 1 ? "vendido" : "vendidos"} · ${clp(anotados.length * f.precio)})`}
        </Button>
      )}
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 2 }}>
        Este enlace es personal del folio. No lo comparta en grupos: con él se pueden anotar ventas.
      </Typography>
    </Container>
  );
}
