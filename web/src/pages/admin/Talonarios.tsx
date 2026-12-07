import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PrintIcon from '@mui/icons-material/Print';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton, LinearProgress,
  MenuItem, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../components/comunes';
import { useAuth } from '../../lib/auth';
import { mensajeError } from '../../lib/errores';
import { ESTADO_TALONARIO } from '../../lib/estados';
import { enlaceWhatsAppTexto, mensajeFamilia, urlCompraFolio, urlFamiliaFolio } from '../../lib/folios';
import { clp, fechaHora, numeroCL } from '../../lib/formato';
import { leerArchivoVendedores, type FilaVendedor } from '../../lib/importarVendedores';
import { descargar, exportarExcel, exportarPdf } from '../../lib/reportes';
import { rpc, supabase } from '../../lib/supabase';
import { generarListasPdf, generarTalonariosPdf } from '../../lib/talonariosPdf';
import type { FilaTalonario, Premio, ReporteTalonarios, Rifa, Vendedor } from '../../lib/tipos';

export default function Talonarios() {
  const auth = useAuth();
  const [rifas, setRifas] = useState<Rifa[] | null>(null);
  const [rifaId, setRifaId] = useState('');
  const [tab, setTab] = useState(0);
  const [rep, setRep] = useState<ReporteTalonarios | null>(null);
  const [enlaces, setEnlaces] = useState<Enlaces>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('rifas').select('*').eq('modalidad', 'talonarios').order('created_at', { ascending: false }).then(({ data }) => {
      const l = (data ?? []) as Rifa[];
      setRifas(l);
      if (l[0]) setRifaId((v) => v || l[0].id);
    });
  }, []);

  const cargar = useCallback(async () => {
    if (!rifaId) return;
    setError(null);
    try {
      const [r, { data: tk }] = await Promise.all([
        rpc<ReporteTalonarios>('reporte_talonarios', { p_rifa_id: rifaId }),
        supabase.from('talonarios').select('id, token_compra, token_familia').eq('rifa_id', rifaId),
      ]);
      setRep(r);
      setEnlaces(new Map((tk ?? []).map((x) => [x.id as string, { compra: x.token_compra as string, familia: x.token_familia as string }])));
    } catch (e) { setError(mensajeError(e)); }
  }, [rifaId]);
  useEffect(() => { setRep(null); void cargar(); }, [cargar]);

  const rifa = rifas?.find((r) => r.id === rifaId) ?? null;
  if (!rifas) return <Cargando />;

  return (
    <>
      <Typography variant="h1" gutterBottom>Listas por vendedor</Typography>
      {rifas.length === 0 ? (
        <Alert severity="info">
          No hay rifas en modalidad de listas por vendedor. Cree una en <Link to="/admin/rifas/nueva">Rifas → Nueva rifa</Link> eligiendo
          la modalidad <b>"Listas por vendedor"</b>. Mientras tanto, puede cargar la lista de vendedores en la pestaña Vendedores.
        </Alert>
      ) : (
        <TextField select size="small" label="Rifa" value={rifaId} onChange={(e) => setRifaId(e.target.value)} sx={{ minWidth: 280, mb: 2 }}>
          {rifas.map((r) => <MenuItem key={r.id} value={r.id}>{r.codigo} — {r.nombre}</MenuItem>)}
        </TextField>
      )}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable">
        <Tab label="Por curso" />
        <Tab label="Resumen por curso" disabled={!rifa} />
        <Tab label="Listas y rendición" disabled={!rifa} />
        <Tab label="Vendedores" />
      </Tabs>
      <ErrorCaja error={error} onReintentar={cargar} />
      {tab === 0 && <PorCurso rifa={rifa} rep={rep} enlaces={enlaces} onCambio={cargar} />}
      {tab === 1 && rifa && (rep ? <Resumen rifa={rifa} rep={rep} /> : <Cargando />)}
      {tab === 2 && rifa && (rep ? <ListaTalonarios rifa={rifa} rep={rep} enlaces={enlaces} onCambio={cargar} /> : <Cargando />)}
      {tab === 3 && auth.tiene('rifas.gestionar') && <Vendedores rifa={rifa} onCambio={cargar} />}
      {tab === 3 && !auth.tiene('rifas.gestionar') && <Alert severity="info">Sólo quien gestiona rifas puede administrar vendedores.</Alert>}
    </>
  );
}

// ---------------------------------------------------------------------------
type Enlaces = Map<string, { compra: string; familia: string }>;
const urlsCompra = (e: Enlaces) => new Map([...e].map(([id, v]) => [id, urlCompraFolio(v.compra)]));

/** Botones para enviar a la familia su enlace personal. */
function EnviarFamilia({ rifa, t, enlaces }: { rifa: Rifa; t: FilaTalonario; enlaces: Enlaces }) {
  const avisar = useAviso();
  const e = enlaces.get(t.talonario_id);
  if (!e) return null;
  const texto = mensajeFamilia({ vendedor: t.nombre, correlativo: t.correlativo, rifa: rifa.nombre, desde: t.desde, hasta: t.hasta, token: e.familia });
  return (
    <Stack direction="row">
      <Tooltip title="Enviar enlace a la familia por WhatsApp"><IconButton size="small" color="success" href={enlaceWhatsAppTexto(texto)} target="_blank" rel="noopener"><WhatsAppIcon fontSize="small" /></IconButton></Tooltip>
      <Tooltip title="Copiar mensaje con el enlace"><IconButton size="small" onClick={() => { void navigator.clipboard?.writeText(texto); avisar('Mensaje copiado'); }}><ContentCopyIcon fontSize="small" /></IconButton></Tooltip>
    </Stack>
  );
}

function AvisosFolio({ t }: { t: FilaTalonario }) {
  return (
    <>
      {!!t.anotados_familia && <Chip size="small" color="warning" variant="outlined" sx={{ ml: 0.5 }} label={`${t.anotados_familia} anotados`} />}
      {!!t.vendidos_qr && <Chip size="small" color="success" variant="outlined" sx={{ ml: 0.5 }} label={`${t.vendidos_qr} por QR`} />}
      {!!t.en_proceso && <Chip size="small" color="info" variant="outlined" sx={{ ml: 0.5 }} label={`${t.en_proceso} pagando`} />}
    </>
  );
}

