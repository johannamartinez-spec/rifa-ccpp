import AddIcon from '@mui/icons-material/Add';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import RemoveIcon from '@mui/icons-material/Remove';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid,
  IconButton, InputAdornment, Stack, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, ToggleButton,
  ToggleButtonGroup, Typography, useMediaQuery, useTheme, Switch,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../../components/comunes';
import { useAuth } from '../../../lib/auth';
import { mensajeError } from '../../../lib/errores';
import { clp, fecha, formatoTelefono } from '../../../lib/formato';
import { exportarExcel } from '../../../lib/reportes';
import { rpc, supabase } from '../../../lib/supabase';
import { enlaceWhatsApp, hoyChile, MEDIOS, type Medio, subirRespaldo, verRespaldo } from '../../../lib/tesoreria';

interface Stock { variante_id: string; producto_id: string; producto: string; talla: string; color: string; precio: number; stock: number; activo: boolean; vendidas: number }
interface Resumen {
  stock: Stock[]; productos: { id: string; nombre: string }[]; stock_total: number;
  totales: { ventas: number; unidades: number; recaudado: number; por_cobrar: number; por_entregar: number; por_revisar?: number };
}
interface Venta {
  id: string; numero: number; fecha: string; comprador_nombre: string; comprador_telefono: string | null; curso: string | null; total: number;
  medio: Medio | null; estado: 'pagada' | 'pendiente_pago' | 'comprobante_enviado' | 'anulada'; entregada: boolean; origen: 'panel' | 'tienda'; codigo: string | null; expira_at: string | null; observacion: string | null; comprobante_path: string | null;
  motivo_anulacion: string | null;
  items: { cantidad: number; precio_unitario: number; variante: { talla: string; color: string; producto: { nombre: string } } }[];
}
const etiquetaVar = (s: { producto: string; talla: string; color: string }) => `${s.producto} ${s.talla}${s.color ? ` ${s.color}` : ''}`;
const detalleVenta = (v: Venta) => v.items.map((i) => `${i.cantidad} × ${i.variante.producto.nombre} talla ${i.variante.talla}${i.variante.color ? ` ${i.variante.color}` : ''}`).join(', ');

function mensajeVenta(v: Venta, centro: string) {
  return [
    `Hola ${v.comprador_nombre.split(' ')[0]}, ${centro} confirma tu compra N° ${v.numero}:`,
    ...v.items.map((i) => `• ${i.cantidad} ${i.variante.producto.nombre} talla ${i.variante.talla}${i.variante.color ? ` ${i.variante.color}` : ''} (${clp(i.precio_unitario)} c/u)`),
    `Total: ${clp(v.total)} — ${v.estado === 'pagada' ? `pagado (${MEDIOS[v.medio ?? 'otro']})` : 'pendiente de pago'}.`,
    v.entregada ? '¡Gracias! Ya fue entregada.' : 'Te avisaremos para el retiro. ¡Gracias por apoyar al Centro de Padres!',
  ].join('\n');
}

