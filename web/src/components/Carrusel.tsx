import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Box, IconButton, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { urlPublica } from '../lib/formato';
import { supabase } from '../lib/supabase';

export interface FotoPortada { id: string; path: string; titulo: string | null; orden: number; activa: boolean }

/** Carrusel de fotos de la portada: avanza solo cada 6 s, se puede deslizar con el dedo. */
export default function Carrusel() {
  const [fotos, setFotos] = useState<FotoPortada[]>([]);
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const toque = useRef<number | null>(null);

  useEffect(() => {
    supabase.from('fotos_portada').select('id, path, titulo, orden, activa').eq('activa', true)
      .order('orden').order('created_at').then(({ data }) => setFotos((data ?? []) as FotoPortada[]));
  }, []);

  const n = fotos.length;
  const ir = (d: number) => setI((v) => (v + d + n) % n);

  useEffect(() => {
    const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (n < 2 || pausa || reducido) return;
    const t = window.setInterval(() => setI((v) => (v + 1) % n), 6000);
    return () => window.clearInterval(t);
  }, [n, pausa]);

  if (n === 0) return null;
  const actual = fotos[Math.min(i, n - 1)];

  return (
    <Box
      component="section" aria-roledescription="carrusel" aria-label="Fotos del Centro de Padres"
      onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)}
      onTouchStart={(e) => { toque.current = e.touches[0].clientX; setPausa(true); }}
      onTouchEnd={(e) => {
        if (toque.current !== null) {
          const dx = e.changedTouches[0].clientX - toque.current;
          if (Math.abs(dx) > 40) ir(dx < 0 ? 1 : -1);
        }
        toque.current = null;
      }}
      sx={{ position: 'relative', borderRadius: 3, overflow: 'hidden', mb: 3, bgcolor: 'grey.200', aspectRatio: { xs: '4 / 3', sm: '16 / 7' } }}
    >
      {fotos.map((f, k) => (
        <Box key={f.id} aria-hidden={k !== i} sx={{ position: 'absolute', inset: 0, opacity: k === i ? 1 : 0, transition: 'opacity .6s', overflow: 'hidden' }}>
          {/* fondo: la misma foto ampliada y difuminada, para rellenar los costados sin recortar la foto */}
          <Box aria-hidden sx={{ position: 'absolute', inset: '-10%', backgroundImage: `url(${urlPublica(f.path)})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(24px) brightness(.85)' }} />
          <Box component="img" src={urlPublica(f.path)} alt={f.titulo ?? 'Foto del Centro de Padres'} loading={k === 0 ? 'eager' : 'lazy'}
            sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
        </Box>
      ))}
      {actual.titulo && (
        <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, p: 2, pb: n > 1 ? 4 : 2, background: 'linear-gradient(transparent, rgba(0,0,0,.65))' }}>
          <Typography sx={{ color: '#fff', fontWeight: 700, fontSize: { xs: 16, sm: 20 } }} aria-live="polite">{actual.titulo}</Typography>
        </Box>
      )}
      {n > 1 && (
        <>
          <IconButton aria-label="Foto anterior" onClick={() => ir(-1)} sx={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', bgcolor: 'rgba(255,255,255,.8)', '&:hover': { bgcolor: '#fff' } }}><ChevronLeftIcon /></IconButton>
          <IconButton aria-label="Foto siguiente" onClick={() => ir(1)} sx={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', bgcolor: 'rgba(255,255,255,.8)', '&:hover': { bgcolor: '#fff' } }}><ChevronRightIcon /></IconButton>
          <Box sx={{ position: 'absolute', bottom: 10, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 0.75 }}>
            {fotos.map((f, k) => (
              <Box key={f.id} component="button" aria-label={`Ver foto ${k + 1} de ${n}`} aria-current={k === i} onClick={() => setI(k)}
                sx={{ width: k === i ? 22 : 10, height: 10, p: 0, border: 0, borderRadius: 5, cursor: 'pointer', bgcolor: k === i ? '#fff' : 'rgba(255,255,255,.6)', transition: 'width .3s' }} />
            ))}
          </Box>
        </>
      )}
    </Box>
  );
}
