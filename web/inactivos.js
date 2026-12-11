'use strict';
/* Visitas y tareas perdidas / fuera de rango de PDV inactivos: se justifican en bloque con un motivo que elige quien carga los datos. */
(function () {
  const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  async function pendientes(desde) {
    const ina = await CN.fetchPar((o) => sb.from('rutero').select('codigo,pdv', o).eq('activo', false).order('codigo')); if (!ina.length) return null;
    const nom = Object.fromEntries(ina.map((x) => [x.codigo, x.pdv || '']));
    const out = { vis: [], tar: [], nom, pdv: ina.length };
    for (const [tp, tabla, cats] of [['vis', 'visitas', ['P', 'F']], ['tar', 'tareas', ['P', 'M']]]) {
      for (const cs of chunks(ina.map((x) => x.codigo), 150)) {
        let rows = await CN.fetchPar((o) => { let q = sb.from(tabla).select('id,fecha,codigo_cliente,cliente,categoria', o).in('categoria', cats).in('codigo_cliente', cs).order('id'); if (desde) q = q.gte('fecha', desde); return q; });
        if (!rows.length) continue; const ya = new Set();
        for (const ids of chunks(rows.map((r) => r.id), 300)) { const { data } = await sb.from('justificaciones').select('registro_id').eq('tipo', tp).in('registro_id', ids); (data || []).forEach((j) => ya.add(j.registro_id)); }
        out[tp].push(...rows.filter((r) => !ya.has(r.id)));
      }
    }
    return out.vis.length || out.tar.length ? out : null;
  }
  /* abre el modal; devuelve true si se justificó algo. «contexto» solo cambia el texto de arriba. */
  CN.justInactivos = async function (contexto) {
    let P; try { P = await pendientes(''); } catch (e) { console.warn('inactivos', e); return false; } if (!P) return false;
    return new Promise((res) => {
      const m = document.createElement('div'); m.className = 'modal'; const tot = P.vis.length + P.tar.length;
      const mots = (S.motivos || []).filter((c) => c.activo && c.tipo === 'ambos'), def = '';
      const porPdv = {}; [...P.vis, ...P.tar].forEach((r) => { (porPdv[r.codigo_cliente] ||= { n: 0, v: 0, t: 0, nom: P.nom[r.codigo_cliente] || r.cliente || '' }).n++; });
      [...P.vis].forEach((r) => porPdv[r.codigo_cliente].v++); [...P.tar].forEach((r) => porPdv[r.codigo_cliente].t++);
      const lista = Object.entries(porPdv).sort((x, y) => y[1].n - x[1].n), opt = (sel) => mots.map((c) => `<option ${c.motivo === sel ? 'selected' : ''}>${esc(c.motivo)}</option>`).join('');
      m.innerHTML = `<form class="box" style="max-width:720px"><h3>PDV inactivos con visitas o tareas sin justificar</h3>
        <p>${contexto ? esc(contexto) + ' ' : ''}Hay <b>${P.vis.length}</b> visita(s) perdidas o fuera de rango y <b>${P.tar.length}</b> tarea(s) abiertas o mal ejecutadas de <b>${lista.length}</b> PDV inactivos sin motivo. Elige el motivo de cada PDV.</p>
        <div class="bar" style="margin:0 0 6px"><label>Poner el mismo motivo a todos<select id="ji_all"><option value="">— elegir —</option>${opt('')}</select></label><label style="flex:1">Observación (opcional)<input id="ji_o" value="PDV inactivo en el rutero"></label></div>
        <div class="tw" style="max-height:44vh;overflow:auto"><table><thead><tr><th>PDV</th><th class="n">Visitas</th><th class="n">Tareas</th><th>Motivo</th></tr></thead><tbody>${lista.map(([c, o]) => `<tr data-c="${esc(c)}"><td>${esc(o.nom || c)} <small class="mu">${esc(c)}</small></td><td class="n">${o.v}</td><td class="n">${o.t}</td><td><select data-jm>${'<option value="">— No justificar —</option>' + opt(def)}</select></td></tr>`).join('')}</tbody></table></div>
        <p class="note">Cada PDV usa el motivo que elijas; «No justificar» lo deja pendiente. Después puedes cambiarlos uno a uno en «Asignar motivos».</p>
        <div class="bar" style="margin:0"><button class="pri">Justificar</button><button type="button" id="ji_x">Ahora no</button></div></form>`;
      document.body.appendChild(m); const cerrar = (v) => { m.remove(); res(v); }; m.querySelector('#ji_x').onclick = () => cerrar(false);
      m.querySelector('#ji_all').onchange = (e) => { if (e.target.value) m.querySelectorAll('[data-jm]').forEach((x) => (x.value = e.target.value)); };
      m.querySelector('form').onsubmit = async (ev) => {
        ev.preventDefault(); const obs = m.querySelector('#ji_o').value.trim() || null, b = ev.submitter, MP = {}; m.querySelectorAll('tr[data-c]').forEach((tr) => { const v = tr.querySelector('[data-jm]').value; if (v) MP[tr.dataset.c] = v; });
        const filas = [...P.vis.map((r) => ({ tipo: 'vis', registro_id: r.id, motivo: MP[r.codigo_cliente], observacion: obs })), ...P.tar.map((r) => ({ tipo: 'tar', registro_id: r.id, motivo: MP[r.codigo_cliente], observacion: obs }))].filter((f) => f.motivo);
        if (!filas.length) return cerrar(false); if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
        try {
          for (const ch of chunks(filas, 500)) { const { error } = await sb.from('justificaciones').upsert(ch, { onConflict: 'tipo,registro_id', ignoreDuplicates: true }); if (error) throw error; }
          if (CN.invalidarAnalisis) CN.invalidarAnalisis(); toast(`${filas.length} registros justificados`); cerrar(true);
        } catch (e) { toast('No se pudo justificar: ' + (e.message || e)); if (b) { b.disabled = false; b.textContent = 'Reintentar'; } }
      };
    });
  };
})();
