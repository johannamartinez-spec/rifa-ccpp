import { CssBaseline, ThemeProvider } from '@mui/material';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ProveedorAvisos } from './components/comunes';
import { ProveedorAuth } from './lib/auth';
import { tema } from './theme';
import { cargarUrlBase } from './lib/urlPublica';

void cargarUrlBase();

// Si se publicó una versión nueva mientras la página estaba abierta, recarga una vez para obtenerla
window.addEventListener('vite:preloadError', () => {
  if (!sessionStorage.getItem('ccpp_recargado')) { sessionStorage.setItem('ccpp_recargado', '1'); window.location.reload(); }
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('ccpp_recargado'), 10_000));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={tema}>
      <CssBaseline />
      <BrowserRouter>
        <ProveedorAuth>
          <ProveedorAvisos>
            <App />
          </ProveedorAvisos>
        </ProveedorAuth>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
