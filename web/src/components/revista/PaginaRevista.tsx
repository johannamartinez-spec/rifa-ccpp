import '@fontsource/archivo-black/400.css';
import '@fontsource/caveat/700.css';
import { Box } from '@mui/material';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { urlPublica } from '../../lib/formato';

export type ColorRevista = 'rosa' | 'celeste' | 'amarillo' | 'verde';
export interface PaginaRevistaDatos {
  id: string;
  orden: number;
  tipo: 'portada' | 'actividad' | 'contraportada' | 'imagen';
  color: ColorRevista;
  etiqueta: string | null;
  titulo: string;
  texto: string | null;
  destacado: string | null;
  cita: string | null;
  fotos: string[];
  activa: boolean;
}

/** Colores tomados del tríptico del CCPP. */
export const COLORES: Record<ColorRevista, { fondo: string; suave: string; nombre: string }> = {
  rosa: { fondo: '#EC8A93', suave: '#FBE3E5', nombre: 'Rosado' },
  celeste: { fondo: '#6CB2D3', suave: '#E1F0F7', nombre: 'Celeste' },
  amarillo: { fondo: '#F0C419', suave: '#FCF3CF', nombre: 'Amarillo' },
  verde: { fondo: '#9DC56F', suave: '#EAF3DF', nombre: 'Verde' },
};

const TITULAR = '"Archivo Black", system-ui, sans-serif';
const MANUSCRITA = '"Caveat", cursive';
const PAPEL = '#FCFBF6';
const TINTA = '#1d1d1b';
/** Borde "recortado a mano", como los recuadros del tríptico. */
const RECORTE = '14px 34px 18px 28px / 26px 14px 30px 16px';

