import { Alert, Button, Card, CardContent, Container, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { mensajeError } from '../../lib/errores';
import { rpc } from '../../lib/supabase';

/** Formulario público para que un socio pida su acceso (o una clave nueva). */
export default function SolicitarAcceso() {
  const [f, setF] = useState({ nombre: '', rut: '', telefono: '', cursos: '', mensaje: '' });
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  if (listo) {
    return (
      <Container maxWidth="xs" sx={{ py: 4 }}>
        <Alert severity="success">¡Gracias! Tesorería revisará su solicitud y le enviará su clave por WhatsApp.</Alert>
      </Container>
    );
  }
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Card><CardContent component="form" onSubmit={async (e) => {
        e.preventDefault(); setError(null);
        try { await rpc('solicitar_acceso_socio', { p_nombre: f.nombre, p_rut: f.rut, p_telefono: f.telefono, p_cursos: f.cursos, p_mensaje: f.mensaje }); setListo(true); }
        catch (err) { setError(mensajeError(err)); }
      }}>
        <Typography variant="h2" gutterBottom>Solicitar acceso de socio</Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>Complete sus datos. Tesorería los verifica y le envía su clave por WhatsApp.</Typography>
        <Stack gap={2}>
          <TextField label="Nombre y apellido (apoderado/a titular)" value={f.nombre} onChange={set('nombre')} required autoComplete="name" />
          <TextField label="RUT" value={f.rut} onChange={set('rut')} required placeholder="12.345.678-9" />
          <TextField label="Celular" value={f.telefono} onChange={set('telefono')} required inputProps={{ inputMode: 'tel' }} placeholder="9 1234 5678" />
          <TextField label="Curso(s) de sus hijos/as" value={f.cursos} onChange={set('cursos')} placeholder="Ej: 3° básico A" />
          <TextField label="Comentario (opcional)" value={f.mensaje} onChange={set('mensaje')} multiline minRows={2} />
          {error && <Alert severity="error">{error}</Alert>}
          <Button type="submit" variant="contained" size="large">Enviar solicitud</Button>
        </Stack>
      </CardContent></Card>
    </Container>
  );
}
