-- Tesorería CCPP — 0024 Enlace de pago en línea opcional para aportes (Mercado Pago, Flow, Khipu, Webpay.cl…)
insert into public.configuraciones (clave, valor, publica, descripcion) values
  ('aportes.link_pago', 'null', true, 'Enlace de pago en línea para aportes (opcional). Vacío = no se muestra el botón')
on conflict (clave) do nothing;
