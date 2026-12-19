import { Alert, Box, Button, Card, CardContent, FormControlLabel, Grid, Stack, Switch, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { Cargando, Confirmar, useAviso } from '../../components/comunes';
import { urlPublica } from '../../lib/formato';
import { mensajeError } from '../../lib/errores';
import { rpc, supabase } from '../../lib/supabase';

const TEXTOS: { clave: string; etiqueta: string; ayuda?: string }[] = [
  { clave: 'institucion.colegio', etiqueta: 'Nombre del colegio' },
  { clave: 'institucion.centro_padres', etiqueta: 'Nombre del Centro de Padres' },
  { clave: 'institucion.contacto', etiqueta: 'Contacto público (correo o teléfono de Tesorería)' },
  { clave: 'portada.lema', etiqueta: 'Inicio: frase destacada' },
  { clave: 'portada.bienvenida', etiqueta: 'Inicio: Quiénes somos', ayuda: 'Texto breve de presentación' },
  { clave: 'portada.mision', etiqueta: 'Inicio: Misión' },
  { clave: 'portada.vision', etiqueta: 'Inicio: Visión' },
  { clave: 'portada.valores', etiqueta: 'Inicio: Valores', ayuda: 'Uno por línea' },
  { clave: 'aportes.info_pago', etiqueta: 'Aportes voluntarios: datos para transferir', ayuda: 'Banco, tipo y N° de cuenta, RUT, nombre, correo. Se muestran en la página Aportar' },
  { clave: 'aportes.link_pago', etiqueta: 'Aportes: enlace de pago en línea (opcional)', ayuda: 'Si crean un link de pago en Mercado Pago, Flow, Khipu o Webpay.cl, péguelo aquí (https://…). Vacío = no se muestra' },
  { clave: 'institucion.whatsapp', etiqueta: 'WhatsApp de Tesorería', ayuda: 'Con código de país, sin + ni espacios. Ej: 56912345678. Para que envíen comprobantes de aportes' },
  { clave: 'institucion.instagram', etiqueta: 'Instagram del Centro de Padres (sin @)', ayuda: 'Ej: ccpp_el_sol. Vacío = no se muestra' },
  { clave: 'institucion.horario', etiqueta: 'Horario de atención', ayuda: 'Ej: Viernes 14:30 horas en el colegio. Vacío = no se muestra' },
  { clave: 'institucion.url_publica', etiqueta: 'URL pública de la aplicación', ayuda: 'Se usa en los enlaces que se envían por WhatsApp, QR y correo. Debe ser: https://tesoreria-ccpp.vercel.app' },
  { clave: 'poleras.info_pago', etiqueta: 'Tienda de poleras: datos para transferir', ayuda: 'Banco, tipo y N° de cuenta, RUT, nombre, correo. Vacío = se usan los de la última rifa' },
  { clave: 'poleras.mensaje_cerrada', etiqueta: 'Tienda de poleras: mensaje en mantención', ayuda: 'Se muestra cuando apaga "Tienda web abierta" en Poleras' },
  { clave: 'poleras.retiro', etiqueta: 'Tienda de poleras: cómo se entregan', ayuda: 'Ej: Se retiran en secretaría del colegio de lunes a viernes' },
  { clave: 'drive.cuenta_institucional', etiqueta: 'Correo de la cuenta Google institucional de Tesorería', ayuda: 'Sólo esta cuenta podrá conectarse para los respaldos en Drive' },
];

const LARGOS = ['poleras.info_pago', 'aportes.info_pago', 'portada.bienvenida', 'portada.mision', 'portada.vision', 'portada.valores'];

export default function Configuracion() {
  const avisar = useAviso();
  const [cfg, setCfg] = useState<Record<string, any> | null>(null);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [meses, setMeses] = useState('24');
  const [politica, setPolitica] = useState(false);

  const cargar = useCallback(async () => {
    const { data } = await supabase.from('configuraciones').select('clave, valor');
    const c = Object.fromEntries((data ?? []).map((x) => [x.clave, x.valor]));
    setCfg(c);
    setBorrador(Object.fromEntries(TEXTOS.map((t) => [t.clave, c[t.clave] == null ? '' : String(c[t.clave])])));
    setMeses(String(c['privacidad.meses_conservacion'] ?? 24));
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = async (clave: string, valor: unknown) => {
    const { error } = await supabase.from('configuraciones').update({ valor }).eq('clave', clave);
    if (error) throw new Error(mensajeError(error));
  };
  const guardarTodo = async () => {
    try {
      for (const t of TEXTOS) {
        const v = borrador[t.clave].trim();
        await guardar(t.clave, t.clave === 'drive.cuenta_institucional' ? v.toLowerCase() : v);
      }
      await guardar('privacidad.meses_conservacion', Math.max(1, Number(meses) || 24));
      avisar('Configuración guardada'); void cargar();
    } catch (e) { avisar((e as Error).message, 'error'); }
  };

  if (!cfg) return <Cargando />;
  return (
    <>
      <Typography variant="h1" gutterBottom>Configuración</Typography>
      <LogoCentro ruta={typeof cfg['institucion.logo'] === 'string' ? cfg['institucion.logo'] : null} onCambio={cargar} guardar={guardar} />
      <Card><CardContent>
        <Grid container spacing={2}>
          {TEXTOS.map((t) => (
            <Grid item xs={12} md={6} key={t.clave}>
              <TextField label={t.etiqueta} helperText={t.ayuda} multiline={LARGOS.includes(t.clave)} minRows={LARGOS.includes(t.clave) ? 3 : undefined} value={borrador[t.clave] ?? ''} onChange={(e) => setBorrador({ ...borrador, [t.clave]: e.target.value })} />
            </Grid>
          ))}
          <Grid item xs={12} md={6}>
            <TextField type="number" label="Meses de conservación de datos personales tras el sorteo" value={meses} onChange={(e) => setMeses(e.target.value)} />
          </Grid>
        </Grid>
        <Button variant="contained" sx={{ mt: 2 }} onClick={guardarTodo}>Guardar</Button>
      </CardContent></Card>

      <Card sx={{ mt: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Seguridad</Typography>
        <FormControlLabel control={<Switch checked={!!cfg['seguridad.mfa_obligatorio']} onChange={async (e) => { try { await guardar('seguridad.mfa_obligatorio', e.target.checked); void cargar(); } catch (er) { avisar((er as Error).message, 'error'); } }} />}
          label="Exigir verificación en dos pasos (TOTP) a todos los administradores" />
        <Alert severity="warning" sx={{ mt: 1 }}>Recomendado mantenerlo activo. Si lo desactiva, una contraseña filtrada bastaría para acceder al panel.</Alert>
      </CardContent></Card>

      <Card sx={{ mt: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>Protección de datos personales</Typography>
        <Typography gutterBottom>Aplica la política de conservación: anonimiza a los compradores cuyas rifas fueron sorteadas hace más de {meses} meses, sin reservas en curso ni premios pendientes. Se ejecuta también automáticamente cada mes si se configuraron las tareas programadas.</Typography>
        <Stack direction="row" gap={1}><Button variant="outlined" color="error" onClick={() => setPolitica(true)}>Aplicar ahora</Button></Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Para solicitudes individuales de supresión, use "Suprimir datos" en Compradores.</Typography>
      </CardContent></Card>

      <Confirmar abierto={politica} titulo="Aplicar política de conservación" peligro mensaje="Los datos personales anonimizados no se pueden recuperar."
        onCancelar={() => setPolitica(false)} onConfirmar={async () => { const n = await rpc<number>('aplicar_politica_conservacion'); setPolitica(false); avisar(`${n} compradores anonimizados`); }} />
    </>
  );
}

/** Logo del Centro de Padres: se muestra en el encabezado y el pie de la página pública. */
function LogoCentro({ ruta, onCambio, guardar }: { ruta: string | null; onCambio: () => void; guardar: (clave: string, valor: unknown) => Promise<void> }) {
  const avisar = useAviso();
  const [subiendo, setSubiendo] = useState(false);
  const subir = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { avisar('Use una imagen PNG o JPG', 'error'); return; }
    setSubiendo(true);
    try {
      // se achica a 512 px conservando la transparencia (PNG)
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('No se pudo leer la imagen');
      const nueva = `portada/logo-${crypto.randomUUID()}.png`;
      const { error } = await supabase.storage.from('rifas-publico').upload(nueva, blob, { contentType: 'image/png', upsert: false });
      if (error) throw new Error(mensajeError(error));
      await guardar('institucion.logo', nueva);
      if (ruta) await supabase.storage.from('rifas-publico').remove([ruta]);
      avisar('Logo actualizado'); onCambio();
    } catch (e) { avisar(mensajeError(e), 'error'); } finally { setSubiendo(false); }
  };
  const quitar = async () => {
    try { await guardar('institucion.logo', null); if (ruta) await supabase.storage.from('rifas-publico').remove([ruta]); avisar('Logo quitado'); onCambio(); } catch (e) { avisar(mensajeError(e), 'error'); }
  };
  return (
    <Card sx={{ mb: 2 }}><CardContent>
      <Typography variant="h3" gutterBottom>Logo del Centro de Padres</Typography>
      <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
        <Box sx={{ width: 96, height: 96, borderRadius: 2, border: 1, borderColor: 'divider', display: 'grid', placeItems: 'center', bgcolor: '#fff' }}>
          {ruta ? <Box component="img" src={urlPublica(ruta)} alt="Logo actual" sx={{ maxWidth: 88, maxHeight: 88 }} /> : <Typography variant="body2" color="text.secondary">Sin logo</Typography>}
        </Box>
        <Stack gap={1}>
          <Button variant="contained" component="label" disabled={subiendo}>
            {subiendo ? 'Subiendo…' : ruta ? 'Cambiar logo' : 'Subir logo'}
            <input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = ''; }} />
          </Button>
          {ruta && <Button color="error" onClick={() => void quitar()}>Quitar logo</Button>}
          <Typography variant="body2" color="text.secondary">Ideal: PNG con fondo transparente, cuadrado. Se muestra arriba en la página pública.</Typography>
        </Stack>
      </Stack>
    </CardContent></Card>
  );
}
