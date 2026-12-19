import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  Alert, Box, Button, Card, CardContent, Chip, Container, IconButton, Link, Stack, TextField, Typography,
} from '@mui/material';
import ConstructionIcon from '@mui/icons-material/Construction';
import { useConfigPublica } from '../../lib/configPublica';
import { useCallback, useEffect, useState } from 'react';
import { Link as RLink, useSearchParams } from 'react-router-dom';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { clp, fechaHora } from '../../lib/formato';
import { llamarFuncion, rpc } from '../../lib/supabase';

interface Catalogo {
  productos: { id: string; nombre: string; variantes: { id: string; talla: string; color: string; precio: number; disponible: number }[] }[];
  minutos: number; retiro: string | null;
}
interface Pedido {
  codigo: string; numero: number; estado: 'pendiente_pago' | 'comprobante_enviado' | 'pagada' | 'anulada'; total: number; entregada: boolean;
  expira_at: string | null; nombre: string; motivo: string | null; info_pago: string | null; retiro: string | null;
  items: { producto: string; talla: string; color: string; cantidad: number; precio: number }[];
}
const GUARDADO = 'ccpp_pedido_polera';

/** Tienda pública: cualquier persona elige poleras, paga por transferencia y sube su comprobante. */
export default function TiendaPoleras() {
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [carro, setCarro] = useState<Record<string, number>>({});
  const [f, setF] = useState({ nombre: '', telefono: '', curso: '' });
  const [g, setG] = useState(false);
  const [errPedido, setErrPedido] = useState<string | null>(null);
  const [pedido, setPedido] = useState<{ codigo: string; telefono: string } | null>(null);

  const cfg = useConfigPublica();
  const cerrada = cfg['poleras.tienda_abierta'] === 'false';
  const cargar = useCallback(async () => {
    setError(null);
    try { setCat(await rpc<Catalogo>('catalogo_poleras')); } catch (e) { setError(mensajeError(e)); }
  }, []);
  useEffect(() => { document.title = 'Poleras del Centro de Padres'; void cargar(); }, [cargar]);

  if (pedido) return <VerPedido codigo={pedido.codigo} telefono={pedido.telefono} onNuevo={() => { setPedido(null); setCarro({}); void cargar(); }} />;
  if (cerrada) {
    return (
      <Container maxWidth="sm" sx={{ py: 6, textAlign: 'center' }}>
        <ConstructionIcon sx={{ fontSize: 64, color: '#E0A800', mb: 1 }} />
        <Typography variant="h1" gutterBottom>Tienda en mantención</Typography>
        <Typography color="text.secondary" sx={{ mb: 3, whiteSpace: 'pre-line' }}>
          {cfg['poleras.mensaje_cerrada'] || 'Estamos actualizando la tienda. Vuelve pronto.'}
        </Typography>
        <Button component={RLink} to="/tienda/pedido" variant="outlined">Ya hice un pedido: subir mi comprobante</Button>
      </Container>
    );
  }
  if (error) return <Container sx={{ py: 3 }}><ErrorCaja error={error} onReintentar={cargar} /></Container>;
  if (!cat) return <Cargando />;

  const vars = cat.productos.flatMap((p) => p.variantes.map((v) => ({ ...v, producto: p.nombre })));
  const sel = vars.filter((v) => carro[v.id]);
  const total = sel.reduce((a, v) => a + v.precio * carro[v.id], 0);
  const cambiar = (id: string, max: number, d: number) => setCarro((c) => {
    const n = Math.max(0, Math.min(max, (c[id] ?? 0) + d)); const x = { ...c }; if (n) x[id] = n; else delete x[id]; return x;
  });
  const pedir = async () => {
    setErrPedido(null); setG(true);
    try {
      const r = await rpc<{ codigo: string }>('pedir_poleras', { p_items: sel.map((v) => ({ variante_id: v.id, cantidad: carro[v.id] })), p_nombre: f.nombre, p_telefono: f.telefono, p_curso: f.curso });
      try { localStorage.setItem(GUARDADO, JSON.stringify({ codigo: r.codigo, telefono: f.telefono })); } catch { /* sin almacenamiento */ }
      setPedido({ codigo: r.codigo, telefono: f.telefono });
    } catch (e) { setErrPedido(mensajeError(e)); void cargar(); } finally { setG(false); }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 2, pb: 4 }}>
      <Typography variant="h1" gutterBottom>Poleras del colegio</Typography>
      <Typography color="text.secondary" sx={{ mb: 1 }}>Elija modelo y talla, pague por transferencia y suba su comprobante. No necesita cuenta.</Typography>
      <Typography variant="body2" sx={{ mb: 2 }}><Link component={RLink} to="/tienda/pedido">¿Ya hizo un pedido? Véalo aquí</Link></Typography>
      {cat.productos.length === 0 && <Alert severity="info">Por ahora no hay poleras a la venta.</Alert>}
      {cat.productos.map((p) => (
        <Box key={p.id} sx={{ mb: 2 }}>
          <Typography variant="h3" gutterBottom>{p.nombre}</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 1 }}>
            {p.variantes.map((v) => {
              const n = carro[v.id] ?? 0;
              return (
                <Card key={v.id} variant="outlined" sx={{ textAlign: 'center', opacity: v.disponible ? 1 : 0.45, borderWidth: 2, borderColor: n ? 'secondary.main' : 'divider', bgcolor: n ? '#fff8e1' : undefined }}>
                  <CardContent sx={{ p: 1, '&:last-child': { pb: 1 } }}>
                    <Typography fontWeight={800} fontSize={18}>{v.talla}{v.color ? ` ${v.color}` : ''}</Typography>
                    <Typography variant="body2">{clp(v.precio)}</Typography>
                    <Typography variant="caption" color={v.disponible ? 'text.secondary' : 'error'} display="block">
                      {v.disponible === 0 ? 'Agotada' : v.disponible <= 3 ? `Quedan ${v.disponible}` : 'Disponible'}
                    </Typography>
                    <Stack direction="row" justifyContent="center" alignItems="center">
                      <IconButton size="small" aria-label={`Quitar ${p.nombre} ${v.talla}`} disabled={!n} onClick={() => cambiar(v.id, v.disponible, -1)}><RemoveIcon fontSize="small" /></IconButton>
                      <Typography fontWeight={800} sx={{ minWidth: 16 }}>{n}</Typography>
                      <IconButton size="small" aria-label={`Agregar ${p.nombre} ${v.talla}`} disabled={n >= v.disponible} onClick={() => cambiar(v.id, v.disponible, 1)}><AddIcon fontSize="small" /></IconButton>
                    </Stack>
                  </CardContent>
                </Card>
              );
            })}
          </Box>
        </Box>
      ))}
      {sel.length > 0 && (
        <Card sx={{ border: '2px solid', borderColor: 'secondary.main' }}><CardContent>
          <Typography fontWeight={800} fontSize={20}>Total {clp(total)}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{sel.map((v) => `${carro[v.id]} × ${v.producto} ${v.talla}`).join(', ')}</Typography>
          <Stack gap={2}>
            <TextField label="Nombre y apellido" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} autoComplete="name" required />
            <TextField label="Celular" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} inputProps={{ inputMode: 'tel' }} placeholder="9 1234 5678"
              helperText="Le avisaremos por WhatsApp" required />
            <TextField label="Curso del estudiante (opcional)" value={f.curso} onChange={(e) => setF({ ...f, curso: e.target.value })} />
            <Typography variant="body2" color="text.secondary">Al confirmar, apartamos sus poleras por {cat.minutos} minutos para que transfiera y suba el comprobante.</Typography>
            {errPedido && <Alert severity="error">{errPedido}</Alert>}
            <Button variant="contained" color="secondary" size="large" onClick={pedir} disabled={g}>{g ? 'Apartando…' : 'Confirmar pedido'}</Button>
          </Stack>
        </CardContent></Card>
      )}
    </Container>
  );
}

