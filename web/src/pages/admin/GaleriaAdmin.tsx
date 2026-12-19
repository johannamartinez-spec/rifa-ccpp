import AddIcon from '@mui/icons-material/Add';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import StarIcon from '@mui/icons-material/Star';
import {
  Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  IconButton, LinearProgress, Stack, Switch, TextField, Tooltip, Typography,
} from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { fecha, urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { prepararArchivo } from '../../lib/tesoreria';
import type { Album } from '../publico/Galeria';

interface Foto { id: string; path: string; titulo: string | null; leyenda: string | null }
type Datos = { id?: string; titulo: string; fecha: string; descripcion: string; activa: boolean };

/** Panel → Galería: álbumes de fotos por actividad. */
export default function GaleriaAdmin() {
  const { id } = useParams();
  return id ? <EditarAlbum id={id} /> : <ListaAlbumes />;
}

function ListaAlbumes() {
  const [albumes, setAlbumes] = useState<Album[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const nav = useNavigate();
  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('galeria_albumes').select('id, titulo, fecha, descripcion, portada_path, activa, fotos:galeria_fotos(count)')
      .order('fecha', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
    if (e) setError(mensajeError(e)); else { setError(null); setAlbumes(data as unknown as Album[]); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  return (
    <>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={1} sx={{ mb: 1 }}>
        <Typography variant="h1">Galería de fotos</Typography>
        <Stack direction="row" gap={1}>
          <Button variant="outlined" component={Link} to="/galeria" target="_blank" startIcon={<OpenInNewIcon />}>Ver galería</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNuevo(true)}>Nuevo álbum</Button>
        </Stack>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>Un álbum por actividad. Ábralo para subir fotos, elegir la portada u ocultarlo.</Typography>
      <Alert severity="warning" sx={{ mb: 2 }}>La galería es pública: use fotos donde no se reconozcan niños y niñas, o con autorización de sus apoderados. No ponga nombres de estudiantes.</Alert>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!albumes && !error && <Cargando />}
      {albumes?.length === 0 && <Typography>Aún no hay álbumes. Cree el primero con "Nuevo álbum".</Typography>}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {albumes?.map((a) => (
          <Card key={a.id} sx={{ opacity: a.activa ? 1 : 0.6 }}>
            <CardActionArea component={Link} to={`/admin/galeria/${a.id}`}>
              <Box sx={{ aspectRatio: '4 / 3', bgcolor: 'grey.200', position: 'relative' }}>
                {a.portada_path && <Box component="img" src={urlPublica(a.portada_path)} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                {!a.activa && <Chip label="Oculto" size="small" sx={{ position: 'absolute', top: 8, left: 8, bgcolor: '#fff' }} />}
              </Box>
              <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
                <Typography fontWeight={800} noWrap>{a.titulo}</Typography>
                <Typography variant="body2" color="text.secondary">{[a.fecha && fecha(a.fecha), `${a.fotos?.[0]?.count ?? 0} fotos`].filter(Boolean).join(' · ')}</Typography>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>
      {nuevo && <DialogoAlbum onCerrar={() => setNuevo(false)} onGuardado={(nid) => { setNuevo(false); nav(`/admin/galeria/${nid}`); }} />}
    </>
  );
}

function DialogoAlbum({ inicial, onCerrar, onGuardado }: { inicial?: Datos; onCerrar: () => void; onGuardado: (id: string) => void }) {
  const [d, setD] = useState<Datos>(inicial ?? { titulo: '', fecha: '', descripcion: '', activa: true });
  const [error, setError] = useState<string | null>(null);
  const [g, setG] = useState(false);
  const guardar = async () => {
    if (d.titulo.trim().length < 2) { setError('Escriba un título.'); return; }
    setG(true); setError(null);
    const fila = { titulo: d.titulo.trim(), fecha: d.fecha || null, descripcion: d.descripcion.trim() || null, activa: d.activa };
    const r = d.id
      ? await supabase.from('galeria_albumes').update(fila).eq('id', d.id).select('id').single()
      : await supabase.from('galeria_albumes').insert(fila).select('id').single();
    setG(false);
    if (r.error) { setError(mensajeError(r.error)); return; }
    onGuardado(r.data.id);
  };
  return (
    <Dialog open onClose={g ? undefined : onCerrar} fullWidth maxWidth="sm">
      <DialogTitle>{d.id ? 'Editar álbum' : 'Nuevo álbum'}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ mt: 1 }}>
          <TextField label="Título" value={d.titulo} onChange={(e) => setD({ ...d, titulo: e.target.value })} required inputProps={{ maxLength: 100 }} autoFocus placeholder="Ej: Kermesse 2026" />
          <TextField label="Fecha de la actividad" type="date" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField label="Descripción (opcional)" value={d.descripcion} onChange={(e) => setD({ ...d, descripcion: e.target.value })} multiline minRows={2} inputProps={{ maxLength: 600 }} />
          <FormControlLabel control={<Switch checked={d.activa} onChange={(e) => setD({ ...d, activa: e.target.checked })} />} label="Visible en la galería pública" />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={g}>Cancelar</Button>
        <Button variant="contained" onClick={() => void guardar()} disabled={g}>{g ? 'Guardando…' : 'Guardar'}</Button>
      </DialogActions>
    </Dialog>
  );
}

function EditarAlbum({ id }: { id: string }) {
  const avisar = useAviso();
  const nav = useNavigate();
  const [album, setAlbum] = useState<Album | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<{ hecho: number; total: number } | null>(null);
  const [editar, setEditar] = useState(false);
  const [borrarFoto, setBorrarFoto] = useState<Foto | null>(null);
  const [borrarAlbum, setBorrarAlbum] = useState(false);
  const [textos, setTextos] = useState<Foto | null>(null);

  const cargar = useCallback(async () => {
    const [a, f] = await Promise.all([
      supabase.from('galeria_albumes').select('id, titulo, fecha, descripcion, portada_path, activa').eq('id', id).maybeSingle(),
      supabase.from('galeria_fotos').select('id, path, titulo, leyenda').eq('album_id', id).order('orden').order('created_at'),
    ]);
    if (a.error || f.error) { setError(mensajeError(a.error ?? f.error)); return; }
    setAlbum(a.data as Album | null); setFotos((f.data ?? []) as Foto[]);
  }, [id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const portada = async (path: string | null) => {
    const { error: e } = await supabase.from('galeria_albumes').update({ portada_path: path }).eq('id', id);
    if (e) avisar(mensajeError(e), 'error');
  };

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista).filter((f) => f.type.startsWith('image/'));
    if (!archivos.length) { avisar('Elija fotos (JPG o PNG)', 'error'); return; }
    setSubiendo({ hecho: 0, total: archivos.length });
    let ok = 0; let primera: string | null = null;
    for (const f of archivos) {
      try {
        const { blob, ext } = await prepararArchivo(f);
        const ruta = `galeria/${crypto.randomUUID()}.${ext}`;
        const { error: e1 } = await supabase.storage.from('rifas-publico').upload(ruta, blob, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
        if (e1) throw e1;
        const { error: e2 } = await supabase.from('galeria_fotos').insert({ album_id: id, path: ruta, orden: fotos.length + ok });
        if (e2) { await supabase.storage.from('rifas-publico').remove([ruta]); throw e2; }
        ok += 1; primera ??= ruta;
      } catch (e) { avisar(`${f.name}: ${mensajeError(e)}`, 'error'); }
      setSubiendo({ hecho: ok, total: archivos.length });
    }
    // la primera foto subida queda como portada si el álbum no tenía
    if (!album?.portada_path && primera) await portada(primera);
    setSubiendo(null);
    avisar(ok === 1 ? '1 foto agregada' : `${ok} fotos agregadas`);
    await cargar();
  };

  const eliminarFoto = async () => {
    if (!borrarFoto) return;
    const { error: e } = await supabase.from('galeria_fotos').delete().eq('id', borrarFoto.id);
    if (e) throw new Error(mensajeError(e));
    await supabase.storage.from('rifas-publico').remove([borrarFoto.path]);
    if (album?.portada_path === borrarFoto.path) await portada(fotos.find((f) => f.id !== borrarFoto.id)?.path ?? null);
    setBorrarFoto(null); await cargar();
  };

  const eliminarAlbum = async () => {
    const rutas = fotos.map((f) => f.path);
    const { error: e } = await supabase.from('galeria_albumes').delete().eq('id', id);
    if (e) throw new Error(mensajeError(e));
    for (let k = 0; k < rutas.length; k += 100) await supabase.storage.from('rifas-publico').remove(rutas.slice(k, k + 100));
    avisar('Álbum eliminado'); nav('/admin/galeria');
  };

  if (error) return <ErrorCaja error={error} onReintentar={cargar} />;
  if (!album) return <Cargando />;

  return (
    <>
      <Button component={Link} to="/admin/galeria" startIcon={<ArrowBackIcon />} sx={{ mb: 1 }}>Todos los álbumes</Button>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} gap={1} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h1">{album.titulo}</Typography>
          <Typography color="text.secondary">{[album.fecha && fecha(album.fecha), `${fotos.length} fotos`, album.activa ? 'Visible' : 'Oculto'].filter(Boolean).join(' · ')}</Typography>
        </Box>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="outlined" startIcon={<EditIcon />} onClick={() => setEditar(true)}>Editar datos</Button>
          <Button variant="outlined" component={Link} to={`/galeria/${id}`} target="_blank" startIcon={<OpenInNewIcon />}>Ver</Button>
          <Button color="error" startIcon={<DeleteIcon />} onClick={() => setBorrarAlbum(true)}>Eliminar álbum</Button>
        </Stack>
      </Stack>

      <Button variant="contained" size="large" component="label" startIcon={<AddPhotoAlternateIcon />} disabled={!!subiendo} sx={{ mb: 1 }}>
        Agregar fotos
        <input hidden type="file" accept="image/*" multiple onChange={(e) => { void subir(e.target.files); e.target.value = ''; }} />
      </Button>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Puede elegir muchas a la vez. Se achican solas antes de subirse. Toque una foto para escribir su título y leyenda.</Typography>
      {subiendo && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2">Subiendo {subiendo.hecho} de {subiendo.total}…</Typography>
          <LinearProgress variant="determinate" value={(subiendo.hecho / subiendo.total) * 100} />
        </Box>
      )}

      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'repeat(3, 1fr)', sm: 'repeat(4, 1fr)', md: 'repeat(6, 1fr)' } }}>
        {fotos.map((f, k) => {
          const esPortada = album.portada_path === f.path;
          return (
            <Box key={f.id} sx={{ position: 'relative', aspectRatio: '1', borderRadius: 1.5, overflow: 'hidden', outline: esPortada ? '3px solid' : 'none', outlineColor: 'warning.main' }}>
              <Box component="button" onClick={() => setTextos(f)} aria-label={`Escribir título y leyenda de la foto ${k + 1}`} sx={{ p: 0, border: 0, width: '100%', height: '100%', cursor: 'pointer', display: 'block' }}>
                <Box component="img" src={urlPublica(f.path)} alt={`Foto ${k + 1}`} loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </Box>
              <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, px: 0.75, py: 0.5, bgcolor: f.titulo ? 'rgba(0,0,0,.6)' : 'rgba(176,0,32,.75)', color: '#fff', fontSize: 12, fontWeight: 700, pointerEvents: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {f.titulo || 'Sin título · toque para escribir'}
              </Box>
              <Stack direction="row" sx={{ position: 'absolute', top: 4, right: 4, gap: 0.5 }}>
                <Tooltip title={esPortada ? 'Es la portada' : 'Usar como portada'}>
                  <IconButton size="small" aria-label={`Usar foto ${k + 1} como portada`} onClick={async () => { await portada(f.path); await cargar(); }}
                    sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' }, color: esPortada ? 'warning.main' : 'text.secondary' }}><StarIcon fontSize="small" /></IconButton>
                </Tooltip>
                <Tooltip title="Eliminar foto">
                  <IconButton size="small" aria-label={`Eliminar foto ${k + 1}`} onClick={() => setBorrarFoto(f)} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><DeleteIcon fontSize="small" /></IconButton>
                </Tooltip>
              </Stack>
            </Box>
          );
        })}
      </Box>
      {fotos.length === 0 && !subiendo && <Typography color="text.secondary">Este álbum aún no tiene fotos.</Typography>}

      {editar && (
        <DialogoAlbum inicial={{ id, titulo: album.titulo, fecha: album.fecha ?? '', descripcion: album.descripcion ?? '', activa: album.activa }}
          onCerrar={() => setEditar(false)} onGuardado={async () => { setEditar(false); avisar('Álbum guardado'); await cargar(); }} />
      )}
      {textos && (
        <DialogoTextos foto={textos} numero={fotos.findIndex((f) => f.id === textos.id) + 1} total={fotos.length}
          onCerrar={() => setTextos(null)}
          onGuardado={async (siguiente) => {
            await cargar();
            const k = fotos.findIndex((f) => f.id === textos.id);
            setTextos(siguiente && k + 1 < fotos.length ? fotos[k + 1] : null);
          }} />
      )}
      <Confirmar abierto={!!borrarFoto} titulo="Eliminar foto" mensaje="La foto se borra de la galería." textoConfirmar="Eliminar" peligro
        onCancelar={() => setBorrarFoto(null)} onConfirmar={eliminarFoto} />
      <Confirmar abierto={borrarAlbum} titulo="Eliminar álbum" mensaje={`Se borra "${album.titulo}" con sus ${fotos.length} fotos. Si sólo quiere esconderlo, use "Editar datos" y desmarque "Visible".`}
        textoConfirmar="Eliminar álbum" peligro onCancelar={() => setBorrarAlbum(false)} onConfirmar={eliminarAlbum} />
    </>
  );
}

