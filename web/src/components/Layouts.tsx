import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import AssessmentIcon from '@mui/icons-material/Assessment';
import CasinoIcon from '@mui/icons-material/Casino';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GroupIcon from '@mui/icons-material/Group';
import HistoryIcon from '@mui/icons-material/History';
import ListAltIcon from '@mui/icons-material/ListAlt';
import HomeIcon from '@mui/icons-material/Home';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CheckroomIcon from '@mui/icons-material/Checkroom';
import AutoStoriesIcon from '@mui/icons-material/AutoStories';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import Diversity3Icon from '@mui/icons-material/Diversity3';
import InsightsIcon from '@mui/icons-material/Insights';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import TuneIcon from '@mui/icons-material/Tune';
import PhotoLibraryIcon from '@mui/icons-material/PhotoLibrary';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import NotificationsIcon from '@mui/icons-material/Notifications';
import PeopleIcon from '@mui/icons-material/People';
import SettingsIcon from '@mui/icons-material/Settings';
import {
  Alert, AppBar, Box, Button, Collapse, Container, Divider, Drawer, IconButton, Link, List, ListItemButton, ListItemIcon, ListItemText, Toolbar, Typography, useMediaQuery,
} from '@mui/material';
import { Fragment, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link as RLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Cargando } from './comunes';

export function useConfigPublica() {
  const [cfg, setCfg] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase.from('configuraciones').select('clave, valor').eq('publica', true).then(({ data }) => {
      setCfg(Object.fromEntries((data ?? []).map((c) => [c.clave, String(c.valor ?? '')])));
    });
  }, []);
  return cfg;
}

