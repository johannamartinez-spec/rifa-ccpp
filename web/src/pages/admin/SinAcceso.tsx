import { Alert, Button, Container, Stack } from '@mui/material';
import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';

export default function SinAcceso() {
  const auth = useAuth();
  const nav = useNavigate();
  // al llegar aquí se vuelve a consultar: si el rol sí existe, se vuelve al panel
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (auth.sesion) void auth.recargar(); }, []);
  if (auth.sesion && auth.rol && !auth.cargando) return <Navigate to="/admin" replace />;
  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <Alert severity="warning" sx={{ mb: 2 }}>
        Su cuenta ({auth.sesion?.user.email}) no tiene un rol administrativo activo. Solicite acceso a la persona que administra los usuarios del Centro de Padres.
      </Alert>
      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={() => void auth.recargar()}>Reintentar</Button>
        <Button variant="outlined" onClick={async () => { await auth.salir(); nav('/'); }}>Cerrar sesión</Button>
      </Stack>
    </Container>
  );
}