// ---------------------------------------------------------------------------
/** Vista por curso: nómina del curso con folio y números de cada persona. */
function PorCurso({ rifa, rep, enlaces, onCambio }: { rifa: Rifa | null; rep: ReporteTalonarios | null; enlaces: Enlaces; onCambio: () => void }) {
  const auth = useAuth();
  const avisar = useAviso();
  const gestiona = auth.tiene('rifas.gestionar');
  const [vendedores, setVendedores] = useState<Vendedor[] | null>(null);
  const [curso, setCurso] = useState('');
  const [nuevoCurso, setNuevoCurso] = useState('');
  const [pegado, setPegado] = useState('');
  const [tipo, setTipo] = useState('estudiante');
  const [rendir, setRendir] = useState<FilaTalonario | null>(null);
  const [asignar, setAsignar] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);

  const cargar = useCallback(async () => {
    const todos: Vendedor[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data } = await supabase.from('vendedores').select('*').eq('activo', true).order('nombre').range(desde, desde + 999);
      todos.push(...((data ?? []) as Vendedor[]));
      if (!data || data.length < 1000) break;
    }
    setVendedores(todos);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const cursos = useMemo(() => [...new Set((vendedores ?? []).map((v) => v.curso))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })), [vendedores]);
  const porVendedor = useMemo(() => new Map((rep?.por_vendedor ?? []).map((t) => [t.vendedor_id, t])), [rep]);
  const nomina = (vendedores ?? []).filter((v) => v.curso === curso);
  const sinLista = nomina.filter((v) => !porVendedor.has(v.id)).length;
  const listasCurso = nomina.map((v) => porVendedor.get(v.id)).filter((t): t is FilaTalonario => !!t);
  const totalCurso = listasCurso.reduce((a, t) => ({ v: a.v + t.vendidos, m: a.m + t.monto_rendido, p: a.p + t.pendientes }), { v: 0, m: 0, p: 0 });

  const agregarNombres = async () => {
    const c = (nuevoCurso || curso).trim();
    const filas = pegado.split(/\r?\n/).map((l) => l.replace(/^\s*\d+[.)-]?\s+/, '').trim()).filter((l) => l.length >= 3).map((nombre) => ({ nombre, curso: c, tipo }));
    if (!filas.length) return;
    const r = await rpc<{ nuevos: number; existentes: number; errores: unknown[] }>('importar_vendedores', { p_filas: filas });
    avisar(`${r.nuevos} agregados${r.existentes ? `, ${r.existentes} ya estaban` : ''}${r.errores.length ? `, ${r.errores.length} con error` : ''}`);
    setPegado(''); setNuevoCurso(''); await cargar(); setCurso(c || 'Profesores'); onCambio();
  };

  const imprimir = async () => {
    if (!rifa) return;
    setImprimiendo(true);
    try {
      const { data: cfg } = await supabase.from('configuraciones').select('valor').eq('clave', 'institucion.centro_padres').maybeSingle();
      descargar(await generarListasPdf(rifa, listasCurso, String(cfg?.valor ?? rifa.centro_padres), urlsCompra(enlaces)), `LISTAS_${rifa.codigo}_${curso.replace(/[^\w]+/g, '_')}.pdf`);
    } catch (e) { avisar(mensajeError(e), 'error'); } finally { setImprimiendo(false); }
  };

  if (!vendedores) return <Cargando />;
  return (
    <>
      <Stack direction={{ xs: 'column', md: 'row' }} gap={1.5} sx={{ mb: 2 }} alignItems={{ md: 'center' }}>
        <TextField select size="small" label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} sx={{ minWidth: 220 }}>
          {cursos.length === 0 && <MenuItem value="" disabled>Aún no hay cursos</MenuItem>}
          {cursos.map((c) => <MenuItem key={c} value={c}>{c} ({vendedores.filter((v) => v.curso === c).length})</MenuItem>)}
        </TextField>
        {curso && rifa && listasCurso.length > 0 && (
          <Typography variant="body2"><b>{totalCurso.v}</b> números vendidos · <b>{clp(totalCurso.m)}</b> rendido · {totalCurso.p} sin rendir</Typography>
        )}
      </Stack>

      {curso && (
        <>
          {rifa && gestiona && sinLista > 0 && (
            <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => setAsignar(true)}>Asignar números</Button>}>
              {sinLista} {sinLista === 1 ? 'persona' : 'personas'} de {curso} aún no tienen números asignados.
            </Alert>
          )}
          {rifa && listasCurso.length > 0 && (
            <Stack direction="row" gap={1} sx={{ mb: 1 }} flexWrap="wrap">
              <Button startIcon={<PrintIcon />} variant="outlined" disabled={imprimiendo} onClick={imprimir}>
                {imprimiendo ? 'Generando…' : `Imprimir listas de ${curso} (con QR)`}
              </Button>
              <Button variant="outlined" onClick={() => exportarExcel(`ENLACES_${rifa.codigo}_${curso.replace(/[^\w]+/g, '_')}`, `Enlaces de familias — ${curso}`,
                'Cada enlace es personal: enviar por mensaje privado a cada familia, no al grupo del curso.', [{
                  titulo: 'Enlaces',
                  filas: listasCurso.map((t) => ({ folio: t.correlativo, nombre: t.nombre, numeros: `${t.desde}-${t.hasta}`,
                    enlace_familia: enlaces.get(t.talonario_id) ? urlFamiliaFolio(enlaces.get(t.talonario_id)!.familia) : '',
                    enlace_compra: enlaces.get(t.talonario_id) ? urlCompraFolio(enlaces.get(t.talonario_id)!.compra) : '' })),
                }])}>
                Enlaces del curso (Excel)
              </Button>
            </Stack>
          )}
          <TableContainer component={Card} sx={{ mb: 3 }}>
            <Table size="small">
              <TableHead><TableRow>
                <TableCell>#</TableCell><TableCell>Nombre</TableCell><TableCell>Folio</TableCell><TableCell>Números</TableCell>
                <TableCell>Estado</TableCell><TableCell align="right">Vendidos</TableCell><TableCell align="right">Recaudado</TableCell><TableCell>Familia</TableCell><TableCell />
              </TableRow></TableHead>
              <TableBody>
                {nomina.map((v, i) => {
                  const t = porVendedor.get(v.id);
                  return (
                    <TableRow key={v.id} hover>
                      <TableCell>{i + 1}</TableCell>
                      <TableCell>{v.nombre}</TableCell>
                      <TableCell>{t ? <b>N° {t.correlativo}</b> : '—'}</TableCell>
                      <TableCell>{t ? `${t.desde} al ${t.hasta}` : <Typography variant="caption" color="text.secondary">Sin asignar</Typography>}</TableCell>
                      <TableCell>{t && <><Chip size="small" label={ESTADO_TALONARIO[t.estado].etiqueta} color={ESTADO_TALONARIO[t.estado].color} /><AvisosFolio t={t} /></>}</TableCell>
                      <TableCell align="right">{t ? `${t.vendidos}/${t.hasta - t.desde + 1}` : ''}</TableCell>
                      <TableCell align="right">{t ? clp(t.monto_rendido) : ''}</TableCell>
                      <TableCell>{t && rifa && <EnviarFamilia rifa={rifa} t={t} enlaces={enlaces} />}</TableCell>
                      <TableCell>{t && <Button size="small" variant={t.pendientes > 0 ? 'contained' : 'text'} onClick={() => setRendir(t)}>{t.pendientes > 0 ? 'Rendir' : 'Ver'}</Button>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
      {!rifa && <Alert severity="info" sx={{ mb: 2 }}>Puede ir ingresando las nóminas por curso. Para asignar números, primero cree una rifa con modalidad "Listas por vendedor".</Alert>}

      {gestiona && (
        <Card><CardContent>
          <Typography variant="h3" gutterBottom>Ingresar nómina de un curso</Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            Pegue los nombres, uno por línea (sirve copiar la columna desde Excel o el libro de clases). Si vienen con número de lista adelante, se quita solo.
          </Typography>
          <Stack direction={{ xs: 'column', md: 'row' }} gap={1} sx={{ mb: 1 }}>
            <TextField select size="small" label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} sx={{ minWidth: 150 }}>
              <MenuItem value="estudiante">Estudiantes</MenuItem><MenuItem value="profesor">Profesores</MenuItem><MenuItem value="funcionario">Funcionarios</MenuItem>
            </TextField>
            {tipo === 'estudiante' && (
              <TextField size="small" label="Curso" value={nuevoCurso || curso} onChange={(e) => setNuevoCurso(e.target.value)} placeholder="Ej: 4°B" helperText="Escriba siempre igual: 1°A, 2°B, Kínder A…" />
            )}
          </Stack>
          <TextField multiline minRows={6} fullWidth value={pegado} onChange={(e) => setPegado(e.target.value)} placeholder={'Nombre Apellido\nNombre Apellido\n…'} />
          <Button variant="contained" sx={{ mt: 1 }} onClick={agregarNombres}
            disabled={!pegado.trim() || (tipo === 'estudiante' && !(nuevoCurso || curso).trim())}>
            Agregar {pegado.split('\n').filter((l) => l.trim().length >= 3).length || ''} nombres
          </Button>
        </CardContent></Card>
      )}

      {rendir && rifa && <DialogoRendicion rifa={rifa} talonario={rendir} enlaces={enlaces} onCerrar={(c) => { setRendir(null); if (c) onCambio(); }} />}
      <Confirmar abierto={asignar} titulo={`Asignar números a ${curso}`} textoConfirmar="Asignar"
        mensaje={<>Se asignarán {rifa?.numeros_por_talonario} números correlativos a cada una de las {sinLista} personas sin lista de {curso}, en orden alfabético, con su folio.</>}
        onCancelar={() => setAsignar(false)}
        onConfirmar={async () => {
          const ids = nomina.filter((v) => !porVendedor.has(v.id)).map((v) => v.id);
          const r = await rpc<{ asignados: number; desde?: number; hasta?: number }>('asignar_talonarios', { p_rifa_id: rifa!.id, p_vendedor_ids: ids });
          setAsignar(false); avisar(`${r.asignados} asignados${r.desde ? ` (números ${r.desde} al ${r.hasta})` : ''}`); onCambio();
        }} />
    </>
  );
}

// ---------------------------------------------------------------------------
function Resumen({ rifa, rep }: { rifa: Rifa; rep: ReporteTalonarios }) {
  const t = rep.totales;
  const avance = t.entregados ? (100 * t.vendidos) / t.entregados : 0;
  const filas = rep.por_curso.map((c) => ({
    curso: c.curso, talonarios: c.talonarios, entregados: c.entregados, vendidos: c.vendidos, devueltos: c.devueltos,
    pendientes: c.pendientes, monto: c.monto_rendido, monto_pendiente: c.monto_pendiente, cerrados: c.talonarios_cerrados, avance_pct: c.avance_pct ?? 0,
  }));
  const exportar = (pdf: boolean) => {
    const hojas = [{ titulo: 'Por curso', filas }];
    const titulo = `Venta por curso — ${rifa.nombre}`;
    const filtro = `Valor número ${clp(rep.precio)} · ${t.talonarios} vendedores`;
    return pdf ? exportarPdf(`TALONARIOS_CURSOS_${rifa.codigo}`, titulo, filtro, hojas) : exportarExcel(`TALONARIOS_CURSOS_${rifa.codigo}`, titulo, filtro, hojas);
  };
  return (
    <>
      <Grid container spacing={2}>
        {[
          ['Recaudado (rendido)', clp(t.monto_rendido)],
          ['Por rendir', clp(t.monto_pendiente)],
          ['Números vendidos', `${numeroCL(t.vendidos)} de ${numeroCL(t.entregados)}`],
          ['Listas cerradas', `${t.talonarios_cerrados} de ${t.talonarios}`],
        ].map(([a, b]) => (
          <Grid item xs={6} md={3} key={a}><Card sx={{ height: '100%' }}><CardContent><Typography variant="body2" color="text.secondary">{a}</Typography><Typography variant="h2">{b}</Typography></CardContent></Card></Grid>
        ))}
      </Grid>
      <Card sx={{ my: 2 }}><CardContent>
        <Typography fontWeight={800}>Avance general: {avance.toFixed(1)}% vendido ({numeroCL(t.vendidos_qr ?? 0)} pagados por QR) · {numeroCL(t.anotados_familia ?? 0)} anotados por familias, por confirmar · {numeroCL(t.devueltos)} devueltos · {numeroCL(t.pendientes)} sin rendir</Typography>
        <LinearProgress variant="determinate" value={avance} color="secondary" sx={{ height: 12, borderRadius: 6, mt: 1 }} />
      </CardContent></Card>
      <Stack direction="row" gap={1} sx={{ mb: 1 }}>
        <Button variant="outlined" onClick={() => exportar(false)}>Descargar Excel</Button>
        <Button variant="outlined" onClick={() => exportar(true)}>Descargar PDF</Button>
      </Stack>
      <TableContainer component={Card}>
        <Table size="small">
          <TableHead><TableRow>
            <TableCell>Curso</TableCell><TableCell align="right">Listas cerradas</TableCell><TableCell align="right">Vendidos</TableCell>
            <TableCell align="right">Devueltos</TableCell><TableCell align="right">Sin rendir</TableCell><TableCell align="right">Rendido</TableCell>
            <TableCell align="right">Por rendir</TableCell><TableCell sx={{ minWidth: 140 }}>Avance</TableCell>
          </TableRow></TableHead>
          <TableBody>
            {rep.por_curso.map((c) => (
              <TableRow key={c.curso}>
                <TableCell><b>{c.curso}</b></TableCell>
                <TableCell align="right">{c.talonarios_cerrados}/{c.talonarios}</TableCell>
                <TableCell align="right">{c.vendidos}</TableCell><TableCell align="right">{c.devueltos}</TableCell>
                <TableCell align="right">{c.pendientes}</TableCell>
                <TableCell align="right">{clp(c.monto_rendido)}</TableCell><TableCell align="right">{clp(c.monto_pendiente)}</TableCell>
                <TableCell><Stack direction="row" alignItems="center" gap={1}>
                  <LinearProgress variant="determinate" value={c.avance_pct ?? 0} sx={{ flex: 1, height: 8, borderRadius: 4 }} color="secondary" />
                  <Typography variant="caption">{(c.avance_pct ?? 0).toFixed(0)}%</Typography>
                </Stack></TableCell>
              </TableRow>
            ))}
            {rep.por_curso.length === 0 && <TableRow><TableCell colSpan={8}>Aún no hay listas asignadas.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}

// ---------------------------------------------------------------------------
function ListaTalonarios({ rifa, rep, enlaces, onCambio }: { rifa: Rifa; rep: ReporteTalonarios; enlaces: Enlaces; onCambio: () => void }) {
  const auth = useAuth();
  const avisar = useAviso();
  const [q, setQ] = useState('');
  const [curso, setCurso] = useState('');
  const [estado, setEstado] = useState('');
  const [rendir, setRendir] = useState<FilaTalonario | null>(null);
  const [asignar, setAsignar] = useState(false);
  const [sinTalonario, setSinTalonario] = useState<number | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [formato, setFormato] = useState<'lista' | 'boletos'>('lista');
  const lista = rep.por_vendedor;

  useEffect(() => {
    (async () => {
      const { count } = await supabase.from('vendedores').select('id', { count: 'exact', head: true }).eq('activo', true);
      setSinTalonario(Math.max(0, (count ?? 0) - rep.totales.talonarios));
    })();
  }, [rep.totales.talonarios]);

  const cursos = useMemo(() => [...new Set((lista ?? []).map((t) => t.curso))], [lista]);
  const filtrados = useMemo(() => (lista ?? []).filter((t) =>
    (!curso || t.curso === curso) && (!estado || t.estado === estado) &&
    (!q.trim() || t.nombre.toLowerCase().includes(q.trim().toLowerCase()) || String(t.correlativo) === q.trim()
      || (Number(q) >= t.desde && Number(q) <= t.hasta))), [lista, curso, estado, q]);

  if (!lista) return <Alert severity="info">Su rol puede ver el resumen por curso, pero no el detalle por vendedor (datos personales).</Alert>;

  const imprimir = async (items: FilaTalonario[], nombre: string) => {
    setImprimiendo(true);
    try {
      const [{ data: premios }, { data: cfg }] = await Promise.all([
        supabase.from('premios').select('*').eq('rifa_id', rifa.id).order('posicion'),
        supabase.from('configuraciones').select('valor').eq('clave', 'institucion.centro_padres').maybeSingle(),
      ]);
      const centro = String(cfg?.valor ?? rifa.centro_padres);
      const blob = formato === 'lista'
        ? await generarListasPdf(rifa, items, centro, urlsCompra(enlaces))
        : await generarTalonariosPdf(rifa, (premios ?? []) as Premio[], items, centro);
      descargar(blob, `${formato === 'lista' ? 'LISTAS' : 'BOLETOS'}_${rifa.codigo}_${nombre}.pdf`);
    } catch (e) { avisar(mensajeError(e), 'error'); } finally { setImprimiendo(false); }
  };

  const exportarVendedores = () => exportarExcel(`TALONARIOS_VENDEDORES_${rifa.codigo}`, `Venta por vendedor — ${rifa.nombre}`, curso ? `Curso ${curso}` : 'Todos los cursos', [{
    titulo: 'Vendedores',
    filas: filtrados.map((t) => ({ lista: t.correlativo, nombre: t.nombre, curso: t.curso, numeros: `${t.desde}-${t.hasta}`, estado: ESTADO_TALONARIO[t.estado].etiqueta, vendidos: t.vendidos, devueltos: t.devueltos, pendientes: t.pendientes, monto: t.monto_rendido, fecha: t.ultima_rendicion })),
  }]);

  return (
    <>
      {auth.tiene('rifas.gestionar') && sinTalonario !== null && sinTalonario > 0 && (
        <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => setAsignar(true)}>Asignar</Button>}>
          Hay {sinTalonario} vendedores activos sin lista de números en esta rifa.
        </Alert>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} gap={1.5} sx={{ mb: 2 }} flexWrap="wrap">
        <TextField size="small" label="Buscar nombre, N° de lista o número" value={q} onChange={(e) => setQ(e.target.value)} sx={{ minWidth: 260 }} />
        <TextField select size="small" label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todos</MenuItem>{cursos.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todos</MenuItem>{Object.entries(ESTADO_TALONARIO).map(([k, v]) => <MenuItem key={k} value={k}>{v.etiqueta}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Formato de impresión" value={formato} onChange={(e) => setFormato(e.target.value as 'lista' | 'boletos')} sx={{ minWidth: 200 }}>
          <MenuItem value="lista">Hoja con lista de números</MenuItem><MenuItem value="boletos">Boletos recortables</MenuItem>
        </TextField>
        <Button startIcon={<PrintIcon />} variant="outlined" disabled={imprimiendo || filtrados.length === 0}
          onClick={() => imprimir(filtrados, curso ? curso.replace(/[^\w]+/g, '_') : 'TODOS')}>
          {imprimiendo ? 'Generando PDF…' : `Imprimir ${filtrados.length}`}
        </Button>
        <Button variant="outlined" onClick={exportarVendedores} disabled={filtrados.length === 0}>Excel</Button>
      </Stack>
      <TableContainer component={Card}>
        <Table size="small">
          <TableHead><TableRow>
            <TableCell>Lista</TableCell><TableCell>Vendedor</TableCell><TableCell>Curso</TableCell><TableCell>Números</TableCell>
            <TableCell>Estado</TableCell><TableCell align="right">Vendidos</TableCell><TableCell align="right">Sin rendir</TableCell>
            <TableCell align="right">Rendido</TableCell><TableCell />
          </TableRow></TableHead>
          <TableBody>
            {filtrados.slice(0, 500).map((t) => (
              <TableRow key={t.talonario_id} hover>
                <TableCell>{t.correlativo}</TableCell><TableCell>{t.nombre}</TableCell><TableCell>{t.curso}</TableCell>
                <TableCell>{t.desde}–{t.hasta}</TableCell>
                <TableCell><Chip size="small" label={ESTADO_TALONARIO[t.estado].etiqueta} color={ESTADO_TALONARIO[t.estado].color} /><AvisosFolio t={t} /></TableCell>
                <TableCell align="right">{t.vendidos}</TableCell><TableCell align="right">{t.pendientes}</TableCell>
                <TableCell align="right">{clp(t.monto_rendido)}</TableCell>
                <TableCell><Stack direction="row" alignItems="center"><EnviarFamilia rifa={rifa} t={t} enlaces={enlaces} /><Button size="small" variant={t.pendientes > 0 ? 'contained' : 'text'} onClick={() => setRendir(t)}>{t.pendientes > 0 ? 'Rendir' : 'Ver'}</Button></Stack></TableCell>
              </TableRow>
            ))}
            {filtrados.length === 0 && <TableRow><TableCell colSpan={9}>No hay listas con esos filtros.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>
      {filtrados.length > 500 && <Typography variant="body2" sx={{ mt: 1 }}>Mostrando 500 de {filtrados.length}. Use los filtros para acotar.</Typography>}

      {rendir && <DialogoRendicion rifa={rifa} talonario={rendir} enlaces={enlaces} onCerrar={(cambio) => { setRendir(null); if (cambio) onCambio(); }} />}
      <Confirmar abierto={asignar} titulo="Asignar listas de números" textoConfirmar="Asignar"
        mensaje={<>Se asignarán <b>{rifa.numeros_por_talonario} números correlativos</b> a cada uno de los {sinTalonario} vendedores activos sin lista, ordenados por curso. Si faltan números, el rango de la rifa se amplía automáticamente.</>}
        onCancelar={() => setAsignar(false)}
        onConfirmar={async () => {
          const r = await rpc<{ asignados: number; desde?: number; hasta?: number }>('asignar_talonarios', { p_rifa_id: rifa.id });
          setAsignar(false); avisar(`${r.asignados} listas asignadas${r.desde ? ` (números ${r.desde} al ${r.hasta})` : ''}`); onCambio();
        }} />
    </>
  );
}

// ---------------------------------------------------------------------------
type Marca = 'pendiente' | 'vendido' | 'devuelto';
interface Rendicion { id: string; numeros_vendidos: number[]; numeros_devueltos: number[]; monto: number; metodo: string | null; referencia: string | null; observacion: string | null; created_at: string; anulada_at: string | null; motivo_anulacion: string | null; usuario: { nombre: string } | null }

function DialogoRendicion({ rifa, talonario, enlaces, onCerrar }: { rifa: Rifa; talonario: FilaTalonario; enlaces: Enlaces; onCerrar: (cambio: boolean) => void }) {
  const auth = useAuth();
  const avisar = useAviso();
  const puede = auth.tiene('pagos.validar');
  const [estados, setEstados] = useState<Map<number, string>>(new Map());
  const [marcas, setMarcas] = useState<Map<number, Marca>>(new Map());
  const [rendiciones, setRendiciones] = useState<Rendicion[]>([]);
  const [metodo, setMetodo] = useState('efectivo');
  const [referencia, setReferencia] = useState('');
  const [observacion, setObservacion] = useState('');
  const [compradores, setCompradores] = useState<Record<number, string>>({});
  const [conCompradores, setConCompradores] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [anular, setAnular] = useState<Rendicion | null>(null);
  const [cambio, setCambio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [familia, setFamilia] = useState<{ numero: number; comprador_nombre: string; comprador_telefono: string | null }[]>([]);
  const [regenerar, setRegenerar] = useState(false);

  const cargar = useCallback(async () => {
    const [n, r, vf] = await Promise.all([
      supabase.from('numeros').select('numero, estado').eq('rifa_id', rifa.id).gte('numero', talonario.desde).lte('numero', talonario.hasta).order('numero'),
      supabase.from('rendiciones').select('*, usuario:usuarios!rendiciones_registrado_por_fkey(nombre)').eq('talonario_id', talonario.talonario_id).order('created_at'),
      supabase.from('ventas_familia').select('numero, comprador_nombre, comprador_telefono').eq('talonario_id', talonario.talonario_id),
    ]);
    const m = new Map<number, string>((n.data ?? []).map((x) => [x.numero, x.estado]));
    const anot = ((vf.data ?? []) as typeof familia).filter((x) => m.get(x.numero) === 'asignado');
    setEstados(m);
    setFamilia(anot);
    // lo anotado por la familia llega marcado como vendido: Tesorería sólo revisa y confirma
    setMarcas(new Map([...m].filter(([, e]) => e === 'asignado')
      .map(([k]) => [k, (anot.some((x) => x.numero === k) ? 'vendido' : 'pendiente') as Marca])));
    setCompradores(Object.fromEntries(anot.map((x) => [x.numero, x.comprador_nombre])));
    setConCompradores(anot.length > 0);
    setRendiciones((r.data ?? []) as unknown as Rendicion[]);
  }, [rifa.id, talonario]);
  useEffect(() => { void cargar(); }, [cargar]);

  const vendidos = [...marcas].filter(([, m]) => m === 'vendido').map(([n]) => n);
  const devueltos = [...marcas].filter(([, m]) => m === 'devuelto').map(([n]) => n);
  const monto = vendidos.length * rifa.precio_numero;
  const ciclo = (n: number) => setMarcas((p) => {
    const x = new Map(p);
    const actual = x.get(n);
    x.set(n, actual === 'pendiente' ? 'vendido' : actual === 'vendido' ? 'devuelto' : 'pendiente');
    return x;
  });
  const todos = (m: Marca, soloPendientes = false) => setMarcas((p) => new Map([...p].map(([k, v]) => [k, soloPendientes && v !== 'pendiente' ? v : m])));

  const guardar = async () => {
    setError(null);
    const comp = Object.fromEntries(vendidos.filter((n) => compradores[n]?.trim()).map((n) => [String(n), { nombre: compradores[n].trim() }]));
    const r = await rpc<{ estado_talonario: string }>('registrar_rendicion', {
      p_talonario_id: talonario.talonario_id, p_vendidos: vendidos, p_devueltos: devueltos, p_monto: monto,
      p_metodo: vendidos.length ? metodo : null, p_referencia: referencia || null, p_observacion: observacion || null, p_compradores: comp,
    });
    setConfirmar(false); setCambio(true);
    avisar(`Rendición registrada: ${vendidos.length} vendidos (${clp(monto)}), ${devueltos.length} devueltos. Lista: ${ESTADO_TALONARIO[r.estado_talonario]?.etiqueta}`);
    setReferencia(''); setObservacion(''); setCompradores({});
    await cargar();
  };

  const color = (n: number) => {
    const e = estados.get(n);
    const m = marcas.get(n);
    if (m === 'vendido') return { bg: '#1b5e3b', fg: '#fff', t: 'Vendido' };
    if (m === 'devuelto') return { bg: '#e4e4e4', fg: '#555', t: 'Devuelto' };
    if (m === 'pendiente') return { bg: '#fff', fg: '#4a2f7a', t: 'Sin marcar' };
    if (e === 'vendido') return { bg: '#cfe3d6', fg: '#1b5e3b', t: 'Vendido ✓' };
    if (e === 'reservado' || e === 'pendiente_pago') return { bg: '#e3f0fb', fg: '#1d4f7a', t: 'Pagando por QR' };
    return { bg: '#f3f3f3', fg: '#888', t: 'Devuelto' };
  };

  return (
    <Dialog open onClose={() => onCerrar(cambio)} fullWidth maxWidth="md" scroll="paper">
      <DialogTitle>Lista N° {talonario.correlativo} — {talonario.nombre} ({talonario.curso})</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          Números {talonario.desde} al {talonario.hasta}. Toque cada número para marcarlo: <b>Sin marcar → Vendido → Devuelto</b>. Los que queden sin marcar siguen pendientes.
        </Typography>
        {familia.length > 0 && marcas.size > 0 && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            La familia anotó <b>{familia.length}</b> {familia.length === 1 ? 'venta' : 'ventas'} ({familia.map((x) => x.numero).join(', ')}): ya vienen marcadas.
            Cuente el dinero (<b>{clp(familia.length * rifa.precio_numero)}</b>) y confirme.
          </Alert>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 1, my: 2 }}>
          {[...estados.keys()].map((n) => {
            const c = color(n);
            const editable = marcas.has(n) && puede;
            return (
              <button key={n} type="button" disabled={!editable} onClick={() => ciclo(n)} aria-label={`Número ${n}: ${c.t}`}
                style={{ minHeight: 56, borderRadius: 10, border: '2px solid #b9a6d9', background: c.bg, color: c.fg, cursor: editable ? 'pointer' : 'default', fontWeight: 800 }}>
                <div style={{ fontSize: 18 }}>{n}</div><div style={{ fontSize: 11, fontWeight: 600 }}>{c.t}</div>
              </button>
            );
          })}
        </Box>
        {puede && marcas.size > 0 && (
          <>
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
              <Button size="small" onClick={() => todos('vendido')}>Todos vendidos</Button>
              <Button size="small" onClick={() => todos('devuelto', true)}>Sin marcar → devueltos</Button>
              <Button size="small" onClick={() => todos('pendiente')}>Limpiar</Button>
            </Stack>
            <Grid container spacing={2}>
              <Grid item xs={12} md={4}><Typography variant="h3">Total: {clp(monto)}</Typography><Typography variant="body2">{vendidos.length} vendidos · {devueltos.length} devueltos</Typography></Grid>
              <Grid item xs={6} md={4}>
                <TextField select size="small" label="Pagó con" value={metodo} onChange={(e) => setMetodo(e.target.value)} disabled={vendidos.length === 0}>
                  <MenuItem value="efectivo">Efectivo</MenuItem><MenuItem value="transferencia">Transferencia</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={6} md={4}><TextField size="small" label="N° recibo / operación (opcional)" value={referencia} onChange={(e) => setReferencia(e.target.value)} /></Grid>
              <Grid item xs={12}><TextField size="small" label="Observación (opcional)" value={observacion} onChange={(e) => setObservacion(e.target.value)} /></Grid>
            </Grid>
            {vendidos.length > 0 && (
              <FormControlLabel sx={{ mt: 1 }} control={<Checkbox checked={conCompradores} onChange={(e) => setConCompradores(e.target.checked)} />}
                label="Anotar el nombre del comprador de cada talón (opcional, útil para entregar premios)" />
            )}
            {conCompradores && (
              <Grid container spacing={1} sx={{ mt: 0 }}>
                {vendidos.map((n) => (
                  <Grid item xs={12} sm={6} key={n}><TextField size="small" label={`Comprador N° ${n}`} value={compradores[n] ?? ''} onChange={(e) => setCompradores({ ...compradores, [n]: e.target.value })} inputProps={{ maxLength: 120 }} /></Grid>
                ))}
              </Grid>
            )}
          </>
        )}
        {marcas.size === 0 && <Alert severity="success" sx={{ mb: 2 }}>Esta lista ya está completamente rendida.</Alert>}
        <ErrorCaja error={error} />

        <Typography variant="h3" sx={{ mt: 3 }}>Rendiciones registradas</Typography>
        {rendiciones.length === 0 && <Typography color="text.secondary">Aún no hay rendiciones.</Typography>}
        {rendiciones.map((r) => (
          <Stack key={r.id} direction="row" alignItems="center" gap={1} sx={{ py: 1, borderBottom: '1px solid #eee', opacity: r.anulada_at ? 0.55 : 1 }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="body2">
                <b>{fechaHora(r.created_at)}</b> · {clp(r.monto)} {r.metodo && `(${r.metodo})`} · {r.usuario?.nombre}
                {r.anulada_at && <Chip size="small" label="Anulada" sx={{ ml: 1 }} />}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Vendidos: {r.numeros_vendidos.join(', ') || '—'} · Devueltos: {r.numeros_devueltos.join(', ') || '—'}
                {r.referencia && ` · Ref: ${r.referencia}`}{r.observacion && ` · ${r.observacion}`}{r.motivo_anulacion && ` · Anulación: ${r.motivo_anulacion}`}
              </Typography>
            </Box>
            {puede && !r.anulada_at && <Button size="small" color="error" onClick={() => setAnular(r)}>Anular</Button>}
          </Stack>
        ))}
      </DialogContent>
      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <EnviarFamilia rifa={rifa} t={talonario} enlaces={enlaces} />
          {auth.tiene('rifas.gestionar') && enlaces.has(talonario.talonario_id) && (
            <Button size="small" color="inherit" onClick={() => setRegenerar(true)}>Cambiar enlaces</Button>
          )}
        </Box>
        <Button onClick={() => onCerrar(cambio)}>Cerrar</Button>
        {puede && marcas.size > 0 && (
          <Button variant="contained" disabled={vendidos.length + devueltos.length === 0} onClick={() => setConfirmar(true)}>
            {familia.length > 0 ? 'Confirmar dinero recibido' : 'Registrar rendición'}
          </Button>
        )}
      </DialogActions>
      <Confirmar abierto={regenerar} titulo="Cambiar enlaces del folio" peligro textoConfirmar="Cambiar"
        mensaje={<>Use esto si el enlace de la familia se compartió por error. Los enlaces y el QR impreso actuales dejarán de funcionar: deberá enviar el nuevo enlace y reimprimir la lista de este folio.</>}
        onCancelar={() => setRegenerar(false)}
        onConfirmar={async () => { await rpc('regenerar_enlaces_folio', { p_talonario_id: talonario.talonario_id }); setRegenerar(false); setCambio(true); avisar('Enlaces cambiados. Cierre y vuelva a abrir para enviar el nuevo.'); }} />

      <Confirmar abierto={confirmar} titulo="Confirmar rendición" textoConfirmar="Registrar"
        mensaje={<>¿Recibió <b>{clp(monto)}</b>{vendidos.length ? ` en ${metodo}` : ''}?<br />Vendidos ({vendidos.length}): <b>{vendidos.join(', ') || '—'}</b><br />Devueltos ({devueltos.length}): {devueltos.join(', ') || '—'}<br />Los vendidos entran al sorteo y quedan registrados a su nombre.</>}
        onCancelar={() => setConfirmar(false)} onConfirmar={guardar} />
      <Confirmar abierto={!!anular} titulo="Anular rendición" peligro minMotivo={10} pedirMotivo="Motivo de la anulación"
        mensaje={<>Los números volverán a la lista del vendedor y el pago de {clp(anular?.monto ?? 0)} quedará revertido (aparece en el reporte de Ajustes).</>}
        onCancelar={() => setAnular(null)}
        onConfirmar={async (m) => { await rpc('anular_rendicion', { p_rendicion_id: anular!.id, p_motivo: m }); setAnular(null); setCambio(true); avisar('Rendición anulada'); await cargar(); }} />
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
function Vendedores({ rifa, onCambio }: { rifa: Rifa | null; onCambio: () => void }) {
  const avisar = useAviso();
  const [lista, setLista] = useState<Vendedor[] | null>(null);
  const [q, setQ] = useState('');
  const [curso, setCurso] = useState('');
  const [vista, setVista] = useState<{ filas: FilaVendedor[]; aviso: string | null; archivo: string } | null>(null);
  const [resultado, setResultado] = useState<{ nuevos: number; existentes: number; errores: { fila: number; error: string }[] } | null>(null);
  const [nuevo, setNuevo] = useState({ nombre: '', curso: '', tipo: 'estudiante' });
  const [baja, setBaja] = useState<Vendedor | null>(null);

  const cargar = useCallback(async () => {
    const todos: Vendedor[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data } = await supabase.from('vendedores').select('*').eq('activo', true).order('curso').order('nombre').range(desde, desde + 999);
      todos.push(...((data ?? []) as Vendedor[]));
      if (!data || data.length < 1000) break;
    }
    setLista(todos);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const cursos = useMemo(() => [...new Set((lista ?? []).map((v) => v.curso))].sort(), [lista]);
  const filtrados = (lista ?? []).filter((v) => (!curso || v.curso === curso) && (!q.trim() || v.nombre.toLowerCase().includes(q.trim().toLowerCase())));

  const elegir = async (f?: File) => {
    if (!f) return;
    setResultado(null);
    try { setVista({ ...(await leerArchivoVendedores(f)), archivo: f.name }); } catch (e) { avisar(mensajeError(e), 'error'); }
  };
  const importar = async () => {
    const r = await rpc<{ nuevos: number; existentes: number; errores: { fila: number; error: string }[] }>('importar_vendedores', { p_filas: vista!.filas });
    setResultado(r); setVista(null); avisar(`${r.nuevos} vendedores nuevos importados`); await cargar(); onCambio();
  };
  const agregar = async () => {
    const r = await rpc<{ nuevos: number; errores: unknown[] }>('importar_vendedores', { p_filas: [nuevo] });
    if (r.errores.length) avisar('Revise el nombre y el curso', 'error');
    else { avisar(r.nuevos ? 'Vendedor agregado' : 'Ya existía'); setNuevo({ nombre: '', curso: nuevo.curso, tipo: nuevo.tipo }); await cargar(); onCambio(); }
  };
  const plantilla = () => descargar(new Blob(['﻿Nombre;Curso;Tipo\nNombre Apellido Ejemplo;1°A;Estudiante\nProfesora Ejemplo;;Profesor\nFuncionario Ejemplo;;Funcionario\n'], { type: 'text/csv;charset=utf-8' }), 'plantilla_vendedores.csv');

  return (
    <>
      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Cargar lista desde Excel o CSV</Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          La primera fila debe tener los encabezados <b>Nombre</b> (o <b>Nombres</b> y <b>Apellidos</b>), <b>Curso</b> y, opcionalmente, <b>Tipo</b>
          (Estudiante, Profesor o Funcionario). Profesores y funcionarios pueden ir sin curso. Los nombres repetidos en el mismo curso no se duplican.
        </Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" component="label" startIcon={<UploadFileIcon />}>Elegir archivo<input hidden type="file" accept=".xlsx,.csv" onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = ''; }} /></Button>
          <Button onClick={plantilla}>Descargar plantilla</Button>
        </Stack>
        {vista && (
          <Box sx={{ mt: 2 }}>
            {vista.aviso && <Alert severity="warning" sx={{ mb: 1 }}>{vista.aviso}</Alert>}
            <Typography>{vista.archivo}: <b>{vista.filas.length}</b> personas encontradas. Primeras filas:</Typography>
            <Table size="small" sx={{ my: 1 }}><TableBody>
              {vista.filas.slice(0, 5).map((f, i) => <TableRow key={i}><TableCell>{f.nombre}</TableCell><TableCell>{f.curso || '—'}</TableCell><TableCell>{f.tipo}</TableCell></TableRow>)}
            </TableBody></Table>
            <Stack direction="row" gap={1}><Button variant="contained" onClick={importar} disabled={vista.filas.length === 0}>Importar {vista.filas.length}</Button><Button onClick={() => setVista(null)}>Cancelar</Button></Stack>
          </Box>
        )}
        {resultado && (
          <Alert severity={resultado.errores.length ? 'warning' : 'success'} sx={{ mt: 2 }}>
            {resultado.nuevos} nuevos · {resultado.existentes} ya existían{resultado.errores.length > 0 && <> · {resultado.errores.length} filas con error: {resultado.errores.slice(0, 10).map((e) => `fila ${e.fila + 1} (${e.error})`).join(', ')}</>}
          </Alert>
        )}
        {rifa && <Typography variant="body2" sx={{ mt: 2 }}>Después de cargar la lista, asigne los números en la pestaña <b>Listas y rendición</b>.</Typography>}
      </CardContent></Card>

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Agregar una persona</Typography>
        <Stack direction={{ xs: 'column', md: 'row' }} gap={1}>
          <TextField size="small" label="Nombre y apellido" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
          <TextField select size="small" label="Tipo" value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value })} sx={{ minWidth: 150 }}>
            <MenuItem value="estudiante">Estudiante</MenuItem><MenuItem value="profesor">Profesor</MenuItem><MenuItem value="funcionario">Funcionario</MenuItem>
          </TextField>
          <TextField size="small" label="Curso" value={nuevo.curso} onChange={(e) => setNuevo({ ...nuevo, curso: e.target.value })} placeholder={nuevo.tipo === 'estudiante' ? 'Ej: 4°B' : 'Opcional'} sx={{ maxWidth: 160 }} />
          <Button variant="outlined" onClick={agregar} disabled={nuevo.nombre.trim().length < 3 || (nuevo.tipo === 'estudiante' && !nuevo.curso.trim())}>Agregar</Button>
        </Stack>
      </CardContent></Card>

      <Stack direction="row" gap={1.5} sx={{ mb: 1 }}>
        <TextField size="small" label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        <TextField select size="small" label="Curso" value={curso} onChange={(e) => setCurso(e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todos ({lista?.length ?? 0})</MenuItem>{cursos.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
      </Stack>
      {!lista ? <Cargando /> : (
        <TableContainer component={Card} sx={{ maxHeight: 560 }}>
          <Table size="small" stickyHeader>
            <TableHead><TableRow><TableCell>Nombre</TableCell><TableCell>Curso</TableCell><TableCell>Tipo</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {filtrados.slice(0, 600).map((v) => (
                <TableRow key={v.id}><TableCell>{v.nombre}</TableCell><TableCell>{v.curso}</TableCell><TableCell>{v.tipo}</TableCell>
                  <TableCell><Button size="small" color="error" onClick={() => setBaja(v)}>Dar de baja</Button></TableCell></TableRow>
              ))}
              {filtrados.length === 0 && <TableRow><TableCell colSpan={4}>Sin vendedores.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <Confirmar abierto={!!baja} titulo="Dar de baja" mensaje={<>{baja?.nombre} ({baja?.curso}) no recibirá listas en nuevas asignaciones. Su historial se conserva.</>}
        onCancelar={() => setBaja(null)}
        onConfirmar={async () => { const { error } = await supabase.from('vendedores').update({ activo: false }).eq('id', baja!.id); if (error) throw new Error(mensajeError(error)); setBaja(null); await cargar(); }} />
    </>
  );
}
