import CheckroomIcon from '@mui/icons-material/Checkroom';
import ConfirmationNumberIcon from '@mui/icons-material/ConfirmationNumber';
import EventIcon from '@mui/icons-material/Event';
import PersonIcon from '@mui/icons-material/Person';
import { Box, Button, Card, CardActionArea, CardContent, CardMedia, Chip, Container, Grid, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Carrusel from '../../components/Carrusel';
import { VisorRevista } from './Revista';
import { Cargando, ErrorCaja } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { ESTADO_RIFA } from '../../lib/estados';
import { clp, fechaLarga, urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import type { Rifa } from '../../lib/tipos';

export default function Inicio() {
  const [rifas, setRifas] = useState<Rifa[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = async () => {
    setError(null);
    const { data, error: e } = await supabase.from('rifas').select('*').neq('estado', 'borrador').eq('oculta', false).order('fecha_sorteo', { ascending: false });
    if (e) setError(mensajeError(e));
    else setRifas(data as Rifa[]);
  };
  useEffect(() => { void cargar(); }, []);

  const activas = rifas?.filter((r) => r.estado === 'activa') ?? [];
  const otras = rifas?.filter((r) => r.estado !== 'activa') ?? [];

  return (
    <Container maxWidth="lg" sx={{
      py: 3, display: 'grid', columnGap: 4,
      // celular: todo en una columna (rifas antes de la revista); computador: rifas en la columna derecha
      gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 340px' },
      gridTemplateAreas: { xs: '"arriba" "rifas" "revista"', md: '"arriba rifas" "revista rifas"' },
      alignItems: 'start',
    }}>
      <Box sx={{ gridArea: 'arriba' }}>
      <Carrusel />
      <Grid container spacing={1.5} sx={{ mb: 4 }}>
        {([
          ['#rifas', <ConfirmationNumberIcon key="r" />, 'Comprar rifa', 'Elija sus números y pague por transferencia'],
          ['/tienda', <CheckroomIcon key="p" />, 'Comprar poleras', 'Modelos y tallas disponibles'],
          ['/socios', <PersonIcon key="s" />, 'Socios: mis cuotas', 'Ingrese con su RUT y clave'],
        ] as [string, React.ReactNode, string, string][]).map(([a, i, t, d]) => (
          <Grid item xs={12} sm={4} key={t}>
            <Card sx={{ height: '100%' }}>
              <CardActionArea {...(a.startsWith('#') ? { href: a } : { component: Link, to: a })} sx={{ height: '100%' }}>
                <CardContent>
                  <Stack direction="row" gap={1.5} alignItems="center">
                    <Box sx={{ color: 'primary.main', display: 'flex', '& svg': { fontSize: 36 } }}>{i}</Box>
                    <Box><Typography fontWeight={800} fontSize={18}>{t}</Typography><Typography variant="body2" color="text.secondary">{d}</Typography></Box>
                  </Stack>
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ))}
      </Grid>
      </Box>
      <Box component="aside" aria-label="Rifas solidarias" sx={{ gridArea: 'rifas', position: { md: 'sticky' }, top: { md: 16 }, mb: { xs: 2, md: 0 } }}>
      <Typography variant="h2" gutterBottom id="rifas" sx={{ fontSize: { xs: 26, md: 24 }, fontWeight: 800 }}>Rifas solidarias</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Elige tus números desde el celular, transfiere y envía tu comprobante. No necesitas crear una cuenta.
      </Typography>
      <ErrorCaja error={error} onReintentar={cargar} />
      {!rifas && !error && <Cargando />}
      {rifas && activas.length === 0 && <Typography sx={{ mb: 2 }}>En este momento no hay rifas con venta abierta.</Typography>}
      <Grid container spacing={2}>
        {activas.map((r) => <Grid item xs={12} key={r.id}><TarjetaRifa r={r} destacada /></Grid>)}
      </Grid>
      {otras.length > 0 && (
        <>
          <Typography variant="h3" sx={{ mt: 3, mb: 1.5, fontSize: 18 }}>Rifas anteriores y cerradas</Typography>
          <Grid container spacing={1.5}>
            {otras.map((r) => <Grid item xs={12} sm={6} md={12} key={r.id}><TarjetaRifa r={r} /></Grid>)}
          </Grid>
        </>
      )}
      </Box>
      <Box sx={{ gridArea: 'revista', mt: { xs: 3, md: 1 }, pt: { xs: 3, md: 0 }, borderTop: { xs: 1, md: 0 }, borderColor: 'divider' }}><VisorRevista /></Box>
    </Container>
  );
}

function TarjetaRifa({ r, destacada = false }: { r: Rifa; destacada?: boolean }) {
  const e = ESTADO_RIFA[r.estado];
  return (
    <Card>
      <CardActionArea component={Link} to={`/rifa/${r.id}`}>
        {r.afiche_path && <CardMedia component="img" image={urlPublica(r.afiche_path)} alt={`Afiche de ${r.nombre}`} sx={{ maxHeight: destacada ? 280 : 160, objectFit: 'cover' }} loading="lazy" />}
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
            <Typography variant={destacada ? 'h2' : 'h3'}>{r.nombre}</Typography>
            <Chip label={e.etiqueta} color={e.color} size="small" />
          </Stack>
          <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 1, color: 'text.secondary' }}>
            <EventIcon fontSize="small" /> <Typography variant="body2">Sorteo: {fechaLarga(r.fecha_sorteo)}</Typography>
          </Stack>
          <Typography sx={{ mt: 1 }}><b>{clp(r.precio_numero)}</b> por número</Typography>
          {destacada && (
            <Box sx={{ mt: 2 }}>
              <Button variant="contained" color="secondary" size="large" component="span">Elegir mis números</Button>
            </Box>
          )}
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