const ESTADO: Record<Pedido['estado'], { t: string; c: 'warning' | 'info' | 'success' | 'default' }> = {
  pendiente_pago: { t: 'Esperando comprobante', c: 'warning' }, comprobante_enviado: { t: 'Comprobante en revisión', c: 'info' },
  pagada: { t: 'Pago confirmado', c: 'success' }, anulada: { t: 'Anulado', c: 'default' },
};

export function VerPedido({ codigo, telefono, onNuevo }: { codigo: string; telefono: string; onNuevo?: () => void }) {
  const [p, setP] = useState<Pedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [g, setG] = useState(false);
  const [errSubida, setErrSubida] = useState<string | null>(null);
  const cargar = useCallback(async () => {
    try { setP(await rpc<Pedido>('consultar_pedido_polera', { p_codigo: codigo, p_telefono: telefono })); } catch (e) { setError(mensajeError(e)); }
  }, [codigo, telefono]);
  useEffect(() => { void cargar(); }, [cargar]);
  if (error) return <Container maxWidth="sm" sx={{ py: 3 }}><Alert severity="error">{error}</Alert></Container>;
  if (!p) return <Cargando />;
  const subir = async () => {
    if (!archivo) return;
    setErrSubida(null); setG(true);
    try {
      const fd = new FormData(); fd.set('tipo', 'polera'); fd.set('codigo', codigo); fd.set('telefono', telefono); fd.set('archivo', archivo);
      await llamarFuncion('subir-comprobante', fd); setArchivo(null); await cargar();
    } catch (e) { setErrSubida(mensajeError(e)); } finally { setG(false); }
  };
  return (
    <Container maxWidth="sm" sx={{ py: 2, pb: 4 }}>
      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="body2" color="text.secondary">Pedido N° {p.numero}</Typography>
        <Typography variant="h2" data-testid="codigo-pedido">{p.codigo}</Typography>
        <Chip sx={{ my: 1 }} color={ESTADO[p.estado].c} label={ESTADO[p.estado].t} />
        {p.items.map((i, k) => <Typography key={k}>{i.cantidad} × {i.producto} talla {i.talla}{i.color ? ` ${i.color}` : ''} · {clp(i.precio * i.cantidad)}</Typography>)}
        <Typography fontWeight={800} fontSize={20} sx={{ mt: 1 }}>Total {clp(p.total)}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Guarde su código y su celular para volver a ver el pedido.</Typography>
      </CardContent></Card>
      {p.estado === 'pendiente_pago' && (
        <Card sx={{ mb: 2 }}><CardContent>
          <Typography variant="h3" gutterBottom>1. Transfiera {clp(p.total)}</Typography>
          {p.info_pago && <Typography sx={{ whiteSpace: 'pre-line', mb: 1 }}>{p.info_pago}</Typography>}
          <Typography variant="body2" color="text.secondary">En el comentario de la transferencia escriba: <b>{p.codigo}</b></Typography>
          {p.expira_at && <Alert severity="warning" sx={{ mt: 1 }}>Sus poleras están apartadas hasta las {fechaHora(p.expira_at)}.</Alert>}
          <Typography variant="h3" sx={{ mt: 2 }} gutterBottom>2. Suba el comprobante</Typography>
          <Stack gap={1}>
            <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}>{archivo ? `📎 ${archivo.name.slice(0, 30)}` : 'Elegir foto o PDF'}
              <input hidden type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
            </Button>
            {errSubida && <Alert severity="error">{errSubida}</Alert>}
            <Button variant="contained" onClick={subir} disabled={!archivo || g}>{g ? 'Enviando…' : 'Enviar comprobante'}</Button>
          </Stack>
        </CardContent></Card>
      )}
      {p.estado === 'comprobante_enviado' && <Alert severity="info" sx={{ mb: 2 }}>Recibimos su comprobante. Tesorería lo revisará y le avisará por WhatsApp.</Alert>}
      {p.estado === 'pagada' && <Alert severity="success" sx={{ mb: 2 }}>¡Pago confirmado! {p.entregada ? 'Sus poleras ya fueron entregadas.' : p.retiro ?? ''}</Alert>}
      {p.estado === 'anulada' && <Alert severity="warning" sx={{ mb: 2 }}>Este pedido fue anulado{p.motivo ? `: ${p.motivo}` : ''}.</Alert>}
      {onNuevo && <Button onClick={onNuevo}>Hacer otro pedido</Button>}
    </Container>
  );
}

/** /tienda/pedido: ver un pedido con código + celular. */
export function ConsultarPedido() {
  const [params] = useSearchParams();
  const guardado = (() => { try { return JSON.parse(localStorage.getItem(GUARDADO) ?? 'null') as { codigo: string; telefono: string } | null; } catch { return null; } })();
  const [codigo, setCodigo] = useState(params.get('codigo') ?? guardado?.codigo ?? '');
  const [tel, setTel] = useState(guardado?.telefono ?? '');
  const [ver, setVer] = useState<{ codigo: string; telefono: string } | null>(null);
  if (ver) return <VerPedido {...ver} />;
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Card><CardContent component="form" onSubmit={(e) => { e.preventDefault(); setVer({ codigo: codigo.trim().toUpperCase(), telefono: tel }); }}>
        <Typography variant="h2" gutterBottom>Mi pedido de poleras</Typography>
        <Stack gap={2}>
          <TextField label="Código del pedido" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="POL-XXXXXX" required />
          <TextField label="Celular" value={tel} onChange={(e) => setTel(e.target.value)} inputProps={{ inputMode: 'tel' }} required />
          <Button type="submit" variant="contained" size="large">Ver pedido</Button>
        </Stack>
      </CardContent></Card>
    </Container>
  );
}
