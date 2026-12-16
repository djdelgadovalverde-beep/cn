'use strict';
/* Visitas · pestaña «Ingreso y jornada»: hora del primer check-in del día (tardío si es después del límite), jornada (primer ingreso → último
   check-out válido) y eficiencia (tiempo dentro de los PDV ÷ jornada). Los check-in se cargan en «Cargar bases» (reporte de check-in de Involves). */
(function () {
  const { n: fN, kpi, hbar, table } = VZ;
  const J = { lim: '09:00', mostrar: 'todos', dia: '', fuente: 'efe' };
  const hm = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : 540; };
  const malo = (e, s, sy) => sy || s < 0 || s < e || Math.floor(s / 60) === 1439;
  const unir = (v) => { const bl = []; v.slice().sort((a, b) => a[0] - b[0]).forEach(([e, s]) => { const l = bl[bl.length - 1]; if (l && e <= l[1]) l[1] = Math.max(l[1], s); else bl.push([e, s]); }); return bl; };
  const CACHE = { k: '', rows: null };

  /* hora de inicio y fin de cada visita (FechaInicioVisita / FechaFinVisita de la efectividad de visitas) */
  const segT = (t, d) => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(t || ''); return m && m[1] === d ? +m[2] * 3600 + +m[3] * 60 + +(m[4] || 0) : null; };
  const crudo = (rs) => rs.filter((r) => r.ini).map((r) => { const e = segT(r.ini, r.d); if (e == null) return null; const f = segT(r.fin, r.d); return { fecha: r.d, ecm: r.ecm, region: r.reg === '—' ? '' : r.reg, ciudad: '', red: '', pdv: r.cli, ent: e, sal: f == null ? -1 : f, sys: 0 }; }).filter(Boolean);

  async function leer(from, to) {
    const k = from + '|' + to; if (CACHE.k === k && CACHE.rows) return CACHE.rows;
    const out = []; for (let o = 0; ; o += 1000) { const { data, error } = await sb.from('checkins').select('fecha,empleado,ecm,supervisor,region,ciudad,red,pdv,ent,sal,sys').gte('fecha', from).lte('fecha', to).order('fecha').range(o, o + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; }
    CACHE.k = k; CACHE.rows = out; return out;
  }
  CN.jorInvalidar = () => { CACHE.k = ''; CACHE.rows = null; };

  /* un renglón por ECM y día, con la lógica del reporte original */
  function armar(raw, lim) {
    const m = new Map();
    raw.forEach((r) => { const k = r.fecha + '|' + r.ecm; let d = m.get(k); if (!d) m.set(k, (d = { fecha: r.fecha, ecm: r.ecm, region: r.region || '', ciudad: r.ciudad || '', pdvs: new Map() })); let p = d.pdvs.get(r.pdv); if (!p) d.pdvs.set(r.pdv, (p = { ivs: [], red: r.red || '' })); if (r.ent >= 0) p.ivs.push([r.ent, r.sal, r.sys]); });
    return [...m.values()].map((d) => {
      const all = [], valid = []; let cierre = false, con = 0, vpdv = 0;
      d.pdvs.forEach((p) => { if (p.ivs.length) con++; let vp = false; p.ivs.forEach(([e, s, sy]) => { all.push(e); if (sy || (s >= 0 && Math.floor(s / 60) === 1439)) cierre = true; if (!malo(e, s, sy)) { valid.push([e, s]); vp = true; } }); if (vp) vpdv++; });
      const row = { fecha: d.fecha, ecm: d.ecm, region: d.region, ciudad: d.ciudad, visitas: d.pdvs.size, con, ing: null, atraso: null, estado: 'Sin check-in', salida: null, jornada: null, pdv: null, ef: null, nota: '', bloques: [], ent: null };
      if (all.length) {
        const ent = Math.min(...all), im = Math.floor(ent / 60); row.ent = ent; row.ing = im; row.atraso = Math.max(0, im - lim); row.estado = im > lim ? 'Tardío' : 'A tiempo';
        row.bloques = unir(valid); const ps = row.bloques.reduce((a, b) => a + (b[1] - b[0]), 0), last = valid.length ? Math.max(...valid.map((v) => v[1])) : null, jor = last != null ? last - ent : null;
        if (cierre) row.nota = 'Check-out cerrado por el sistema a las 23:59: no se calcula la jornada'; else if (vpdv < 2 || !jor || jor <= 0) row.nota = 'Menos de 2 PDV con check-in y check-out: eficiencia no calculable';
        else { row.salida = hm(Math.floor(last / 60)); row.jornada = Math.round(jor / 60); row.pdv = Math.round(ps / 60); row.ef = Math.min(100, Math.round((100 * ps) / jor)); }
      } else row.nota = 'No registró ningún check-in';
      row.lista = [...d.pdvs.entries()].map(([n, p]) => { const v = p.ivs.filter(([e, s, sy]) => !malo(e, s, sy)); const t = (s) => (s == null ? '—' : hm(Math.floor(s / 60))); return { pdv: n, red: p.red, ent: p.ivs.length ? t(Math.min(...p.ivs.map((x) => x[0]))) : '—', sal: v.length ? t(Math.max(...v.map((x) => x[1]))) : '—', min: v.length ? Math.round(unir(v).reduce((a, b) => a + b[1] - b[0], 0) / 60) : null }; }).sort((a, b) => a.ent.localeCompare(b.ent));
      return row;
    });
  }


  /* ---------- carga: reporte de check-in de Involves (dos formatos) ---------- */
  const seg = (v) => { if (v == null || v === '') return null; if (v instanceof Date) return v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds(); if (typeof v === 'number') return Math.round((v - Math.floor(v)) * 86400); const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v)); return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : null; };
  const SI = (v) => /^s[ií]/i.test(String(v == null ? '' : v).trim());
  CN.cargarCheckins = async (rows, say) => {
    const mapa = new Map(), sup = {}; (S.ecmMap || []).forEach((e) => (sup[ecmNorm(e.ecm)] = e.supervisor || ''));
    rows.forEach((r) => {
      const emp = TXT(r.EMPLEADO); const ecm = ecmNorm(emp); if (!ecm) return;
      const fecha = toISO(r.FECHADELITINERARIO || r.FECHADELAVISITA); if (!fecha) return;
      let ent, sal, sys;
      if (r.HORADEENTRADA != null && r.HORADEENTRADA !== '') { ent = seg(r.HORADEENTRADA); sal = seg(r.HORADESALIDA); sys = SI(r.CHECKOUTPORELSISTEMA) ? 1 : 0; }
      else { ent = seg(r.PRIMERCHECKINMANUAL != null && r.PRIMERCHECKINMANUAL !== '' ? r.PRIMERCHECKINMANUAL : r.CHECKINAUTOMATICO); const sm = r.ULTIMOCHECKOUTMANUAL != null && r.ULTIMOCHECKOUTMANUAL !== '' ? r.ULTIMOCHECKOUTMANUAL : r.CHECKOUTAUTOMATICO; sal = seg(sm); sys = 0; }
      if (ent == null) return; const pdv = TXT(r.PUNTODEVENTA).replace(/^"|"$/g, '');
      const o = { fecha, empleado: emp, ecm, supervisor: sup[ecm] || null, region: TXT(r.REGIONAL) || null, ciudad: TXT(r.CIUDAD) || null, red: TXT(r.RED || r.CADENA) || null, pdv, ent, sal: sal == null ? -1 : sal, sys };
      mapa.set([fecha, emp, pdv, o.ent, o.sal].join('|'), o);
    });
    const L = [...mapa.values()]; if (!L.length) return 0;
    for (let i = 0; i < L.length; i += 1500) { say && say(`Guardando check-in: ${Math.min(i + 1500, L.length).toLocaleString('es-EC')} de ${L.length.toLocaleString('es-EC')}…`); const { error } = await CN.conReintento(() => sb.from('checkins').upsert(L.slice(i, i + 1500), { onConflict: 'fecha,empleado,pdv,ent,sal', ignoreDuplicates: true })); if (error) throw error; }
    CN.jorInvalidar(); return L.length;
  };


  /* comparación: efectividad de visitas vs check-in de Involves, por ECM y día */
  function comparar(efe, inv, lim, fuenteSel, X) {
    const A = new Map(armar(efe, lim).map((r) => [r.fecha + '|' + r.ecm, r])), B = new Map(armar(inv, lim).map((r) => [r.fecha + '|' + r.ecm, r]));
    const ks = [...new Set([...A.keys(), ...B.keys()])].sort(), avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const F = ks.map((k) => { const a = A.get(k), b = B.get(k), r = a || b; const dif = a && b && a.ent != null && b.ent != null ? Math.round((a.ent - b.ent) / 60) : null; return { fecha: r.fecha, ecm: r.ecm, a, b, dif, def: a && b && a.ef != null && b.ef != null ? a.ef - b.ef : null }; });
    const amb = F.filter((x) => x.a && x.b && x.dif != null), solA = F.filter((x) => x.a && !x.b).length, solB = F.filter((x) => x.b && !x.a).length, ok = amb.filter((x) => Math.abs(x.dif) <= 5).length, defs = F.filter((x) => x.def != null);
    const hh = (r) => (r && r.ing != null ? hm(r.ing) : '—'), v = (x) => (x == null ? '—' : x);
    const bad = [...amb].sort((p, q) => Math.abs(q.dif) - Math.abs(p.dif));
    setTimeout(() => { const x = document.getElementById('j_xl'); if (x) x.onclick = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Fecha', 'ECM', 'Ingreso efectividad', 'Ingreso Involves', 'Diferencia (min)', 'Salida efectividad', 'Salida Involves', 'Jornada efectividad (h)', 'Jornada Involves (h)', 'Eficiencia efectividad %', 'Eficiencia Involves %', 'Diferencia eficiencia (pts)'], ...F.map((x) => [x.fecha, x.ecm, hh(x.a), hh(x.b), x.dif == null ? '' : x.dif, (x.a && x.a.salida) || '', (x.b && x.b.salida) || '', x.a && x.a.jornada != null ? x.a.jornada : '', x.b && x.b.jornada != null ? x.b.jornada : '', x.a && x.a.ef != null ? x.a.ef : '', x.b && x.b.ef != null ? x.b.ef : '', x.def == null ? '' : x.def])]), 'Comparación'); XLSX.writeFile(wb, `ingreso_efectividad_vs_involves_${X.S.from}_${X.S.to}.xlsx`); }; }, 0);
    return `<div class="bar" style="margin-bottom:10px">${fuenteSel}<label>Límite de ingreso<input type="time" id="j_lim" value="${esc(J.lim)}"></label><button type="button" id="j_xl">Excel</button></div>
    <div class="kp">${kpi('ECM-día en las dos fuentes', fN(amb.length), 'se pueden comparar', 'var(--s1)')}${kpi('Ingreso coincide (±5 min)', amb.length ? Math.round((100 * ok) / amb.length) + '%' : '—', `${fN(ok)} de ${fN(amb.length)}`, 'var(--cE)')}${kpi('Diferencia media de ingreso', amb.length ? Math.round(avg(amb.map((x) => Math.abs(x.dif)))) + ' min' : '—', 'efectividad − Involves, en valor absoluto', 'var(--cF)')}${kpi('Diferencia de eficiencia', defs.length ? Math.round(avg(defs.map((x) => Math.abs(x.def)))) + ' pts' : '—', 'promedio en valor absoluto', 'var(--cF)')}${kpi('Solo en efectividad', fN(solA), 'sin check-in de Involves ese día', 'var(--mut)')}${kpi('Solo en Involves', fN(solB), 'sin hora de visita en la efectividad', 'var(--mut)')}</div>
    <div class="card"><h3>Comparación por ECM y día <small class="mu">(ordenado por la mayor diferencia de ingreso)</small></h3>${table([{ h: 'Fecha' }, { h: 'ECM' }, { h: 'Ingreso efectividad' }, { h: 'Ingreso Involves' }, { h: 'Dif. (min)', n: 1 }, { h: 'Salida efect.' }, { h: 'Salida Involves' }, { h: 'Jornada efect. (h)', n: 1 }, { h: 'Jornada Involves (h)', n: 1 }, { h: 'Eficiencia efect.', n: 1 }, { h: 'Eficiencia Involves', n: 1 }], [...bad, ...F.filter((x) => x.dif == null)].map((x) => ({ c: [x.fecha, esc(x.ecm), hh(x.a), hh(x.b), x.dif == null ? '—' : `<b style="color:${Math.abs(x.dif) <= 5 ? 'var(--cE)' : 'var(--cP)'}">${x.dif > 0 ? '+' : ''}${x.dif}</b>`, v(x.a && x.a.salida), v(x.b && x.b.salida), v(x.a && x.a.jornada), v(x.b && x.b.jornada), x.a && x.a.ef != null ? x.a.ef + '%' : '—', x.b && x.b.ef != null ? x.b.ef + '%' : '—'], s: [x.fecha, x.ecm, x.a && x.a.ent || 0, x.b && x.b.ent || 0, x.dif == null ? 0 : x.dif, '', '', x.a && x.a.jornada || 0, x.b && x.b.jornada || 0, x.a && x.a.ef || 0, x.b && x.b.ef || 0] })), { name: 'comparacion_ingreso', ps: 20 })}</div>`;
  }

  async function jor(tp, X, rs) {
    const lim = toMin(J.lim), s = X.S, efe = crudo(rs);
    const dim = {}; (X.O || X.D.R).forEach((r) => { dim[r.ecm] = r; });
    const pasa = (e, reg, sup) => { const r = dim[e]; return (!s.reg.length || s.reg.includes(r ? r.reg : reg)) && (!s.ger.length || (r && s.ger.includes(r.ger))) && (!s.sup.length || s.sup.includes(r ? r.sup : sup)) && (!s.ecm.length || s.ecm.includes(e)); };
    const inv = J.fuente === 'efe' ? [] : (await leer(X.S.from, X.S.to)).filter((r) => pasa(r.ecm, r.region, r.supervisor));
    const FU = [['efe', 'Efectividad de visitas'], ['inv', 'Check-in de Involves'], ['cmp', 'Comparar las dos']];
    setTimeout(() => { const f = document.getElementById('j_fue'); if (f) f.onchange = () => { J.fuente = f.value; X.draw(); }; const l = document.getElementById('j_lim'); if (J.fuente === 'cmp' && l) l.onchange = () => { J.lim = l.value || '09:00'; X.draw(); }; }, 0);
    const fuenteSel = `<label>Fuente<select id="j_fue">${FU.map(([v, t]) => `<option value="${v}" ${v === J.fuente ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    if (J.fuente === 'cmp') return comparar(efe, inv, lim, fuenteSel, X);
    const raw = J.fuente === 'inv' ? inv : efe;
    if (!raw.length) return `<div class="bar" style="margin-bottom:10px">${fuenteSel}</div><div class="card"><h3>Ingreso y jornada</h3><p class="note">${J.fuente === 'inv' ? 'No hay check-in de Involves cargados en este periodo. Se suben en <b>Cargar bases</b> con el reporte de check-in.' : 'Las visitas de este periodo no traen hora de inicio y fin (FechaInicioVisita y FechaFinVisita).'}</p></div>`;
    const base = armar(raw, lim);
    /* ECM-día con visitas pero sin ningún check-in */
    const tiene = new Set(base.map((r) => r.fecha + '|' + r.ecm)), sin = new Map(); rs.forEach((r) => { const k = r.d + '|' + r.ecm; if (!tiene.has(k) && !sin.has(k)) sin.set(k, { fecha: r.d, ecm: r.ecm, region: r.reg, ciudad: '', visitas: 0, con: 0, ing: null, atraso: null, estado: 'Sin check-in', ef: null, nota: 'No registró ningún check-in', bloques: [], lista: [] }); });
    const todos = [...base, ...sin.values()], dias = [...new Set(todos.map((r) => r.fecha))].sort();
    const vis = todos.filter((r) => (!J.dia || r.fecha === J.dia) && (J.mostrar === 'todos' || (J.mostrar === 'tarde' && r.estado === 'Tardío') || (J.mostrar === 'tiempo' && r.estado === 'A tiempo') || (J.mostrar === 'sin' && r.estado === 'Sin check-in')));
    const conC = vis.filter((r) => r.ing != null), tard = conC.filter((r) => r.estado === 'Tardío'), efs = vis.filter((r) => r.ef != null);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null), pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '—');
    const porDia = dias.map((d) => { const L = todos.filter((r) => r.fecha === d && r.ing != null); const E = todos.filter((r) => r.fecha === d && r.ef != null); return { d, ok: L.filter((r) => r.estado === 'A tiempo').length, tar: L.filter((r) => r.estado === 'Tardío').length, ef: avg(E.map((r) => r.ef)) }; });
    const lbl = (d) => d.slice(8) + '/' + d.slice(5, 7);
    const hist = {}; conC.forEach((r) => { const b = Math.floor(r.ent / 1800); hist[b] = (hist[b] || 0) + 1; });
    const hk = Object.keys(hist).map(Number).sort((a, b) => a - b), hmin = hk.length ? hk[0] : 12, hmax = hk.length ? hk[hk.length - 1] : 20, hl = []; for (let b = hmin; b <= hmax; b++) hl.push(b);
    const porEcm = {}; conC.forEach((r) => { const o = (porEcm[r.ecm] ||= { ecm: r.ecm, ciudad: r.ciudad, dias: 0, tar: 0, atr: [], ing: [], ef: [] }); o.dias++; if (r.estado === 'Tardío') { o.tar++; o.atr.push(r.atraso); } o.ing.push(r.ent / 60); if (r.ef != null) o.ef.push(r.ef); });
    vis.filter((r) => r.ing == null).forEach((r) => { (porEcm[r.ecm] ||= { ecm: r.ecm, ciudad: '', dias: 0, tar: 0, atr: [], ing: [], ef: [] }).sin = ((porEcm[r.ecm].sin) || 0) + 1; });
    const RES = Object.values(porEcm), top = RES.filter((x) => x.tar).sort((a, b) => b.tar - a.tar || avg(b.atr) - avg(a.atr)).slice(0, 15);
    const tl = vis.filter((r) => r.ing != null).sort((a, b) => b.atraso - a.atraso).slice(0, 40);
    const T0 = Math.min(480, ...tl.map((r) => Math.floor(r.ent / 60))) - 10, T1 = Math.max(1080, ...tl.map((r) => (r.bloques.length ? Math.floor(r.bloques[r.bloques.length - 1][1] / 60) : 0))) + 10, W = 900, L = 110, xx = (m) => L + ((m - T0) / (T1 - T0)) * (W - L - 10);
    const svg = tl.length ? `<svg viewBox="0 0 ${W} ${tl.length * 22 + 30}" class="ch" role="img" aria-label="Línea de tiempo de la jornada">${[...Array(Math.floor((T1 - T0) / 120) + 1)].map((_, i) => { const m = Math.ceil(T0 / 120) * 120 + i * 120; return m <= T1 ? `<line class="gl" x1="${xx(m)}" x2="${xx(m)}" y1="14" y2="${tl.length * 22 + 20}"/><text x="${xx(m)}" y="10" text-anchor="middle">${hm(m)}</text>` : ''; }).join('')}<line x1="${xx(lim)}" x2="${xx(lim)}" y1="14" y2="${tl.length * 22 + 20}" stroke="var(--cP)" stroke-dasharray="4 3"/>${tl.map((r, i) => `<text x="${L - 6}" y="${i * 22 + 34}" text-anchor="end">${esc(r.ecm)} ${lbl(r.fecha)}</text><rect x="${xx(Math.floor(r.ent / 60))}" y="${i * 22 + 24}" width="3" height="14" fill="${r.estado === 'Tardío' ? 'var(--cP)' : 'var(--cE)'}"/>${r.bloques.map((b) => `<rect x="${xx(b[0] / 60)}" y="${i * 22 + 26}" width="${Math.max(2, xx(b[1] / 60) - xx(b[0] / 60))}" height="10" rx="2" fill="var(--s1)" data-tip="${esc(r.ecm + ' · ' + hm(Math.floor(b[0] / 60)) + ' – ' + hm(Math.floor(b[1] / 60)))}"/>`).join('')}`).join('')}</svg>` : '<p class="note">Sin datos para la línea de tiempo.</p>';
    const sel = (id, l, o, c) => `<label>${l}<select id="${id}">${o.map(([v, t]) => `<option value="${esc(v)}" ${v === c ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    setTimeout(() => {
      const B = (id, f) => { const e = document.getElementById(id); if (e) e.onchange = () => { f(e.value); X.draw(); }; };
      B('j_lim', (v) => (J.lim = v || '09:00')); B('j_mos', (v) => (J.mostrar = v)); B('j_dia', (v) => (J.dia = v));
      const x = document.getElementById('j_xl'); if (x) x.onclick = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ECM', 'Ciudad', 'Días con check-in', 'Días tardíos', '% tardíos', 'Atraso prom. (min)', 'Ingreso prom.', 'Eficiencia prom. %', 'Días sin check-in'], ...RES.map((r) => [r.ecm, r.ciudad, r.dias, r.tar, r.dias ? Math.round((100 * r.tar) / r.dias) : 0, r.atr.length ? Math.round(avg(r.atr)) : 0, r.ing.length ? hm(Math.round(avg(r.ing))) : '', r.ef.length ? Math.round(avg(r.ef)) : '', r.sin || 0])]), 'Resumen por ECM'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Fecha', 'ECM', 'Ciudad', 'Estado', 'Ingreso', 'Atraso (min)', 'Salida', 'Jornada (h)', 'En PDV (h)', 'Eficiencia %', 'PDV', 'Nota'], ...vis.map((r) => [r.fecha, r.ecm, r.ciudad, r.estado, r.ing != null ? hm(r.ing) : '', r.atraso != null ? r.atraso : '', r.salida || '', r.jornada != null ? r.jornada : '', r.pdv != null ? r.pdv : '', r.ef != null ? r.ef : '', (r.lista || []).map((p) => `${p.pdv} ${p.ent}-${p.sal}`).join(' | '), r.nota])]), 'Detalle por día'); XLSX.writeFile(wb, `ingreso_jornada_${X.S.from}_${X.S.to}.xlsx`); };
      const img = async (dl) => { await CN.lib('html2canvas'); const c = await html2canvas(document.getElementById('jorBox'), { scale: 2, backgroundColor: '#ffffff', useCORS: true }), blob = await new Promise((r) => c.toBlob(r, 'image/png')); if (!dl && navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Imagen copiada: pégala en WhatsApp'); } else CN.guardar(blob, `ingreso_jornada_${X.S.from}_${X.S.to}.png`); };
      const a = document.getElementById('j_cp'); if (a) a.onclick = () => img(false).catch((e) => toast('No se pudo copiar: ' + (e.message || e)));
      const b = document.getElementById('j_dl'); if (b) b.onclick = () => img(true).catch((e) => toast('No se pudo generar: ' + (e.message || e)));
    }, 0);
    return `<div class="bar" style="margin-bottom:10px">${fuenteSel}${`<label>Límite de ingreso<input type="time" id="j_lim" value="${esc(J.lim)}"></label>`}${sel('j_mos', 'Mostrar', [['todos', 'Todos'], ['tarde', 'Solo tardíos'], ['tiempo', 'Solo a tiempo'], ['sin', 'Sin check-in']], J.mostrar)}${sel('j_dia', 'Día', [['', 'Todos los días'], ...dias.map((d) => [d, d])], J.dia)}<button type="button" class="pri" id="j_cp">📋 Copiar imagen</button><button type="button" id="j_dl">⬇ PNG</button><button type="button" id="j_xl">Excel</button></div>
    <div id="jorBox"><div class="kp">${kpi('Jornadas con check-in', fN(conC.length), 'ECM-día', 'var(--s1)')}${kpi('A tiempo', fN(conC.length - tard.length), `${pct(conC.length - tard.length, conC.length)} · hasta las ${esc(J.lim)}`, 'var(--cE)')}${kpi('Tardíos', fN(tard.length), `${pct(tard.length, conC.length)} · después de las ${esc(J.lim)}`, 'var(--cP)')}${kpi('Atraso promedio', tard.length ? Math.round(avg(tard.map((r) => r.atraso))) + ' min' : '—', 'solo de los tardíos', 'var(--cF)')}${kpi('Eficiencia promedio', efs.length ? Math.round(avg(efs.map((r) => r.ef))) + '%' : '—', `${fN(efs.length)} jornadas calculables`, 'var(--s1)')}${kpi('Sin check-in', fN(vis.filter((r) => r.ing == null).length), 'ECM-día con visitas y sin ingreso', 'var(--mut)')}</div>
    <div class="g2"><div class="card"><h3>Ingresos por día</h3>${VZ.vstack(porDia.map((x) => lbl(x.d)), [{ n: 'A tiempo', c: 'var(--cE)', d: porDia.map((x) => x.ok) }, { n: 'Tardío', c: 'var(--cP)', d: porDia.map((x) => x.tar) }])}</div>
    <div class="card"><h3>Eficiencia de jornada por día</h3>${VZ.line(porDia.map((x) => lbl(x.d)), [{ n: 'Eficiencia %', c: 'var(--s1)', d: porDia.map((x) => (x.ef == null ? null : Math.round(x.ef))) }], { ymax: 100, pct: true })}</div></div>
    <div class="g2"><div class="card"><h3>¿A qué hora ingresan?</h3>${VZ.vstack(hl.map((b) => hm(b * 30)), [{ n: 'Ingresos', c: 'var(--s1)', d: hl.map((b) => hist[b] || 0) }])}</div>
    <div class="card"><h3>ECM con más ingresos tardíos</h3>${top.length ? hbar(top.map((x) => ({ l: x.ecm, v: x.tar, t: `${x.tar} días · ${Math.round(avg(x.atr))} min prom.`, c: 'var(--cP)' }))) : '<p class="note">Nadie ingresó tarde con estos filtros.</p>'}</div></div>
    <div class="card"><h3>Línea de tiempo de la jornada <small class="mu">(los 40 ingresos más tardíos · barras = tiempo dentro de los PDV · línea roja = límite)</small></h3>${svg}</div></div>
    <div class="card"><h3>Resumen por ECM</h3>${table([{ h: 'ECM' }, { h: 'Ciudad' }, { h: 'Días con check-in', n: 1 }, { h: 'Días tardíos', n: 1 }, { h: '% tardíos', n: 1 }, { h: 'Atraso prom. (min)', n: 1 }, { h: 'Ingreso prom.' }, { h: 'Eficiencia prom.', n: 1 }, { h: 'Días sin check-in', n: 1 }], RES.map((r) => ({ c: [esc(r.ecm), esc(r.ciudad), fN(r.dias), fN(r.tar), r.dias ? Math.round((100 * r.tar) / r.dias) + '%' : '—', r.atr.length ? Math.round(avg(r.atr)) : '—', r.ing.length ? hm(Math.round(avg(r.ing))) : '—', r.ef.length ? Math.round(avg(r.ef)) + '%' : '—', fN(r.sin || 0)], s: [r.ecm, r.ciudad, r.dias, r.tar, r.dias ? r.tar / r.dias : 0, avg(r.atr) || 0, avg(r.ing) || 0, avg(r.ef) || 0, r.sin || 0] })), { name: 'resumen_por_ecm', ps: 15 })}</div>
    <div class="card"><h3>Detalle por día</h3>${table([{ h: 'Fecha' }, { h: 'ECM' }, { h: 'Estado' }, { h: 'Ingreso' }, { h: 'Atraso (min)', n: 1 }, { h: 'Salida' }, { h: 'Jornada (h)', n: 1 }, { h: 'En PDV (h)', n: 1 }, { h: 'Eficiencia', n: 1 }, { h: 'PDV y horas' }], vis.map((r) => ({ c: [r.fecha, esc(r.ecm), `<span class="pill ${r.estado === 'Tardío' ? 'P' : r.estado === 'A tiempo' ? 'E' : ''}">${r.estado}</span>`, r.ing != null ? hm(r.ing) : '—', r.atraso != null ? r.atraso : '—', r.salida || '—', r.jornada != null ? r.jornada : '—', r.pdv != null ? r.pdv : '—', r.ef != null ? r.ef + '%' : '<span class="mu">' + esc(r.nota) + '</span>', (r.lista || []).map((p) => `${esc(p.pdv)} <small class="mu">${p.ent}–${p.sal}</small>`).join('<br>') || '—'], s: [r.fecha, r.ecm, r.estado, r.ent || 0, r.atraso || 0, r.salida || '', r.jornada || 0, r.pdv || 0, r.ef || 0, ''] })), { name: 'detalle_por_dia', ps: 20 })}</div>`;
  }

  CN.vtTabs = Object.assign(CN.vtTabs || {}, { jor });
})();
