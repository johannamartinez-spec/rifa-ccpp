import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Card, CardContent, Container, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useAviso } from '../../components/comunes';
import { useConfigPublica } from '../../lib/configPublica';

/** Aporte voluntario: datos de transferencia y envío del comprobante por WhatsApp a Tesorería. */
export default function Aportar() {
  const cfg = useConfigPublica();
  const avisar = useAviso();
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const datos = cfg['aportes.info_pago']?.trim();
  const fono = cfg['institucion.whatsapp']?.replace(/\D/g, '');
  const centro = cfg['institucion.centro_padres'] || 'Centro de Padres';

  const mensaje = `Hola, soy ${nombre.trim() || '(nombre)'}. Hice un aporte voluntario de $${monto.trim() || '(monto)'} al ${centro}. Adjunto el comprobante.`;
  const copiar = async () => {
    try { await navigator.clipboard.writeText(datos ?? ''); avisar('Datos copiados'); } catch { avisar('No se pudo copiar; selecciónelos y cópielos a mano', 'info'); }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Stack direction="row" gap={1.5} alignItems="center" sx={{ mb: 1 }}>
        <VolunteerActivismIcon sx={{ fontSize: 40, color: '#E0A800' }} />
        <Typography variant="h1">Aporta al Centro de Padres</Typography>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Cualquier persona puede hacer un aporte voluntario, del monto que quiera. Lo usamos en mejoras y actividades para los estudiantes, y queda registrado en la tesorería con su recibo.
      </Typography>

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography fontWeight={800} gutterBottom>1. Transfiere tu aporte</Typography>
        {datos
          ? (
            <>
              <Box component="pre" sx={{ m: 0, p: 1.5, bgcolor: 'grey.100', borderRadius: 1, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 15 }}>{datos}</Box>
              <Button startIcon={<ContentCopyIcon />} onClick={copiar} sx={{ mt: 1 }}>Copiar datos</Button>
            </>
          )
          : <Alert severity="info">Pronto publicaremos aquí los datos para transferir. Mientras tanto, escríbenos{cfg['institucion.contacto'] ? ` a ${cfg['institucion.contacto']}` : ''}.</Alert>}
      </CardContent></Card>

      <Card><CardContent>
        <Typography fontWeight={800} gutterBottom>2. Envíanos el comprobante</Typography>
        <Stack gap={2}>
          <TextField label="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} inputProps={{ maxLength: 80 }} />
          <TextField label="Monto aportado" value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d.]/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 12 }} InputProps={{ startAdornment: <Box component="span" sx={{ mr: 0.5 }}>$</Box> }} />
          {fono
            ? (
              <Button variant="contained" size="large" startIcon={<WhatsAppIcon />} href={`https://wa.me/${fono}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener"
                sx={{ bgcolor: '#25D366', '&:hover': { bgcolor: '#1ebe5b' }, fontWeight: 800 }}>
                Enviar comprobante por WhatsApp
              </Button>
            )
            : <Alert severity="info">Envía la foto del comprobante{cfg['institucion.contacto'] ? ` a ${cfg['institucion.contacto']}` : ' a Tesorería'}, indicando tu nombre y el monto.</Alert>}
          {fono && <Typography variant="body2" color="text.secondary">Se abre WhatsApp con el mensaje listo: solo adjunta la foto del comprobante. Tesorería registrará tu aporte y te enviará el recibo.</Typography>}
        </Stack>
      </CardContent></Card>
    </Container>
  );
}
