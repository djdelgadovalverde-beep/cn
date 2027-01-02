-- Filtro «Días del mes»: parámetro opcional p_dias en share_agg, share_pdv_sem y precios_aud (null = todos los días)
do $$
declare r record; n text; t text;
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) d, p.oid::regprocedure::text firma from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname in ('share_agg', 'share_pdv_sem', 'precios_aud') and p.prosrc not like '%p_dias%' loop
    n := regexp_replace(r.d, '\)(\s+RETURNS )', ', p_dias integer[] DEFAULT NULL::integer[])\1');
    t := case when r.proname = 'precios_aud' then 'fecha' else 's.fecha' end;
    n := replace(n, 'where ' || t || ' between p_desde and p_hasta and', 'where ' || t || ' between p_desde and p_hasta and (p_dias is null or extract(day from ' || t || ')::int = any(p_dias)) and');
    if position('p_dias integer[]' in n) = 0 or position('any(p_dias)' in n) = 0 then raise exception '%: no coincide', r.proname; end if;
    execute 'drop function ' || r.firma;
    execute n;
  end loop;
  for r in select p.oid::regprocedure::text firma from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('share_agg', 'share_pdv_sem', 'precios_aud') loop
    execute 'revoke all on function ' || r.firma || ' from public, anon';
    execute 'grant execute on function ' || r.firma || ' to authenticated, service_role';
  end loop;
end $$;
notify pgrst, 'reload schema';