export default function Poleras() {
  const auth = useAuth();
  const puede = auth.tiene('tesoreria.gestionar');
  const [tab, setTab] = useState(0);
  const [tiendaAbierta, setTiendaAbierta] = useState<boolean | null>(null);
  const avisar = useAviso();
  useEffect(() => {
    void supabase.from('configuraciones').select('valor').eq('clave', 'poleras.tienda_abierta').maybeSingle()
      .then(({ data }) => setTiendaAbierta(data ? data.valor !== false : true));
  }, []);
  const [r, setR] = useState<Resumen | null>(null);
  const [ventas, setVentas] = useState<Venta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  const [centro, setCentro] = useState('Centro de Padres');

  const cargar = useCallback(async () => {
    setError(null);
    try {
      await rpc('expirar_pedidos_poleras').catch(() => 0);
      const [res, v] = await Promise.all([
        rpc<Resumen>('resumen_poleras', {}),
        supabase.from('ventas_poleras').select('*, items:ventas_poleras_items(cantidad, precio_unitario, variante:variantes(talla, color, producto:productos(nombre)))')
          .order('numero', { ascending: false }).limit(300),
      ]);
      setR(res); setVentas((v.data ?? []) as unknown as Venta[]);
    } catch (e) { setError(mensajeError(e)); }
  }, []);
  useEffect(() => {
    void cargar();
    void supabase.from('configuraciones').select('valor').eq('clave', 'institucion.centro_padres').maybeSingle().then(({ data }) => data && setCentro(String(data.valor)));
  }, [cargar]);

  return (
    <>
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="h1" sx={{ flex: 1 }}>Poleras</Typography>
        {puede && tiendaAbierta !== null && (
          <FormControlLabel sx={{ mr: 1 }} label={tiendaAbierta ? 'Tienda web abierta' : 'Tienda en mantención'}
            control={<Switch checked={tiendaAbierta} onChange={async (e) => {
              const v = e.target.checked;
              const { error: er } = await supabase.from('configuraciones').update({ valor: v }).eq('clave', 'poleras.tienda_abierta');
              if (er) { avisar(mensajeError(er), 'error'); return; }
              setTiendaAbierta(v);
              avisar(v ? 'La tienda web vuelve a recibir pedidos' : 'Tienda en mantención: no recibe pedidos nuevos');
            }} />} />
        )}
        {puede && <Button variant="contained" size="large" startIcon={<AddIcon />} onClick={() => setNueva(true)} disabled={!r?.stock.length}>Venta</Button>}
      </Stack>
      {r && (
        <Grid container spacing={1} sx={{ mb: 2 }}>
          {([['Recaudado', clp(r.totales.recaudado)], ['Por cobrar', clp(r.totales.por_cobrar)], [r.totales.por_revisar ? 'Por revisar' : 'Por entregar', String(r.totales.por_revisar || r.totales.por_entregar)], ['En stock', String(r.stock_total)]] as [string, string][]).map(([t, v]) => (
            <Grid item xs={3} key={t}><Card><CardContent sx={{ p: 1, '&:last-child': { pb: 1 } }}>
              <Typography variant="caption" color="text.secondary">{t}</Typography>
              <Typography fontWeight={800} sx={{ fontSize: { xs: 14, sm: 18 } }}>{v}</Typography>
            </CardContent></Card></Grid>
          ))}
        </Grid>
      )}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="Ventas" /><Tab label="Stock y precios" />
      </Tabs>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!r || !ventas ? <Cargando /> : tab === 0
        ? <ListaVentas ventas={ventas} puede={puede} centro={centro} onCambio={cargar} />
        : <StockPrecios r={r} puede={puede} onCambio={cargar} />}
      {nueva && r && <NuevaVenta r={r} centro={centro} onCerrar={(ok) => { setNueva(false); if (ok) { setTab(0); void cargar(); } }} />}
    </>
  );
}

