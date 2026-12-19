# PROJECT_STATUS — RIFA ONLINE CCPP

Última actualización: 2026-11-11

## Módulos terminados (código + pruebas ejecutadas)
| Módulo | Estado |
|---|---|
| Base de datos: 26 tablas, RLS en todas, funciones, triggers, auditoría inmutable | ✅ probado (PostgreSQL 16) |
| Reserva pública transaccional, anti-duplicidad, liberación de vencidas, límites antiabuso | ✅ probado (60 compradores simultáneos) |
| Comprobantes: validación servidor (firma binaria, MIME, PDF activo, políglotas), bucket privado | ✅ probado (Deno + E2E) |
| Validación por Tesorería: aprobar, rechazar, pedir nuevo, manual, cancelar, revertir | ✅ probado |
| Panel: dashboard + gráficos, rifas, premios, números, compradores, pagos, reportes, usuarios/roles, bitácora, configuración | ✅ compila; flujos clave probados E2E |
| Roles y permisos editables, MFA TOTP obligatorio configurable | ✅ permisos y claim aal probados en BD |
| Sorteo: padrón congelado, compromiso de semilla, ejecución en servidor, inmutable, verificación en navegador, transmisión, acta PDF, entregas | ✅ probado |
| Reportes Excel/PDF (12 tipos, filtros fecha/rifa/curso, sólo pagos confirmados, ajustes) | ✅ probado |
| Notificaciones: cola, 8 tipos, activables, historial, reintentos (Resend) | ✅ lógica probada con proveedor simulado |
| Respaldo Google Drive: OAuth institucional, token cifrado, carpetas, idempotencia, panel de estado | ✅ lógica probada con Drive simulado |
| Webpay Plus (preparado, deshabilitado) | ⚠️ implementado, probado sólo con Transbank simulado |
| WhatsApp Cloud API (preparado, deshabilitado) | ⚠️ implementado, no probado contra Meta |
| Privacidad: política, supresión/anonimización, conservación automática | ✅ probado |
| Documentación: arquitectura, instalación, administración, tesorería, sorteo, respaldo, checklist | ✅ |

## Pruebas realizadas (todas ejecutadas el 2026-11-11)
- **Base de datos** (`db-tests/`, Vitest + PostgreSQL 16 real con capa Supabase): **40/40**, repetido 6 veces sin fallos. Incluye casos 1–16 y lista blanca de privilegios.
- **Funciones Edge** (`supabase/functions/_shared/shared_test.ts`, Deno 2.9): **14/14**; `deno check` de las 6 funciones sin errores.
- **Frontend** (Vitest + Testing Library): **15/15**; TypeScript estricto sin errores; build de producción OK.
- **E2E** (Playwright, Chrome con perfil Pixel 7, contra PostgreSQL + PostgREST 12.2.12 + función Edge real en Deno): **6/6**, casos 1–16 y 18.
- Caso 17 (Drive): probado con Drive simulado; **la conexión real no se pudo probar** (requiere la cuenta Google institucional).

## Errores encontrados y corregidos durante las pruebas
1. Funciones creadas después de la revocación de privilegios quedaban ejecutables por visitantes (incl. la cola de notificaciones con correos). → Migración 0009 de lista blanca + prueba automática.
2. Columna ambigua en `dashboard_resumen`.
3. Menú lateral en celular no se cerraba al navegar (bloqueaba la pantalla).
4. Condición de carrera tras el login: usuarios válidos veían "sin acceso" antes de cargar permisos.
5. Dependencias vulnerables: jsPDF (crítica), zod (alta), React Router (moderada) actualizadas.

