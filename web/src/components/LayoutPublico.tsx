import CloseIcon from '@mui/icons-material/Close';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import InstagramIcon from '@mui/icons-material/Instagram';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import MenuIcon from '@mui/icons-material/Menu';
import PhoneIcon from '@mui/icons-material/Phone';
import ScheduleIcon from '@mui/icons-material/Schedule';
import { AppBar, Box, Button, Container, Divider, Drawer, Grid, IconButton, Link, List, ListItemButton, ListItemText, Stack, Toolbar, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link as RLink, Outlet, useLocation } from 'react-router-dom';
import { useConfigPublica } from '../lib/configPublica';
import { urlPublica } from '../lib/formato';

/** El contacto puede ser un teléfono o un correo: el ícono se elige según lo que sea. */
export const esTelefono = (t: string) => /^[+\d\s().-]{7,}$/.test(t.trim());

const AMARILLO = '#F0C419';
const NAV: [string, string][] = [
  ['/#quienes-somos', 'Quiénes somos'], ['/#revista', 'Actividades'], ['/galeria', 'Galería'], ['/#rifas', 'Rifas'], ['/tienda', 'Uniformes'], ['/#contacto', 'Contacto'],
];

/** Al entrar con "#seccion" (por ejemplo /#rifas) se baja hasta esa sección cuando ya está dibujada. */
function useIrASeccion() {
  const loc = useLocation();
  useEffect(() => {
    if (!loc.hash) { window.scrollTo({ top: 0 }); return; }
    const id = decodeURIComponent(loc.hash.slice(1));
    let intentos = 0;
    const t = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++intentos > 25) {
        window.clearInterval(t);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
    return () => window.clearInterval(t);
  }, [loc.pathname, loc.hash]);
}

