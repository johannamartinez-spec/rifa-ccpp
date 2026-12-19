import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import { Box, Button, Card, CardActionArea, Container, Dialog, IconButton, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { fecha, urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';

export interface Album { id: string; titulo: string; fecha: string | null; descripcion: string | null; portada_path: string | null; activa: boolean; fotos?: { count: number }[] }
interface Foto { id: string; path: string; titulo: string | null; leyenda: string | null }

const TITULAR = '"Archivo Black", system-ui, sans-serif';

/** Tarjeta de un álbum: portada, título, fecha y cantidad de fotos. */
export function TarjetaAlbum({ a }: { a: Album }) {
  const n = a.fotos?.[0]?.count ?? 0;
  return (
    <Card sx={{ height: '100%', borderRadius: 3, overflow: 'hidden' }}>
      <CardActionArea component={Link} to={`/galeria/${a.id}`} sx={{ height: '100%' }}>
        <Box sx={{ position: 'relative', aspectRatio: '4 / 3', bgcolor: '#E1F0F7', display: 'grid', placeItems: 'center' }}>
          {a.portada_path
            ? <Box component="img" src={urlPublica(a.portada_path)} alt="" loading="lazy" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            : <PhotoLibraryIcon sx={{ fontSize: 56, color: '#6CB2D3' }} />}
          <Box sx={{ position: 'absolute', right: 8, bottom: 8, bgcolor: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 5, px: 1, py: 0.25, fontSize: 13, fontWeight: 700 }}>{n} foto{n === 1 ? '' : 's'}</Box>
        </Box>
        <Box sx={{ p: 1.5 }}>
          <Typography component="h3" sx={{ fontWeight: 800, fontSize: 17, lineHeight: 1.2 }}>{a.titulo}</Typography>
          {a.fecha && <Typography variant="body2" color="text.secondary">{fecha(a.fecha)}</Typography>}
        </Box>
      </CardActionArea>
    </Card>
  );
}

export async function cargarAlbumes(limite?: number) {
  let q = supabase.from('galeria_albumes').select('id, titulo, fecha, descripcion, portada_path, activa, fotos:galeria_fotos(count)')
    .eq('activa', true).order('fecha', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
  if (limite) q = q.limit(limite);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Album[];
}

/** /galeria: todos los álbumes. /galeria/:id: las fotos de un álbum, con visor a pantalla completa. */
export default function Galeria() {
  const { id } = useParams();
  return id ? <VerAlbum id={id} /> : <ListaAlbumes />;
}

function ListaAlbumes() {
  const [albumes, setAlbumes] = useState<Album[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(async () => {
    setError(null);
    try { setAlbumes(await cargarAlbumes()); } catch (e) { setError(mensajeError(e)); }
  }, []);
  useEffect(() => { document.title = 'Galería de fotos — CCPP'; void cargar(); }, [cargar]);
  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography component="h1" sx={{ fontFamily: TITULAR, fontSize: { xs: 28, md: 36 }, mb: 0.5 }}>Galería de fotos</Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>Las actividades del Centro de Padres, en imágenes.</Typography>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!albumes && !error && <Cargando />}
      {albumes?.length === 0 && <Typography>Pronto publicaremos las fotos de nuestras actividades.</Typography>}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)', lg: 'repeat(4, 1fr)' } }}>
        {albumes?.map((a) => <TarjetaAlbum key={a.id} a={a} />)}
      </Box>
    </Container>
  );
}

function VerAlbum({ id }: { id: string }) {
  const [album, setAlbum] = useState<Album | null>(null);
  const [fotos, setFotos] = useState<Foto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);
  const toque = useRef<number | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    const [a, f] = await Promise.all([
      supabase.from('galeria_albumes').select('id, titulo, fecha, descripcion, portada_path, activa').eq('id', id).maybeSingle(),
      supabase.from('galeria_fotos').select('id, path, titulo, leyenda').eq('album_id', id).order('orden').order('created_at'),
    ]);
    if (a.error || f.error) { setError(mensajeError(a.error ?? f.error)); return; }
    if (!a.data) { setError('Este álbum no existe o ya no está publicado.'); return; }
    setAlbum(a.data as Album); setFotos((f.data ?? []) as Foto[]);
    document.title = `${a.data.titulo} — Galería CCPP`;
  }, [id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const n = fotos?.length ?? 0;
  const ir = useCallback((d: number) => setAbierta((k) => (k === null ? k : (k + d + n) % n)), [n]);
  useEffect(() => {
    if (abierta === null) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') ir(1); if (e.key === 'ArrowLeft') ir(-1); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierta, ir]);

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Button component={Link} to="/galeria" startIcon={<ArrowBackIcon />} sx={{ mb: 1 }}>Todos los álbumes</Button>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!album && !error && <Cargando />}
      {album && (
        <>
          <Typography component="h1" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 }, lineHeight: 1.15 }}>{album.titulo}</Typography>
          <Typography color="text.secondary" sx={{ mb: album.descripcion ? 1 : 2 }}>{[album.fecha && fecha(album.fecha), `${n} foto${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</Typography>
          {album.descripcion && <Typography sx={{ mb: 2, whiteSpace: 'pre-line', maxWidth: 760 }}>{album.descripcion}</Typography>}
          {n === 0 && <Typography>Este álbum aún no tiene fotos.</Typography>}
          {/* mosaico: columnas que respetan la forma de cada foto */}
          <Box sx={{ columnCount: { xs: 2, sm: 3, md: 4 }, columnGap: '8px' }}>
            {fotos?.map((f, k) => (
              <Box key={f.id} component="button" onClick={() => setAbierta(k)} aria-label={`Ver foto ${k + 1} de ${n}${f.titulo ? `: ${f.titulo}` : ''}`}
                sx={{ display: 'block', width: '100%', p: 0, mb: '10px', border: 0, cursor: 'zoom-in', breakInside: 'avoid', borderRadius: 1.5, overflow: 'hidden', bgcolor: '#fff', textAlign: 'left', boxShadow: '0 1px 3px rgba(0,0,0,.12)' }}>
                <Box component="img" src={urlPublica(f.path)} alt={f.titulo ?? ''} loading="lazy" sx={{ display: 'block', width: '100%', height: 'auto', bgcolor: 'grey.200' }} />
                {(f.titulo || f.leyenda) && (
                  <Box sx={{ px: 1, py: 0.75 }}>
                    {f.titulo && <Typography sx={{ fontWeight: 800, fontSize: 14, lineHeight: 1.25 }}>{f.titulo}</Typography>}
                    {f.leyenda && <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{f.leyenda}</Typography>}
                  </Box>
                )}
              </Box>
            ))}
          </Box>
        </>
      )}

      <Dialog fullScreen open={abierta !== null} onClose={() => setAbierta(null)} PaperProps={{ sx: { bgcolor: '#111' } }}>
        {abierta !== null && fotos && (
          <Box sx={{ position: 'relative', height: '100%', display: 'grid', placeItems: 'center' }}
            onTouchStart={(e) => { toque.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
              if (toque.current === null) return;
              const dx = e.changedTouches[0].clientX - toque.current;
              if (Math.abs(dx) > 40) ir(dx < 0 ? 1 : -1);
              toque.current = null;
            }}>
            <Box component="img" key={fotos[abierta].id} src={urlPublica(fotos[abierta].path)} alt={`Foto ${abierta + 1} de ${n}`}
              sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', userSelect: 'none' }} draggable={false} />
            <Typography sx={{ position: 'absolute', top: 14, left: 16, color: '#fff', fontWeight: 700 }}>{abierta + 1} / {n}</Typography>
            {(fotos[abierta].titulo || fotos[abierta].leyenda) && (
              <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, px: { xs: 2, md: 10 }, pt: 4, pb: 3, color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,.85))' }}>
                {fotos[abierta].titulo && <Typography sx={{ fontWeight: 800, fontSize: { xs: 18, md: 22 } }}>{fotos[abierta].titulo}</Typography>}
                {fotos[abierta].leyenda && <Typography sx={{ opacity: 0.9, maxWidth: 820 }}>{fotos[abierta].leyenda}</Typography>}
              </Box>
            )}
            <IconButton aria-label="Cerrar" onClick={() => setAbierta(null)} sx={{ position: 'absolute', top: 8, right: 8, color: '#fff', bgcolor: 'rgba(255,255,255,.15)' }}><CloseIcon /></IconButton>
            {n > 1 && (
              <>
                <IconButton aria-label="Foto anterior" onClick={() => ir(-1)} sx={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: '#fff', bgcolor: 'rgba(255,255,255,.15)' }}><ChevronLeftIcon fontSize="large" /></IconButton>
                <IconButton aria-label="Foto siguiente" onClick={() => ir(1)} sx={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: '#fff', bgcolor: 'rgba(255,255,255,.15)' }}><ChevronRightIcon fontSize="large" /></IconButton>
              </>
            )}
          </Box>
        )}
      </Dialog>
    </Container>
  );
}

/** Sección del inicio: los últimos álbumes. */
export function GaleriaInicio({ encabezado }: { encabezado: React.ReactNode }) {
  const [albumes, setAlbumes] = useState<Album[]>([]);
  useEffect(() => { cargarAlbumes(4).then(setAlbumes).catch(() => setAlbumes([])); }, []);
  if (!albumes.length) return null;
  return (
    <Box component="section" id="galeria" aria-label="Galería de fotos" sx={{ bgcolor: '#E1F0F7', py: { xs: 5, md: 7 }, scrollMarginTop: 90 }}>
    <Container maxWidth="lg">
    {encabezado}
    <Stack gap={2}>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {albumes.map((a) => <TarjetaAlbum key={a.id} a={a} />)}
      </Box>
      <Box textAlign="center"><Button component={Link} to="/galeria" variant="outlined" sx={{ fontWeight: 800 }}>Ver toda la galería</Button></Box>
    </Stack>
    </Container>
    </Box>
  );
}
