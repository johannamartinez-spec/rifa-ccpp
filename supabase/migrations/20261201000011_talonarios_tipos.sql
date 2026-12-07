-- =====================================================================
-- RIFA ONLINE CCPP — 0011 Talonarios (1/2): nuevos valores de tipos
-- Va en un archivo separado porque PostgreSQL no permite usar un valor
-- de enum recién agregado dentro de la misma transacción.
-- =====================================================================

-- Número entregado en un talonario de papel, aún sin rendir
alter type public.estado_numero add value if not exists 'asignado';
