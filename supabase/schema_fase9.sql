-- Novedades del punto de venta (encuesta de Involves «NOVEDADES DEL PUNTO DE VENTA - SEMANAL»).
-- Sirven en «Asignar motivos»: motivo sugerido, fotos (enlaces de Involves), ubicación indicada y comentario.
create table if not exists public.novedades (
  id_enc bigint primary key,
  fecha date not null, hora text,
  codigo text, pdv text, cadena text, ecm text, regional text,
  novedad text, maps text, lat double precision, lng double precision, codigo_real text, nombre_real text, comentario text, fotos text,
  cargado timestamptz not null default now()
);
create index if not exists novedades_cod_fecha_idx on public.novedades (codigo, fecha);
alter table public.novedades enable row level security;
create policy nov_sel on public.novedades for select to authenticated using ((select my_role()) is not null);
create policy nov_w on public.novedades for all to authenticated using ((select my_role()) = 'admin') with check ((select my_role()) = 'admin');

-- Edge Function resolver-maps (supabase/functions/resolver-maps): convierte enlaces cortos de Google Maps en coordenadas.
