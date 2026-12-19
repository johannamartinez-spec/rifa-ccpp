import CheckroomIcon from '@mui/icons-material/Checkroom';
import EventIcon from '@mui/icons-material/Event';
import PersonIcon from '@mui/icons-material/Person';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FlagIcon from '@mui/icons-material/Flag';
import InstagramIcon from '@mui/icons-material/Instagram';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import PhoneIcon from '@mui/icons-material/Phone';
import ScheduleIcon from '@mui/icons-material/Schedule';
import VisibilityIcon from '@mui/icons-material/Visibility';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import { Box, Button, Card, CardActionArea, Collapse, CardContent, CardMedia, Chip, Container, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Carrusel from '../../components/Carrusel';
import { VisorRevista } from './Revista';
import { GaleriaInicio } from './Galeria';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { ESTADO_RIFA } from '../../lib/estados';
import { clp, fechaLarga, urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { useConfigPublica } from '../../lib/configPublica';
import { esTelefono } from '../../components/LayoutPublico';
import type { Rifa } from '../../lib/tipos';

const AMARILLO = '#F0C419';
const TITULAR = '"Archivo Black", system-ui, sans-serif';

export default function Inicio() {
  const cfg = useConfigPublica();
  const [verAnteriores, setVerAnteriores] = useState(false);
  const [rifas, setRifas] = useState<Rifa[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = async () => {
    setError(null);
    const { data, error: e } = await supabase.from('rifas').select('*').neq('estado', 'borrador').eq('oculta', false).order('fecha_sorteo', { ascending: false });
    if (e) setError(mensajeError(e));
    else setRifas(data as Rifa[]);
  };
  useEffect(() => { void cargar(); }, []);

  const activas = rifas?.filter((r) => r.estado === 'activa') ?? [];
  const otras = rifas?.filter((r) => r.estado !== 'activa') ?? [];

  const valores = (cfg['portada.valores'] || '').split('\n').map((v) => v.trim()).filter(Boolean);
  const nombre = cfg['institucion.centro_padres'] || 'Centro de Padres';
  const insta = cfg['institucion.instagram']?.replace(/^@/, '').trim();
  const fono = cfg['institucion.whatsapp']?.replace(/\D/g, '');

  return (
    <>
      {/* 1. Portada: galería de fotos corriendo con el nombre y el lema */}
      <Carrusel heroe>
        <Container maxWidth="lg" sx={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: { xs: 'flex-end', md: 'center' }, pb: { xs: 9, md: 4 } }}>
          <Box sx={{ maxWidth: 640, color: '#fff' }}>
            <Typography sx={{ fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: { xs: 12, md: 14 }, mb: 1, display: 'flex', alignItems: 'center', gap: 1, textShadow: '0 1px 4px rgba(0,0,0,.5)' }}>
              <Box component="span" sx={{ width: 36, height: 3, bgcolor: AMARILLO, display: 'inline-block' }} />{cfg['institucion.colegio']}
            </Typography>
            <Typography component="h1" sx={{ fontFamily: TITULAR, fontSize: { xs: 30, sm: 40, md: 52 }, lineHeight: 1.05, textShadow: '0 2px 12px rgba(0,0,0,.45)' }}>{nombre}</Typography>
            {cfg['portada.lema'] && <Typography sx={{ fontFamily: '"Caveat", cursive', fontSize: { xs: 26, md: 34 }, mt: 1, color: AMARILLO, textShadow: '0 2px 8px rgba(0,0,0,.5)' }}>“{cfg['portada.lema']}”</Typography>}
          </Box>
        </Container>
      </Carrusel>

      {/* 2. Accesos rápidos */}
      <Container maxWidth="lg" sx={{ mt: { xs: -3, md: -6 }, position: 'relative', zIndex: 1 }}>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
          {([
            ['/#rifas', <ConfirmationNumberIcon key="r" />, 'Rifas', 'Elige tus números', '#EC8A93'],
            ['/tienda', <CheckroomIcon key="u" />, 'Uniformes', 'Poleras piqué y polo', '#6CB2D3'],
            ['/aportar', <VolunteerActivismIcon key="a" />, 'Aportar $', 'El monto que quieras', '#F0C419'],
            ['/socios', <PersonIcon key="s" />, 'Pagar cuota', 'Portal de socios', '#9DC56F'],
          ] as [string, React.ReactNode, string, string, string][]).map(([a, ic, t, d, color]) => (
            <Card key={t} sx={{ bgcolor: color, color: '#1d1d1b', borderRadius: '18px 30px 16px 26px / 24px 14px 28px 16px', boxShadow: '0 8px 22px rgba(0,0,0,.14)' }}>
              <CardActionArea component={Link} to={a} sx={{ height: '100%', p: { xs: 1.75, md: 2.5 } }}>
                <Box sx={{ display: 'flex', mb: 1, '& svg': { fontSize: { xs: 30, md: 40 } } }}>{ic}</Box>
                <Typography sx={{ fontFamily: TITULAR, fontSize: { xs: 17, md: 21 }, lineHeight: 1.1 }}>{t}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.85 }}>{d}</Typography>
                <Typography variant="body2" sx={{ fontWeight: 800, mt: 1, display: 'flex', alignItems: 'center' }}>Ir <ChevronRightIcon fontSize="small" /></Typography>
              </CardActionArea>
            </Card>
          ))}
        </Box>
      </Container>

      {/* 3. Nuestro Centro de Padres */}
      <Container maxWidth="lg" component="section" aria-labelledby="quienes-somos-titulo" id="quienes-somos" sx={{ py: { xs: 5, md: 8 }, scrollMarginTop: 90 }}>
        <Box sx={{ display: 'grid', gap: { xs: 2, md: 6 }, gridTemplateColumns: { xs: '1fr', md: '5fr 7fr' }, alignItems: 'center' }}>
          <Box>
            <Etiqueta>Quiénes somos</Etiqueta>
            <Typography id="quienes-somos-titulo" component="h2" sx={{ fontFamily: TITULAR, fontSize: { xs: 28, md: 38 }, lineHeight: 1.1 }}>
              Nuestro <Box component="span" sx={{ color: '#E0A800' }}>Centro de Padres</Box>
            </Typography>
          </Box>
          <Box>
            <Typography sx={{ fontSize: { xs: 16, md: 18 }, lineHeight: 1.7, color: 'text.secondary', whiteSpace: 'pre-line' }}>{cfg['portada.bienvenida']}</Typography>
            <Stack direction="row" gap={1.5} flexWrap="wrap" sx={{ mt: 2.5 }}>
              <Button component={Link} to="/socios" variant="contained" sx={{ fontWeight: 800 }}>Acceso socios</Button>
              <Button href="#revista" variant="outlined" sx={{ fontWeight: 800 }}>Ver lo que hemos hecho</Button>
            </Stack>
          </Box>
        </Box>
      </Container>

      {/* 4. Misión, visión y valores */}
      {(cfg['portada.mision'] || cfg['portada.vision'] || valores.length > 0) && (
        <Box component="section" aria-labelledby="valores-titulo" sx={{ bgcolor: '#F4F1E8', py: { xs: 5, md: 7 } }}>
          <Container maxWidth="lg">
            <Etiqueta centrada>Lo que nos mueve</Etiqueta>
            <Typography id="valores-titulo" component="h2" textAlign="center" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 }, mb: 4 }}>Misión, visión y valores</Typography>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' } }}>
              {([
                ['Misión', cfg['portada.mision'], '#EC8A93', <FlagIcon key="m" />],
                ['Visión', cfg['portada.vision'], '#6CB2D3', <VisibilityIcon key="v" />],
                ['Valores', valores, '#F0C419', <FavoriteIcon key="va" />],
              ] as [string, string | string[] | undefined, string, React.ReactNode][]).filter(([, c]) => c && c.length).map(([t, c, color, ic]) => (
                <Card key={t} sx={{ p: 3, borderTop: `6px solid ${color}`, height: '100%' }}>
                  <Box sx={{ width: 48, height: 48, borderRadius: '50%', bgcolor: color, display: 'grid', placeItems: 'center', mb: 1.5, color: '#1d1d1b' }}>{ic}</Box>
                  <Typography component="h3" sx={{ fontFamily: TITULAR, fontSize: 22, mb: 1 }}>{t}</Typography>
                  {Array.isArray(c)
                    ? <Stack component="ul" gap={0.75} sx={{ m: 0, pl: 2.5 }}>{c.map((v) => <Typography component="li" key={v} sx={{ fontWeight: 600 }}>{v}</Typography>)}</Stack>
                    : <Typography color="text.secondary" sx={{ lineHeight: 1.65, whiteSpace: 'pre-line' }}>{c}</Typography>}
                </Card>
              ))}
            </Box>
          </Container>
        </Box>
      )}

      {/* 5. Lo que hemos hecho: tríptico / revista */}
      <Box component="section" id="revista" aria-label="Lo que hemos hecho" sx={{ py: { xs: 5, md: 7 }, scrollMarginTop: 90 }}>
        <Container maxWidth="lg">
          <Etiqueta centrada>Actividades y aportes</Etiqueta>
          <Typography component="h2" textAlign="center" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 }, mb: 1 }}>Lo que hemos hecho</Typography>
          <VisorRevista sinTitulo />
        </Container>
      </Box>

      {/* Galería de fotos: últimos álbumes */}
      <GaleriaInicio encabezado={<>
        <Etiqueta centrada>En imágenes</Etiqueta>
        <Typography component="h2" textAlign="center" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 }, mb: 3 }}>Galería de fotos</Typography>
      </>} />

      {/* 6. Rifas solidarias */}
      <Box component="section" id="rifas" aria-labelledby="rifas-titulo" sx={{ bgcolor: '#FBE3E5', py: { xs: 5, md: 7 }, scrollMarginTop: 90 }}>
        <Container maxWidth="lg">
          <Etiqueta centrada>Participa</Etiqueta>
          <Typography id="rifas-titulo" component="h2" textAlign="center" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 } }}>Rifas solidarias</Typography>
          <Typography textAlign="center" color="text.secondary" sx={{ mb: 3, mt: 1 }}>Elige tus números desde el celular, transfiere y envía tu comprobante. No necesitas crear una cuenta.</Typography>
          <ErrorCaja error={error} onReintentar={cargar} />
          {!rifas && !error && <Cargando />}
          {rifas && activas.length === 0 && <Typography textAlign="center" sx={{ fontWeight: 700 }}>En este momento no hay rifas con venta abierta.</Typography>}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'center', '& > *': { width: { xs: '100%', sm: 340 } } }}>
            {activas.map((r) => <TarjetaRifa key={r.id} r={r} destacada />)}
          </Box>
          {otras.length > 0 && (
            <Box textAlign="center" sx={{ mt: 2 }}>
              <Button onClick={() => setVerAnteriores((v) => !v)} endIcon={verAnteriores ? <ExpandLessIcon /> : <ExpandMoreIcon />}>
                {verAnteriores ? 'Ocultar rifas anteriores' : `Ver rifas anteriores (${otras.length})`}
              </Button>
              <Collapse in={verAnteriores}>
                <Box sx={{ display: 'grid', gap: 1.5, mt: 1, textAlign: 'left', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' } }}>
                  {otras.map((r) => <TarjetaRifa key={r.id} r={r} />)}
                </Box>
              </Collapse>
            </Box>
          )}
        </Container>
      </Box>

      {/* 7. Conversemos: contacto */}
      <Box component="section" aria-labelledby="contacto-titulo" id="contacto" sx={{ py: { xs: 5, md: 7 }, scrollMarginTop: 90 }}>
        <Container maxWidth="md" sx={{ textAlign: 'center' }}>
          <Etiqueta centrada>¿Tienes dudas?</Etiqueta>
          <Typography id="contacto-titulo" component="h2" sx={{ fontFamily: TITULAR, fontSize: { xs: 26, md: 34 }, mb: 2 }}>Conversemos</Typography>
          <Stack gap={1} alignItems="center" sx={{ color: 'text.secondary', mb: 2.5 }}>
            {cfg['institucion.horario'] && <Stack direction="row" gap={1} alignItems="center"><ScheduleIcon fontSize="small" />{cfg['institucion.horario']}</Stack>}
            {cfg['institucion.contacto'] && <Stack direction="row" gap={1} alignItems="center">{esTelefono(cfg['institucion.contacto']) ? <PhoneIcon fontSize="small" /> : <MailOutlineIcon fontSize="small" />}{cfg['institucion.contacto']}</Stack>}
          </Stack>
          <Stack direction="row" gap={1.5} justifyContent="center" flexWrap="wrap">
            {fono && <Button variant="contained" startIcon={<WhatsAppIcon />} href={`https://wa.me/${fono}`} target="_blank" rel="noopener" sx={{ bgcolor: '#25D366', '&:hover': { bgcolor: '#1ebe5b' }, fontWeight: 800 }}>WhatsApp</Button>}
            {insta && <Button variant="outlined" startIcon={<InstagramIcon />} href={`https://instagram.com/${encodeURIComponent(insta)}`} target="_blank" rel="noopener" sx={{ fontWeight: 800 }}>@{insta}</Button>}
            {cfg['institucion.contacto']?.includes('@') && <Button variant="outlined" startIcon={<MailOutlineIcon />} href={`mailto:${cfg['institucion.contacto']}`} sx={{ fontWeight: 800 }}>Escribir un correo</Button>}
          </Stack>
        </Container>
      </Box>
    </>
  );
}

