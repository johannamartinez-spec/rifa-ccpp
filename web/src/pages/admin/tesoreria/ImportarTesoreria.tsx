import UploadFileIcon from '@mui/icons-material/UploadFile';
import { Alert, Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useAviso } from '../../../components/comunes';
import { mensajeError } from '../../../lib/errores';
import { clp } from '../../../lib/formato';
import {
  leerLibroMovimientos, leerLibroSocios, leerXlsx, type MovimientoImportado, type ResultadoSocios,
} from '../../../lib/importarTesoreria';
import { descargar } from '../../../lib/reportes';
import { rpc } from '../../../lib/supabase';

interface RespSocios { socios_nuevos: number; socios_procesados: number; pagos: number; aportes: number; duplicados: number; errores: { tipo: string; ref: string; error: string }[] }
interface RespMovs { importados: number; duplicados: number; errores: { fila: number; error: string }[] }

export default function ImportarTesoreria() {
  const avisar = useAviso();
  const [socios, setSocios] = useState<(ResultadoSocios & { archivo: string }) | null>(null);
  const [movs, setMovs] = useState<{ filas: MovimientoImportado[]; errores: string[]; archivo: string } | null>(null);
  const [resS, setResS] = useState<RespSocios | null>(null);
  const [resM, setResM] = useState<RespMovs | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  const leer = async (f: File | undefined, tipo: 'socios' | 'movs') => {
    if (!f) return;
    try {
      const libro = await leerXlsx(f);
      if (tipo === 'socios') { setResS(null); setSocios({ ...leerLibroSocios(libro), archivo: f.name }); }
      else { setResM(null); setMovs({ ...leerLibroMovimientos(libro), archivo: f.name }); }
    } catch (e) { avisar(mensajeError(e), 'error'); }
  };
  const importarSocios = async () => {
    setTrabajando(true);
    try {
      const r = await rpc<RespSocios>('importar_historial_socios', { p: { socios: socios!.socios, pagos: socios!.pagos, aportes: socios!.aportes } });
      setResS(r); setSocios(null);
    } catch (e) { avisar(mensajeError(e), 'error'); } finally { setTrabajando(false); }
  };
  const importarMovs = async () => {
    setTrabajando(true);
    try { setResM(await rpc<RespMovs>('importar_movimientos', { p_filas: movs!.filas })); setMovs(null); }
    catch (e) { avisar(mensajeError(e), 'error'); } finally { setTrabajando(false); }
  };
  const plantilla = () => descargar(new Blob(['﻿Fecha;Tipo;Monto;Actividad;Descripción;Medio;Persona\n15-03-2026;Egreso;12500;Café literario 2026;Vasos y servilletas;Efectivo;Líder\n'],
    { type: 'text/csv;charset=utf-8' }), 'plantilla_movimientos.csv');

  const sumaPagos = socios?.pagos.reduce((a, p) => a + p.monto, 0) ?? 0;
  return (
    <>
      <Typography variant="h1" gutterBottom>Importar planillas</Typography>
      <Alert severity="info" sx={{ mb: 2 }}>
        Los archivos se leen en este dispositivo. Nada se guarda hasta que aprieta <b>Importar</b>. Se puede repetir sin duplicar: lo que ya está cargado se omite.
      </Alert>

      <Card sx={{ mb: 2 }}><CardContent>
        <Typography variant="h3" gutterBottom>1. Registro de socios</Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          El Excel con una hoja por año (2022, 2023…) y las hojas "Datos socios" y "RESUMEN". Los marcados como "NO SOCIO" se cargan como aportes.
        </Typography>
        <Button variant="contained" component="label" startIcon={<UploadFileIcon />}>Elegir Excel de socios
          <input hidden type="file" accept=".xlsx" onChange={(e) => { void leer(e.target.files?.[0], 'socios'); e.target.value = ''; }} />
        </Button>
        {socios && (
          <Box sx={{ mt: 2 }}>
            <Typography><b>{socios.archivo}</b> (años {socios.anios.join(', ')}):</Typography>
            <Typography>• {socios.socios.length} socios ({socios.socios.filter((s) => s.estado === 'activo').length} activos, {socios.socios.filter((s) => s.estado === 'retirado').length} retirados)</Typography>
            <Typography>• {socios.pagos.length} pagos de cuotas por {clp(sumaPagos)}</Typography>
            <Typography>• {socios.aportes.length} aportes de personas no socias por {clp(socios.aportes.reduce((a, p) => a + p.monto, 0))}</Typography>
            {socios.socios.some((s) => !s.fecha_ingreso) && <Typography color="warning.main">• {socios.socios.filter((s) => !s.fecha_ingreso).length} socios sin fecha de ingreso: complétela en su ficha.</Typography>}
            {socios.avisos.map((a) => <Typography key={a} variant="body2" color="warning.main">• {a}</Typography>)}
            <Stack direction="row" gap={1} sx={{ mt: 1 }}>
              <Button variant="contained" onClick={importarSocios} disabled={trabajando}>{trabajando ? 'Importando…' : 'Importar'}</Button>
              <Button onClick={() => setSocios(null)}>Cancelar</Button>
            </Stack>
          </Box>
        )}
        {resS && (
          <Alert severity={resS.errores.length ? 'warning' : 'success'} sx={{ mt: 2 }}>
            {resS.socios_nuevos} socios nuevos ({resS.socios_procesados} procesados) · {resS.pagos} pagos · {resS.aportes} aportes · {resS.duplicados} ya estaban.
            {resS.errores.slice(0, 10).map((e, i) => <div key={i}>{e.tipo} {e.ref}: {e.error}</div>)}
          </Alert>
        )}
      </CardContent></Card>

      <Card><CardContent>
        <Typography variant="h3" gutterBottom>2. Movimientos (ingresos y egresos)</Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          Una hoja con las columnas <b>Fecha, Tipo</b> (Ingreso o Egreso), <b>Monto, Actividad, Descripción</b>, y opcionalmente Medio y Persona.
          Las cuotas no van aquí: vienen del registro de socios.
        </Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" component="label" startIcon={<UploadFileIcon />}>Elegir Excel de movimientos
            <input hidden type="file" accept=".xlsx" onChange={(e) => { void leer(e.target.files?.[0], 'movs'); e.target.value = ''; }} />
          </Button>
          <Button onClick={plantilla}>Descargar plantilla</Button>
        </Stack>
        {movs && (
          <Box sx={{ mt: 2 }}>
            <Typography><b>{movs.archivo}</b>: {movs.filas.length} movimientos · ingresos {clp(movs.filas.filter((f) => f.tipo === 'ingreso').reduce((a, f) => a + f.monto, 0))} · egresos {clp(movs.filas.filter((f) => f.tipo === 'egreso').reduce((a, f) => a + f.monto, 0))}</Typography>
            {movs.errores.length > 0 && <Alert severity="warning" sx={{ my: 1 }}>{movs.errores.length} filas no se importarán: {movs.errores.slice(0, 8).join(' ')}</Alert>}
            <Stack direction="row" gap={1} sx={{ mt: 1 }}>
              <Button variant="contained" onClick={importarMovs} disabled={trabajando || movs.filas.length === 0}>{trabajando ? 'Importando…' : `Importar ${movs.filas.length}`}</Button>
              <Button onClick={() => setMovs(null)}>Cancelar</Button>
            </Stack>
          </Box>
        )}
        {resM && (
          <Alert severity={resM.errores.length ? 'warning' : 'success'} sx={{ mt: 2 }}>
            {resM.importados} importados · {resM.duplicados} ya estaban.
            {resM.errores.slice(0, 10).map((e) => <div key={e.fila}>Fila {e.fila}: {e.error}</div>)}
          </Alert>
        )}
      </CardContent></Card>
    </>
  );
}
