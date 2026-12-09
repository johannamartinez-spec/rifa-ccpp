import { Alert, Button, Card, CardContent, Container, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CampoClave } from '../../components/comunes';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

/** Política de contraseñas: 12+ caracteres, mayúscula, minúscula, número y símbolo. */
export function evaluarClave(c: string): { ok: boolean; faltan: string[]; puntaje: number } {
  const reglas: [boolean, string][] = [
    [c.length >= 12, 'al menos 12 caracteres'],
    [/[a-z]/.test(c), 'una minúscula'],
    [/[A-Z]/.test(c), 'una mayúscula'],
    [/\d/.test(c), 'un número'],
    [/[^A-Za-z0-9]/.test(c), 'un símbolo'],
  ];
  const faltan = reglas.filter(([ok]) => !ok).map(([, t]) => t);
  return { ok: faltan.length === 0, faltan, puntaje: ((reglas.length - faltan.length) / reglas.length) * 100 };
}

export default function Activar() {
  const auth = useAuth();
  const nav = useNavigate();
  const [c1, setC1] = useState('');
  const [c2, setC2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pideCodigo, setPideCodigo] = useState(false);
  const [codigo, setCodigo] = useState('');
  const ev = evaluarClave(c1);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ev.ok || c1 !== c2) return;
    setError(null);
    // Con verificación en dos pasos activa, Supabase exige el código antes de cambiar la contraseña.
    const { data: niveles } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (niveles?.nextLevel === 'aal2' && niveles.currentLevel !== 'aal2') {
      if (!pideCodigo || !codigo.trim()) { setPideCodigo(true); return; }
      const { data: f } = await supabase.auth.mfa.listFactors();
      const totp = f?.totp?.find((x) => x.status === 'verified');
      if (!totp) { setError('No se encontró su verificación en dos pasos. Pida ayuda a otra persona de la directiva.'); return; }
      const { error: ev2 } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: codigo.replace(/\s/g, '') });
      if (ev2) { setError('Código incorrecto o vencido. Escriba el código que muestra ahora su aplicación de autenticación.'); return; }
    }
    const { error: er } = await supabase.auth.updateUser({ password: c1 });
    if (er) { setError(/AAL2/i.test(er.message) ? 'Falta confirmar el código de su aplicación de autenticación.' : er.message); return; }
    const { data: ahora } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    await auth.recargar();
    nav(ahora?.currentLevel === 'aal2' ? '/admin' : '/admin/mfa', { replace: true });
  };

  if (!auth.sesion && !auth.cargando) {
    return <Container maxWidth="xs" sx={{ py: 6 }}><Alert severity="warning">El enlace expiró o ya fue usado. Solicite uno nuevo desde "¿Olvidó su contraseña?".</Alert></Container>;
  }
  return (
    <Container maxWidth="xs" sx={{ py: 6 }}>
      <Card component="form" onSubmit={guardar}>
        <CardContent>
          <Typography variant="h2" gutterBottom>Crear contraseña</Typography>
          <Stack gap={2}>
            {/* el correo permite que el navegador guarde la contraseña NUEVA para esta cuenta (y no siga ofreciendo la antigua) */}
            <TextField label="Correo" type="email" value={auth.sesion?.user.email ?? ''} autoComplete="username" InputProps={{ readOnly: true }} />
            <CampoClave label="Nueva contraseña" value={c1} onChange={(e) => setC1(e.target.value)} autoComplete="new-password" required />
            <LinearProgress variant="determinate" value={ev.puntaje} color={ev.ok ? 'success' : 'warning'} />
            {!ev.ok && c1 && <Typography variant="body2" color="text.secondary">Falta: {ev.faltan.join(', ')}.</Typography>}
            <CampoClave label="Repetir contraseña" value={c2} onChange={(e) => setC2(e.target.value)} autoComplete="new-password"
              error={!!c2 && c1 !== c2} helperText={c2 && c1 !== c2 ? 'No coinciden' : ' '} required />
            {pideCodigo && (
              <TextField label="Código de verificación (6 dígitos)" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoFocus
                inputMode="numeric" autoComplete="one-time-code" inputProps={{ maxLength: 7 }}
                helperText="Tiene activada la verificación en dos pasos: escriba el código que muestra su aplicación de autenticación." />
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <Button type="submit" variant="contained" size="large" disabled={!ev.ok || c1 !== c2}>Guardar</Button>
          </Stack>
        </CardContent>
      </Card>
    </Container>
  );
}
