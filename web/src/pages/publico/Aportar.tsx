import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CreditCardIcon from '@mui/icons-material/CreditCard';
import DownloadIcon from '@mui/icons-material/Download';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Card, CardContent, Container, Divider, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useAviso } from '../../components/comunes';
import { useConfigPublica } from '../../lib/configPublica';
import { urlBase } from '../../lib/urlPublica';

/** "Banco: BancoEstado" → { etiqueta: 'Banco', valor: 'BancoEstado' }; líneas sin ":" quedan como texto. */
export function separarDatos(texto: string) {
  return texto.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^([^:]{1,40}):\s*(.+)$/);
    return m ? { etiqueta: m[1].replace(/^[-•📌🏦📄\s]+/u, '').trim(), valor: m[2].trim() } : { etiqueta: '', valor: l.replace(/^[-•📌🏦📄\s]+/u, '') };
  });
}

/** Aporte voluntario: datos de transferencia fáciles de copiar, pago en línea opcional y comprobante por WhatsApp. */
export default function Aportar() {
  const cfg = useConfigPublica();
  const avisar = useAviso();
  const [nombre, setNombre] = useState('');
  const [monto, setMonto] = useState('');
  const [qr, setQr] = useState<string | null>(null);
  const datos = cfg['aportes.info_pago']?.trim();
  const link = /^https:\/\//.test(cfg['aportes.link_pago'] ?? '') ? cfg['aportes.link_pago'] : null;
  const fono = cfg['institucion.whatsapp']?.replace(/\D/g, '');
  const centro = cfg['institucion.centro_padres'] || 'Centro de Padres';
  const urlPagina = `${urlBase()}/aportar`;

  useEffect(() => {
    QRCode.toDataURL(urlPagina, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(null));
  }, [urlPagina]);

  const copiar = async (texto: string, que = 'Copiado') => {
    try { await navigator.clipboard.writeText(texto); avisar(que); } catch { avisar('No se pudo copiar; mantenga presionado el texto para copiarlo', 'info'); }
  };
  const mensaje = `Hola, soy ${nombre.trim() || '(nombre)'}. Hice un aporte voluntario de $${monto.trim() || '(monto)'} al ${centro}. Adjunto el comprobante.`;
  const filas = datos ? separarDatos(datos) : [];

  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Stack direction="row" gap={1.5} alignItems="center" sx={{ mb: 1 }}>
        <VolunteerActivismIcon sx={{ fontSize: 40, color: '#E0A800' }} />
        <Typography variant="h1">Aporta al Centro de Padres</Typography>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Cualquier persona puede hacer un aporte voluntario, del monto que quiera. Lo usamos en mejoras y actividades para los estudiantes, y queda registrado en la tesorería con su recibo.
      </Typography>

      {link && (
        <Card sx={{ mb: 2, borderTop: '5px solid #F0C419' }}><CardContent>
          <Typography fontWeight={800} gutterBottom>Paga en línea</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Con tarjeta o transferencia, sin copiar datos.</Typography>
          <Button variant="contained" size="large" fullWidth startIcon={<CreditCardIcon />} href={link} target="_blank" rel="noopener"
            sx={{ fontWeight: 800, bgcolor: '#F0C419', color: '#1d1d1b', '&:hover': { bgcolor: '#e0b40c' } }}>Pagar en línea</Button>
        </CardContent></Card>
      )}

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography fontWeight={800} gutterBottom>{link ? 'O transfiere desde tu banco' : '1. Transfiere tu aporte'}</Typography>
        {filas.length > 0
          ? (
            <>
              <Stack divider={<Divider flexItem />} sx={{ bgcolor: 'grey.50', borderRadius: 1, border: 1, borderColor: 'divider' }}>
                {filas.map((f, k) => (
                  <Stack key={k} direction="row" alignItems="center" gap={1} sx={{ px: 1.5, py: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      {f.etiqueta && <Typography variant="caption" color="text.secondary" display="block">{f.etiqueta}</Typography>}
                      <Typography sx={{ fontWeight: 700, wordBreak: 'break-word' }}>{f.valor}</Typography>
                    </Box>
                    <Tooltip title={`Copiar ${f.etiqueta || 'dato'}`}>
                      <IconButton aria-label={`Copiar ${f.etiqueta || f.valor}`} onClick={() => void copiar(f.valor, `${f.etiqueta || 'Dato'} copiado`)}><ContentCopyIcon fontSize="small" /></IconButton>
                    </Tooltip>
                  </Stack>
                ))}
              </Stack>
              <Button startIcon={<ContentCopyIcon />} onClick={() => void copiar(datos!, 'Datos copiados')} sx={{ mt: 1 }}>Copiar todos los datos</Button>
            </>
          )
          : <Alert severity="info">Pronto publicaremos aquí los datos para transferir. Mientras tanto, escríbenos{cfg['institucion.contacto'] ? ` a ${cfg['institucion.contacto']}` : ''}.</Alert>}
      </CardContent></Card>

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography fontWeight={800} gutterBottom>{link ? 'Si transferiste, envíanos el comprobante' : '2. Envíanos el comprobante'}</Typography>
        <Stack gap={2}>
          <TextField label="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} inputProps={{ maxLength: 80 }} />
          <TextField label="Monto aportado" value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d.]/g, ''))} inputProps={{ inputMode: 'numeric', maxLength: 12 }} InputProps={{ startAdornment: <Box component="span" sx={{ mr: 0.5 }}>$</Box> }} />
          {fono
            ? (
              <>
                <Button variant="contained" size="large" startIcon={<WhatsAppIcon />} href={`https://wa.me/${fono}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener"
                  sx={{ bgcolor: '#25D366', '&:hover': { bgcolor: '#1ebe5b' }, fontWeight: 800 }}>
                  Enviar comprobante por WhatsApp
                </Button>
                <Typography variant="body2" color="text.secondary">Se abre WhatsApp con el mensaje listo: solo adjunta la foto del comprobante. Tesorería registrará tu aporte y te enviará el recibo.</Typography>
              </>
            )
            : <Alert severity="info">Envía la foto del comprobante{cfg['institucion.contacto'] ? ` a ${cfg['institucion.contacto']}` : ' a Tesorería'}, indicando tu nombre y el monto.</Alert>}
        </Stack>
      </CardContent></Card>

      {qr && (
        <Card variant="outlined"><CardContent sx={{ textAlign: 'center' }}>
          <Typography fontWeight={800}>Comparte esta página</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Imprime este código en afiches o muéstralo en reuniones: al escanearlo se abre esta página.</Typography>
          <Box component="img" src={qr} alt="Código QR de la página para aportar" sx={{ width: 180, height: 180 }} />
          <Box><Button startIcon={<DownloadIcon />} href={qr} download="qr-aportes-ccpp.png">Descargar QR</Button></Box>
        </CardContent></Card>
      )}
    </Container>
  );
}
