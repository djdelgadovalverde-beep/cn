-- Optimización y seguridad (migraciones aplicadas: score_ecm_metas_una_vez, share_agg_plan_a_medida, seguridad_funciones_sin_sesion)
--
-- score_ecm(p_desde, p_hasta): las metas de share del periodo se calculan una sola vez en un CTE «mt»
--   (antes se recalculaba meta_periodo() por cada ECM). Mismo resultado; ~3,9 s → ~0,27 s en un mes.
-- share_agg(...): pasa a plpgsql con «set plan_cache_mode = force_custom_plan», así el planificador usa los filtros
--   reales y descarta los vacíos. Mismo resultado; ~0,86 s → ~0,39 s (un mes por PDV).
--
-- Funciones con privilegios elevados que ya no se pueden ejecutar sin sesión:
revoke execute on function public.bitacora_purga() from public, anon;
revoke execute on function public.my_regiones() from public, anon;
revoke execute on function public.region_filtro() from public, anon;
revoke execute on function public.region_ok(text) from public, anon;
revoke execute on function public.tiene_permiso(text) from public, anon;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
-- search_path fijo en funciones auxiliares
alter function public.profile_regiones_default() set search_path = public;
alter function public.es_service_role() set search_path = public;
alter function public.sub_cadena_de(text, text) set search_path = public;
alter function public.grupo_cadena_de(text) set search_path = public;
