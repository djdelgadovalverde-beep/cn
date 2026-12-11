'use strict';
/* Visitas y tareas perdidas / fuera de rango de PDV inactivos: se justifican en bloque con un motivo que elige quien carga los datos. */
(function () {
  const MOT = 'PDV INACTIVO', chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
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
    let P; try { P = await pendientes(''); } catch (e) { return false; } if (!P) return false;
    return new Promise((res) => {
      const m = document.createElement('div'); m.className = 'modal'; const tot = P.vis.length + P.tar.length;
      const mots = (S.motivos || []).filter((c) => c.activo && (c.tipo === 'ambos')), def = mots.find((c) => c.motivo === MOT) ? MOT : '';
      const porPdv = {}; [...P.vis, ...P.tar].forEach((r) => { (porPdv[r.codigo_cliente] ||= { n: 0, nom: P.nom[r.codigo_cliente] || r.cliente || '' }).n++; });
      const top = Object.entries(porPdv).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
      m.innerHTML = `<form class="box" style="max-width:560px"><h3>PDV inactivos con visitas o tareas sin justificar</h3>
        <p>${contexto ? esc(contexto) + ' ' : ''}Hay <b>${P.vis.length}</b> visita(s) perdidas o fuera de rango y <b>${P.tar.length}</b> tarea(s) abiertas o mal ejecutadas de <b>${Object.keys(porPdv).length}</b> PDV inactivos que todavía no tienen motivo.</p>
        <div class="tw" style="max-height:150px;overflow:auto"><table><thead><tr><th>PDV</th><th class="n">Registros</th></tr></thead><tbody>${top.map(([c, o]) => `<tr><td>${esc(o.nom || c)} <small class="mu">${esc(c)}</small></td><td class="n">${o.n}</td></tr>`).join('')}${Object.keys(porPdv).length > top.length ? `<tr><td colspan="2" class="note">… y ${Object.keys(porPdv).length - top.length} PDV más</td></tr>` : ''}</tbody></table></div>
        <label>Motivo para todos<select id="ji_m">${mots.map((c) => `<option ${c.motivo === def ? 'selected' : ''}>${esc(c.motivo)}</option>`).join('')}</select></label>
        <label>Observación (opcional)<input id="ji_o" value="PDV inactivo en el rutero"></label>
        <p class="note">Tú eliges el motivo: se aplica a los ${tot} registros. Después puedes cambiarlos uno a uno en «Asignar motivos».</p>
        <div class="bar" style="margin:0"><button class="pri">Justificar ${tot} registros</button><button type="button" id="ji_x">Ahora no</button></div></form>`;
      document.body.appendChild(m); const cerrar = (v) => { m.remove(); res(v); }; m.querySelector('#ji_x').onclick = () => cerrar(false);
      m.querySelector('form').onsubmit = async (ev) => {
        ev.preventDefault(); const mot = m.querySelector('#ji_m').value, obs = m.querySelector('#ji_o').value.trim() || null, b = ev.submitter; if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
        try {
          const filas = [...P.vis.map((r) => ({ tipo: 'vis', registro_id: r.id, motivo: mot, observacion: obs })), ...P.tar.map((r) => ({ tipo: 'tar', registro_id: r.id, motivo: mot, observacion: obs }))];
          for (const ch of chunks(filas, 500)) { const { error } = await sb.from('justificaciones').upsert(ch, { onConflict: 'tipo,registro_id', ignoreDuplicates: true }); if (error) throw error; }
          if (CN.invalidarAnalisis) CN.invalidarAnalisis(); toast(`${filas.length} registros justificados con «${mot}»`); cerrar(true);
        } catch (e) { toast('No se pudo justificar: ' + (e.message || e)); if (b) { b.disabled = false; b.textContent = 'Reintentar'; } }
      };
    });
  };
})();