/** Título y leyenda de una foto, con "Guardar y seguir" para avanzar a la próxima. */
function DialogoTextos({ foto, numero, total, onCerrar, onGuardado }: { foto: Foto; numero: number; total: number; onCerrar: () => void; onGuardado: (siguiente: boolean) => Promise<void> }) {
  const [titulo, setTitulo] = useState(foto.titulo ?? '');
  const [leyenda, setLeyenda] = useState(foto.leyenda ?? '');
  const [g, setG] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setTitulo(foto.titulo ?? ''); setLeyenda(foto.leyenda ?? ''); setError(null); }, [foto]);
  const guardar = async (siguiente: boolean) => {
    setG(true); setError(null);
    const { error: e } = await supabase.from('galeria_fotos').update({ titulo: titulo.trim() || null, leyenda: leyenda.trim() || null }).eq('id', foto.id);
    setG(false);
    if (e) { setError(mensajeError(e)); return; }
    await onGuardado(siguiente);
  };
  return (
    <Dialog open onClose={g ? undefined : onCerrar} fullWidth maxWidth="sm">
      <DialogTitle>Foto {numero} de {total}</DialogTitle>
      <DialogContent>
        <Box component="img" src={urlPublica(foto.path)} alt="" sx={{ width: '100%', maxHeight: 280, objectFit: 'contain', bgcolor: 'grey.100', borderRadius: 1, mb: 2 }} />
        <Stack gap={2}>
          <TextField label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} inputProps={{ maxLength: 80 }} autoFocus placeholder="Ej: Juegos en el patio"
            helperText={`${titulo.length}/80`} />
          <TextField label="Leyenda" value={leyenda} onChange={(e) => setLeyenda(e.target.value)} inputProps={{ maxLength: 300 }} multiline minRows={2}
            placeholder="Ej: Los cursos de básica compitiendo en la tarde de juegos." helperText={`${leyenda.length}/300 · Recuerde no poner nombres de estudiantes`} />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={g}>Cancelar</Button>
        <Button onClick={() => void guardar(false)} disabled={g}>Guardar</Button>
        {numero < total && <Button variant="contained" onClick={() => void guardar(true)} disabled={g}>Guardar y seguir</Button>}
      </DialogActions>
    </Dialog>
  );
}