## Pendiente / requiere al administrador
- Crear cuentas y desplegar (Supabase, Vercel, GitHub, Resend, Google Cloud) — ver `docs/MANUAL_INSTALACION.md`. **La aplicación no está publicada aún**: requiere sus cuentas.
- Conectar y probar Drive real y correo real con las cuentas institucionales.
- Revisión legal (Ley 20.851, Ley 21.719) — `docs/CHECKLIST_PRODUCCION.md`.
- 2 vulnerabilidades moderadas restantes en `exceljs` → `uuid` (no explotables en el uso actual: sólo generación de Excel en el panel); revisar cuando exceljs publique versión corregida.
- No probado: Realtime real de Supabase (en E2E se usa el respaldo por consulta periódica), MFA TOTP real (Supabase Auth), iPhone/Safari.

## Decisiones técnicas
- `numeros` sin datos personales → lectura pública y Realtime seguros.
- Liberación de reservas doble: pg_cron + perezosa (correcta aunque el cron falle).
- Plazo se detiene al enviar comprobante (Tesorería puede tardar).
- Compradores sin cuenta: consulta con código no adivinable (≈40 bits) + teléfono, con límite por IP.
- Sorteo commit-reveal con entropía externa; SQL y TypeScript verificados idénticos.
- Alcance Drive `drive.file` (mínimo) y bloqueo de cuentas no institucionales.
- Webpay y WhatsApp deshabilitados por defecto (costo/contrato); transferencia es la modalidad funcional.

## Próximos pasos
1. Seguir `docs/MANUAL_INSTALACION.md`. 2. Prueba de humo con la directiva (checklist). 3. Primera rifa real.

## Rifa anual: listas por vendedor (diciembre 2026)

- Modalidad `talonarios` en `rifas` (en pantalla: "Listas por vendedor"); `numeros_por_talonario` (10 por defecto).
- Migraciones 0011 (estado `asignado`) y 0012 (vendedores, talonarios, rendiciones, funciones y RLS). Pruebas DB: 53/53.
- Panel → "Listas por vendedor": pestañas Por curso (nómina con folio y números, pegar nombres, rendir), Resumen por curso (Excel/PDF), Listas y rendición, Vendedores (importar Excel/CSV).
- Impresión: hoja con lista de 10 números por persona (2 por hoja carta) o boletos recortables.
- Sólo los números rendidos como vendidos participan en el sorteo; Sorteos avisa si quedan números sin rendir.
- Probado: pruebas unitarias y de base de datos, compilación y PDF de muestra. No probado aún en producción.

### Folios con QR y enlace de la familia (migración 0013)
- Cada folio tiene dos enlaces secretos: `/f/<token>` (QR impreso en la lista: el comprador elige un número del folio y paga por transferencia con el flujo de comprobante de siempre) y `/familia/<token>` (la familia anota las ventas en efectivo; Tesorería sólo confirma el dinero).
- Las reservas desde un folio que vencen o se rechazan vuelven al folio. Las ventas pagadas por QR se suman al vendedor y a su curso.
- Panel: botón WhatsApp/copiar por estudiante, Excel de enlaces por curso, rendición prellenada con lo anotado ("Confirmar dinero recibido"), "Cambiar enlaces" si uno se filtra.
- El comprador sólo ve nombre de pila + inicial del vendedor (puede ser menor de edad).
- Pruebas: DB 59/59, unitarias 26/26, E2E en Chrome Android 9/9 (3 nuevas del flujo de folios), QR del PDF decodificado y verificado.
- Pendiente de probar en producción. El formato "boletos recortables" no lleva QR (sí la hoja de lista).

