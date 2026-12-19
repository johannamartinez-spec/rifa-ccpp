import { Alert, Button, Card, CardContent, Container, Link, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Link as RLink } from 'react-router-dom';
import { mensajeError } from '../../lib/errores';
import { rpc } from '../../lib/supabase';

/** El socio pide su clave (o una nueva) sólo con su RUT; Tesorería la revisa y se la envía por WhatsApp. */
export default function SolicitarAcceso() {
  const [rut, setRut] = useState('');
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  if (listo) {
    return (
      <Container maxWidth="xs" sx={{ py: 4 }}>
        <Alert severity="success" sx={{ mb: 2 }}>¡Listo! Tesorería revisará su solicitud y le enviará su clave por WhatsApp.</Alert>
        <Link component={RLink} to="/socios">Volver al ingreso de socios</Link>
      </Container>
    );
  }
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Card><CardContent component="form" onSubmit={async (e) => {
        e.preventDefault(); setError(null); setEnviando(true);
        try { await rpc('solicitar_acceso_rut', { p_rut: rut, p_telefono: telefono || null }); setListo(true); }
        catch (err) { setError(mensajeError(err)); } finally { setEnviando(false); }
      }}>
        <Typography variant="h2" gutterBottom>Pedir mi clave</Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>Escriba su RUT. Tesorería lo verifica y le envía su clave por WhatsApp.</Typography>
        <Stack gap={2}>
          <TextField label="RUT" value={rut} onChange={(e) => setRut(e.target.value)} required placeholder="12.345.678-9" autoFocus autoComplete="username" />
          <TextField label="Celular (opcional)" value={telefono} onChange={(e) => setTelefono(e.target.value)} inputProps={{ inputMode: 'tel' }} placeholder="9 1234 5678"
            helperText="Sólo si cambió su número" />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large" disabled={enviando}>{enviando ? 'Enviando…' : 'Pedir mi clave'}</Button>
        </Stack>
      </CardContent></Card>
    </Container>
  );
}
