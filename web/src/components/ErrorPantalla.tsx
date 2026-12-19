import { Alert, Button, Container, Typography } from '@mui/material';
import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Si algo falla al dibujar una página, muestra un aviso con "Recargar" en vez de dejarla en blanco. */
export default class ErrorPantalla extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Error al mostrar la página', error, info.componentStack);
    // versión nueva publicada mientras la página estaba abierta: se recarga una vez sola
    if (/dynamically imported module|Importing a module script failed|Loading chunk|preload/i.test(error.message)
      && !sessionStorage.getItem('ccpp_recargado')) {
      sessionStorage.setItem('ccpp_recargado', '1');
      window.location.reload();
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Typography variant="h1" gutterBottom>No pudimos mostrar esta página</Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Puede pasar justo cuando se publica una actualización. Recargue la página; si el problema sigue, envíe una captura de este mensaje a Tesorería.
        </Typography>
        <Button variant="contained" size="large" onClick={() => window.location.reload()} sx={{ mb: 3 }}>Recargar</Button>
        <Alert severity="info" sx={{ wordBreak: 'break-word' }}>Detalle técnico: {this.state.error.message}</Alert>
      </Container>
    );
  }
}