## Tesorería: socios, cuotas, libro de caja y aportes (migración 0014, diciembre 2026)
- Socios (familias): N°, nombre, RUT, celular, correo, cursos, fecha de ingreso, estado activo/retirado.
- Cuotas: sistema antiguo hasta 2024 (historial tal cual + cuota de regularización única, monto configurable, "por definir" mientras tanto); desde 2025 cuota anual por familia ($10.000 en 2025 y 2026; vence el 30/06, configurable). Se cobra desde el año de ingreso; retirados no pagan desde su retiro. Condonación con motivo y quién autorizó.
- Pagos de cuota: se aplican al año más antiguo pendiente (o al indicado), pueden adelantar el próximo año, folio de recibo correlativo, recibo PDF, botón WhatsApp (gratis), comprobante a Drive en TESORERIA/SOCIOS/NNN - Nombre. Anular (no se borra).
- Libro de caja desde el celular: ingreso/egreso/aporte, actividad (se crean al escribirlas), foto de boleta comprimida (máx. 1600 px) a Drive en TESORERIA/CAJA/año/mes. Cuotas y aportes generan su ingreso solos.
- Resumen: filtro por fechas (ej. desde abril 2023), ingresos/egresos/saldo, por actividad, por mes, cuotas por año, socios al día/con deuda, Excel.
- Importación en el navegador del Excel de socios (hojas por año + Datos socios + RESUMEN; "NO SOCIO" → aportes) y de movimientos (Fecha, Tipo, Monto, Actividad, Descripción, Medio, Persona). Repetible sin duplicar; filas idénticas dentro del mismo archivo se respetan.
- Permisos: tesoreria.ver (tesorera, presidenta, auditor) y tesoreria.gestionar (tesorera). Preparado para el portal del socio (cada socio sólo ve su ficha; retirado pierde acceso).
- Pruebas: DB 76/76, unitarias 33/33, E2E Chrome Android 13/13. Importación de las planillas reales verificada en base local (sin errores) y borrada después.
- Pendiente: portal del socio (RUT + clave, formulario "actualiza tus datos"), tienda de poleras.

## Inicio, menú por secciones y poleras (migración 0015, diciembre 2026)
- /admin abre "Inicio": caja del mes y del año, socios al día/con deuda, rifas activas, poleras, y botones rápidos (Ingreso, Egreso, Pago de cuota, Venta de polera). El resumen de rifas pasó a /admin/rifas/resumen.
- Menú agrupado: Tesorería · Poleras · Rifas · Administración.
- Poleras: modelos con tallas (precio y stock por talla, color opcional); "Llegaron poleras" suma stock y registra el egreso; ventas desde el panel (pagada o por cobrar, entregada o no), WhatsApp de confirmación, anulación que devuelve stock; ajuste de inventario con motivo; historial de stock. Cada venta pagada es un ingreso automático en Caja (actividad Poleras); comprobantes a Drive en TESORERIA/VENTAS POLERAS/año/mes.
- Pagos de rifas aprobados (desde esta versión) se anotan solos como ingreso en Caja, en la actividad "Rifa: <nombre>"; si se revierten, el ingreso queda anulado.
- Pruebas: DB 86/86, unitarias 34/34, E2E 15/15.
- Pendiente: tienda pública de poleras (compra por transferencia), portal del socio.

## Portal del socio y tienda pública de poleras (migración 0016, diciembre 2026)
- Sitio público con tres puertas: Comprar rifa · Comprar poleras · Socios: mis cuotas.
- Portal del socio (/socios): entra con RUT + clave (bcrypt en la base; sesión de 8 h con token aleatorio guardado como SHA-256; bloqueo de 15 min tras 5 fallos; mensaje igual si el RUT no existe). Clave temporal creada por Tesorería desde la ficha y enviada por WhatsApp; el socio crea su clave al primer ingreso. Ve sus cuotas, pagos y recibos PDF; informa pagos con comprobante (queda "en revisión"). Socio retirado pierde el acceso al instante. Formulario público "Solicitar acceso" (/socios/solicitar) para reunir RUT y celular.
- Tienda de poleras (/tienda): catálogo con disponibilidad, pedido que aparta el stock 60 min, código POL-XXXXXX, comprobante por código + celular (/tienda/pedido). Pedidos vencidos devuelven el stock solos.
- La función subir-comprobante acepta tipo=socio y tipo=polera (validación de archivo en el servidor, bucket privado tesoreria/portal y tesoreria/tienda).
- Panel: "Por revisar" en Socios (pagos informados y solicitudes), aprobación de pedidos web en Poleras, avisos en Inicio. Configuración: datos de transferencia y entrega de la tienda.
- Pruebas: DB 98/98, unitarias 34/34, E2E 19/19 (Chrome Android).