function Etiqueta({ children, centrada = false }: { children: React.ReactNode; centrada?: boolean }) {
  return (
    <Typography sx={{ fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: 13, color: 'text.secondary', display: 'flex', alignItems: 'center', justifyContent: centrada ? 'center' : 'flex-start', gap: 1, mb: 1 }}>
      <Box component="span" sx={{ width: 32, height: 3, bgcolor: '#F0C419', display: 'inline-block' }} />{children}
    </Typography>
  );
}

function TarjetaRifa({ r, destacada = false }: { r: Rifa; destacada?: boolean }) {
  const e = ESTADO_RIFA[r.estado];
  return (
    <Card>
      <CardActionArea component={Link} to={`/rifa/${r.id}`}>
        {r.afiche_path && <CardMedia component="img" image={urlPublica(r.afiche_path)} alt={`Afiche de ${r.nombre}`} sx={{ maxHeight: destacada ? 220 : 110, objectFit: 'cover' }} loading="lazy" />}
        <CardContent sx={{ p: 1.75, '&:last-child': { pb: 1.75 } }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
            <Typography component="h3" sx={{ fontWeight: 800, fontSize: destacada ? 19 : 15, lineHeight: 1.2 }}>{r.nombre}</Typography>
            <Chip label={e.etiqueta} color={e.color} size="small" />
          </Stack>
          <Stack direction="row" gap={0.75} alignItems="center" sx={{ mt: 0.75, color: 'text.secondary' }}>
            <EventIcon sx={{ fontSize: 16 }} /> <Typography variant="body2">Sorteo: {fechaLarga(r.fecha_sorteo).replace(/,\s*\d{1,2}:\d{2}.*$/, '')}</Typography>
          </Stack>
          <Typography variant="body2" sx={{ mt: 0.5 }}><b>{clp(r.precio_numero)}</b> por número</Typography>
          {destacada && <Button variant="contained" color="secondary" component="span" fullWidth sx={{ mt: 1.25, fontWeight: 800 }}>Elegir mis números</Button>}
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
