-- Ingreso y jornada: historial de check-in/check-out de Involves (un renglón por visita al punto de venta).
-- ent / sal = segundos desde las 00:00 del día; sys = 1 si el check-out lo cerró el sistema.
create table if not exists public.checkins (
  fecha date not null,
  empleado text not null,
  ecm text not null,
  supervisor text,
  region text, ciudad text, red text,
  pdv text not null default '',
  ent integer not null default -1,
  sal integer not null default -1,
  sys smallint not null default 0,
  cargado timestamptz not null default now(),
  unique (fecha, empleado, pdv, ent, sal)
);
create index if not exists checkins_fecha_idx on public.checkins (fecha);
create index if not exists checkins_ecm_idx on public.checkins (upper(ecm));
alter table public.checkins enable row level security;
create policy ck_sel on public.checkins for select to authenticated using (
  (select my_role()) in ('admin','gerencia')
  or ((select my_role()) = 'supervisor' and upper(supervisor) = (select my_sup()))
  or ((select my_role()) = 'asesor' and upper(ecm) = (select my_ecm())));
create policy ck_w on public.checkins for all to authenticated using ((select my_role()) = 'admin') with check ((select my_role()) = 'admin');
-- la pestaña «Ingreso y jornada» la ven gerencia y supervisor
update public.roles set ver = ver || array['visitas:jor'] where clave in ('gerencia','supervisor') and not ('visitas:jor' = any(ver));