export default function LayoutPublico() {
  const cfg = useConfigPublica();
  const loc = useLocation();
  const [menu, setMenu] = useState(false);
  useIrASeccion();
  useEffect(() => setMenu(false), [loc.pathname, loc.hash]);
  const nombre = cfg['institucion.centro_padres'] || 'Centro de Padres';
  const insta = cfg['institucion.instagram']?.replace(/^@/, '').trim();
  const activo = (a: string) => (a.startsWith('/#') ? loc.pathname === '/' && loc.hash === a.slice(1) : loc.pathname.startsWith(a));

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* barra fina superior: contacto y accesos */}
      <Box sx={{ bgcolor: '#1b5e3f', color: '#fff', fontSize: 13, display: { xs: 'none', md: 'block' } }}>
        <Container maxWidth="xl">
          <Stack direction="row" alignItems="center" gap={2} sx={{ minHeight: 36 }}>
            {cfg['institucion.horario'] && <Stack direction="row" gap={0.75} alignItems="center"><ScheduleIcon sx={{ fontSize: 16 }} />{cfg['institucion.horario']}</Stack>}
            {cfg['institucion.contacto'] && <Stack direction="row" gap={0.75} alignItems="center">{esTelefono(cfg['institucion.contacto']) ? <PhoneIcon sx={{ fontSize: 16 }} /> : <MailOutlineIcon sx={{ fontSize: 16 }} />}{cfg['institucion.contacto']}</Stack>}
            <Box sx={{ flex: 1 }} />
            {insta && <IconButton size="small" component="a" href={`https://instagram.com/${encodeURIComponent(insta)}`} target="_blank" rel="noopener" aria-label="Instagram del Centro de Padres" sx={{ color: '#fff' }}><InstagramIcon fontSize="small" /></IconButton>}
            <Button component={RLink} to="/socios" size="small" startIcon={<PersonOutlineIcon />} sx={{ color: '#fff', fontWeight: 700 }}>Acceso socios</Button>
            <Button component={RLink} to="/admin" size="small" startIcon={<LockOutlinedIcon />} sx={{ color: '#fff', fontWeight: 700 }}>Acceso tesorería</Button>
          </Stack>
        </Container>
      </Box>
      <AppBar position="sticky" elevation={0} sx={{ bgcolor: '#fff', color: 'text.primary', borderBottom: 1, borderColor: 'divider' }}>
        <Container maxWidth="xl" disableGutters>
          <Toolbar sx={{ gap: 1.5, minHeight: { xs: 60, md: 72 } }}>
            <Box component={RLink} to="/" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, color: 'inherit', textDecoration: 'none', minWidth: 0, flex: { xs: 1, md: '0 1 auto' } }}>
              {cfg['institucion.logo']
                ? <img src={urlPublica(cfg['institucion.logo'])} alt="" style={{ height: 46, width: 'auto' }} />
                : <img src="/logo.png" alt="" style={{ height: 42, width: 'auto' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 900, lineHeight: 1.15, fontSize: { xs: 15, md: 17 } }} noWrap>{nombre}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap display="block">{cfg['institucion.colegio']}</Typography>
              </Box>
            </Box>
            <Stack component="nav" aria-label="Secciones" direction="row" gap={0.5} sx={{ display: { xs: 'none', md: 'flex' }, mx: 'auto' }}>
              {NAV.map(([a, t]) => (
                <Button key={a} component={RLink} to={a} color="inherit"
                  sx={{ fontWeight: 700, px: { md: 1, lg: 1.5 }, whiteSpace: 'nowrap', borderRadius: 0, borderBottom: 3, borderColor: activo(a) ? AMARILLO : 'transparent' }}>{t}</Button>
              ))}
            </Stack>
            <Stack direction="row" gap={1} alignItems="center" sx={{ display: { xs: 'none', md: 'flex' } }}>
              <Button component={RLink} to="/socios" variant="contained" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>Pagar cuota</Button>
              <Button component={RLink} to="/aportar" variant="contained" sx={{ fontWeight: 800, whiteSpace: 'nowrap', bgcolor: AMARILLO, color: '#1d1d1b', '&:hover': { bgcolor: '#e0b40c' } }}>Aportar $</Button>
            </Stack>
            <IconButton aria-label="Abrir menú" onClick={() => setMenu(true)} sx={{ display: { md: 'none' } }}><MenuIcon /></IconButton>
          </Toolbar>
        </Container>
      </AppBar>

      <Drawer anchor="right" open={menu} onClose={() => setMenu(false)} PaperProps={{ sx: { width: 280 } }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 1.5, pl: 2 }}>
          <Typography fontWeight={900}>Menú</Typography>
          <IconButton aria-label="Cerrar menú" onClick={() => setMenu(false)}><CloseIcon /></IconButton>
        </Stack>
        <Divider />
        <List component="nav" aria-label="Secciones">
          {NAV.map(([a, t]) => (
            <ListItemButton key={a} component={RLink} to={a} selected={activo(a)}><ListItemText primary={t} primaryTypographyProps={{ fontWeight: 700 }} /></ListItemButton>
          ))}
        </List>
        <Stack gap={1} sx={{ p: 2 }}>
          <Button component={RLink} to="/socios" variant="contained" fullWidth>Pagar cuota</Button>
          <Button component={RLink} to="/aportar" variant="contained" fullWidth sx={{ bgcolor: AMARILLO, color: '#1d1d1b', '&:hover': { bgcolor: '#e0b40c' } }}>Aportar $</Button>
          <Divider sx={{ my: 1 }} />
          <Button component={RLink} to="/socios" variant="outlined" fullWidth startIcon={<PersonOutlineIcon />}>Acceso socios</Button>
          <Button component={RLink} to="/admin" variant="outlined" fullWidth startIcon={<LockOutlinedIcon />}>Acceso tesorería</Button>
          {insta && <Button component="a" href={`https://instagram.com/${encodeURIComponent(insta)}`} target="_blank" rel="noopener" startIcon={<InstagramIcon />}>@{insta}</Button>}
        </Stack>
      </Drawer>

      <Box component="main" sx={{ flex: 1 }}>
        <Outlet />
      </Box>

      <Box component="footer" sx={{ bgcolor: '#1b5e3f', color: '#fff', mt: 4, '& a': { color: '#fff' } }}>
        <Container maxWidth="xl" sx={{ py: 4 }}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={5}>
              {cfg['institucion.logo'] && <Box component="img" src={urlPublica(cfg['institucion.logo'])} alt="" sx={{ height: 64, width: 'auto', mb: 1, bgcolor: '#fff', borderRadius: 2, p: 0.5 }} />}
              <Typography sx={{ fontWeight: 900, fontSize: 18 }}>{nombre}</Typography>
              <Typography sx={{ opacity: 0.85 }}>{cfg['institucion.colegio']}</Typography>
              {cfg['portada.lema'] && <Typography sx={{ mt: 1, fontFamily: '"Caveat", cursive', fontSize: 24, color: AMARILLO }}>“{cfg['portada.lema']}”</Typography>}
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <Typography sx={{ fontWeight: 800, mb: 1 }}>Contacto</Typography>
              <Stack gap={0.75} sx={{ fontSize: 15 }}>
                {cfg['institucion.contacto'] && <Stack direction="row" gap={1} alignItems="center">{esTelefono(cfg['institucion.contacto']) ? <PhoneIcon fontSize="small" /> : <MailOutlineIcon fontSize="small" />}{cfg['institucion.contacto']}</Stack>}
                {cfg['institucion.horario'] && <Stack direction="row" gap={1} alignItems="center"><ScheduleIcon fontSize="small" />{cfg['institucion.horario']}</Stack>}
                {insta && <Stack direction="row" gap={1} alignItems="center"><InstagramIcon fontSize="small" /><Link href={`https://instagram.com/${encodeURIComponent(insta)}`} target="_blank" rel="noopener">@{insta}</Link></Stack>}
              </Stack>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Typography sx={{ fontWeight: 800, mb: 1 }}>Enlaces</Typography>
              <Stack gap={0.75} sx={{ fontSize: 15 }}>
                <Link component={RLink} to="/reserva">Mi reserva de rifa</Link>
                <Link component={RLink} to="/tienda/pedido">Mi pedido de poleras</Link>
                <Link component={RLink} to="/privacidad">Política de privacidad</Link>
                <Link component={RLink} to="/socios">Acceso socios</Link>
                <Link component={RLink} to="/admin">Acceso tesorería</Link>
              </Stack>
            </Grid>
          </Grid>
        </Container>
      </Box>
    </Box>
  );
}