## Folio de recibo compartido y pestaña Aportes (migración 0017)
- Cuotas y aportes comparten la numeración del talonario físico: "siguiente folio" mira ambos; un folio no se repite (lo importado del historial se respeta).
- Ingresos/aportes del libro de caja pueden llevar N° de recibo; recibo PDF para aportes.
- "Socios, cuotas y aportes": pestaña Aportes (lista por año, buscar por nombre o N°, Excel, recibo). Los aportes siguen sumando en el libro de caja.
- La importación de la planilla de socios conserva el folio de los aportes ("NO SOCIO").
- Pruebas: DB 103/103, unitarias 34/34, E2E 20/20.

## Corregir pagos ya registrados (migración 0018)
- Pago de cuota → "Editar": fecha, forma de pago, N° de recibo, observación y subir/reemplazar comprobante (a Drive). Monto y años no se editan: se anula y se registra de nuevo. El ingreso en caja se actualiza.
- Venta de poleras pagada → "Adjuntar/Cambiar comprobante".
- Pruebas: DB 105/105, E2E 21/21.

## URL pública para enlaces y "cuota por socio"
- Todos los enlaces que se envían (WhatsApp a socios, QR y enlaces de folios, recordatorios de rifa, recuperación de clave) usan Configuración → "URL pública de la aplicación" (lib/urlPublica.ts), no la dirección desde la que se abrió el panel.
- Textos: "Cuota anual por socio".

## Ocultar rifas de la portada (0019)
- Columna `rifas.oculta`; botón "Ocultar de la página pública / Mostrar" en la ficha de la rifa (no borra nada; el enlace directo sigue funcionando). Chip "Oculta" en la lista de rifas.
- Pruebas: DB 105/105 (con caso de rifa sorteada oculta), unitarias 35/35, E2E 21/21.

## Carrusel de fotos en la portada (0020)
- Tabla `fotos_portada` (RLS: público ve sólo visibles; gestiona `configuracion.gestionar`), archivos en `rifas-publico/portada/`.
- Panel → Administración → Fotos de la portada: subir varias fotos (se achican a 1600 px), texto opcional, ordenar, ocultar, eliminar.
- Portada: carrusel con avance cada 6 s, flechas, puntos y deslizar con el dedo; respeta "reducir movimiento".
- Pruebas: DB 108/108, unitarias 35/35, E2E 22/22.

## Sesión estable en el celular
- auth.tsx: `mis_permisos` se reintenta (4 intentos con espera creciente); una falla de conexión ya no deja a la persona "sin rol" ni la manda a /admin/sin-acceso; la renovación automática del token no vuelve a consultar permisos. Pantalla "No pudimos comprobar su acceso · Reintentar".
- SinAcceso: botón Reintentar y vuelve solo al panel si el rol existe.
- Enlaces enviados: rifa-ccpp.vercel.app se reemplaza por tesoreria-ccpp.vercel.app. Chip de socios "Al día · falta período antiguo".
- Pruebas: unitarias 37/37, E2E 23/23.
- Contraseñas: botón "ojo" para mostrar la clave (Ingresar y Activar); Activar incluye el correo (autocomplete=username) para que el navegador guarde la clave NUEVA y no siga autocompletando la antigua; mensaje de clave incorrecta sugiere revisar autocompletado. E2E 24/24.

