import AddIcon from '@mui/icons-material/Add';
import AutoStoriesIcon from '@mui/icons-material/AutoStories';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import {
  Alert, Box, Button, Card, Checkbox, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, IconButton,
  MenuItem, Stack, Switch, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../components/comunes';
import PaginaRevista, { COLORES, type ColorRevista, type PaginaRevistaDatos } from '../../components/revista/PaginaRevista';
import { mensajeError } from '../../lib/errores';
import { urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { paginasDeFolleto } from '../../lib/folleto';
import { prepararArchivo } from '../../lib/tesoreria';

const TIPOS: Record<PaginaRevistaDatos['tipo'], string> = { portada: 'Portada', actividad: 'Actividad o aporte', contraportada: 'Contraportada (hazte socio)', imagen: 'Imagen completa (ej: parte del tríptico)' };
const CAMPOS = 'id, orden, tipo, color, etiqueta, titulo, texto, destacado, cita, fotos, activa';

const nueva = (): PaginaRevistaDatos => ({ id: '', orden: 0, tipo: 'actividad', color: 'celeste', etiqueta: 'Actividades', titulo: '', texto: '', destacado: '', cita: '', fotos: [], activa: true });

export default function RevistaAdmin() {
  const avisar = useAviso();
  const [paginas, setPaginas] = useState<PaginaRevistaDatos[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<PaginaRevistaDatos | null>(null);
  const [borrar, setBorrar] = useState<PaginaRevistaDatos | null>(null);
  const [folleto, setFolleto] = useState(false);

  const cargar = async () => {
    const { data, error: e } = await supabase.from('revista_paginas').select(CAMPOS).order('orden').order('created_at');
    if (e) setError(mensajeError(e)); else { setError(null); setPaginas(data as PaginaRevistaDatos[]); }
  };
  useEffect(() => { void cargar(); }, []);

  const actualizar = async (id: string, cambios: Partial<PaginaRevistaDatos>) => {
    const { error: e } = await supabase.from('revista_paginas').update(cambios).eq('id', id);
    if (e) { avisar(mensajeError(e), 'error'); return false; }
    return true;
  };

  const mover = async (k: number, d: -1 | 1) => {
    if (!paginas) return;
    const lista = [...paginas];
    [lista[k], lista[k + d]] = [lista[k + d], lista[k]];
    setPaginas(lista);
    await Promise.all(lista.map((pg, j) => (pg.orden !== j + 1 ? actualizar(pg.id, { orden: j + 1 }) : true)));
    await cargar();
  };

  const eliminar = async () => {
    if (!borrar) return;
    const { error: e } = await supabase.from('revista_paginas').delete().eq('id', borrar.id);
    if (e) throw new Error(mensajeError(e));
    if (borrar.fotos.length) await supabase.storage.from('rifas-publico').remove(borrar.fotos);
    setBorrar(null); avisar('Página eliminada'); await cargar();
  };

  if (!paginas) return error ? <ErrorCaja error={error} onReintentar={cargar} /> : <Cargando />;
  const total = paginas.filter((pg) => pg.activa).length;
  let visible = 0;

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={1} sx={{ mb: 1 }}>
        <Typography variant="h1">Revista</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="outlined" component={Link} to="/revista" target="_blank" startIcon={<OpenInNewIcon />}>Ver revista</Button>
          <Button variant="outlined" startIcon={<AutoStoriesIcon />} onClick={() => setFolleto(true)}>Subir tríptico</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditando(nueva())}>Nueva página</Button>
        </Stack>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Cada tarjeta es una página. Toque <b>Editar</b> para cambiar textos y agregar fotos; use las flechas para ordenarlas.
        Las páginas ocultas no se ven en la revista pública.
      </Typography>
      <Alert severity="warning" sx={{ mb: 2 }}>
        La revista es pública: use fotos donde no se reconozcan niños y niñas, o con autorización de sus apoderados. No ponga nombres de estudiantes.
      </Alert>
      <ErrorCaja error={error} />
      <Grid container spacing={2}>
        {paginas.map((pg, k) => {
          if (pg.activa) visible += 1;
          return (
            <Grid item xs={6} sm={4} md={3} key={pg.id}>
              <Card sx={{ opacity: pg.activa ? 1 : 0.55, height: '100%', display: 'flex', flexDirection: 'column' }}>
                <Box sx={{ cursor: 'pointer', pointerEvents: 'auto', '& a': { pointerEvents: 'none' } }} onClick={() => setEditando(pg)} aria-label={`Editar ${pg.titulo}`}>
                  <PaginaRevista p={pg} numero={pg.activa ? visible : undefined} total={pg.activa ? total : undefined} enlaces={false} />
                </Box>
                <CardContent sx={{ p: 1, '&:last-child': { pb: 1 }, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <Typography variant="body2" fontWeight={700} noWrap title={pg.titulo}>{pg.titulo}</Typography>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap">
                    <Switch size="small" checked={pg.activa} inputProps={{ 'aria-label': `Mostrar ${pg.titulo} en la revista` }}
                      onChange={async (e) => {
                        const activa = e.target.checked;
                        setPaginas((l) => l && l.map((x) => (x.id === pg.id ? { ...x, activa } : x)));
                        if (!await actualizar(pg.id, { activa })) await cargar();
                      }} />
                    <Box>
                      <Tooltip title="Mover antes"><span><IconButton size="small" disabled={k === 0} onClick={() => void mover(k, -1)}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
                      <Tooltip title="Mover después"><span><IconButton size="small" disabled={k === paginas.length - 1} onClick={() => void mover(k, 1)}><ArrowDownwardIcon fontSize="small" /></IconButton></span></Tooltip>
                      <Tooltip title="Editar"><IconButton size="small" onClick={() => setEditando(pg)}><EditIcon fontSize="small" /></IconButton></Tooltip>
                      <Tooltip title="Eliminar"><IconButton size="small" color="error" onClick={() => setBorrar(pg)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                    </Box>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>
      {editando && (
        <EditorPagina inicial={editando} paginas={paginas} onCerrar={() => setEditando(null)}
          onGuardado={async (msg) => { setEditando(null); avisar(msg); await cargar(); }} />
      )}
      {folleto && <SubirFolleto paginas={paginas} onCerrar={() => setFolleto(false)} onListo={async (n) => { setFolleto(false); avisar(`Se agregaron ${n} páginas a la revista`); await cargar(); }} />}
      <Confirmar abierto={!!borrar} titulo="Eliminar página" mensaje={`Se elimina "${borrar?.titulo ?? ''}" con sus fotos. Si sólo quiere esconderla, use el interruptor.`}
        textoConfirmar="Eliminar" peligro onCancelar={() => setBorrar(null)} onConfirmar={eliminar} />
    </>
  );
}

function EditorPagina({ inicial, paginas, onCerrar, onGuardado }: {
  inicial: PaginaRevistaDatos; paginas: PaginaRevistaDatos[]; onCerrar: () => void; onGuardado: (msg: string) => Promise<void>;
}) {
  const theme = useTheme();
  const celular = useMediaQuery(theme.breakpoints.down('sm'));
  const [p, setP] = useState<PaginaRevistaDatos>(inicial);
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nuevasFotos, setNuevasFotos] = useState<string[]>([]);
  const cambiar = (c: Partial<PaginaRevistaDatos>) => setP((x) => ({ ...x, ...c }));
  // aviso si el texto no cabe completo en la página
  const vista = useRef<HTMLDivElement>(null);
  const [noCabe, setNoCabe] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      const els = vista.current ? Array.from(vista.current.querySelectorAll<HTMLElement>('*')) : [];
      setNoCabe(els.some((e) => getComputedStyle(e).overflowY === 'auto' && e.scrollHeight > e.clientHeight + 4));
    }, 300);
    return () => window.clearTimeout(t);
  }, [p]);

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const libres = (p.tipo === 'imagen' ? 1 : 6) - p.fotos.length;
    if (libres <= 0) { setError(p.tipo === 'imagen' ? 'Esta página lleva una sola imagen: quite la actual para cambiarla.' : 'Cada página admite hasta 6 fotos.'); return; }
    setSubiendo(true); setError(null);
    try {
      const rutas: string[] = [];
      for (const f of Array.from(lista).slice(0, libres)) {
        if (!f.type.startsWith('image/')) throw new Error(`"${f.name}" no es una foto`);
        const { blob, ext } = p.tipo === 'imagen'
          ? { blob: (await paginasDeFolleto([f], false))[0], ext: 'jpg' as const }
          : await prepararArchivo(f);
        const ruta = `revista/${crypto.randomUUID()}.${ext}`;
        const { error: e } = await supabase.storage.from('rifas-publico').upload(ruta, blob, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
        if (e) throw e;
        rutas.push(ruta);
      }
      setNuevasFotos((x) => [...x, ...rutas]);
      setP((x) => ({ ...x, fotos: [...x.fotos, ...rutas] }));
      if (lista.length > libres) setError('Se agregaron sólo las primeras fotos: cada página admite hasta 6.');
    } catch (e) { setError(mensajeError(e)); } finally { setSubiendo(false); }
  };

  const cancelar = async () => {
    if (nuevasFotos.length) await supabase.storage.from('rifas-publico').remove(nuevasFotos);
    onCerrar();
  };

  const guardar = async () => {
    if (!p.titulo.trim()) { setError('Escriba un título.'); return; }
    setGuardando(true); setError(null);
    const datos = {
      tipo: p.tipo, color: p.color, titulo: p.titulo.trim(), fotos: p.fotos, activa: p.activa,
      etiqueta: p.etiqueta?.trim() || null, texto: p.texto?.trim() || null, destacado: p.destacado?.trim() || null, cita: p.cita?.trim() || null,
    };
    try {
      if (p.id) {
        const { error: e } = await supabase.from('revista_paginas').update(datos).eq('id', p.id);
        if (e) throw e;
        const quitadas = inicial.fotos.filter((f) => !p.fotos.includes(f));
        if (quitadas.length) await supabase.storage.from('rifas-publico').remove(quitadas);
        await onGuardado('Página guardada');
      } else {
        // las páginas nuevas quedan antes de la contraportada
        const contra = paginas.find((x) => x.tipo === 'contraportada');
        const max = Math.max(0, ...paginas.map((x) => x.orden));
        const orden = contra ? contra.orden : max + 1;
        if (contra) {
          for (const x of [...paginas].filter((y) => y.orden >= contra.orden).sort((a, b) => b.orden - a.orden)) {
            const { error: e } = await supabase.from('revista_paginas').update({ orden: x.orden + 1 }).eq('id', x.id);
            if (e) throw e;
          }
        }
        const { error: e } = await supabase.from('revista_paginas').insert({ ...datos, orden });
        if (e) throw e;
        await onGuardado('Página agregada a la revista');
      }
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  };

  const quitarFoto = (f: string) => {
    setP((x) => ({ ...x, fotos: x.fotos.filter((y) => y !== f) }));
    if (nuevasFotos.includes(f)) { void supabase.storage.from('rifas-publico').remove([f]); setNuevasFotos((x) => x.filter((y) => y !== f)); }
  };
  const primeraFoto = (f: string) => setP((x) => ({ ...x, fotos: [f, ...x.fotos.filter((y) => y !== f)] }));

  return (
    <Dialog open onClose={guardando ? undefined : cancelar} fullScreen={celular} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        {p.id ? 'Editar página' : 'Nueva página'}
        <IconButton aria-label="Cerrar" onClick={cancelar} disabled={guardando} sx={{ position: 'absolute', right: 8, top: 8 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={3}>
          <Grid item xs={12} md={7}>
            <Stack gap={2}>
              <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
                <TextField select label="Tipo de página" value={p.tipo} onChange={(e) => cambiar({ tipo: e.target.value as PaginaRevistaDatos['tipo'] })} fullWidth>
                  {Object.entries(TIPOS).map(([v, t]) => <MenuItem key={v} value={v}>{t}</MenuItem>)}
                </TextField>
                <TextField select label="Color" value={p.color} onChange={(e) => cambiar({ color: e.target.value as ColorRevista })} fullWidth>
                  {Object.entries(COLORES).map(([v, c]) => (
                    <MenuItem key={v} value={v}><Box component="span" sx={{ display: 'inline-block', width: 16, height: 16, borderRadius: '50%', bgcolor: c.fondo, mr: 1, verticalAlign: 'middle' }} />{c.nombre}</MenuItem>
                  ))}
                </TextField>
              </Stack>
              <TextField label="Título" value={p.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} required inputProps={{ maxLength: 120 }} />
              {p.tipo === 'imagen' && <Alert severity="info">Esta página muestra una sola imagen completa. El título no se ve: sirve para describirla (por ejemplo, para lectores de pantalla).</Alert>}
              {p.tipo !== 'imagen' && <>
              <TextField label={p.tipo === 'portada' ? 'Cinta amarilla (ej: Revista 2026)' : 'Sección (ej: Actividades, Aportes al colegio)'} value={p.etiqueta ?? ''} onChange={(e) => cambiar({ etiqueta: e.target.value })} inputProps={{ maxLength: 60 }} />
              <TextField label="Texto" value={p.texto ?? ''} onChange={(e) => cambiar({ texto: e.target.value })} multiline minRows={5} inputProps={{ maxLength: 3000 }}
                helperText="Deje una línea en blanco entre párrafos. Para una lista, empiece cada línea con un guion: - Compra de red para vóley" />
              <TextField label="Dato destacado (opcional)" value={p.destacado ?? ''} onChange={(e) => cambiar({ destacado: e.target.value })} inputProps={{ maxLength: 200 }}
                helperText="Aparece como etiqueta, ej: Total reunido: $225.273" />
              <TextField label="Frase escrita a mano (opcional)" value={p.cita ?? ''} onChange={(e) => cambiar({ cita: e.target.value })} inputProps={{ maxLength: 160 }} />
              </>}
              <Box>
                <Typography fontWeight={700} sx={{ mb: 1 }}>{p.tipo === 'imagen' ? `Imagen (${p.fotos.length} de 1)` : `Fotos (${p.fotos.length} de 6)`}</Typography>
                <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 1 }}>
                  {p.fotos.map((f, k) => (
                    <Box key={f} sx={{ position: 'relative', width: 88, height: 88 }}>
                      <Box component="img" src={urlPublica(f)} alt={`Foto ${k + 1}`} sx={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 1.5, outline: k === 0 ? '3px solid' : 'none', outlineColor: 'primary.main' }} />
                      <IconButton size="small" aria-label={`Quitar foto ${k + 1}`} onClick={() => quitarFoto(f)} sx={{ position: 'absolute', top: 2, right: 2, bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><CloseIcon fontSize="small" /></IconButton>
                      {k > 0 && <Button size="small" onClick={() => primeraFoto(f)} sx={{ position: 'absolute', bottom: 2, left: 2, right: 2, minWidth: 0, py: 0, fontSize: 11, bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}>Principal</Button>}
                    </Box>
                  ))}
                </Stack>
                <Button variant="outlined" component="label" startIcon={<AddPhotoAlternateIcon />} disabled={subiendo || p.fotos.length >= (p.tipo === 'imagen' ? 1 : 6)}>
                  {subiendo ? 'Subiendo…' : 'Agregar fotos'}
                  <input hidden type="file" accept="image/*" multiple onChange={(e) => { void subir(e.target.files); e.target.value = ''; }} />
                </Button>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>La foto marcada es la principal (la más grande).</Typography>
              </Box>
              <FormControlLabel control={<Switch checked={p.activa} onChange={(e) => cambiar({ activa: e.target.checked })} />} label="Mostrar en la revista" />
              <ErrorCaja error={error} />
            </Stack>
          </Grid>
          <Grid item xs={12} md={5}>
            <Typography fontWeight={700} sx={{ mb: 1 }}>Vista previa</Typography>
            {noCabe && <Alert severity="warning" sx={{ mb: 1 }}>El texto no cabe completo en la página: acórtelo, quite alguna foto o divídalo en dos páginas.</Alert>}
            <Box ref={vista} sx={{ maxWidth: 380, mx: 'auto', boxShadow: '0 6px 20px rgba(0,0,0,.18)', '& a': { pointerEvents: 'none' } }}>
              <PaginaRevista p={{ ...p, titulo: p.titulo || 'Título de la página' }} enlaces={p.tipo === 'contraportada'} />
            </Box>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={cancelar} disabled={guardando}>Cancelar</Button>
        <Button variant="contained" onClick={guardar} disabled={guardando || subiendo}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Sube un tríptico o folleto (imágenes) y lo convierte en páginas para hojear. */
function SubirFolleto({ paginas, onCerrar, onListo }: { paginas: PaginaRevistaDatos[]; onCerrar: () => void; onListo: (n: number) => Promise<void> }) {
  const theme = useTheme();
  const celular = useMediaQuery(theme.breakpoints.down('sm'));
  const [archivos, setArchivos] = useState<File[]>([]);
  const [cortar, setCortar] = useState(true);
  const [ocultarOtras, setOcultarOtras] = useState(false);
  const [titulo, setTitulo] = useState('Tríptico');
  const [vista, setVista] = useState<{ blob: Blob; url: string }[]>([]);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // vista previa de las páginas que se van a crear, en orden de lectura
  useEffect(() => {
    let vivo = true;
    const urls: string[] = [];
    (async () => {
      if (!archivos.length) { setVista([]); return; }
      setTrabajando('Preparando páginas…'); setError(null);
      try {
        const blobs = await paginasDeFolleto(archivos, cortar);
        if (!vivo) return;
        const v = blobs.map((blob) => { const url = URL.createObjectURL(blob); urls.push(url); return { blob, url }; });
        setVista(v);
      } catch (e) { if (vivo) { setError(mensajeError(e)); setVista([]); } } finally { if (vivo) setTrabajando(null); }
    })();
    return () => { vivo = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [archivos, cortar]);

  const agregar = async () => {
    if (!vista.length) return;
    setError(null);
    const subidas: string[] = [];
    try {
      let orden = Math.max(0, ...paginas.map((x) => x.orden));
      for (let k = 0; k < vista.length; k++) {
        setTrabajando(`Subiendo página ${k + 1} de ${vista.length}…`);
        const ruta = `revista/${crypto.randomUUID()}.jpg`;
        const { error: e1 } = await supabase.storage.from('rifas-publico').upload(ruta, vista[k].blob, { contentType: 'image/jpeg', upsert: false });
        if (e1) throw e1;
        subidas.push(ruta);
      }
      setTrabajando('Guardando…');
      const filas = subidas.map((ruta, k) => ({
        tipo: 'imagen', color: 'celeste', titulo: `${titulo.trim() || 'Tríptico'} — página ${k + 1}`, fotos: [ruta], orden: (orden += 1), activa: true,
      }));
      const { error: e2 } = await supabase.from('revista_paginas').insert(filas);
      if (e2) throw e2;
      if (ocultarOtras) {
        const ids = paginas.filter((x) => x.activa).map((x) => x.id);
        if (ids.length) { const { error: e3 } = await supabase.from('revista_paginas').update({ activa: false }).in('id', ids); if (e3) throw e3; }
      }
      await onListo(filas.length);
    } catch (e) {
      if (subidas.length) await supabase.storage.from('rifas-publico').remove(subidas);
      setError(mensajeError(e));
    } finally { setTrabajando(null); }
  };

  const ocupado = trabajando !== null;
  return (
    <Dialog open onClose={ocupado ? undefined : onCerrar} fullScreen={celular} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        Subir tríptico o folleto
        <IconButton aria-label="Cerrar" onClick={onCerrar} disabled={ocupado} sx={{ position: 'absolute', right: 8, top: 8 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack gap={2}>
          <Typography>
            Suba las imágenes de su tríptico (PNG o JPG, como las exporta Canva). <b>Primero la cara que tiene la portada</b> y después la otra cara.
            La app corta cada cara en sus 3 partes y las ordena para leerlas como revista: portada, interior y al final la contratapa.
          </Typography>
          <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
            <Button variant="contained" component="label" startIcon={<AddPhotoAlternateIcon />} disabled={ocupado}>
              {archivos.length ? 'Cambiar imágenes' : 'Elegir imágenes'}
              <input hidden type="file" accept="image/*" multiple onChange={(e) => { setArchivos(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            </Button>
            {archivos.length === 2 && (
              <Button variant="outlined" disabled={ocupado} onClick={() => setArchivos(([a, b]) => [b, a])}>Intercambiar caras</Button>
            )}
          </Stack>
          {archivos.length > 0 && (
            <Typography variant="body2" color="text.secondary">
              {archivos.map((f, k) => `${k + 1}. ${f.name}`).join('   ·   ')}
            </Typography>
          )}
          <FormControlLabel control={<Checkbox checked={cortar} onChange={(e) => setCortar(e.target.checked)} disabled={ocupado} />}
            label="Cortar cada imagen en 3 partes (tríptico). Desmárquelo si cada imagen ya es una página." />
          <TextField label="Nombre (para describir las páginas)" value={titulo} onChange={(e) => setTitulo(e.target.value)} inputProps={{ maxLength: 80 }} size="small" />
          <FormControlLabel control={<Checkbox checked={ocultarOtras} onChange={(e) => setOcultarOtras(e.target.checked)} disabled={ocupado} />}
            label="Ocultar las demás páginas de la revista (queda sólo el tríptico; no se borran)" />
          {vista.length > 0 && (
            <Box>
              <Typography fontWeight={700} sx={{ mb: 1 }}>Así quedarán las páginas ({vista.length}), en este orden:</Typography>
              <Stack direction="row" gap={1} sx={{ overflowX: 'auto', pb: 1 }}>
                {vista.map((v, k) => (
                  <Box key={v.url} sx={{ flexShrink: 0, textAlign: 'center' }}>
                    <Box component="img" src={v.url} alt={`Página ${k + 1}`} sx={{ height: 170, borderRadius: 1, boxShadow: 2, display: 'block', bgcolor: '#fff' }} />
                    <Typography variant="caption">{k + 1}</Typography>
                  </Box>
                ))}
              </Stack>
              <Typography variant="body2" color="text.secondary">Si el orden no es el correcto, use "Intercambiar caras" o reordene las páginas después con las flechas.</Typography>
            </Box>
          )}
          {trabajando && <Alert severity="info">{trabajando}</Alert>}
          <ErrorCaja error={error} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={ocupado}>Cancelar</Button>
        <Button variant="contained" onClick={agregar} disabled={ocupado || !vista.length}>Agregar a la revista</Button>
      </DialogActions>
    </Dialog>
  );
}