// ---------------------------------------------------------------------------
type FiltroV = 'todas' | 'revisar' | 'entregar' | 'cobrar' | 'anuladas';
function ListaVentas({ ventas, puede, centro, onCambio }: { ventas: Venta[]; puede: boolean; centro: string; onCambio: () => void }) {
  const avisar = useAviso();
  const [f, setF] = useState<FiltroV>(() => (ventas.some((v) => v.estado === 'comprobante_enviado') ? 'revisar' : 'todas'));
  const [q, setQ] = useState('');
  const [anular, setAnular] = useState<Venta | null>(null);
  const [pagar, setPagar] = useState<Venta | null>(null);
  const coincide = (v: Venta, k: FiltroV) => (k === 'todas' ? v.estado !== 'anulada' : k === 'revisar' ? v.estado === 'comprobante_enviado'
    : k === 'entregar' ? v.estado !== 'anulada' && !v.entregada : k === 'cobrar' ? ['pendiente_pago', 'comprobante_enviado'].includes(v.estado) : v.estado === 'anulada');
  const visibles = ventas.filter((v) => coincide(v, f)
    && (!q.trim() || v.comprador_nombre.toLowerCase().includes(q.trim().toLowerCase()) || String(v.numero) === q.trim()));
  const cuenta = (k: FiltroV) => ventas.filter((v) => coincide(v, k)).length;
  return (
    <>
      <TextField size="small" fullWidth label="Buscar por nombre o N° de venta" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 1 }} />
      <Box sx={{ overflowX: 'auto', mb: 2 }}>
        <ToggleButtonGroup exclusive size="small" value={f} onChange={(_, v) => v && setF(v)}>
          {([['todas', 'Todas'], ['revisar', 'Comprobantes por revisar'], ['entregar', 'Por entregar'], ['cobrar', 'Por cobrar'], ['anuladas', 'Anuladas']] as [FiltroV, string][]).map(([k, t]) => (
            <ToggleButton key={k} value={k} sx={{ whiteSpace: 'nowrap' }}>{t} ({cuenta(k)})</ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
      <Stack gap={1}>
        {visibles.length === 0 && <Typography color="text.secondary">No hay ventas con ese filtro.</Typography>}
        {visibles.map((v) => (
          <Card key={v.id} variant="outlined" sx={{ opacity: v.estado === 'anulada' ? 0.55 : 1 }}><CardContent sx={{ py: 1.2, '&:last-child': { pb: 1.2 } }}>
            <Stack direction="row" gap={1}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={700}>N° {v.numero} · {v.comprador_nombre}{v.origen === 'tienda' && <Chip size="small" label={`Web ${v.codigo ?? ''}`} sx={{ ml: 1 }} />}</Typography>
                <Typography variant="body2" color="text.secondary">{fecha(v.fecha)}{v.curso ? ` · ${v.curso}` : ''}{v.comprador_telefono ? ` · ${formatoTelefono(v.comprador_telefono)}` : ''}</Typography>
                <Typography variant="body2">{detalleVenta(v)}</Typography>
                {v.estado === 'anulada' && <Typography variant="body2" color="error">Anulada: {v.motivo_anulacion}</Typography>}
              </Box>
              <Stack alignItems="flex-end" gap={0.5}>
                <Typography fontWeight={800}>{clp(v.total)}</Typography>
                {v.estado === 'pagada' && <Chip size="small" color="success" label={`Pagada · ${MEDIOS[v.medio ?? 'otro']}`} />}
                {v.estado === 'pendiente_pago' && <Chip size="small" color="warning" label={v.origen === 'tienda' && v.expira_at ? `Esperando pago · vence ${new Date(v.expira_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}` : 'Por cobrar'} />}
                {v.estado === 'comprobante_enviado' && <Chip size="small" color="info" label="Comprobante por revisar" />}
                {v.estado !== 'anulada' && <Chip size="small" variant="outlined" color={v.entregada ? 'success' : 'default'} label={v.entregada ? 'Entregada' : 'Por entregar'} />}
              </Stack>
            </Stack>
            {v.estado !== 'anulada' && (
              <Stack direction="row" gap={0.5} sx={{ mt: 1 }} flexWrap="wrap">
                {puede && !v.entregada && (v.estado === 'pagada' || (v.estado === 'pendiente_pago' && v.origen === 'panel')) && <Button size="small" variant="contained" onClick={async () => { await rpc('entregar_venta_polera', { p_venta_id: v.id, p_entregada: true }); avisar('Marcada como entregada'); onCambio(); }}>Entregada</Button>}
                {puede && v.estado === 'comprobante_enviado' && <Button size="small" variant="contained" color="success" onClick={async () => {
                  try { await rpc('aprobar_pedido_polera', { p_venta_id: v.id }); avisar('Pago aprobado: ingreso anotado en la caja'); onCambio(); } catch (e) { avisar(mensajeError(e), 'error'); }
                }}>Aprobar pago</Button>}
                {puede && ['pendiente_pago', 'comprobante_enviado'].includes(v.estado) && <Button size="small" variant="outlined" onClick={() => setPagar(v)}>{v.estado === 'comprobante_enviado' ? 'Pagó de otra forma' : 'Registrar pago'}</Button>}
                {v.comprador_telefono && <Button size="small" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(v.comprador_telefono, mensajeVenta(v, centro))} target="_blank" rel="noopener">Enviar</Button>}
                {v.comprobante_path && <Button size="small" onClick={() => verRespaldo(v.comprobante_path!).catch((e) => avisar(mensajeError(e), 'error'))}>Comprobante</Button>}
                {puede && v.estado === 'pagada' && (
                  <Button size="small" component="label">{v.comprobante_path ? 'Cambiar comprobante' : 'Adjuntar comprobante'}
                    <input hidden type="file" accept="image/*,application/pdf" onChange={async (e) => {
                      const f = e.target.files?.[0]; e.target.value = '';
                      if (!f) return;
                      try {
                        const path = await subirRespaldo('poleras', f);
                        await rpc('editar_venta_polera', { p_venta_id: v.id, p: { comprobante_path: path } });
                        avisar('Comprobante guardado'); onCambio();
                      } catch (err) { avisar(mensajeError(err), 'error'); }
                    }} />
                  </Button>
                )}
                {puede && v.entregada && <Button size="small" onClick={async () => { await rpc('entregar_venta_polera', { p_venta_id: v.id, p_entregada: false }); onCambio(); }}>Deshacer entrega</Button>}
                {puede && <Button size="small" color="error" onClick={() => setAnular(v)}>{v.estado === 'comprobante_enviado' ? 'Rechazar' : 'Anular'}</Button>}
              </Stack>
            )}
          </CardContent></Card>
        ))}
      </Stack>
      <Button sx={{ mt: 2 }} onClick={() => exportarExcel('VENTAS_POLERAS', 'Ventas de poleras', `Filtro: ${f}`, [{
        titulo: 'Ventas', filas: visibles.map((v) => ({ numero: v.numero, fecha: v.fecha, comprador: v.comprador_nombre, telefono: v.comprador_telefono, curso: v.curso,
          detalle: detalleVenta(v), total: v.total, estado: v.estado, medio: v.medio ? MEDIOS[v.medio] : '', entregada: v.entregada ? 'Sí' : 'No' })),
      }])}>Descargar Excel</Button>
      <Confirmar abierto={!!anular} titulo="Anular venta" peligro pedirMotivo="Motivo" minMotivo={5}
        mensaje={<>Las poleras vuelven al stock y el ingreso de {clp(anular?.total)} sale del libro de caja. La venta queda registrada como anulada.</>}
        onCancelar={() => setAnular(null)}
        onConfirmar={async (m) => { await rpc('anular_venta_polera', { p_venta_id: anular!.id, p_motivo: m }); setAnular(null); avisar('Venta anulada'); onCambio(); }} />
      {pagar && <DialogoPagar v={pagar} onCerrar={(ok) => { setPagar(null); if (ok) onCambio(); }} />}
    </>
  );
}