export function LayoutPublico() {
  const cfg = useConfigPublica();
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" color="primary" elevation={0}>
        <Toolbar sx={{ gap: 1 }}>
          <img src="/logo.png" alt="Logo del Centro de Padres" style={{ height: 40, width: 'auto' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component={RLink} to="/" sx={{ color: 'inherit', textDecoration: 'none', fontWeight: 800, display: 'block' }} noWrap>
              {cfg['institucion.centro_padres'] || 'Centro de Padres'}
            </Typography>
            <Typography variant="caption" sx={{ opacity: 0.85 }} noWrap display="block">{cfg['institucion.colegio']}</Typography>
          </Box>
          <Link component={RLink} to="/revista" color="inherit" underline="always" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Revista</Link>
          <Link component={RLink} to="/socios" color="inherit" underline="always" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>Socios</Link>
        </Toolbar>
      </AppBar>
      <Box component="main" sx={{ flex: 1 }}>
        <Outlet />
      </Box>
      <Box component="footer" sx={{ py: 3, px: 2, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>
        <div>{cfg['institucion.contacto'] && <>Contacto: {cfg['institucion.contacto']} · </>}<Link component={RLink} to="/privacidad">Política de privacidad</Link></div>
        <div style={{ marginTop: 6 }}>
          <Link component={RLink} to="/reserva">Mi reserva de rifa</Link> · <Link component={RLink} to="/tienda/pedido">Mi pedido de poleras</Link>
        </div>
        <div style={{ marginTop: 6 }}><Link component={RLink} to="/admin" color="inherit" underline="hover" sx={{ fontSize: 12 }}>Acceso directiva</Link></div>
      </Box>
    </Box>
  );
}

const MENU: { a: string; t: string; i: ReactNode; p: string | string[]; g: string }[] = [
  { g: '', a: '/admin', t: 'Inicio', i: <HomeIcon />, p: ['tesoreria.ver', 'reportes.ver', 'pagos.ver', 'rifas.ver'] },
  { g: 'Tesorería', a: '/admin/caja', t: 'Libro de caja', i: <MenuBookIcon />, p: 'tesoreria.ver' },
  { g: 'Tesorería', a: '/admin/socios', t: 'Socios, cuotas y aportes', i: <Diversity3Icon />, p: 'tesoreria.ver' },
  { g: 'Tesorería', a: '/admin/tesoreria', t: 'Resumen tesorería', i: <InsightsIcon />, p: 'tesoreria.ver' },
  { g: 'Poleras', a: '/admin/poleras', t: 'Ventas y stock', i: <CheckroomIcon />, p: 'tesoreria.ver' },
  { g: 'Rifas', a: '/admin/rifas/resumen', t: 'Resumen rifas', i: <DashboardIcon />, p: 'reportes.ver' },
  { g: 'Rifas', a: '/admin/rifas', t: 'Rifas', i: <ConfirmationNumberIcon />, p: 'rifas.ver' },
  { g: 'Rifas', a: '/admin/pagos', t: 'Pagos y comprobantes', i: <AccountBalanceIcon />, p: 'pagos.ver' },
  { g: 'Rifas', a: '/admin/compradores', t: 'Compradores', i: <PeopleIcon />, p: 'compradores.ver' },
  { g: 'Rifas', a: '/admin/talonarios', t: 'Listas por vendedor', i: <ListAltIcon />, p: ['rifas.gestionar', 'pagos.validar', 'reportes.ver'] },
  { g: 'Rifas', a: '/admin/sorteos', t: 'Sorteos y premios', i: <CasinoIcon />, p: ['sorteos.ejecutar', 'premios.entregar', 'reportes.ver'] },
  { g: 'Rifas', a: '/admin/reportes', t: 'Reportes de rifas', i: <AssessmentIcon />, p: 'reportes.ver' },
  { g: 'Administración', a: '/admin/tesoreria/importar', t: 'Importar planillas', i: <UploadFileIcon />, p: 'tesoreria.gestionar' },
  { g: 'Administración', a: '/admin/tesoreria/configuracion', t: 'Cuotas y actividades', i: <TuneIcon />, p: 'tesoreria.ver' },
  { g: 'Administración', a: '/admin/drive', t: 'Respaldo Drive', i: <CloudSyncIcon />, p: 'drive.gestionar' },
  { g: 'Administración', a: '/admin/notificaciones', t: 'Notificaciones', i: <NotificationsIcon />, p: 'notificaciones.gestionar' },
  { g: 'Administración', a: '/admin/usuarios', t: 'Usuarios y roles', i: <GroupIcon />, p: 'usuarios.gestionar' },
  { g: 'Administración', a: '/admin/auditoria', t: 'Bitácora', i: <HistoryIcon />, p: 'auditoria.ver' },
  { g: 'Administración', a: '/admin/portada', t: 'Fotos de la portada', i: <PhotoLibraryIcon />, p: 'configuracion.gestionar' },
  { g: 'Administración', a: '/admin/revista', t: 'Revista', i: <AutoStoriesIcon />, p: 'configuracion.gestionar' },
  { g: 'Administración', a: '/admin/configuracion', t: 'Configuración', i: <SettingsIcon />, p: 'configuracion.gestionar' },
];

export function RequiereAdmin() {
  const auth = useAuth();
  const loc = useLocation();
  if (auth.cargando) return <Cargando />;
  if (!auth.sesion) return <Navigate to="/admin/ingresar" replace state={{ desde: loc.pathname }} />;
  if (auth.necesitaMfa) return <Navigate to="/admin/mfa" replace />;
  if (auth.errorPermisos) return <SinConexionPermisos />;
  if (!auth.rol) return <Navigate to="/admin/sin-acceso" replace />;
  return <LayoutAdmin />;
}

function SinConexionPermisos() {
  const auth = useAuth();
  const [probando, setProbando] = useState(false);
  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <Alert severity="info" sx={{ mb: 2 }}>No pudimos comprobar su acceso porque falló la conexión. Su sesión sigue abierta.</Alert>
      <Button variant="contained" disabled={probando} onClick={async () => { setProbando(true); await auth.recargar(); setProbando(false); }}>
        {probando ? 'Reintentando…' : 'Reintentar'}
      </Button>
    </Container>
  );
}

function LayoutAdmin() {
  const auth = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const escritorio = useMediaQuery('(min-width:900px)');
  const [abierto, setAbierto] = useState(false);
  // cerrar el menú lateral en cada cambio de página (celulares)
  useEffect(() => { setAbierto(false); }, [loc.pathname]);
  const items = MENU.filter((m) => tieneAlguno(auth.tiene, m.p));
  const activo = items.map((x) => x.a).filter((a) => (a === '/admin' ? loc.pathname === '/admin' : loc.pathname === a || loc.pathname.startsWith(`${a}/`)))
    .sort((a, b) => b.length - a.length)[0];
  const grupos = [...new Set(items.map((m) => m.g).filter(Boolean))];
  const grupoActivo = items.find((m) => m.a === activo)?.g;
  const [gruposAbiertos, setGruposAbiertos] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('ccpp_menu_grupos') ?? '{}') as Record<string, boolean>; } catch { return {}; }
  });
  const alternarGrupo = (g: string, v: boolean) => setGruposAbiertos((x) => {
    const n = { ...x, [g]: v };
    try { localStorage.setItem('ccpp_menu_grupos', JSON.stringify(n)); } catch { /* sin almacenamiento */ }
    return n;
  });
  // Al entrar a una página de un grupo cerrado, ese grupo se abre
  useEffect(() => { if (grupoActivo && gruposAbiertos[grupoActivo] === false) alternarGrupo(grupoActivo, true); }, [grupoActivo]); // eslint-disable-line react-hooks/exhaustive-deps
  const menu = (
    <Box sx={{ width: 260 }} role="navigation" aria-label="Menú administrativo">
      <Box sx={{ p: 2 }}>
        <Typography fontWeight={800}>Panel de Tesorería</Typography>
        <Typography variant="body2" color="text.secondary">{auth.nombre} · {auth.rol}</Typography>
      </Box>
      <Divider />
      <List>
        {items.filter((m) => !m.g).map((m) => (
          <ListItemButton key={m.a} component={RLink} to={m.a} selected={m.a === activo} onClick={() => setAbierto(false)}>
            <ListItemIcon>{m.i}</ListItemIcon>
            <ListItemText primary={m.t} />
          </ListItemButton>
        ))}
        {grupos.map((g) => {
          const abiertoG = gruposAbiertos[g] ?? (g === grupoActivo || g === 'Tesorería');
          return (
            <Fragment key={g}>
              <ListItemButton onClick={() => alternarGrupo(g, !abiertoG)} aria-expanded={abiertoG} sx={{ mt: 0.5, py: 0.5 }}>
                <ListItemText primary={g} primaryTypographyProps={{ fontWeight: 800, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.5, color: 'text.secondary' }} />
                {abiertoG ? <ExpandLessIcon fontSize="small" color="action" /> : <ExpandMoreIcon fontSize="small" color="action" />}
              </ListItemButton>
              <Collapse in={abiertoG} timeout="auto" unmountOnExit>
                {items.filter((m) => m.g === g).map((m) => (
                  <ListItemButton key={m.a} component={RLink} to={m.a} selected={m.a === activo} onClick={() => setAbierto(false)} sx={{ pl: 3 }}>
                    <ListItemIcon>{m.i}</ListItemIcon>
                    <ListItemText primary={m.t} />
                  </ListItemButton>
                ))}
              </Collapse>
            </Fragment>
          );
        })}
        <Divider sx={{ my: 1 }} />
        <ListItemButton onClick={async () => { await auth.salir(); nav('/admin/ingresar'); }}>
          <ListItemIcon><LogoutIcon /></ListItemIcon>
          <ListItemText primary="Cerrar sesión" />
        </ListItemButton>
      </List>
    </Box>
  );
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      {escritorio ? (
        <Drawer variant="permanent" sx={{ width: 260, '& .MuiDrawer-paper': { width: 260 } }}>{menu}</Drawer>
      ) : (
        <Drawer open={abierto} onClose={() => setAbierto(false)}>{menu}</Drawer>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {!escritorio && (
          <AppBar position="sticky" elevation={0}>
            <Toolbar>
              <IconButton color="inherit" edge="start" aria-label="Abrir menú" onClick={() => setAbierto(true)}><MenuIcon /></IconButton>
              <Typography fontWeight={800}>Tesorería CCPP</Typography>
            </Toolbar>
          </AppBar>
        )}
        <Container maxWidth="xl" sx={{ py: 3 }}>
          <Suspense fallback={<Cargando />}>
            <Outlet />
          </Suspense>
        </Container>
      </Box>
    </Box>
  );
}

export function SinPermiso() {
  return <Typography color="text.secondary" sx={{ py: 4 }}>No tiene permiso para ver esta sección. Solicite acceso a quien administra los usuarios.</Typography>;
}

const tieneAlguno = (tiene: (p: string) => boolean, p: string | string[]) => (Array.isArray(p) ? p.some(tiene) : tiene(p));

export function Permiso({ p, children }: { p: string | string[]; children: ReactNode }) {
  const auth = useAuth();
  return tieneAlguno(auth.tiene, p) ? <>{children}</> : <SinPermiso />;
}
