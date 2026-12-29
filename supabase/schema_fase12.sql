-- Lectura por periodo de tareas y visitas: páginas ordenadas por fecha e id sin recorrer toda la tabla
create index if not exists tareas_fecha_id_idx on public.tareas (fecha, id);
create index if not exists visitas_fecha_id_idx on public.visitas (fecha, id);
