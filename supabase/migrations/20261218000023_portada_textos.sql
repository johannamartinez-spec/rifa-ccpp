-- Tesorería CCPP — 0023 Textos editables de la página de inicio (quiénes somos, misión, visión, valores, aportes)
insert into public.configuraciones (clave, valor, publica, descripcion) values
  ('portada.lema', '"Trabajando en equipo por una educación con sentido"', true, 'Frase destacada de la portada'),
  ('portada.bienvenida', '"Somos una organización formada por madres, padres y apoderad@s que colaboran con el colegio por el bien de nuestros hij@s."', true, 'Quiénes somos'),
  ('portada.mision', '"Representar y acompañar a las familias del colegio, colaborando con la comunidad educativa para mejorar el bienestar y la formación de nuestros estudiantes."', true, 'Misión del Centro de Padres'),
  ('portada.vision', '"Ser un Centro de Padres cercano, participativo y transparente, reconocido por trabajar en equipo con el colegio por una educación con sentido."', true, 'Visión del Centro de Padres'),
  ('portada.valores', '"Trabajo en equipo\nParticipación\nTransparencia\nRespeto\nCompromiso"', true, 'Valores (uno por línea)'),
  ('aportes.info_pago', 'null', true, 'Datos de transferencia para aportes voluntarios'),
  ('institucion.whatsapp', 'null', true, 'WhatsApp de Tesorería para recibir comprobantes (ej: 56912345678)'),
  ('institucion.instagram', 'null', true, 'Usuario de Instagram del Centro de Padres (sin @)'),
  ('institucion.horario', 'null', true, 'Horario de atención del Centro de Padres')
on conflict (clave) do nothing;