/** Texto con párrafos y viñetas ("- " o "• " al inicio de la línea). */
function Texto({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => {
    if (lista.length) bloques.push(<ul key={`l${bloques.length}`}>{lista.map((l, k) => <li key={k}>{l}</li>)}</ul>);
    lista = [];
  };
  for (const linea of texto.split('\n')) {
    const t = linea.trim();
    if (/^[-•✓✔]\s+/.test(t)) { lista.push(t.replace(/^[-•✓✔]\s+/, '')); continue; }
    cerrarLista();
    if (t) bloques.push(<p key={`p${bloques.length}`}>{t}</p>);
  }
  cerrarLista();
  return <>{bloques}</>;
}

/** Sol sonriente, dibujo propio. */
function Sol({ tam }: { tam: string }) {
  const rayos = Array.from({ length: 12 }, (_, k) => k * 30);
  return (
    <Box component="svg" viewBox="0 0 100 100" aria-hidden sx={{ width: tam, height: tam, display: 'block' }}>
      {rayos.map((a) => <polygon key={a} points="50,2 56,20 44,20" fill="#F6A21B" transform={`rotate(${a} 50 50)`} />)}
      <circle cx="50" cy="50" r="31" fill="#FBD93A" stroke="#F6A21B" strokeWidth="3" />
      <path d="M37 47 q3 -5 6 0 M57 47 q3 -5 6 0" stroke={TINTA} strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M43 57 q7 7 14 0" stroke={TINTA} strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="35" cy="56" r="4.5" fill="#F7A9B2" /><circle cx="65" cy="56" r="4.5" fill="#F7A9B2" />
    </Box>
  );
}

function Foto({ path, sx }: { path: string; sx: object }) {
  return <Box component="img" src={urlPublica(path)} alt="" loading="lazy" draggable={false}
    sx={{ position: 'absolute', objectFit: 'cover', boxShadow: '0 0.6cqw 1.6cqw rgba(0,0,0,.25)', border: '1cqw solid #fff', bgcolor: '#eee', ...sx }} />;
}

/** Collage de fotos: círculos y recuadros superpuestos, como en el tríptico. */
function Collage({ fotos }: { fotos: string[] }) {
  const n = fotos.length;
  if (n === 1) return <Foto path={fotos[0]} sx={{ inset: '2% 4%', width: '92%', height: '96%', borderRadius: '4cqw', transform: 'rotate(-1.5deg)' }} />;
  if (n === 2) return (
    <>
      <Foto path={fotos[0]} sx={{ left: '2%', top: '4%', width: '60%', height: '88%', borderRadius: '4cqw', transform: 'rotate(-2deg)' }} />
      <Foto path={fotos[1]} sx={{ right: '2%', top: '14%', width: '44%', aspectRatio: '1', borderRadius: '50%' }} />
    </>
  );
  const resto = fotos.slice(1, 6);
  return (
    <>
      <Foto path={fotos[0]} sx={{ left: '1%', top: '3%', width: '58%', height: '92%', borderRadius: '4cqw', transform: 'rotate(-2deg)' }} />
      {resto.map((f, k) => {
        const pos = [
          { right: '18%', top: '0%' }, { right: '0%', top: '30%' }, { right: '20%', top: '52%' },
          { right: '2%', top: '0%' }, { right: '1%', top: '66%' },
        ][k];
        const tam = resto.length <= 2 ? '30%' : '24%';
        return <Foto key={f} path={f} sx={{ ...pos, width: tam, aspectRatio: '1', borderRadius: '50%', zIndex: k + 1 }} />;
      })}
    </>
  );
}

const estiloTexto = {
  fontSize: '3.7cqw', lineHeight: 1.42, color: TINTA,
  '& p': { m: 0, mb: '1.6cqw' },
  '& ul': { m: 0, mb: '1.6cqw', pl: '4.6cqw' },
  '& li': { mb: '0.9cqw' },
};

/** Achica la letra cuando el texto es largo, para que quepa en la página. */
function tamTexto(texto: string | null, normal: string, conFotos = false) {
  const n = (texto?.length ?? 0) * (conFotos ? 1.8 : 1);
  return n > 1000 ? '2.6cqw' : n > 850 ? '2.85cqw' : n > 650 ? '3.2cqw' : normal;
}

function Pie({ numero, total, claro = false }: { numero?: number; total?: number; claro?: boolean }) {
  return (
    <Box sx={{ position: 'absolute', left: '5%', right: '5%', bottom: '2.2%', display: 'flex', justifyContent: 'space-between', fontSize: '2.6cqw', fontWeight: 700, color: claro ? '#fff' : 'rgba(0,0,0,.45)' }}>
      <span>CCPP El Sol</span>
      {numero !== undefined && <span>{numero}{total ? ` / ${total}` : ''}</span>}
    </Box>
  );
}

/**
 * Una página de la revista. Todo se mide en "cqw" (porcentaje del ancho de la página),
 * así la misma página se ve igual en el celular, en el computador, en miniatura y al imprimir.
 */
/** Proporción normal de la página (ancho / alto). */
export const ASPECTO_PAGINA = 3 / 4.25;

export default function PaginaRevista({ p, numero, total, enlaces = true, aspecto = ASPECTO_PAGINA }: { p: PaginaRevistaDatos; numero?: number; total?: number; enlaces?: boolean; aspecto?: number }) {
  const c = COLORES[p.color] ?? COLORES.celeste;
  const base = { containerType: 'inline-size', position: 'relative', width: '100%', aspectRatio: String(aspecto), overflow: 'hidden', bgcolor: PAPEL, color: TINTA, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', userSelect: 'none' } as const;

  if (p.tipo === 'imagen') {
    // página hecha de una imagen (por ejemplo, una parte del tríptico): se ve completa, sin recortes
    const f = p.fotos[0];
    return (
      <Box sx={{ ...base, bgcolor: c.suave }}>
        {f && <Box aria-hidden sx={{ position: 'absolute', inset: '-8%', backgroundImage: `url(${urlPublica(f)})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(18px) brightness(.9)', opacity: 0.7 }} />}
        {f
          ? <Box component="img" src={urlPublica(f)} alt={p.titulo} draggable={false} sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0.8cqw 2cqw rgba(0,0,0,.3))' }} />
          : <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '4cqw', color: 'rgba(0,0,0,.5)', p: '8cqw', textAlign: 'center' }}>Agregue una imagen a esta página</Box>}
      </Box>
    );
  }

  if (p.tipo === 'portada') {
    const largo = p.titulo.length;
    return (
      <Box sx={{ ...base, bgcolor: c.fondo }}>
        <Box sx={{ position: 'absolute', left: '7%', right: '7%', top: '9%', bottom: '5%', bgcolor: '#F1F1EE', borderRadius: '1.5cqw' }} />
        <Box sx={{ position: 'absolute', inset: 0, pt: '13%', pb: '8%', px: '12%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <Box sx={{ position: 'relative', width: '100%', height: '28%', flexShrink: 0, mb: '4cqw' }}>
            {p.fotos[0]
              ? <Foto path={p.fotos[0]} sx={{ left: '-14%', top: 0, width: '88%', height: '100%', borderRadius: '1cqw', transform: 'rotate(-2deg)' }} />
              : <Box sx={{ position: 'absolute', left: '-4%', top: '6%', width: '70%', height: '88%', borderRadius: '50% 45% 55% 40%', bgcolor: c.suave }} />}
          </Box>
          <Box sx={{ fontFamily: TITULAR, fontSize: largo > 34 ? '7.2cqw' : '8.6cqw', lineHeight: 1.08, textTransform: 'uppercase', letterSpacing: '0.02em' }}>{p.titulo}</Box>
          {p.cita && <Box sx={{ fontFamily: MANUSCRITA, fontSize: '6.2cqw', lineHeight: 1.1, mt: '2.5cqw' }}>“{p.cita}”</Box>}
          {p.texto && <Box sx={{ ...estiloTexto, fontSize: '3.1cqw', mt: '2.5cqw', color: 'rgba(0,0,0,.7)', '& p': { m: 0 } }}><Texto texto={p.texto} /></Box>}
          <Box sx={{ flex: 1 }} />
          <Box sx={{ alignSelf: 'flex-start', textAlign: 'left', fontSize: '2.5cqw', fontWeight: 800, lineHeight: 1.25, textTransform: 'uppercase' }}>
            Colegio Artístico<br />Sol del Illimani<br /><span style={{ fontWeight: 600 }}>Centro de Padres</span>
          </Box>
        </Box>
        <Box sx={{ position: 'absolute', right: '-4%', top: '-3%' }}><Sol tam="32cqw" /></Box>
        {p.etiqueta && (
          <Box sx={{ position: 'absolute', right: '-2%', bottom: '7%', bgcolor: '#F0C419', px: '6cqw', py: '1.4cqw', transform: 'rotate(-4deg)', fontFamily: TITULAR, fontSize: '5.8cqw', boxShadow: '0 0.5cqw 1cqw rgba(0,0,0,.15)' }}>{p.etiqueta}</Box>
        )}
      </Box>
    );
  }

  if (p.tipo === 'contraportada') {
    return (
      <Box sx={{ ...base, bgcolor: c.fondo }}>
        <Box sx={{ position: 'absolute', left: '6%', right: '6%', top: '5%', bottom: '7%', bgcolor: '#F1F1EE', borderRadius: '1.5cqw', p: '6cqw', pt: '7cqw', display: 'flex', flexDirection: 'column' }}>
          {p.cita && (
            <Box sx={{ alignSelf: 'flex-start', bgcolor: '#F0C419', px: '4cqw', py: '1.4cqw', transform: 'rotate(-4deg)', fontFamily: TITULAR, fontSize: '3.9cqw', mb: '4cqw', ml: '-2cqw', boxShadow: '0 0.5cqw 1cqw rgba(0,0,0,.15)' }}>“{p.cita}”</Box>
          )}
          <Box sx={{ fontFamily: TITULAR, fontSize: '6cqw', lineHeight: 1.12, mb: '2.5cqw' }}>{p.titulo}</Box>
          <Box sx={{ ...estiloTexto, fontSize: tamTexto(p.texto, '3.25cqw'), flex: 1, minHeight: 0, overflow: 'auto' }}>{p.texto && <Texto texto={p.texto} />}</Box>
          {p.destacado && <Box sx={{ fontFamily: TITULAR, fontSize: '4.6cqw', my: '2.5cqw' }}>{p.destacado}</Box>}
          {enlaces && (
            <Box component={Link} to="/socios/solicitar" className="no-imprimir"
              sx={{ alignSelf: 'flex-start', bgcolor: TINTA, color: '#fff', textDecoration: 'none', fontWeight: 800, fontSize: '3.6cqw', px: '5cqw', py: '2.2cqw', borderRadius: '10cqw' }}
              onClick={(e) => e.stopPropagation()}>
              Quiero ser socio
            </Box>
          )}
          <Box sx={{ fontFamily: MANUSCRITA, fontSize: '5.2cqw', textAlign: 'right', mt: '2cqw' }}>“El sol lo hacemos todas y todos”</Box>
        </Box>
        <Pie claro numero={numero} total={total} />
      </Box>
    );
  }

  const conFotos = p.fotos.length > 0;
  return (
    <Box sx={{ ...base }}>
      {/* manchas de color decorativas */}
      <Box sx={{ position: 'absolute', right: '-12%', top: '-8%', width: '42%', aspectRatio: '1', borderRadius: '50%', bgcolor: c.suave }} />
      {!conFotos && <Box sx={{ position: 'absolute', left: '-10%', bottom: '-10%', width: '55%', aspectRatio: '1', borderRadius: '45% 55% 40% 60%', bgcolor: c.suave }} />}
      <Box sx={{ position: 'absolute', inset: 0, p: '6cqw', pb: '8cqw', display: 'flex', flexDirection: 'column' }}>
        {p.etiqueta && <Box sx={{ fontFamily: TITULAR, fontSize: '3.2cqw', letterSpacing: '0.08em', textTransform: 'uppercase', mb: '2cqw', borderBottom: `0.8cqw solid ${c.fondo}`, alignSelf: 'flex-start', pb: '0.4cqw' }}>{p.etiqueta}</Box>}
        <Box sx={{ bgcolor: c.fondo, borderRadius: RECORTE, px: '4.5cqw', py: '3cqw', transform: 'rotate(-0.8deg)', alignSelf: 'stretch', mb: '3cqw' }}>
          <Box component="h2" sx={{ m: 0, fontFamily: TITULAR, fontWeight: 400, fontSize: p.titulo.length > 32 ? '5.4cqw' : '6.6cqw', lineHeight: 1.1 }}>{p.titulo}</Box>
        </Box>
        <Box sx={{ ...estiloTexto, flex: 1, minHeight: 0, overflow: 'auto', pr: '1cqw', fontSize: !conFotos && (p.texto?.length ?? 0) < 600 ? '4.2cqw' : tamTexto(p.texto, estiloTexto.fontSize, conFotos) }}>
          {p.texto && <Texto texto={p.texto} />}
        </Box>
        {p.destacado && (
          <Box sx={{ alignSelf: 'flex-end', bgcolor: p.color === 'amarillo' ? '#fff' : '#F0C419', px: '3.6cqw', py: '1.4cqw', my: '2cqw', transform: 'rotate(2deg)', fontFamily: TITULAR, fontSize: '3.6cqw', boxShadow: '0 0.5cqw 1cqw rgba(0,0,0,.15)', maxWidth: '85%' }}>{p.destacado}</Box>
        )}
        {p.cita && <Box sx={{ fontFamily: MANUSCRITA, fontSize: '5.4cqw', lineHeight: 1.1, my: '1.5cqw' }}>“{p.cita}”</Box>}
        {conFotos && <Box sx={{ position: 'relative', height: '37%', flexShrink: 0, mt: '1cqw' }}><Collage fotos={p.fotos} /></Box>}
      </Box>
      <Pie numero={numero} total={total} />
    </Box>
  );
}
