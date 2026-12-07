-- Tesorería CCPP — 0019 Ocultar rifas de la página pública
-- Permite sacar de la portada rifas de prueba o antiguas sin borrarlas (siguen
-- en el panel y su enlace directo sigue funcionando para verificar el sorteo).
alter table public.rifas add column if not exists oculta boolean not null default false;
comment on column public.rifas.oculta is 'Si es verdadera, la rifa no se lista en la portada pública';

-- Una rifa sorteada también se puede ocultar / mostrar
do $$
declare v_def text; v_nuevo text;
begin
  v_def := pg_get_functiondef('interno.tg_rifa_proteger()'::regprocedure);
  v_nuevo := replace(v_def, $q$- 'afiche_path' - 'contacto')$q$, $q$- 'afiche_path' - 'contacto' - 'oculta')$q$);
  if v_nuevo = v_def then raise exception 'No se pudo parchar tg_rifa_proteger'; end if;
  execute v_nuevo;
end $$;
