import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import ShareIcon from '@mui/icons-material/Share';
import CloseIcon from '@mui/icons-material/Close';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import ViewCarouselIcon from '@mui/icons-material/ViewCarousel';
import { Box, Button, Container, Dialog, GlobalStyles, IconButton, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cargando, ErrorCaja, useAviso } from '../../components/comunes';
import PaginaRevista, { ASPECTO_PAGINA, type PaginaRevistaDatos } from '../../components/revista/PaginaRevista';
import { mensajeError } from '../../lib/errores';
import { urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { urlBase } from '../../lib/urlPublica';

type Vuelta = { desde: number; hacia: number; dir: 'sig' | 'ant' } | null;
const DURACION = 650;

/** Página /revista: el visor completo (enlace directo a páginas, imprimir). */
export default function Revista() {
  return <VisorRevista completa />;
}

/**
 * Visor de la revista. `completa`: en su propia página (guarda la página en la dirección y permite imprimir);
 * si no, va incrustado (por ejemplo al final del inicio) y el PDF se descarga desde /revista.
 */
export function VisorRevista({ completa = false, sinTitulo = false }: { completa?: boolean; sinTitulo?: boolean }) {
  const avisar = useAviso();
  const [params, setParams] = useSearchParams();
  const [paginas, setPaginas] = useState<PaginaRevistaDatos[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(() => (completa ? Math.max(0, Number(params.get('p') ?? 1) - 1) : 0));
  const [vuelta, setVuelta] = useState<Vuelta>(null);
  const toque = useRef<number | null>(null);
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [completo, setCompleto] = useState(false);

  const cargar = async () => {
    setError(null);
    const { data, error: e } = await supabase.from('revista_paginas')
      .select('id, orden, tipo, color, etiqueta, titulo, texto, destacado, cita, fotos, activa')
      .eq('activa', true).order('orden').order('created_at');
    if (e) setError(mensajeError(e)); else setPaginas(data as PaginaRevistaDatos[]);
  };
  useEffect(() => { void cargar(); }, []);

  // Si la revista es sólo de imágenes (por ejemplo, un tríptico), la página toma la forma de esas imágenes.
  const [aspecto, setAspecto] = useState(ASPECTO_PAGINA);
  useEffect(() => {
    if (!paginas?.length || !paginas.every((x) => x.tipo === 'imagen' && x.fotos[0])) { setAspecto(ASPECTO_PAGINA); return; }
    let vivo = true;
    const img = new Image();
    img.onload = () => { if (vivo && img.naturalWidth && img.naturalHeight) setAspecto(Math.min(1.6, Math.max(0.4, img.naturalWidth / img.naturalHeight))); };
    img.src = urlPublica(paginas[0].fotos[0]) ?? "";
    return () => { vivo = false; };
  }, [paginas]);

  const n = paginas?.length ?? 0;
  // Tríptico subido como 6 imágenes: se pueden volver a unir sus dos caras tal como se imprimieron.
  const caras = paginas && n === 6 && paginas.every((x) => x.tipo === 'imagen' && x.fotos[0])
    ? [
      { nombre: 'Por fuera', partes: [paginas[4], paginas[5], paginas[0]] },
      { nombre: 'Por dentro', partes: [paginas[1], paginas[2], paginas[3]] },
    ]
    : null;
  const actual = Math.min(i, Math.max(0, n - 1));

  const ir = useCallback((hacia: number) => {
    if (vuelta || hacia < 0 || hacia >= n || hacia === actual) return;
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducido || Math.abs(hacia - actual) > 1) { setI(hacia); return; }
    setVuelta({ desde: actual, hacia, dir: hacia > actual ? 'sig' : 'ant' });
    window.setTimeout(() => { setI(hacia); setVuelta(null); }, DURACION);
  }, [vuelta, n, actual]);

  // la página actual queda en la dirección, para compartir una página puntual
  useEffect(() => {
    if (!n || !completa) return;
    const p = String(actual + 1);
    if (params.get('p') !== p) setParams({ p }, { replace: true });
  }, [actual, n, params, setParams, completa]);

  useEffect(() => {
    if (!completa) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') ir(actual + 1);
      if (e.key === 'ArrowLeft') ir(actual - 1);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ir, actual, completa]);

  useEffect(() => {
    if (completa && paginas?.length && params.get('imprimir') === '1') {
      const t = window.setTimeout(() => window.print(), 900);
      return () => window.clearTimeout(t);
    }
  }, [completa, paginas, params]);

  const compartir = async () => {
    const url = `${urlBase()}/revista`;
    const texto = 'Revista del Centro de Padres El Sol: actividades y aportes al colegio';
    if (navigator.share) { try { await navigator.share({ title: 'Revista CCPP', text: texto, url }); } catch { /* cancelado */ } return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto}: ${url}`)}`, '_blank', 'noopener');
    avisar('Abriendo WhatsApp…');
  };

  if (error) return completa ? <Container sx={{ py: 3 }}><ErrorCaja error={error} onReintentar={cargar} /></Container> : null;
  if (!paginas) return completa ? <Cargando /> : null;
  if (n === 0) return completa ? <Container sx={{ py: 4 }}><Typography>La revista estará disponible pronto.</Typography></Container> : null;

  const debajo = vuelta ? (vuelta.dir === 'sig' ? vuelta.hacia : vuelta.desde) : actual;
  const encima = vuelta ? (vuelta.dir === 'sig' ? vuelta.desde : vuelta.hacia) : null;

  return (
    <Box className="revista-raiz" component="section" aria-label="Revista CCPP" sx={completa ? { py: { xs: 2, sm: 3 }, px: 1.5 } : { py: 1 }}>
      {completa && <GlobalStyles styles={{
        '@keyframes revistaSig': { from: { transform: 'rotateY(0deg)', filter: 'brightness(1)' }, to: { transform: 'rotateY(-115deg)', filter: 'brightness(.55)' } },
        '@keyframes revistaAnt': { from: { transform: 'rotateY(-115deg)', filter: 'brightness(.55)' }, to: { transform: 'rotateY(0deg)', filter: 'brightness(1)' } },
        '@page': { size: 'A5 portrait', margin: 0 },
        '@media print': {
          'header, footer, .no-imprimir': { display: 'none !important' },
          '.revista-visor': { display: 'none !important' },
          '.revista-impresion': { display: 'block !important' },
          body: { background: '#fff !important', margin: 0 },
          '.revista-raiz, main': { padding: '0 !important', margin: '0 !important' },
        },
      }} />}
      {!completa && <GlobalStyles styles={{
        '@keyframes revistaSig': { from: { transform: 'rotateY(0deg)', filter: 'brightness(1)' }, to: { transform: 'rotateY(-115deg)', filter: 'brightness(.55)' } },
        '@keyframes revistaAnt': { from: { transform: 'rotateY(-115deg)', filter: 'brightness(.55)' }, to: { transform: 'rotateY(0deg)', filter: 'brightness(1)' } },
      }} />}

      <Box className="revista-visor" sx={{ mx: 'auto', maxWidth: 560 }}>
        {!sinTitulo && <Typography component={completa ? 'h1' : 'h2'} sx={{ fontFamily: '"Archivo Black", system-ui', fontSize: { xs: 22, sm: 28 }, textAlign: 'center', mb: 0.5 }}>Revista CCPP</Typography>}
        <Typography color="text.secondary" textAlign="center" sx={{ mb: 2, fontSize: 14 }}>
          Deslice con el dedo o use las flechas para pasar las páginas
        </Typography>

        <Box sx={{
          // ancho que deja la página completa a la vista: limitado por el ancho y por el alto de la pantalla
          width: `min(100%, 560px, calc((100vh - ${completa ? 250 : 200}px) * ${aspecto.toFixed(4)}))`,
          '@supports (height: 100svh)': { width: `min(100%, 560px, calc((100svh - ${completa ? 250 : 200}px) * ${aspecto.toFixed(4)}))` },
          minWidth: 'min(100%, 240px)', mx: 'auto',
        }}>
        <Box
          role="region" aria-roledescription="revista" aria-label={`Página ${actual + 1} de ${n}`}
          onTouchStart={(e) => { toque.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (toque.current === null) return;
            const dx = e.changedTouches[0].clientX - toque.current;
            if (Math.abs(dx) > 40) ir(actual + (dx < 0 ? 1 : -1));
            toque.current = null;
          }}
          sx={{ position: 'relative', perspective: '1800px', borderRadius: 1, boxShadow: '0 10px 30px rgba(0,0,0,.22), 0 2px 6px rgba(0,0,0,.12)', '&::after': { content: '""', position: 'absolute', top: 0, bottom: 0, left: 0, width: 14, background: 'linear-gradient(90deg, rgba(0,0,0,.18), transparent)', pointerEvents: 'none', zIndex: 3 } }}
        >
          <Box key={`d${debajo}`} aria-live="polite"><PaginaRevista p={paginas[debajo]} numero={debajo + 1} total={n} aspecto={aspecto} /></Box>
          {encima !== null && vuelta && (
            <Box sx={{ position: 'absolute', inset: 0, zIndex: 2, transformOrigin: 'left center', backfaceVisibility: 'hidden', animation: `${vuelta.dir === 'sig' ? 'revistaSig' : 'revistaAnt'} ${DURACION}ms ease-in-out forwards`, boxShadow: '4px 0 18px rgba(0,0,0,.25)' }}>
              <PaginaRevista p={paginas[encima]} numero={encima + 1} total={n} enlaces={false} aspecto={aspecto} />
            </Box>
          )}
        </Box>
        </Box>

        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 2 }} className="no-imprimir">
          <IconButton aria-label="Página anterior" onClick={() => ir(actual - 1)} disabled={actual === 0} sx={{ bgcolor: 'background.paper', boxShadow: 1 }}><ChevronLeftIcon /></IconButton>
          <Stack direction="row" gap={0.75} flexWrap="wrap" justifyContent="center" sx={{ mx: 1 }}>
            {paginas.map((pg, k) => (
              <Box key={pg.id} component="button" aria-label={`Ir a la página ${k + 1}`} aria-current={k === actual} onClick={() => ir(k)}
                sx={{ width: k === actual ? 20 : 9, height: 9, p: 0, border: 0, borderRadius: 5, cursor: 'pointer', bgcolor: k === actual ? 'primary.main' : 'grey.400', transition: 'width .3s' }} />
            ))}
          </Stack>
          <IconButton aria-label="Página siguiente" onClick={() => ir(actual + 1)} disabled={actual === n - 1} sx={{ bgcolor: 'background.paper', boxShadow: 1 }}><ChevronRightIcon /></IconButton>
        </Stack>
        <Typography textAlign="center" color="text.secondary" sx={{ mt: 1, fontSize: 14 }}>Página {actual + 1} de {n}</Typography>

        <Stack direction="row" gap={1} justifyContent="center" flexWrap="wrap" sx={{ mt: 1.5 }} className="no-imprimir">
          {paginas[actual].tipo === 'imagen' && paginas[actual].fotos[0] && (
            <Button variant="contained" startIcon={<ZoomInIcon />} onClick={() => { setZoom(1); setAmpliada(paginas[actual].fotos[0]); }}>Ampliar para leer</Button>
          )}
          {caras && (
            <Button variant="contained" color="secondary" startIcon={<ViewCarouselIcon />} onClick={() => { setZoom(1); setCompleto(true); }}>Ver tríptico completo</Button>
          )}
        </Stack>
        <Stack direction="row" gap={1} justifyContent="center" sx={{ mt: 2 }} className="no-imprimir">
          <Button variant="outlined" startIcon={<ShareIcon />} onClick={compartir}>Compartir</Button>
          {completa
            ? <Button variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => window.print()}>Descargar PDF</Button>
            : <Button variant="outlined" startIcon={<PictureAsPdfIcon />} href="/revista?imprimir=1" target="_blank">Descargar PDF</Button>}
        </Stack>
      </Box>

      <Dialog fullScreen open={!!ampliada} onClose={() => setAmpliada(null)} PaperProps={{ sx: { bgcolor: '#222' } }}>
        <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ position: 'fixed', top: 8, right: 8, zIndex: 2 }}>
          <IconButton aria-label="Alejar" onClick={() => setZoom((z) => Math.max(1, z - 0.75))} disabled={zoom <= 1} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><ZoomOutIcon /></IconButton>
          <IconButton aria-label="Acercar" onClick={() => setZoom((z) => Math.min(3.25, z + 0.75))} disabled={zoom >= 3.25} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><ZoomInIcon /></IconButton>
          <IconButton aria-label="Cerrar" onClick={() => setAmpliada(null)} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><CloseIcon /></IconButton>
        </Stack>
        <Box sx={{ overflow: 'auto', height: '100%', p: 1, pt: 7 }}>
          {ampliada && <Box component="img" src={urlPublica(ampliada)} alt="Página ampliada" sx={{ display: 'block', mx: 'auto', width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 900 : 'none' }} />}
        </Box>
      </Dialog>

      <Dialog fullScreen open={completo} onClose={() => setCompleto(false)} PaperProps={{ sx: { bgcolor: '#222' } }}>
        <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ position: 'fixed', top: 8, right: 8, zIndex: 2 }}>
          <IconButton aria-label="Alejar" onClick={() => setZoom((z) => Math.max(1, z - 0.75))} disabled={zoom <= 1} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><ZoomOutIcon /></IconButton>
          <IconButton aria-label="Acercar" onClick={() => setZoom((z) => Math.min(3.25, z + 0.75))} disabled={zoom >= 3.25} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><ZoomInIcon /></IconButton>
          <IconButton aria-label="Cerrar" onClick={() => setCompleto(false)} sx={{ bgcolor: 'rgba(255,255,255,.9)', '&:hover': { bgcolor: '#fff' } }}><CloseIcon /></IconButton>
        </Stack>
        <Box sx={{ overflow: 'auto', height: '100%', p: 1.5, pt: 8 }}>
          {caras?.map((cara) => (
            <Box key={cara.nombre} sx={{ mb: 3, width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 1400 : 'none', mx: 'auto' }}>
              <Typography sx={{ color: '#fff', fontWeight: 700, mb: 1 }}>{cara.nombre}</Typography>
              <Box role="img" aria-label={`Tríptico ${cara.nombre.toLowerCase()}`} sx={{ display: 'flex', boxShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
                {cara.partes.map((pg) => <Box key={pg.id} component="img" src={urlPublica(pg.fotos[0])} alt="" sx={{ display: 'block', width: '33.3334%', height: 'auto' }} />)}
              </Box>
            </Box>
          ))}
          <Typography sx={{ color: 'rgba(255,255,255,.7)', textAlign: 'center', fontSize: 14 }}>Use los botones de lupa para acercar y deslice para recorrerlo.</Typography>
        </Box>
      </Dialog>

      {/* versión para imprimir / guardar como PDF: todas las páginas, una por hoja */}
      {completa && <Box className="revista-impresion" sx={{ display: 'none' }}>
        {paginas.map((pg, k) => (
          <Box key={pg.id} sx={{ width: `${Math.min(146, 206 * aspecto).toFixed(1)}mm`, mx: 'auto', breakInside: 'avoid', ...(k < n - 1 ? { breakAfter: 'page', pageBreakAfter: 'always' } : {}) }}>
            <PaginaRevista p={pg} numero={k + 1} total={n} enlaces={false} aspecto={aspecto} />
          </Box>
        ))}
      </Box>}
    </Box>
  );
}