function DialogoPagar({ v, onCerrar }: { v: Venta; onCerrar: (ok: boolean) => void }) {
  const [medio, setMedio] = useState<Medio>('transferencia');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="xs">
      <DialogTitle>Pago de la venta N° {v.numero} · {clp(v.total)}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <ToggleButtonGroup exclusive fullWidth value={medio} onChange={(_, x) => x && setMedio(x)} color="primary">
            <ToggleButton value="efectivo">Efectivo</ToggleButton><ToggleButton value="transferencia">Transferencia</ToggleButton>
          </ToggleButtonGroup>
          <Button variant="outlined" component="label" startIcon={<CameraAltIcon />}>{archivo ? `📎 ${archivo.name.slice(0, 25)}` : 'Comprobante (opcional)'}
            <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Button>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" disabled={g} onClick={async () => {
          setG(true);
          try {
            const path = archivo ? await subirRespaldo('poleras', archivo) : null;
            await rpc('pagar_venta_polera', { p_venta_id: v.id, p_medio: medio, p_comprobante_path: path }); onCerrar(true);
          } catch (e) { setError(mensajeError(e)); } finally { setG(false); }
        }}>Registrar</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
function NuevaVenta({ r, centro, onCerrar }: { r: Resumen; centro: string; onCerrar: (ok: boolean) => void }) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const [carro, setCarro] = useState<Record<string, number>>({});
  const [nombre, setNombre] = useState('');
  const [tel, setTel] = useState('');
  const [curso, setCurso] = useState('');
  const [pagada, setPagada] = useState(true);
  const [medio, setMedio] = useState<Medio>('transferencia');
  const [entregada, setEntregada] = useState(false);
  const [obs, setObs] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  const [hecha, setHecha] = useState<Venta | null>(null);
  const porModelo = useMemo(() => r.productos.map((p) => ({ ...p, vars: r.stock.filter((s) => s.producto_id === p.id && s.activo) })).filter((p) => p.vars.length), [r]);
  const sel = r.stock.filter((s) => carro[s.variante_id]);
  const total = sel.reduce((a, s) => a + s.precio * carro[s.variante_id], 0);
  const cambiar = (s: Stock, d: number) => setCarro((c) => {
    const n = Math.max(0, Math.min(s.stock, (c[s.variante_id] ?? 0) + d));
    const x = { ...c }; if (n) x[s.variante_id] = n; else delete x[s.variante_id]; return x;
  });

  const guardar = async () => {
    setError(null); setG(true);
    try {
      if (nombre.trim().length < 2) throw new Error('Escriba el nombre del comprador.');
      if (!sel.length) throw new Error('Elija al menos una polera.');
      const path = archivo ? await subirRespaldo('poleras', archivo) : null;
      const res = await rpc<{ id: string }>('registrar_venta_polera', { p: {
        comprador: nombre, telefono: tel, curso, pagada, medio: pagada ? medio : null, entregada, observacion: obs, comprobante_path: path, fecha: hoyChile(),
        items: sel.map((s) => ({ variante_id: s.variante_id, cantidad: carro[s.variante_id] })) } });
      const { data } = await supabase.from('ventas_poleras').select('*, items:ventas_poleras_items(cantidad, precio_unitario, variante:variantes(talla, color, producto:productos(nombre)))').eq('id', res.id).single();
      setHecha(data as unknown as Venta);
    } catch (e) { setError(mensajeError(e)); } finally { setG(false); }
  };

  if (hecha) {
    return (
      <Dialog open onClose={() => onCerrar(true)} fullWidth maxWidth="sm">
        <DialogTitle>Venta N° {hecha.numero} registrada ✓</DialogTitle>
        <DialogContent>
          <Typography>{detalleVenta(hecha)}</Typography>
          <Typography fontWeight={800} sx={{ mt: 1 }}>Total {clp(hecha.total)} · {hecha.estado === 'pagada' ? 'pagada' : 'por cobrar'}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{hecha.estado === 'pagada' ? 'El ingreso quedó anotado en el libro de caja (Poleras).' : 'Cuando pague, use "Registrar pago" en la venta.'}</Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          {hecha.comprador_telefono && <Button variant="contained" color="success" startIcon={<WhatsAppIcon />} href={enlaceWhatsApp(hecha.comprador_telefono, mensajeVenta(hecha, centro))} target="_blank" rel="noopener">Enviar por WhatsApp</Button>}
          <Button onClick={() => onCerrar(true)}>Listo</Button>
        </DialogActions>
      </Dialog>
    );
  }
  return (
    <Dialog open onClose={() => !g && onCerrar(false)} fullScreen={movil} fullWidth maxWidth="sm">
      <DialogTitle>Nueva venta de poleras</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          {porModelo.map((p) => (
            <Box key={p.id}>
              <Typography fontWeight={800} gutterBottom>{p.nombre}</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 1 }}>
                {p.vars.map((s) => {
                  const n = carro[s.variante_id] ?? 0;
                  return (
                    <Box key={s.variante_id} sx={{ border: '2px solid', borderColor: n ? 'secondary.main' : 'divider', borderRadius: 2, p: 0.75, textAlign: 'center', opacity: s.stock ? 1 : 0.4, bgcolor: n ? '#fff8e1' : undefined }}>
                      <Typography fontWeight={800}>{s.talla}{s.color ? ` ${s.color}` : ''}</Typography>
                      <Typography variant="caption" display="block">{clp(s.precio)}</Typography>
                      <Typography variant="caption" color={s.stock ? 'text.secondary' : 'error'} display="block">{s.stock ? `quedan ${s.stock}` : 'agotada'}</Typography>
                      <Stack direction="row" justifyContent="center" alignItems="center">
                        <IconButton size="small" aria-label={`Quitar ${etiquetaVar(s)}`} disabled={!n} onClick={() => cambiar(s, -1)}><RemoveIcon fontSize="small" /></IconButton>
                        <Typography fontWeight={800} sx={{ minWidth: 16 }}>{n}</Typography>
                        <IconButton size="small" aria-label={`Agregar ${etiquetaVar(s)}`} disabled={n >= s.stock} onClick={() => cambiar(s, 1)}><AddIcon fontSize="small" /></IconButton>
                      </Stack>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          ))}
          <Card variant="outlined" sx={{ bgcolor: 'grey.50' }}><CardContent sx={{ py: 1, '&:last-child': { pb: 1 } }}>
            <Typography fontWeight={800}>Total: {clp(total)}</Typography>
            <Typography variant="body2" color="text.secondary">{sel.map((s) => `${carro[s.variante_id]} × ${etiquetaVar(s)}`).join(', ') || 'Toque + en las tallas'}</Typography>
          </CardContent></Card>
          <TextField label="Nombre del comprador" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <Stack direction="row" gap={1}>
            <TextField label="Celular (para WhatsApp)" value={tel} onChange={(e) => setTel(e.target.value)} inputProps={{ inputMode: 'tel' }} sx={{ flex: 1 }} />
            <TextField label="Curso (opcional)" value={curso} onChange={(e) => setCurso(e.target.value)} sx={{ width: 130 }} />
          </Stack>
          <ToggleButtonGroup exclusive fullWidth value={pagada ? medio : 'despues'} color="primary"
            onChange={(_, x) => { if (!x) return; if (x === 'despues') setPagada(false); else { setPagada(true); setMedio(x); } }}>
            <ToggleButton value="efectivo">Efectivo</ToggleButton>
            <ToggleButton value="transferencia">Transferencia</ToggleButton>
            <ToggleButton value="despues">Paga después</ToggleButton>
          </ToggleButtonGroup>
          <FormControlLabel control={<Checkbox checked={entregada} onChange={(e) => setEntregada(e.target.checked)} />} label="Ya se entregó" />
          <TextField label="Observación (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
          {pagada && (
            <Button variant="outlined" component="label" startIcon={<CameraAltIcon />}>{archivo ? `📎 ${archivo.name.slice(0, 25)}` : 'Comprobante de pago (opcional)'}
              <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
            </Button>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)} disabled={g}>Cancelar</Button>
        <Button variant="contained" size="large" onClick={guardar} disabled={g || !sel.length}>{g ? 'Guardando…' : `Registrar ${clp(total)}`}</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
function StockPrecios({ r, puede, onCambio }: { r: Resumen; puede: boolean; onCambio: () => void }) {
  const avisar = useAviso();
  const [compra, setCompra] = useState(false);
  const [tallas, setTallas] = useState(false);
  const [editar, setEditar] = useState<Stock | null>(null);
  return (
    <>
      {puede && (
        <Stack direction="row" gap={1} sx={{ mb: 2 }} flexWrap="wrap">
          <Button variant="contained" onClick={() => setCompra(true)} disabled={!r.stock.length}>Llegaron poleras (compra)</Button>
          <Button variant="outlined" onClick={() => setTallas(true)}>Agregar modelo o tallas</Button>
        </Stack>
      )}
      {r.stock.length === 0 && <Alert severity="info">Aún no hay tallas. Use <b>Agregar modelo o tallas</b> para crear las tallas 4 a XXL con su precio.</Alert>}
      {r.productos.map((p) => {
        const vars = r.stock.filter((s) => s.producto_id === p.id);
        if (!vars.length) return null;
        return (
          <Box key={p.id} sx={{ mb: 2 }}>
            <Typography variant="h3" gutterBottom>{p.nombre} · {vars.reduce((a, s) => a + s.stock, 0)} en stock</Typography>
            <Card sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead><TableRow><TableCell>Talla</TableCell><TableCell align="right">Precio</TableCell><TableCell align="right">Stock</TableCell><TableCell align="right">Vendidas</TableCell><TableCell /></TableRow></TableHead>
                <TableBody>
                  {vars.map((s) => (
                    <TableRow key={s.variante_id} sx={{ opacity: s.activo ? 1 : 0.5 }}>
                      <TableCell><b>{s.talla}</b>{s.color ? ` ${s.color}` : ''}</TableCell>
                      <TableCell align="right">{clp(s.precio)}</TableCell>
                      <TableCell align="right" sx={{ color: s.stock === 0 ? 'error.main' : s.stock <= 2 ? 'warning.main' : undefined, fontWeight: 700 }}>{s.stock}</TableCell>
                      <TableCell align="right">{s.vendidas}</TableCell>
                      <TableCell>{puede && <Button size="small" onClick={() => setEditar(s)}>Editar</Button>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </Box>
        );
      })}
      {compra && <DialogoCompra r={r} onCerrar={(ok) => { setCompra(false); if (ok) { avisar('Stock actualizado'); onCambio(); } }} />}
      {tallas && <DialogoTallas onCerrar={(ok) => { setTallas(false); if (ok) onCambio(); }} />}
      {editar && <DialogoVariante s={editar} onCerrar={(ok) => { setEditar(null); if (ok) onCambio(); }} />}
    </>
  );
}

const TALLAS_STD = '4, 6, 8, 10, 12, 14, 16, S, M, L, XL, XXL';
function DialogoTallas({ onCerrar }: { onCerrar: (ok: boolean) => void }) {
  const [modelo, setModelo] = useState('Polera piqué');
  const [lista, setLista] = useState(TALLAS_STD);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [color, setColor] = useState('');
  const [error, setError] = useState<string | null>(null);
  const tallas = lista.split(/[,;\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
  const [todas, setTodas] = useState('');
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="sm">
      <DialogTitle>Agregar modelo o tallas</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <TextField label="Modelo" value={modelo} onChange={(e) => setModelo(e.target.value)} helperText="Ej: Polera piqué, Polera polo, Polerón" />
          <TextField label="Tallas (separadas por coma)" value={lista} onChange={(e) => setLista(e.target.value)} />
          <TextField label="Color (opcional)" value={color} onChange={(e) => setColor(e.target.value)} />
          <Stack direction="row" gap={1} alignItems="center">
            <TextField size="small" label="Mismo precio para todas" value={todas} onChange={(e) => setTodas(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }} />
            <Button size="small" onClick={() => setPrecios(Object.fromEntries(tallas.map((t) => [t, todas])))} disabled={!todas}>Aplicar</Button>
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 1 }}>
            {tallas.map((t) => (
              <TextField key={t} size="small" label={`Talla ${t}`} value={precios[t] ?? ''} onChange={(e) => setPrecios({ ...precios, [t]: e.target.value.replace(/\D/g, '') })}
                inputProps={{ inputMode: 'numeric' }} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} />
            ))}
          </Box>
          <Typography variant="caption" color="text.secondary">Las tallas que ya existen no se duplican. El stock se suma después con "Llegaron poleras".</Typography>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" disabled={!modelo.trim() || tallas.some((t) => !Number(precios[t]))} onClick={async () => {
          try { await rpc('crear_tallas', { p_producto: modelo, p_tallas: tallas.map((t) => ({ talla: t, precio: Number(precios[t]) })), p_color: color }); onCerrar(true); }
          catch (e) { setError(mensajeError(e)); }
        }}>Crear</Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoCompra({ r, onCerrar }: { r: Resumen; onCerrar: (ok: boolean) => void }) {
  const tema = useTheme();
  const movil = useMediaQuery(tema.breakpoints.down('sm'));
  const [cant, setCant] = useState<Record<string, string>>({});
  const [costo, setCosto] = useState('');
  const [prov, setProv] = useState('');
  const [fechaC, setFechaC] = useState(hoyChile());
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  const unidades = Object.values(cant).reduce((a, x) => a + (Number(x) || 0), 0);
  return (
    <Dialog open onClose={() => !g && onCerrar(false)} fullScreen={movil} fullWidth maxWidth="sm">
      <DialogTitle>Llegaron poleras</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          {r.productos.map((p) => {
            const vars = r.stock.filter((s) => s.producto_id === p.id && s.activo);
            if (!vars.length) return null;
            return (
              <Box key={p.id}>
                <Typography fontWeight={800} gutterBottom>{p.nombre}</Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: 1 }}>
                  {vars.map((s) => <TextField key={s.variante_id} size="small" label={`${s.talla}${s.color ? ` ${s.color}` : ''}`} value={cant[s.variante_id] ?? ''}
                    onChange={(e) => setCant({ ...cant, [s.variante_id]: e.target.value.replace(/\D/g, '') })} inputProps={{ inputMode: 'numeric' }} />)}
                </Box>
              </Box>
            );
          })}
          <Typography fontWeight={700}>{unidades} unidades</Typography>
          <Stack direction="row" gap={1}>
            <TextField label="Costo total (egreso)" value={costo} onChange={(e) => setCosto(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} helperText="Vacío si ya lo registró" sx={{ flex: 1 }} />
            <TextField type="date" label="Fecha" value={fechaC} onChange={(e) => setFechaC(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ flex: 1 }} />
          </Stack>
          <TextField label="Proveedor" value={prov} onChange={(e) => setProv(e.target.value)} />
          <Button variant="outlined" component="label" startIcon={<CameraAltIcon />}>{archivo ? `📎 ${archivo.name.slice(0, 25)}` : 'Foto de la factura (opcional)'}
            <input hidden type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Button>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={() => onCerrar(false)} disabled={g}>Cancelar</Button>
        <Button variant="contained" disabled={g || !unidades} onClick={async () => {
          setG(true);
          try {
            const path = archivo && Number(costo) ? await subirRespaldo('caja', archivo) : null;
            await rpc('registrar_compra_poleras', { p: { items: Object.entries(cant).filter(([, x]) => Number(x) > 0).map(([variante_id, x]) => ({ variante_id, cantidad: Number(x) })),
              costo: Number(costo) || 0, proveedor: prov, fecha: fechaC, comprobante_path: path } });
            onCerrar(true);
          } catch (e) { setError(mensajeError(e)); } finally { setG(false); }
        }}>Sumar al stock</Button>
      </DialogActions>
    </Dialog>
  );
}

function DialogoVariante({ s, onCerrar }: { s: Stock; onCerrar: (ok: boolean) => void }) {
  const [precio, setPrecio] = useState(String(s.precio));
  const [stock, setStock] = useState(String(s.stock));
  const [motivo, setMotivo] = useState('');
  const [activo, setActivo] = useState(s.activo);
  const [error, setError] = useState<string | null>(null);
  const cambiaStock = Number(stock) !== s.stock;
  return (
    <Dialog open onClose={() => onCerrar(false)} fullWidth maxWidth="xs">
      <DialogTitle>{etiquetaVar(s)}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <TextField label="Precio" value={precio} onChange={(e) => setPrecio(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }} />
          <TextField label="Stock real (conteo)" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} inputProps={{ inputMode: 'numeric' }}
            helperText="Sólo para corregir después de contar. Las ventas y compras ya lo actualizan solas." />
          {cambiaStock && <TextField label="Motivo del ajuste" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: conteo de inventario, polera dañada" />}
          <FormControlLabel control={<Checkbox checked={activo} onChange={(e) => setActivo(e.target.checked)} />} label="Disponible para la venta" />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(false)}>Cancelar</Button>
        <Button variant="contained" disabled={cambiaStock && motivo.trim().length < 5} onClick={async () => {
          try {
            await rpc('guardar_variante', { p: { id: s.variante_id, producto_id: s.producto_id, talla: s.talla, color: s.color, precio: Number(precio), activo } });
            if (cambiaStock) await rpc('ajustar_stock', { p_variante_id: s.variante_id, p_stock_real: Number(stock), p_motivo: motivo });
            onCerrar(true);
          } catch (e) { setError(mensajeError(e)); }
        }}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}