## Revista de actividades y aportes (0021)
- Tabla `revista_paginas` (portada / actividad / contraportada; color rosa·celeste·amarillo·verde; etiqueta, título, texto con viñetas, dato destacado, frase manuscrita, hasta 6 fotos en `rifas-publico/revista/`). RLS: público ve visibles; edita `configuracion.gestionar`. Precargada con el tríptico 2026 (sin datos personales ni cuenta bancaria).
- Público `/revista`: hojeo con vuelta de página 3D, deslizar, flechas/teclado, puntos, `?p=N` para compartir una página, Compartir (WhatsApp) y Descargar PDF (A5, una página por hoja). Enlace en el encabezado y tarjeta en Inicio.
- Panel → Administración → Revista: miniaturas, ordenar, ocultar, editar con vista previa y aviso si el texto no cabe, fotos (principal + collage).
- Fuentes locales @fontsource/archivo-black y @fontsource/caveat (CSP sin fuentes externas).
- Pruebas: DB 111/111, unitarias 34/34, E2E 26/26.
- Tríptico/folleto: Panel → Revista → "Subir tríptico": 2 imágenes (cara con portada primero) → se cortan en 3 en el navegador (JPEG ≤2400 px) y se ordenan portada → interior 1-3 → solapa → contratapa (lib/folleto.ts). Nuevo tipo de página `imagen` (imagen completa con fondo difuminado) y botón público "Ampliar para leer" con acercar/alejar. Opción de ocultar las demás páginas. Pruebas: unitarias 35/35, E2E revista 3/3.
- La revista se muestra incrustada al final del Inicio (VisorRevista); la tarjeta "Revista CCPP" se quitó. /revista sigue existiendo (PDF con ?imprimir=1). Migración 0022 asegura el tipo 'imagen' si 0021 se aplicó en su versión anterior. E2E 27/27.
- Revista adaptable: el ancho se calcula para que la página quepa entera en la pantalla (alto y ancho, 100svh); si todas las páginas son imágenes, la página toma la proporción de esas imágenes (sin franjas). Botón "Ver tríptico completo" (6 páginas de imagen) que vuelve a unir las caras: por fuera = páginas 5-6-1, por dentro = 2-3-4, con zoom. Impresión con la misma proporción. E2E 27/27.
- Inicio en dos columnas (≥ md): izquierda carrusel + accesos + revista; derecha (aside, fija al bajar) "Rifas solidarias". En celular: accesos → rifas → revista. E2E 27/27.

