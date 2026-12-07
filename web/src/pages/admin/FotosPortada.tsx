import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/Delete';
import { Alert, Box, Button, Card, CardContent, Grid, IconButton, Stack, Switch, TextField, Tooltip, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { FotoPortada } from '../../components/Carrusel';
import { Cargando, Confirmar, ErrorCaja, useAviso } from '../../components/comunes';
import { mensajeError } from '../../lib/errores';
import { urlPublica } from '../../lib/formato';
import { supabase } from '../../lib/supabase';
import { prepararArchivo } from '../../lib/tesoreria';

export default function FotosPortada() {
  const avisar = useAviso();
  const [fotos, setFotos] = useState<FotoPortada[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [borrar, setBorrar] = useState<FotoPortada | null>(null);

  const cargar = async () => {
    const { data, error: e } = await supabase.from('fotos_portada').select('id, path, titulo, orden, activa').order('orden').order('created_at');
    if (e) setError(mensajeError(e)); else setFotos(data as FotoPortada[]);
  };
  useEffect(() => { void cargar(); }, []);

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setSubiendo(true); setError(null);
    try {
      let orden = Math.max(0, ...(fotos ?? []).map((f) => f.orden));
      for (const f of Array.from(lista)) {
        if (!f.type.startsWith('image/')) throw new Error(`"${f.name}" no es una foto`);
        const { blob, ext } = await prepararArchivo(f);
        const ruta = `portada/${crypto.randomUUID()}.${ext}`;
        const { error: e1 } = await supabase.storage.from('rifas-publico').upload(ruta, blob, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
        if (e1) throw e1;
        orden += 1;
        const { error: e2 } = await supabase.from('fotos_portada').insert({ path: ruta, orden });
        if (e2) throw e2;
      }
      avisar(lista.length === 1 ? 'Foto agregada a la portada' : `${lista.length} fotos agregadas a la portada`);
      await cargar();
    } catch (e) { setError(mensajeError(e)); } finally { setSubiendo(false); }
  };

  const actualizar = async (id: string, cambios: Partial<FotoPortada>) => {
    const { error: e } = await supabase.from('fotos_portada').update(cambios).eq('id', id);
    if (e) { avisar(mensajeError(e), 'error'); return false; }
    return true;
  };

  const mover = async (k: number, d: -1 | 1) => {
    if (!fotos) return;
    const lista = [...fotos];
    [lista[k], lista[k + d]] = [lista[k + d], lista[k]];
    setFotos(lista);
    await Promise.all(lista.map((f, j) => (f.orden !== j + 1 ? actualizar(f.id, { orden: j + 1 }) : true)));
    await cargar();
  };

  const eliminar = async () => {
    if (!borrar) return;
    const { error: e } = await supabase.from('fotos_portada').delete().eq('id', borrar.id);
    if (e) throw new Error(mensajeError(e));
    await supabase.storage.from('rifas-publico').remove([borrar.path]);
    setBorrar(null); avisar('Foto eliminada'); await cargar();
  };

  if (!fotos) return error ? <ErrorCaja error={error} onReintentar={cargar} /> : <Cargando />;

  return (
    <>
      <Typography variant="h1" gutterBottom>Fotos de la portada</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Estas fotos se muestran en un carrusel al inicio de la página pública. Las fotos del celular se achican solas antes de subirse.
      </Typography>
      <Alert severity="warning" sx={{ mb: 2 }}>
        La página es pública: use fotos donde no se reconozcan niños y niñas, o con autorización de sus apoderados.
      </Alert>
      <Button variant="contained" component="label" startIcon={<AddPhotoAlternateIcon />} disabled={subiendo} sx={{ mb: 2 }}>
        {subiendo ? 'Subiendo…' : 'Agregar fotos'}
        <input hidden type="file" accept="image/*" multiple onChange={(e) => { void subir(e.target.files); e.target.value = ''; }} />
      </Button>
      <ErrorCaja error={error} />
      {fotos.length === 0 && <Typography>Aún no hay fotos. Mientras no haya, la portada se ve sin carrusel.</Typography>}
      <Grid container spacing={2}>
        {fotos.map((f, k) => (
          <Grid item xs={12} sm={6} md={4} key={f.id}>
            <Card sx={{ opacity: f.activa ? 1 : 0.55 }}>
              <Box component="img" src={urlPublica(f.path)} alt={f.titulo ?? `Foto ${k + 1}`} sx={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'contain', display: 'block', bgcolor: 'grey.900' }} />
              <CardContent>
                <TextField label="Texto sobre la foto (opcional)" size="small" fullWidth defaultValue={f.titulo ?? ''} inputProps={{ maxLength: 120 }}
                  onBlur={async (e) => {
                    const t = e.target.value.trim() || null;
                    if (t !== f.titulo && await actualizar(f.id, { titulo: t })) { avisar('Texto guardado'); await cargar(); }
                  }} />
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 1 }}>
                  <Stack direction="row" alignItems="center">
                    <Switch checked={f.activa} inputProps={{ 'aria-label': 'Mostrar en la portada' }}
                      onChange={async (e) => {
                        const activa = e.target.checked;
                        setFotos((l) => l && l.map((x) => (x.id === f.id ? { ...x, activa } : x)));
                        if (!await actualizar(f.id, { activa })) await cargar();
                      }} />
                    <Typography variant="body2">{f.activa ? 'Visible' : 'Oculta'}</Typography>
                  </Stack>
                  <Box>
                    <Tooltip title="Mover antes"><span><IconButton disabled={k === 0} onClick={() => void mover(k, -1)}><ArrowUpwardIcon /></IconButton></span></Tooltip>
                    <Tooltip title="Mover después"><span><IconButton disabled={k === fotos.length - 1} onClick={() => void mover(k, 1)}><ArrowDownwardIcon /></IconButton></span></Tooltip>
                    <Tooltip title="Eliminar"><IconButton color="error" onClick={() => setBorrar(f)}><DeleteIcon /></IconButton></Tooltip>
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
      <Confirmar abierto={!!borrar} titulo="Eliminar foto" mensaje="La foto se quita de la portada y se borra. Si solo quiere esconderla por un tiempo, use el interruptor Visible."
        textoConfirmar="Eliminar" peligro onCancelar={() => setBorrar(null)} onConfirmar={eliminar} />
    </>
  );
}
