import { Alert, Container } from '@mui/material';
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Cargando } from './components/comunes';
import { LayoutPublico, Permiso, RequiereAdmin } from './components/Layouts';
import { configuracionFaltante } from './lib/supabase';
import Inicio from './pages/publico/Inicio';
import PaginaRifa from './pages/publico/Rifa';
import PaginaReserva from './pages/publico/Reserva';

const SorteoVivo = lazy(() => import('./pages/publico/SorteoVivo'));
const VerificarSorteo = lazy(() => import('./pages/publico/VerificarSorteo'));
const Privacidad = lazy(() => import('./pages/publico/Privacidad'));
const FolioCompra = lazy(() => import('./pages/publico/FolioCompra'));
const PortalSocio = lazy(() => import('./pages/publico/PortalSocio'));
const SolicitarAcceso = lazy(() => import('./pages/publico/SolicitarAcceso'));
const TiendaPoleras = lazy(() => import('./pages/publico/TiendaPoleras'));
const ConsultarPedido = lazy(() => import('./pages/publico/TiendaPoleras').then((m) => ({ default: m.ConsultarPedido })));
const FolioFamilia = lazy(() => import('./pages/publico/FolioFamilia'));
const Ingresar = lazy(() => import('./pages/admin/Ingresar'));
const Mfa = lazy(() => import('./pages/admin/Mfa'));
const Activar = lazy(() => import('./pages/admin/Activar'));
const SinAcceso = lazy(() => import('./pages/admin/SinAcceso'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const InicioAdmin = lazy(() => import('./pages/admin/Inicio'));
const Poleras = lazy(() => import('./pages/admin/poleras/Poleras'));
const Rifas = lazy(() => import('./pages/admin/Rifas'));
const RifaEditor = lazy(() => import('./pages/admin/RifaEditor'));
const Pagos = lazy(() => import('./pages/admin/Pagos'));
const Compradores = lazy(() => import('./pages/admin/Compradores'));
const Sorteos = lazy(() => import('./pages/admin/Sorteos'));
const Talonarios = lazy(() => import('./pages/admin/Talonarios'));
const Caja = lazy(() => import('./pages/admin/tesoreria/Caja'));
const Socios = lazy(() => import('./pages/admin/tesoreria/Socios'));
const FichaSocio = lazy(() => import('./pages/admin/tesoreria/FichaSocio'));
const ResumenTesoreria = lazy(() => import('./pages/admin/tesoreria/ResumenTesoreria'));
const ImportarTesoreria = lazy(() => import('./pages/admin/tesoreria/ImportarTesoreria'));
const ConfigTesoreria = lazy(() => import('./pages/admin/tesoreria/ConfigTesoreria'));
const Reportes = lazy(() => import('./pages/admin/Reportes'));
const Usuarios = lazy(() => import('./pages/admin/Usuarios'));
const Drive = lazy(() => import('./pages/admin/Drive'));
const Notificaciones = lazy(() => import('./pages/admin/Notificaciones'));
const Auditoria = lazy(() => import('./pages/admin/Auditoria'));
const Configuracion = lazy(() => import('./pages/admin/Configuracion'));
const FotosPortada = lazy(() => import('./pages/admin/FotosPortada'));
const RevistaAdmin = lazy(() => import('./pages/admin/RevistaAdmin'));
const Revista = lazy(() => import('./pages/publico/Revista'));
const Aportar = lazy(() => import('./pages/publico/Aportar'));
const Galeria = lazy(() => import('./pages/publico/Galeria'));
const GaleriaAdmin = lazy(() => import('./pages/admin/GaleriaAdmin'));

export default function App() {
  if (configuracionFaltante) {
    return (
      <Container sx={{ py: 6 }}>
        <Alert severity="warning">
          Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Vea docs/MANUAL_INSTALACION.md.
        </Alert>
      </Container>
    );
  }
  return (
    <Suspense fallback={<Cargando />}>
      <Routes>
        <Route element={<LayoutPublico />}>
          <Route index element={<Inicio />} />
          <Route path="rifa/:id" element={<PaginaRifa />} />
          <Route path="reserva" element={<PaginaReserva />} />
          <Route path="sorteo/:id/verificar" element={<VerificarSorteo />} />
          <Route path="privacidad" element={<Privacidad />} />
          <Route path="f/:token" element={<FolioCompra />} />
          <Route path="socios" element={<PortalSocio />} />
          <Route path="socios/solicitar" element={<SolicitarAcceso />} />
          <Route path="tienda" element={<TiendaPoleras />} />
          <Route path="revista" element={<Revista />} />
          <Route path="aportar" element={<Aportar />} />
          <Route path="galeria" element={<Galeria />} />
          <Route path="galeria/:id" element={<Galeria />} />
          <Route path="tienda/pedido" element={<ConsultarPedido />} />
          <Route path="familia/:token" element={<FolioFamilia />} />
        </Route>
        <Route path="sorteo/:id" element={<SorteoVivo />} />
        <Route path="admin/ingresar" element={<Ingresar />} />
        <Route path="admin/mfa" element={<Mfa />} />
        <Route path="admin/activar" element={<Activar />} />
        <Route path="admin/sin-acceso" element={<SinAcceso />} />
        <Route path="admin" element={<RequiereAdmin />}>
          <Route index element={<InicioAdmin />} />
          <Route path="rifas/resumen" element={<Permiso p="reportes.ver"><Dashboard /></Permiso>} />
          <Route path="rifas" element={<Permiso p="rifas.ver"><Rifas /></Permiso>} />
          <Route path="rifas/:id" element={<Permiso p="rifas.ver"><RifaEditor /></Permiso>} />
          <Route path="pagos" element={<Permiso p="pagos.ver"><Pagos /></Permiso>} />
          <Route path="compradores" element={<Permiso p="compradores.ver"><Compradores /></Permiso>} />
          <Route path="poleras" element={<Permiso p="tesoreria.ver"><Poleras /></Permiso>} />
          <Route path="caja" element={<Permiso p="tesoreria.ver"><Caja /></Permiso>} />
          <Route path="socios" element={<Permiso p="tesoreria.ver"><Socios /></Permiso>} />
          <Route path="socios/:id" element={<Permiso p="tesoreria.ver"><FichaSocio /></Permiso>} />
          <Route path="tesoreria" element={<Permiso p="tesoreria.ver"><ResumenTesoreria /></Permiso>} />
          <Route path="tesoreria/importar" element={<Permiso p="tesoreria.gestionar"><ImportarTesoreria /></Permiso>} />
          <Route path="tesoreria/configuracion" element={<Permiso p="tesoreria.ver"><ConfigTesoreria /></Permiso>} />
          <Route path="talonarios" element={<Permiso p={['rifas.gestionar', 'pagos.validar', 'reportes.ver']}><Talonarios /></Permiso>} />
          <Route path="sorteos" element={<Permiso p={['sorteos.ejecutar', 'premios.entregar', 'reportes.ver']}><Sorteos /></Permiso>} />
          <Route path="reportes" element={<Permiso p="reportes.ver"><Reportes /></Permiso>} />
          <Route path="usuarios" element={<Permiso p="usuarios.gestionar"><Usuarios /></Permiso>} />
          <Route path="drive" element={<Permiso p="drive.gestionar"><Drive /></Permiso>} />
          <Route path="notificaciones" element={<Permiso p="notificaciones.gestionar"><Notificaciones /></Permiso>} />
          <Route path="auditoria" element={<Permiso p="auditoria.ver"><Auditoria /></Permiso>} />
          <Route path="configuracion" element={<Permiso p="configuracion.gestionar"><Configuracion /></Permiso>} />
          <Route path="portada" element={<Permiso p="configuracion.gestionar"><FotosPortada /></Permiso>} />
          <Route path="revista" element={<Permiso p="configuracion.gestionar"><RevistaAdmin /></Permiso>} />
          <Route path="galeria" element={<Permiso p="configuracion.gestionar"><GaleriaAdmin /></Permiso>} />
          <Route path="galeria/:id" element={<Permiso p="configuracion.gestionar"><GaleriaAdmin /></Permiso>} />
        </Route>
        <Route path="*" element={<LayoutPublico />}>
          <Route path="*" element={<Container sx={{ py: 6 }}><Alert severity="info">Página no encontrada.</Alert></Container>} />
        </Route>
      </Routes>
    </Suspense>
  );
}