## Nuevo inicio (0023)
- Encabezado en dos barras: superior (horario, contacto, Instagram, Acceso socios, Acceso tesorería) y principal (logo; Quiénes somos · Rifas · Uniformes · Revista; botones Pagar cuota y Aportar $). Celular: menú lateral con todo. Pie con contacto y enlaces. (components/LayoutPublico.tsx, lib/configPublica.ts)
- Inicio en una columna de secciones (estilo sitio de colegio): portada con galería (carrusel a todo el ancho, nombre y lema) → 4 accesos de colores (Rifas, Uniformes, Aportar $, Pagar cuota) → Nuestro Centro de Padres → Misión, visión y valores (3 tarjetas) → Lo que hemos hecho (revista/tríptico) → Rifas solidarias (anteriores plegadas) → Conversemos (horario, correo, WhatsApp, Instagram). Menú: Quiénes somos · Actividades · Rifas · Uniformes · Contacto.
- Página pública /aportar: datos de transferencia (aportes.info_pago) y comprobante por WhatsApp (institucion.whatsapp) con mensaje listo.
- Configuración: portada.lema, portada.bienvenida, portada.mision, portada.vision, portada.valores, aportes.info_pago, institucion.whatsapp, institucion.instagram, institucion.horario (textos iniciales son propuesta, editables).
- Pruebas: E2E 27/27.
- Aportar (0024): datos de transferencia separados por línea ("Etiqueta: valor") con botón Copiar en cada uno y "Copiar todos"; botón opcional "Pagar en línea" si se configura aportes.link_pago (link de Mercado Pago/Flow/Khipu/Webpay.cl, sin integración); QR de la página para afiches (descargable). Pantalla de error con "Recargar" en vez de página en blanco (components/ErrorPantalla.tsx).
- Aportes informados (0025): en /aportar cualquiera sube el comprobante (nombre, celular, monto, fecha, mensaje, foto/PDF) → función subir-comprobante tipo=aporte guarda en tesoreria/caja/AAAA/ y llama informar_aporte (service_role; máx. 3 pendientes por celular, tope 200). Tras enviar: botón "Avisar a Tesorería por WhatsApp" (wa.me con mensaje listo; sin API pagada). Panel: Socios → Aportes → "Aportes por revisar" (ver comprobante, Aprobar con N° de recibo → registrar_movimiento origen aporte con el comprobante como respaldo y Drive; Rechazar con motivo; botón para avisar al aportante por WhatsApp). Inicio del panel cuenta "aporte(s) informados". Pruebas: DB 115/115, unitarias 36/36, E2E 28/28.
- Logo (0026): Configuración → "Logo del Centro de Padres" (PNG/JPG, se achica a 512 px con transparencia, se guarda en rifas-publico/portada/logo-*.png, config institucion.logo). Aparece en el encabezado y el pie públicos. El contacto muestra ícono de teléfono o de correo según lo que sea. E2E 29/29.
- Pedir clave sólo con RUT (0027): /socios/solicitar pide RUT y celular opcional → solicitar_acceso_rut (anon, límite por IP; respuesta igual sea o no socio). Si el RUT es de un socio, la solicitud llega con su nombre y celular registrados; si no, con aviso "El RUT no está registrado como socio". DB 116/116, E2E 29/29.
- 0028: la solicitud usa siempre el celular REGISTRADO del socio; si quien pide escribe otro, sólo queda una advertencia (⚠️) en Por revisar y ese número no se copia a la ficha. resolver_solicitud_acceso no guarda celulares vacíos.
- Tienda en mantención (0029): interruptor "Tienda web abierta / Tienda en mantención" en Panel → Poleras (config poleras.tienda_abierta). Cerrada: /tienda muestra aviso (poleras.mensaje_cerrada, editable en Configuración) y enlace para subir comprobante de pedidos ya hechos; pedir_poleras rechaza pedidos nuevos en el servidor. DB 117/117, E2E 30/30.

## Galería de fotos (0030)
- Tablas galeria_albumes (título, fecha, descripción, portada, visible) y galeria_fotos (album_id, path en rifas-publico/galeria/). Público ve álbumes visibles y sus fotos; edita configuracion.gestionar.
- Público: /galeria (álbumes con portada y cantidad), /galeria/:id (mosaico + visor a pantalla completa con deslizar, flechas y teclado). Sección "Galería de fotos" en el inicio (últimos 4 álbumes; se oculta si no hay). Menú: Galería.
- Panel → Administración → Galería de fotos: crear/editar/ocultar/eliminar álbum, subir muchas fotos (se achican a 1600 px, barra de progreso), elegir portada (la primera subida queda por defecto), borrar fotos.
- Pruebas: DB 119/119, E2E 31/31.
- Socio → aportante (0031): botón "No es socio: pasar a aportes" en la ficha; convertir_socio_en_aportante(socio, motivo) convierte cada pago en aporte del libro de caja (misma fecha, monto y N° de recibo; la caja no cambia), borra sus pagos/imputaciones/condonaciones y el socio (excepción controlada al "sin borrado" vía app.convirtiendo_socio) y deja todo en la bitácora. DB 120/120, E2E 32/32.
- Galería (0032): cada foto tiene título (80) y leyenda (300). Panel: tocar la foto abre "Foto N de M" con título/leyenda y "Guardar y seguir"; las fotos sin título se marcan en rojo. Público: título y leyenda bajo cada foto del mosaico y sobre la foto a pantalla completa. DB 120/120, E2E 32/32.
