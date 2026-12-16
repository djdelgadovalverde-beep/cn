-- Ingreso y jornada se calcula con la hora de inicio y fin de las visitas (efectividad de visitas): no usa tablas nuevas.
-- Solo hay que dar la pestaña a gerencia y supervisor:
update public.roles set ver = ver || array['visitas:jor'] where clave in ('gerencia','supervisor') and not ('visitas:jor' = any(ver));
-- La tabla checkins creada antes ya no se usa; si quieres: drop table if exists public.checkins;
