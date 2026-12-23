'use strict';
/* Visitas · pestaña «Ingreso y jornada». Todo sale de la hora de inicio y de fin de cada visita:
   ingreso = inicio de la primera visita del día (tardío si pasa del límite) · jornada = primer inicio → último fin válido, menos el almuerzo ·
   eficiencia = tiempo dentro de los PDV ÷ jornada. Clic en un día filtra todo; clic en un ECM abre sus PDV con entrada, salida y traslado. */
(function () {
  const { n: fN, table } = VZ;
  const DEF = { lim: '09:00', fin: '18:00', alm: 0, dur: 480 };
  const J = { mostrar: '', dia: '', tab: 'ecm', q: '', aj: false, cfg: { ...DEF } };
  try { Object.assign(J.cfg, JSON.parse(localStorage.getItem('cn_jornada') || '{}')); } catch (e) { /* sin preferencias guardadas */ }
  const VERDE = 10, AMBAR = 25; /* % de jornadas tardías: hasta 10 bien, hasta 25 atención */
  const p2 = (x) => String(x).padStart(2, '0'), hm = (m) => p2(Math.floor(m / 60)) + ':' + p2(m % 60), hs = (s) => (s == null ? '—' : hm(Math.floor(s / 60)));
  const dur = (m) => (m == null ? '—' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + p2(m % 60) + ' min');
  const toMin = (t, d) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : d; };
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const D = (d) => new Date(d + 'T12:00:00');
  const fC = (d) => D(d).toLocaleDateString('es-EC', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(/[.,]/g, ''), fL = (d) => D(d).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', ''), fM = (d) => D(d).toLocaleDateString('es-EC', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
  const hoy = () => { const t = new Date(); return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); };
  const segT = (t, d) => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(t || ''); return m && m[1] === d ? +m[2] * 3600 + +m[3] * 60 + +(m[4] || 0) : null; };
  const cierreSis = (s) => s != null && Math.floor(s / 60) === 1439;
  const vale = ([e, s]) => s != null && s >= e && !cierreSis(s);
  const unir = (v) => { const b = []; v.slice().sort((x, y) => x[0] - y[0]).forEach(([e, s]) => { const l = b[b.length - 1]; if (l && e <= l[1]) l[1] = Math.max(l[1], s); else b.push([e, s]); }); return b; };
  const lleno = (v) => (v && v !== '—' ? v : '');
  const reglas = () => ({ lim: toMin(J.cfg.lim, 540), fin: toMin(J.cfg.fin, 1080), alm: Math.max(0, +J.cfg.alm || 0), dur: Math.max(1, +J.cfg.dur || 480) });

  /* ---------- modelo: un renglón por ECM y día ---------- */
  function armar(rs, C) {
    const m = new Map(), nom = new Map((S.ecmMap || []).map((e) => [String(e.ecm || '').trim().toUpperCase(), e.nombre || '']));
    rs.forEach((r) => {
      const k = r.d + '|' + r.ecm; let d = m.get(k);
      if (!d) m.set(k, (d = { fecha: r.d, ecm: r.ecm, nombre: nom.get(String(r.ecm || '').trim().toUpperCase()) || '', region: lleno(r.reg), sup: lleno(r.sup), pdvs: new Map() }));
      const id = lleno(r.cli) || r.cn; let p = d.pdvs.get(id); if (!p) d.pdvs.set(id, (p = { cod: lleno(r.cli), pdv: lleno(r.cn) || lleno(r.cli) || 'Sin nombre', cats: [], ivs: [] }));
      p.cats.push(r.c); const e = segT(r.ini, r.d); if (e != null) p.ivs.push([e, segT(r.fin, r.d)]);
    });
    return [...m.values()].map((d) => {
      const all = [], val = []; let cierre = false, con = 0, vp = 0;
      const lista = [...d.pdvs.values()].map((p) => {
        const v = p.ivs.filter(vale), ci = p.ivs.some((x) => cierreSis(x[1])); if (p.ivs.length) con++; if (v.length) vp++; if (ci) cierre = true; p.ivs.forEach((x) => all.push(x[0])); val.push(...v);
        return { cod: p.cod, pdv: p.pdv, cat: p.cats.includes('E') ? 'E' : p.cats[0], bl: unir(v), ent: p.ivs.length ? Math.min(...p.ivs.map((x) => x[0])) : null, sal: v.length ? Math.max(...v.map((x) => x[1])) : null, min: v.length ? Math.round(unir(v).reduce((a, b) => a + b[1] - b[0], 0) / 60) : null, tras: null, nota: !p.ivs.length ? 'Sin ingreso registrado' : ci ? 'Salida cerrada por el sistema (23:59)' : !v.length ? 'Sin hora de salida válida' : '' };
      }).sort((a, b) => (a.ent == null ? 1e9 : a.ent) - (b.ent == null ? 1e9 : b.ent));
      let prev = null; lista.forEach((p) => { if (p.ent == null) return; if (prev != null) { p.tras = Math.max(0, Math.round((p.ent - prev) / 60)); if (p.ent < prev && !p.nota) p.nota = 'Se cruza con la visita anterior'; } if (p.sal != null) prev = Math.max(prev || 0, p.sal); });
      const o = { ...d, pdvs: null, lista, visitas: lista.length, con, sin: lista.length - con, ing: null, atraso: null, estado: 'Sin ingreso', sal: null, jor: null, pdv: null, entre: null, ef: null, cumple: null, faltan: null, antes: false, nota: '', bl: [], ent: null };
      if (!all.length) { o.nota = 'No registró el inicio de ninguna visita'; return o; }
      o.ent = Math.min(...all); o.ing = Math.floor(o.ent / 60); o.atraso = Math.max(0, o.ing - C.lim); o.estado = o.ing > C.lim ? 'Tardío' : 'A tiempo'; o.bl = unir(val);
      const last = val.length ? Math.max(...val.map((v) => v[1])) : null, bruta = last == null ? 0 : last - o.ent, ps = o.bl.reduce((a, b) => a + b[1] - b[0], 0);
      if (cierre) o.nota = 'Salida cerrada por el sistema a las 23:59: jornada no calculable';
      else if (vp < 2 || bruta <= 0) o.nota = 'Menos de 2 PDV con entrada y salida: jornada no calculable';
      else { const alm = bruta / 60 > C.alm ? C.alm : 0; o.sal = last; o.antes = Math.floor(last / 60) < C.fin; o.jor = Math.max(0, Math.round(bruta / 60) - alm); o.pdv = Math.round(ps / 60); o.entre = Math.max(0, o.jor - o.pdv); o.ef = Math.min(100, Math.round((100 * ps) / Math.max(60, bruta - alm * 60))); o.cumple = o.jor >= C.dur; o.faltan = Math.max(0, C.dur - o.jor); }
      return o;
    });
  }
  function resumir(rows) {
    const con = rows.filter((r) => r.ing != null), t = con.filter((r) => r.estado === 'Tardío'), ef = rows.filter((r) => r.ef != null), cum = ef.filter((r) => r.cumple).length;
    return { total: rows.length, con: con.length, sin: rows.length - con.length, ok: con.length - t.length, tar: t.length, pct: con.length ? Math.round((100 * t.length) / con.length) : null, atr: avg(t.map((r) => r.atraso)), peor: t.reduce((m, r) => (!m || r.atraso > m.atraso ? r : m), null), ing: avg(con.map((r) => r.ing)), ef: avg(ef.map((r) => r.ef)), nef: ef.length, jor: avg(ef.map((r) => r.jor)), entre: avg(ef.map((r) => r.entre)), cum, no: ef.length - cum };
  }
  const agrupar = (rows, k) => { const m = new Map(); rows.forEach((r) => { if (!m.has(r[k])) m.set(r[k], []); m.get(r[k]).push(r); }); return m; };
  const porEcm = (rows) => [...agrupar(rows, 'ecm')].map(([ecm, a]) => ({ ecm, nombre: a[0].nombre, sup: a[0].sup, region: a[0].region, ...resumir(a) })).sort((a, b) => b.tar - a.tar || (b.atr || 0) - (a.atr || 0) || a.ecm.localeCompare(b.ecm));
  const rank = (rows, n) => porEcm(rows).filter((x) => x.tar).slice(0, n);
  const pasa = (r) => !J.mostrar || r.estado === J.mostrar;

  /* ---------- gráficos ---------- */
  const T = (x, y, t, a, c) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a || 'middle'}" ${c ? `class="${c}"` : ''}>${esc(t)}</text>`;
  const R = (x, y, w, h, f, x2) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="2" fill="${f}" ${x2 || ''}/>`;
  const G = (x1, y1, x2, y2, x) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" ${x || 'class="gl"'}/>`;
  const svg = (W, H, t, b) => `<svg class="ch" viewBox="0 0 ${Math.round(W)} ${Math.round(H)}" role="img" aria-label="${esc(t)}">${b}</svg>`;
  const ticks = (mx) => { const s = Math.max(1, Math.ceil(mx / 4)), o = []; for (let v = 0; v < mx + s; v += s) o.push(v); return o; };
  const AM = 'stroke="var(--jTb)"';
  const tecla = 'tabindex="0" role="button"';
  function gDias(W, P, modo) {
    const H = 250, t = 30, b = 30, l = 38, st = (W - l - 8) / P.length, bw = Math.min(64, st * 0.75), tk = modo ? [0, 25, 50, 75, 100] : ticks(Math.max(1, ...P.map((r) => r.con))), mx = tk[tk.length - 1], y = (v) => H - b - (v / mx) * (H - b - t), cada = Math.max(1, Math.ceil(34 / st));
    return svg(W, H, modo ? 'Eficiencia por día' : 'Ingresos por día', tk.map((v) => G(l, y(v), W - 8, y(v)) + T(l - 6, y(v) + 4, v + (modo ? '%' : ''), 'end')).join('') + P.map((r, i) => {
      const cx = l + st * (i + 0.5), x = cx - bw / 2, op = J.dia && J.dia !== r.d ? 0.35 : 1, tip = modo ? `${fL(r.d)}\n${r.ef == null ? 'Sin jornadas calculables' : r.ef + '% · ' + r.nef + ' jornadas calculables'}` : `${fL(r.d)}\n${r.ok} a tiempo · ${r.tar} tardías${r.pct == null ? '' : ' (' + r.pct + '%)'}${r.sin ? '\n' + r.sin + ' sin ingreso' : ''}`;
      const cu = modo ? (r.ef == null ? '' : R(x, y(r.ef), bw, y(0) - y(r.ef), 'var(--jV)') + (bw > 22 ? T(cx, y(r.ef) - 6, r.ef + '%', '', 'bt') : '')) : R(x, y(r.ok), bw, y(0) - y(r.ok), 'var(--jA)') + (r.tar ? R(x, y(r.con), bw, y(r.ok) - y(r.con), 'var(--jT)', AM) : '') + (r.ok && y(0) - y(r.ok) > 15 && bw > 16 ? `<text x="${cx}" y="${y(r.ok / 2) + 4}" text-anchor="middle" style="fill:#fff;font-weight:700">${r.ok}</text>` : '') + (r.tar && y(r.ok) - y(r.con) > 15 && bw > 16 ? `<text x="${cx}" y="${y(r.ok + r.tar / 2) + 4}" text-anchor="middle" style="fill:#0F1B3D;font-weight:700">${r.tar}</text>` : '') + (r.pct != null && st > 26 ? T(cx, y(r.con) - 6, r.pct + '%', '', 'bt') : '');
      return `<g data-jdia="${r.d}" ${tecla} aria-label="${esc(tip + '. Ver solo este día')}" data-tip="${esc(tip + '\nClic para ' + (J.dia === r.d ? 'ver todos los días' : 'ver solo este día'))}" opacity="${op}">${R(cx - st / 2, t - 18, st, H - b - t + 18, 'transparent')}${cu}${i % cada === 0 ? T(cx, H - b + 17, st > 62 ? fC(r.d) : r.d.slice(8) + '/' + r.d.slice(5, 7)) : ''}</g>`;
    }).join(''));
  }
  const tramos = (rows) => { const e = [], n = {}; for (let v = 450; v <= 1050; v += 30) { e.push(v); n[v] = 0; } rows.forEach((r) => { if (r.ing != null) n[Math.min(1050, Math.max(450, Math.ceil(r.ing / 30) * 30))]++; }); return e.map((v) => ({ h: v, n: n[v] })); };
  function gHora(W, rows, C) {
    const B = tramos(rows), H = 250, t = 40, b = 30, l = 38, st = (W - l - 22) / B.length, bw = st * 0.86, tk = ticks(Math.max(1, ...B.map((x) => x.n))), mx = tk[tk.length - 1], y = (v) => H - b - (v / mx) * (H - b - t), cada = st < 18 ? 6 : st < 30 ? 3 : st < 44 ? 2 : 1, xl = l + st * Math.max(0, Math.min(B.length, (C.lim - 420) / 30));
    return svg(W, H, 'Hora del primer ingreso', tk.map((v) => G(l, y(v), W - 22, y(v)) + T(l - 6, y(v) + 4, v, 'end')).join('') + B.map((x, i) => { const px = l + st * i + (st - bw) / 2, ok = x.h <= C.lim; return R(px, y(x.n), bw, y(0) - y(x.n), ok ? 'var(--jA)' : 'var(--jT)', `${ok ? '' : AM} data-tip="${esc((i === B.length - 1 ? 'Después de las 17:00' : 'Hasta las ' + hm(x.h)) + ': ' + x.n + ' ingresos')}"`) + (x.n && st > 14 ? T(px + bw / 2, y(x.n) - 5, x.n) : '') + ((x.h / 30) % cada === 0 ? T(px + bw, H - b + 17, hm(x.h)) : ''); }).join('') + G(xl, 18, xl, H - b, 'stroke="var(--navy)" stroke-width="1.5" stroke-dasharray="4 3"') + T(xl - 6, 13, '◀ A tiempo', 'end') + T(xl + 6, 13, 'Tarde ▶', 'start'));
  }
  function gRank(W, L) {
    const ch = W < 560, l = 86, r = ch ? 92 : 170, rh = 28, mx = Math.max(1, ...L.map((x) => x.atr || 0));
    return svg(W, L.length * rh + 8, 'ECM con más ingresos tardíos', L.map((x, i) => { const y = 4 + i * rh, w = Math.max(4, ((x.atr || 0) / mx) * (W - l - r)), nm = x.ecm; return `<g data-jd="${esc(x.ecm)}|" ${tecla} aria-label="${esc('Detalle de ' + x.ecm)}" data-tip="${esc(`${x.ecm}\n${x.tar} de ${x.con} días tardíos · atraso promedio ${x.atr} min\nClic para ver el detalle`)}">${R(0, y, W, rh, 'var(--navy)', 'class="bg" fill-opacity="0"')}${T(l - 8, y + 18, nm.length > 27 ? nm.slice(0, 26) + '…' : nm, 'end', 'bt')}${R(l, y + 5, w, rh - 10, 'var(--jT)', AM)}${T(l + w + 8, y + 18, ch ? `${x.tar}/${x.con} · ${x.atr} min` : `${x.tar} de ${x.con} días · ${x.atr} min`, 'start')}</g>`; }).join(''));
  }
  /* tramos en PDV: azul la visita efectiva, rojo la no efectiva (encima, para que no quede tapada) */
  const tramosPdv = (r, x, y, rh) => [true, false].map((ef) => r.lista.filter((p) => (p.cat === 'E') === ef).map((p) => (p.bl.length ? p.bl : p.ent != null && !ef ? [[p.ent, p.ent]] : []).map((b) => R(x(b[0] / 60), y + 5, Math.max(ef ? 2 : 4, x(b[1] / 60) - x(b[0] / 60)), rh - 10, ef ? 'var(--jV)' : 'var(--cP)', `${ef ? '' : 'class="ne" '}data-tip="${esc(`${p.pdv}\n${ef ? '' : 'No efectiva: ' + catT(p.cat) + '\n'}${b[1] > b[0] ? `${hs(b[0])} – ${hs(b[1])} · ${Math.round((b[1] - b[0]) / 60)} min` : `Entrada ${hs(b[0])}, sin hora de salida válida`}`)}"`)).join('')).join('')).join('');
  /* no efectivas sin hora de ingreso: no se pueden ubicar en la línea, se cuentan al final de la fila */
  const sinHora = (r, x, y) => { const f = r.lista.filter((p) => p.cat !== 'E' && p.ent == null); return f.length ? T(x, y, '+' + f.length, 'end', 'ne').replace('<text', `<text style="fill:var(--cP);font-weight:700" data-tip="${esc(`${f.length} no efectiva${f.length === 1 ? '' : 's'} sin hora de ingreso\n` + f.slice(0, 8).map((p) => p.pdv).join('\n') + (f.length > 8 ? `\ny ${f.length - 8} más` : ''))}"`) : ''; };
  /* línea de tiempo: filas = [{rotulo, r, k}] */
  function gLinea(W, filas, C) {
    const ch = W < 560, l = 78, rh = 22, t = 26; let lo = 420, hi = 1140; filas.forEach(({ r }) => { lo = Math.min(lo, Math.floor(r.ing / 60) * 60); r.bl.forEach((b) => (hi = Math.max(hi, Math.min(1440, Math.ceil(b[1] / 3600) * 60)))); });
    const H = t + filas.length * rh + 22, x = (v) => l + ((v - lo) / (hi - lo)) * (W - l - 44); let g = ''; for (let h = lo; h <= hi; h += ch ? 180 : 60) g += G(x(h), t - 4, x(h), H - 20) + T(x(h), t - 10, hm(h));
    return svg(W, H, 'Línea de tiempo de la jornada', R(x(lo), t - 4, x(C.lim) - x(lo), H - t - 16, 'var(--jA)', 'fill-opacity=".07"') + g + G(x(C.lim), t - 4, x(C.lim), H - 20, 'stroke="var(--navy)" stroke-width="1.5" stroke-dasharray="4 3"') + T(x(C.lim), H - 6, hm(C.lim)) + filas.map(({ rotulo, r, k }, i) => {
      const y = t + i * rh, ym = y + rh / 2, tar = r.estado === 'Tardío', tip = `${r.ecm}\nIngreso ${hm(r.ing)}${tar ? ` (${r.atraso} min tarde)` : ' (a tiempo)'}\n${r.jor != null ? `Jornada ${dur(r.jor)} (hasta ${hs(r.sal)}) · en PDV ${dur(r.pdv)} · eficiencia ${r.ef}%` : r.nota}\n${r.con} de ${r.visitas} PDV visitados`;
      return `<g ${k ? `data-jd="${esc(k)}" ${tecla} aria-label="${esc('Detalle de ' + rotulo)}"` : ''}>${R(0, y, W, rh, 'var(--navy)', `class="bg" fill-opacity="${i % 2 ? 0.035 : 0}"`)}${T(l - 8, ym + 4, rotulo.length > 27 ? rotulo.slice(0, 26) + '…' : rotulo, 'end', tar ? 'bt' : '').replace('<text', `<text data-tip="${esc(tip)}"`)}${r.sal != null ? G(x(r.ing), ym, x(r.sal / 60), ym, 'stroke="#B7C4DA" stroke-width="2"') : ''}${tramosPdv(r, x, y, rh)}<circle cx="${x(r.ent / 60).toFixed(1)}" cy="${ym}" r="4.5" fill="${tar ? 'var(--jT)' : 'var(--jA)'}" stroke="${tar ? 'var(--jTb)' : '#fff'}" data-tip="${esc(tip)}"/>${sinHora(r, W - 6, ym + 4)}</g>`;
    }).join(''));
  }
  const ley = (C, vis) => `<div class="jleg"><span><i style="background:var(--jA)"></i>Ingreso hasta las ${hm(C.lim)}</span><span><i style="background:var(--jT);border:1px solid var(--jTb)"></i>Después de las ${hm(C.lim)}</span>${vis ? '<span><i style="background:var(--jV)"></i>Visita efectiva</span><span><i style="background:var(--cP)"></i>Visita no efectiva (+N: no efectivas sin hora de ingreso)</span><span><i style="background:#B7C4DA;height:3px"></i>Traslado o sin visita</span>' : ''}</div>`;

  /* ---------- tablas y Excel ---------- */
  const pE = (e) => `<span class="jp ${e === 'Tardío' ? 'l' : e === 'A tiempo' ? 'o' : 's'}">${e}</span>`;
  const pC = (r) => (r.cumple == null ? '—' : r.cumple ? '<span class="jp v">Cumple</span>' : `<span class="jp r">Faltan ${dur(r.faltan)}</span>`);
  const pF = (v) => (v == null ? '—' : `${v}%<span class="jef"><i style="width:${v}%"></i></span>`);
  const btn = (k, t, s) => `<button type="button" class="qf" data-jd="${esc(k)}">${esc(t)}</button>${s ? `<small>${esc(s)}</small>` : ''}`;
  const H_ECM = ['ECM', 'Nombre', 'Supervisor', 'Región', 'Días con ingreso', 'Días tardíos', '% días tardíos', 'Atraso prom. (min)', 'Ingreso prom.', 'Jornada prom. (min)', 'Días que cumplen la jornada', 'Jornadas calculables', 'Entre PDV prom. (min)', 'Eficiencia prom. (%)', 'Días sin ingreso'];
  const xEcm = (r) => [r.ecm, r.nombre, r.sup, r.region, r.con, r.tar, r.pct ?? '', r.atr ?? '', r.ing == null ? '' : hm(r.ing), r.jor ?? '', r.cum, r.nef, r.entre ?? '', r.ef ?? '', r.sin];
  const H_DET = ['Día', 'ECM', 'Nombre', 'Supervisor', 'Región', 'Ingreso', 'Atraso (min)', 'Estado', 'Última salida', 'Jornada (min)', '¿Cumple la jornada?', 'Falta para la jornada (min)', 'En PDV (min)', 'Entre PDV (min)', 'Eficiencia (%)', 'PDV visitados', 'PDV sin ingreso', 'Observación'];
  const xDet = (r) => [r.fecha, r.ecm, r.nombre, r.sup, r.region, r.ing == null ? '' : hm(r.ing), r.atraso ?? '', r.estado, r.sal == null ? '' : hs(r.sal), r.jor ?? '', r.cumple == null ? '' : r.cumple ? 'Cumple' : 'No cumple', r.faltan ?? '', r.pdv ?? '', r.entre ?? '', r.ef ?? '', r.con, r.sin, r.nota];
  const H_PDV = ['Día', 'ECM', 'Nombre', 'Supervisor', 'Región', 'Código PDV', 'PDV', 'Resultado', 'Entrada', 'Salida', 'Minutos en PDV', 'Desde el PDV anterior (min)', 'Observación', 'Ingreso del día', 'Estado del ingreso'];
  const catT = (c) => (c === 'E' ? 'Efectiva' : (CN.CATL.vis || {})[c] || c || '');
  const xPdv = (r) => r.lista.map((p) => [r.fecha, r.ecm, r.nombre, r.sup, r.region, p.cod, p.pdv, catT(p.cat), p.ent == null ? '' : hs(p.ent), p.sal == null ? '' : hs(p.sal), p.min ?? '', p.tras ?? '', p.nota, r.ing == null ? '' : hm(r.ing), r.estado]);
  const orden = (a, b) => a.fecha.localeCompare(b.fecha) || a.ecm.localeCompare(b.ecm);
  async function excel(nombre, hojas) {
    await CN.lib('xlsx'); const wb = XLSX.utils.book_new();
    hojas.forEach(([n, h, f]) => { const ws = XLSX.utils.aoa_to_sheet([h, ...f]); ws['!cols'] = h.map((t, i) => ({ wch: Math.min(42, Math.max(t.length + 2, ...f.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))) })); if (f.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: f.length, c: h.length - 1 } }) }; XLSX.utils.book_append_sheet(wb, ws, n); });
    XLSX.writeFile(wb, nombre + '.xlsx');
  }
  function tabla(V) {
    const q = norm(J.q), en = (r) => !q || norm([r.ecm, r.nombre, r.sup, r.region].join(' ')).includes(q), enP = (r) => en(r) || r.lista.some((p) => norm(p.cod + ' ' + p.pdv).includes(q));
    if (J.tab === 'ecm') return table([{ h: 'ECM' }, { h: 'Supervisor' }, { h: 'Días con ingreso', n: 1 }, { h: 'Días tardíos', n: 1 }, { h: '% tardíos', n: 1 }, { h: 'Atraso prom. (min)', n: 1 }, { h: 'Ingreso prom.', n: 1 }, { h: 'Jornada prom.', n: 1 }, { h: 'Cumple jornada', n: 1 }, { h: 'Eficiencia', n: 1 }, { h: 'Días sin ingreso', n: 1 }],
      porEcm(V.vis).filter(en).map((r) => ({ c: [btn(r.ecm + '|', r.ecm, r.nombre), esc(r.sup) + (r.region ? `<small>${esc(r.region)}</small>` : ''), fN(r.con), r.tar ? `<span class="jp l">${r.tar}</span>` : '0', r.pct == null ? '—' : r.pct + '%', r.atr ?? '—', r.ing == null ? '—' : hm(r.ing), dur(r.jor), r.nef ? `${r.cum} de ${r.nef}` : '—', pF(r.ef), fN(r.sin)], s: [r.ecm, r.sup, r.con, r.tar, r.pct ?? -1, r.atr ?? -1, r.ing == null ? '' : hm(r.ing), r.jor ?? -1, r.nef ? r.cum / r.nef : -1, r.ef ?? -1, r.sin], x: [r.nombre ? `${r.ecm} ${r.nombre}` : r.ecm, r.sup, r.con, r.tar, r.pct == null ? '' : r.pct + '%', r.atr ?? '', r.ing == null ? '' : hm(r.ing), r.jor == null ? '' : dur(r.jor), r.nef ? `${r.cum} de ${r.nef}` : '', r.ef == null ? '' : r.ef + '%', r.sin] })), { name: 'resumen_por_ecm', ps: 25 });
    if (J.tab === 'dia') return table([{ h: 'Día' }, { h: 'ECM' }, { h: 'Supervisor' }, { h: 'Ingreso', n: 1 }, { h: 'Atraso (min)', n: 1 }, { h: 'Estado' }, { h: 'Última salida', n: 1 }, { h: 'Jornada', n: 1 }, { h: 'Cumple jornada' }, { h: 'En PDV', n: 1 }, { h: 'Entre PDV', n: 1 }, { h: 'Eficiencia', n: 1 }, { h: 'PDV', n: 1 }, { h: 'Observación' }],
      V.vis.filter(enP).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.atraso ?? -1) - (a.atraso ?? -1)).map((r) => ({ c: [fC(r.fecha), btn(r.ecm + '|' + r.fecha, r.ecm, r.nombre), esc(r.sup), r.ing == null ? '—' : hm(r.ing), r.atraso ?? '—', pE(r.estado), hs(r.sal), dur(r.jor), pC(r), dur(r.pdv), dur(r.entre), pF(r.ef), `${r.con}/${r.visitas}`, `<span class="mu">${esc(r.nota)}</span>`], s: [r.fecha, r.ecm, r.sup, r.ing == null ? '' : hm(r.ing), r.atraso ?? -1, r.estado, r.sal == null ? '' : hs(r.sal), r.jor ?? -1, r.jor ?? -1, r.pdv ?? -1, r.entre ?? -1, r.ef ?? -1, r.con, r.nota], x: [r.fecha, r.nombre ? `${r.ecm} ${r.nombre}` : r.ecm, r.sup, r.ing == null ? '' : hm(r.ing), r.atraso ?? '', r.estado, r.sal == null ? '' : hs(r.sal), r.jor == null ? '' : dur(r.jor), r.cumple == null ? '' : r.cumple ? 'Cumple' : 'No cumple', r.pdv == null ? '' : dur(r.pdv), r.entre == null ? '' : dur(r.entre), r.ef == null ? '' : r.ef + '%', `${r.con} de ${r.visitas}`, r.nota] })), { name: 'detalle_por_dia', ps: 25 });
    return table([{ h: 'Día' }, { h: 'ECM' }, { h: 'PDV' }, { h: 'Resultado' }, { h: 'Entrada', n: 1 }, { h: 'Salida', n: 1 }, { h: 'Min. en PDV', n: 1 }, { h: 'Desde el anterior (min)', n: 1 }, { h: 'Observación' }],
      V.vis.slice().sort((a, b) => b.fecha.localeCompare(a.fecha) || a.ecm.localeCompare(b.ecm)).flatMap((r) => { const t = en(r); return r.lista.filter((p) => t || norm(p.cod + ' ' + p.pdv).includes(q)).map((p) => { const s = [r.fecha, r.ecm, p.pdv + (p.cod ? ` (${p.cod})` : ''), catT(p.cat), p.ent == null ? '' : hs(p.ent), p.sal == null ? '' : hs(p.sal), p.min ?? '', p.tras ?? '', p.nota]; return { c: [fC(r.fecha), btn(r.ecm + '|' + r.fecha, r.ecm, r.nombre), esc(p.pdv) + (p.cod && p.cod !== p.pdv ? `<small>${esc(p.cod)}</small>` : ''), `<span class="pill ${p.cat}">${esc(catT(p.cat))}</span>`, hs(p.ent), hs(p.sal), p.min ?? '—', p.tras ?? '—', `<span class="mu">${esc(p.nota)}</span>`], s }; }); }), { name: 'detalle_por_pdv', ps: 50 });
  }

  /* ---------- detalle de un ECM (todos los días elegidos, o uno solo con flechas para pasar al anterior y al siguiente) ---------- */
  function detalle(V, ecm, fecha, todos) {
    document.querySelectorAll('.jw').forEach((x) => x.remove());
    const suyas = V.all.filter((r) => r.ecm === ecm).sort((a, b) => a.fecha.localeCompare(b.fecha)); if (!suyas.length) return;
    const base = J.dia && !fecha && !todos ? suyas.filter((r) => r.fecha === J.dia) : suyas, filas = fecha ? suyas.filter((r) => r.fecha === fecha) : base.slice().reverse(), i = suyas.findIndex((r) => r.fecha === fecha), k = resumir(filas), f0 = suyas[0], antes = document.activeElement;
    const m = document.createElement('div'); m.className = 'modal jw'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Detalle de ' + ecm);
    const W = Math.max(300, Math.min(1000, innerWidth - 32) - 44), con = filas.filter((r) => r.ing != null);
    m.innerHTML = `<div class="box"><div class="hd" data-nocap><div><h3>${esc(ecm)}${f0.nombre ? ' · ' + esc(f0.nombre) : ''}</h3><span class="note">${esc([f0.sup, f0.region].filter(Boolean).join(' · '))}</span></div>
      ${fecha ? `<button type="button" data-ir="${i - 1}" ${i > 0 ? '' : 'disabled'} title="Día anterior" aria-label="Día anterior">‹</button><b>${esc(fC(fecha))}</b><button type="button" data-ir="${i + 1}" ${i < suyas.length - 1 ? '' : 'disabled'} title="Día siguiente" aria-label="Día siguiente">›</button>${suyas.length > 1 ? '<button type="button" data-todos>Todos sus días</button>' : ''}` : ''}
      <button type="button" data-xls>Excel</button><button type="button" data-img>Imagen</button><button type="button" class="pri" data-x>Cerrar</button></div>
      <div class="bd"><div><b>${esc(ecm)}${f0.nombre ? ' · ' + esc(f0.nombre) : ''}</b> <span class="note">${fecha ? esc(fL(fecha)) : filas.length + (filas.length === 1 ? ' día' : ' días') + ` · ${k.tar} tardíos · ${k.ef == null ? 'eficiencia no calculable' : 'eficiencia ' + k.ef + '%'}${k.jor == null ? '' : ' · jornada promedio ' + dur(k.jor)}`}</span></div>
      ${con.length ? `<div class="jc">${ley(V.C, 1)}${gLinea(W, con.map((r) => ({ rotulo: fC(r.fecha), r, k: fecha ? '' : ecm + '|' + r.fecha })), V.C)}</div>` : ''}
      ${filas.map((r) => `<section><div class="dh"><b>${esc(fL(r.fecha))}</b>${pE(r.estado)}${r.cumple == null ? '' : pC(r)}${r.antes ? `<span class="jp s">Salió antes de las ${esc(J.cfg.fin)}</span>` : ''}<span class="note">${r.ing == null ? '' : `Ingreso ${hm(r.ing)}${r.atraso ? ` (${r.atraso} min tarde)` : ''} · `}${r.jor == null ? esc(r.nota) : `última salida ${hs(r.sal)} · jornada ${dur(r.jor)} · en PDV ${dur(r.pdv)} · entre PDV ${dur(r.entre)} · eficiencia ${r.ef}%`} · ${r.con} de ${r.visitas} PDV</span></div>
        <div class="tws"><table><thead><tr><th>Punto de venta</th><th>Resultado</th><th class="n">Entrada</th><th class="n">Salida</th><th class="n">Min. en PDV</th><th class="n">Desde el anterior</th><th>Observación</th></tr></thead><tbody>${r.lista.map((p) => `<tr><td>${esc(p.pdv)}${p.cod && p.cod !== p.pdv ? `<small>${esc(p.cod)}</small>` : ''}</td><td><span class="pill ${p.cat}">${esc(catT(p.cat))}</span></td><td class="n">${hs(p.ent)}</td><td class="n">${hs(p.sal)}</td><td class="n">${p.min ?? '—'}</td><td class="n">${p.tras == null ? '—' : p.tras + ' min'}</td><td class="mu">${esc(p.nota)}</td></tr>`).join('')}</tbody></table></div></section>`).join('')}</div></div>`;
    const fin = () => { m.remove(); if (antes && antes.isConnected && antes.focus) antes.focus(); }, nom = `jornada_${CN.slug(ecm)}_${fecha || 'varios-dias'}`;
    m.onclick = (e) => {
      const b = e.target.closest('button,[data-jd]'); if (e.target === m) return fin(); if (!b) return; const d = b.dataset;
      if ('x' in d) fin(); else if (d.ir) detalle(V, ecm, suyas[+d.ir].fecha); else if ('todos' in d) detalle(V, ecm, '', true); else if (d.jd) detalle(V, ...d.jd.split('|'));
      else if ('xls' in d) excel(nom, [['Días', H_DET, filas.map(xDet)], ['PDV', H_PDV, filas.flatMap(xPdv)]]).catch(fail);
      else if ('img' in d) { b.disabled = true; imagen(m.querySelector('.bd'), nom).finally(() => (b.disabled = false)); }
    };
    m.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(); } else if (e.key === 'Enter' && e.target.dataset.jd) detalle(V, ...e.target.dataset.jd.split('|')); else if (fecha && e.key === 'ArrowLeft' && i > 0) detalle(V, ecm, suyas[i - 1].fecha); else if (fecha && e.key === 'ArrowRight' && i < suyas.length - 1) detalle(V, ecm, suyas[i + 1].fecha); };
    document.body.appendChild(m); m.querySelector('[data-x]').focus();
  }

  /* ---------- imagen y texto para WhatsApp ---------- */
  async function entregar(blob, nombre) {
    if (navigator.clipboard && window.ClipboardItem) { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Imagen copiada: pégala en WhatsApp'); return; } catch (e) { /* sin permiso para copiar: se descarga */ } }
    CN.guardar(blob, nombre + '.png'); toast('Imagen descargada');
  }
  async function imagen(el, nombre) {
    try { await CN.lib('html2canvas'); const tw = [...el.querySelectorAll('.tws')]; tw.forEach((x) => { x.style.maxHeight = 'none'; x.style.overflow = 'visible'; });
      let c; try { c = await html2canvas(el, { scale: Math.max(1, Math.min(2, 14000 / Math.max(1, el.scrollHeight))), backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#fff', useCORS: true }); } finally { tw.forEach((x) => { x.style.maxHeight = x.style.overflow = ''; }); }
      await entregar(await new Promise((r) => c.toBlob(r, 'image/png')), nombre); } catch (e) { toast('No se pudo generar la imagen: ' + (e.message || e)); }
  }
  const rango = (V) => (V.ds.length > 1 ? `${fM(V.ds[0])} al ${fM(V.ds[V.ds.length - 1])}` : V.ds.length ? fL(V.ds[0]) : '');
  function tarjeta(V) {
    const k = V.k, W = 1080, H = 1350, F = 'font-family="Segoe UI,Arial,sans-serif"', N = '#0F1B3D', B = '#0E86D4', Y = '#FFDD00', YD = '#B89B00', M = '#5C6883', t = (x, y, s, z, c, w, a) => `<text x="${x}" y="${y}" ${F} font-size="${z}" fill="${c}" ${w ? 'font-weight="700"' : ''} text-anchor="${a || 'start'}">${esc(s)}</text>`;
    const lim = hm(V.C.lim), P = V.P.filter((x) => V.ds.includes(x.d)), mx = Math.max(1, ...P.map((x) => x.con)), gap = 968 / Math.max(1, P.length), bw = Math.min(110, gap * 0.62), base = 920, z = Math.max(11, Math.min(26, gap * 0.42)), cada = Math.max(1, Math.ceil(64 / gap)), top = rank(V.sel, 5);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${t(56, 100, S.cfg.titulo || 'CN', 44, N, 1)}${t(W - 56, 96, 'Control de ingreso · Equipo ECM', 26, M, 0, 'end')}
      <rect y="150" width="${W}" height="10" fill="${N}"/><rect x="486" y="150" width="378" height="10" fill="${B}"/><rect x="864" y="150" width="216" height="10" fill="${Y}"/>
      ${t(56, 240, 'Ingreso y jornada del equipo', 52, N, 1)}${t(56, 288, `${rango(V)} · límite de ingreso ${lim}`, 27, M)}
      <rect x="56" y="330" width="968" height="240" rx="22" fill="#F3F6FB"/><rect x="56" y="330" width="12" height="240" rx="6" fill="${Y}"/>
      ${t(100, 470, k.pct == null ? '—' : k.pct + '%', 145, N, 1)}${t(100, 516, `ingresó después de las ${lim}`, 28, N)}${t(100, 550, `${k.tar} de ${k.con} jornadas`, 24, M)}
      ${t(980, 392, 'Atraso promedio', 24, M, 0, 'end')}${t(980, 434, k.atr == null ? '—' : k.atr + ' min', 40, N, 1, 'end')}${t(980, 474, 'Eficiencia de jornada', 24, M, 0, 'end')}${t(980, 516, k.ef == null ? '—' : k.ef + '%', 40, N, 1, 'end')}${t(980, 550, k.nef ? `${k.cum} de ${k.nef} cumplen la jornada` : '', 24, M, 0, 'end')}
      ${t(56, 640, 'ECM por día', 30, N, 1)}<rect x="300" y="620" width="18" height="18" rx="4" fill="${B}"/>${t(326, 637, 'A tiempo', 22, M)}<rect x="450" y="620" width="18" height="18" rx="4" fill="${Y}" stroke="${YD}"/>${t(476, 637, 'Después de las ' + lim, 22, M)}
      ${P.map((b, i) => { const x = 56 + gap * i + (gap - bw) / 2, c = x + bw / 2, a = (b.ok / mx) * 210, d = (b.tar / mx) * 210; return `<rect x="${x}" y="${base - a}" width="${bw}" height="${a}" rx="4" fill="${B}"/><rect x="${x}" y="${base - a - d}" width="${bw}" height="${d}" rx="4" fill="${Y}" stroke="${YD}"/>${a > 30 && bw > 26 ? t(c, base - a / 2 + 8, b.ok, z, '#fff', 1, 'middle') : ''}${d > 30 && bw > 26 ? t(c, base - a - d / 2 + 8, b.tar, z, N, 1, 'middle') : ''}${b.pct == null || gap < 40 ? '' : t(c, base - a - d - 12, b.pct + '%', z, N, 1, 'middle')}${i % cada ? '' : t(c, base + 32, gap > 120 ? fC(b.d) : b.d.slice(8) + '/' + b.d.slice(5, 7), 20, M, 0, 'middle')}`; }).join('')}<line x1="56" x2="1024" y1="${base}" y2="${base}" stroke="#DCE3EE" stroke-width="2"/>
      ${t(56, 1015, 'ECM con más ingresos tardíos', 30, N, 1)}${top.map((x, i) => { const y = 1036 + i * 44, w = Math.max(10, (x.tar / top[0].tar) * 330); return `${t(56, y + 30, x.ecm, 26, N, 1)}<rect x="260" y="${y + 6}" width="${w}" height="30" rx="6" fill="${Y}" stroke="${YD}"/>${t(274 + w, y + 30, `${x.tar} de ${x.con} días · ${x.atr} min prom.`, 24, M)}`; }).join('') || t(56, 1070, 'Ningún ingreso tardío en este periodo.', 26, M)}
      <rect y="1280" width="${W}" height="70" fill="${N}"/>${t(56, 1324, 'Fuente: hora de inicio y fin de las visitas', 24, '#fff')}</svg>`;
  }
  const png = (s) => new Promise((ok, no) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; c.getContext('2d').drawImage(im, 0, 0); c.toBlob((b) => (b ? ok(b) : no(new Error('El navegador no pudo crear la imagen.'))), 'image/png'); }; im.onerror = () => no(new Error('No se pudo dibujar la imagen.')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
  function texto(V) {
    const k = V.k, L = [`*Ingreso y jornada del equipo ECM* | ${rango(V)}`, '', `• ${k.tar} de ${k.con} jornadas (${k.pct || 0}%) ingresaron después de las ${hm(V.C.lim)}`];
    if (k.atr != null) L.push(`• Atraso promedio de los tardíos: ${k.atr} min`); if (k.jor != null) L.push(`• Jornada promedio: ${dur(k.jor)}`); if (k.nef) L.push(`• Cumplen la jornada de ${dur(V.C.dur)}: ${k.cum} de ${k.nef}`); if (k.ef != null) L.push(`• Eficiencia: ${k.ef}% de la jornada dentro de un PDV`); if (k.sin) L.push(`• Sin ningún ingreso: ${k.sin} ECM-día`);
    const r = rank(V.sel, 5); if (r.length) { L.push('', '*Más ingresos tardíos*'); r.forEach((x, i) => L.push(`${i + 1}. ${x.ecm}: ${x.tar} de ${x.con} días, ${x.atr} min en promedio`)); } return L.join('\n');
  }

  /* ---------- pantalla ---------- */
  async function jor(tp, X, rs) {
    const C = reglas(), H0 = hoy(), pas = rs.filter((r) => r.d <= H0); /* lo programado a futuro todavía no tiene ingreso */
    if (!pas.some((r) => segT(r.ini, r.d) != null)) return '<div class="card"><h3>Ingreso y jornada</h3><p class="note">Las visitas de este periodo no traen hora de inicio y fin. Se leen de las columnas FechaInicioVisita y FechaFinVisita del reporte de visitas de Involves. Prueba con otro rango de fechas o quita filtros.</p></div>';
    const all = armar(pas, C), G0 = agrupar(all, 'fecha'), dias = [...G0.keys()].sort(); if (J.dia && !G0.has(J.dia)) J.dia = '';
    const sel = J.dia ? G0.get(J.dia) : all, k = resumir(sel), P = dias.map((d) => ({ d, ...resumir(G0.get(d)) })), V = { C, all, dias, sel, vis: sel.filter(pasa), k, P, ds: J.dia ? [J.dia] : dias };
    const mw = (document.getElementById('main') || {}).clientWidth || 1200, pad = mw > 900 ? 64 : 28, ancho = Math.max(290, mw - pad - (mw > 900 ? 42 : 30)), medio = mw - pad > 700 ? (ancho - 56) / 2 : ancho;
    const dG = J.dia || dias[dias.length - 1], gan = G0.get(dG).filter((r) => r.ing != null && pasa(r)).sort((a, b) => a.ent - b.ent), top = rank(sel, 15), iD = dias.indexOf(J.dia);
    const niv = k.pct == null ? ['am', 'Sin ingresos', ''] : k.pct <= VERDE ? ['ok', 'Muy bien', 'La gran mayoría ingresa a tiempo.'] : k.pct <= AMBAR ? ['am', 'Atención', 'Una parte del equipo está ingresando tarde.'] : ['ro', 'Hay que mejorar', `Muchos ECM ingresan después de las ${hm(C.lim)}.`];
    const op = (o, c) => o.map(([v, t]) => `<option value="${esc(v)}" ${v === c ? 'selected' : ''}>${esc(t)}</option>`).join(''), kp = (t, v, s, c) => VZ.kpi(t, v, s, c);
    setTimeout(() => {
      const box = document.getElementById('jorBox'); if (!box) return; const $i = (id) => document.getElementById(id), re = () => X.draw(), irDia = (d) => { J.dia = d; re(); };
      const abrir = (e) => { const d = e.target.closest('[data-jdia]'); if (d) return irDia(J.dia === d.dataset.jdia ? '' : d.dataset.jdia); if (e.target.closest('[data-so],[data-pgn],[data-xl],select,input')) return; const g = e.target.closest('[data-jd]') || (e.target.closest('#jTab tbody tr') && e.target.closest('tr').querySelector('[data-jd]')); if (g) detalle(V, ...g.dataset.jd.split('|')); };
      box.onclick = abrir; box.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g')) { e.preventDefault(); abrir(e); } };
      $i('j_dia').onchange = (e) => irDia(e.target.value); $i('j_ant').onclick = () => irDia(dias[J.dia ? iD - 1 : dias.length - 1]); $i('j_sig').onclick = () => irDia(dias[iD + 1]); if ($i('j_tod')) $i('j_tod').onclick = () => irDia('');
      $i('j_mos').onchange = (e) => { J.mostrar = e.target.value; re(); };
      $i('j_aj').ontoggle = (e) => { J.aj = e.target.open; };
      box.querySelectorAll('[data-cfg]').forEach((el) => { el.onchange = () => { const c = el.dataset.cfg; if (el.value === '') el.value = DEF[c]; J.cfg[c] = el.type === 'number' ? Math.max(0, +el.value || 0) : el.value; try { localStorage.setItem('cn_jornada', JSON.stringify(J.cfg)); } catch (e) { /* sin almacenamiento */ } re(); }; });
      const pinta = () => { $i('jTab').innerHTML = tabla(V); box.querySelectorAll('[data-jt]').forEach((b) => { const o = b.dataset.jt === J.tab; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); }); };
      box.querySelectorAll('[data-jt]').forEach((b) => (b.onclick = () => { J.tab = b.dataset.jt; pinta(); })); let tm; $i('j_q').oninput = (e) => { J.q = e.target.value; clearTimeout(tm); tm = setTimeout(pinta, 220); };
      const nom = 'ingreso_y_jornada_' + (J.dia || dias[0] + '_' + dias[dias.length - 1]);
      $i('j_xl').onclick = () => excel(nom, [['Por día', ['Día', 'Jornadas con ingreso', 'A tiempo', 'Tardías', '% tardías', 'Atraso prom. (min)', 'Eficiencia prom. (%)', 'Cumplen la jornada', 'Sin ingreso'], P.filter((x) => V.ds.includes(x.d)).map((x) => [x.d, x.con, x.ok, x.tar, x.pct ?? '', x.atr ?? '', x.ef ?? '', x.cum, x.sin])], ['Resumen por ECM', H_ECM, porEcm(V.vis).map(xEcm)], ['Detalle por día', H_DET, V.vis.slice().sort(orden).map(xDet)], ['Día-ECM-PDV', H_PDV, V.vis.slice().sort(orden).flatMap(xPdv)]]).catch(fail);
      $i('j_cp').onclick = (e) => { const b = e.target; b.disabled = true; png(tarjeta(V)).then((x) => entregar(x, nom)).catch((er) => toast('No se pudo generar la imagen: ' + (er.message || er))).finally(() => (b.disabled = false)); };
      $i('j_tx').onclick = () => { const ta = $i('j_txt'), ok = () => toast('Texto copiado'); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(ok, () => { ta.select(); document.execCommand('copy'); ok(); }); else { ta.select(); document.execCommand('copy'); ok(); } };
    }, 0);
    const g2 = (a) => `<div class="g2">${a.join('')}</div>`, card = (t, p, b, id) => `<div class="card jc" ${id ? `id="${id}"` : ''}><h3>${t}</h3><p class="note">${p}</p>${b}</div>`;
    return `<div id="jorBox"><div class="card" data-dl="1"><div class="jf"><div class="nav"><button type="button" id="j_ant" title="Día anterior" aria-label="Día anterior" ${J.dia && iD === 0 ? 'disabled' : ''}>‹</button><label>¿Qué día quieres ver?<select id="j_dia">${op([['', `Todos los días (${dias.length})`], ...dias.slice().reverse().map((d) => [d, fC(d) + ' ' + d.slice(0, 4)])], J.dia)}</select></label><button type="button" id="j_sig" title="Día siguiente" aria-label="Día siguiente" ${!J.dia || iD === dias.length - 1 ? 'disabled' : ''}>›</button></div>
      <label>Mostrar en tablas y línea de tiempo<select id="j_mos">${op([['', 'Todos'], ['Tardío', 'Solo tardíos'], ['A tiempo', 'Solo a tiempo'], ['Sin ingreso', 'Sin ingreso']], J.mostrar)}</select></label>${J.dia ? '<button type="button" id="j_tod">Ver todos los días</button>' : ''}<button type="button" class="pri" id="j_xl">Excel (todo)</button></div>
      <details class="jdet" id="j_aj" style="margin-top:12px" ${J.aj ? 'open' : ''}><summary>Reglas de la jornada: ingreso hasta las ${hm(C.lim)} · ${dur(C.dur)}${C.alm ? ` sin ${C.alm} min de almuerzo` : ''}</summary><div class="jf" style="margin-top:10px"><label>Límite de ingreso<input type="time" id="j_lim" data-cfg="lim" value="${esc(J.cfg.lim)}"></label><label>Fin de jornada<input type="time" data-cfg="fin" value="${esc(J.cfg.fin)}"></label><label>Almuerzo que se descuenta (min)<input type="number" min="0" max="240" data-cfg="alm" value="${C.alm}"></label><label>Jornada exigida (min)<input type="number" min="1" max="960" data-cfg="dur" value="${C.dur}"></label></div></details></div>
    <div class="card jhero" data-dl="1"><div class="jsem ${niv[0]}"><b>${niv[1]}</b><span>${k.pct == null ? '' : k.pct + '% de jornadas tardías'}</span></div><div><p>${k.con ? `<b>${k.tar} de ${k.con}</b> jornadas comenzaron después de las ${hm(C.lim)}. ${niv[2]}${k.ef == null ? '' : ` El equipo pasa en promedio <b>${k.ef}%</b> de su jornada dentro de un punto de venta.`}` : 'Nadie registró ingreso con estos filtros.'}</p><p class="note">${esc(rango(V))}${J.dia ? '' : ` · ${dias.length} ${dias.length === 1 ? 'día' : 'días'}`} · ${agrupar(sel, 'ecm').size} ECM. Semáforo: hasta ${VERDE}% bien, hasta ${AMBAR}% atención.</p></div></div>
    <div class="kp">${kp('Jornadas con ingreso', fN(k.con), `de ${fN(k.total)} ECM-día con visitas`, 'var(--jV)')}${kp('A tiempo', fN(k.ok), k.con ? `${100 - k.pct}% · hasta las ${hm(C.lim)}` : '', 'var(--jA)')}${kp('Tardíos', fN(k.tar), k.con ? `${k.pct}% · después de las ${hm(C.lim)}` : '', 'var(--jT)')}${kp('Atraso promedio', k.atr == null ? '—' : k.atr + ' min', k.peor ? `El mayor: ${k.peor.atraso} min (${esc(k.peor.ecm)}, ${esc(fC(k.peor.fecha))})` : 'Solo de los tardíos', 'var(--jT)')}${kp('Jornada promedio', dur(k.jor), `${fN(k.nef)} jornadas calculables`, 'var(--jV)')}${kp('Cumplen la jornada', k.nef ? Math.round((100 * k.cum) / k.nef) + '%' : '—', k.nef ? `${k.cum} de ${k.nef} llegan a ${dur(C.dur)}` : 'Sin jornadas calculables', k.no > k.cum ? 'var(--jT)' : 'var(--jA)')}${kp('Eficiencia promedio', k.ef == null ? '—' : k.ef + '%', 'Tiempo dentro de un PDV ÷ jornada', 'var(--jA)')}${kp('Sin ingreso', fN(k.sin), 'ECM-día con visitas y ningún inicio', 'var(--mut)')}</div>
    ${g2([card('Ingresos por día', 'Clic en un día para filtrar todo el tablero.', ley(C) + gDias(medio, P)), card('Eficiencia de jornada por día', 'Promedio de los ECM de cada día.', gDias(medio, P, 1))])}
    ${card('¿A qué hora ingresan?', `Inicio de la primera visita, en tramos de 30 minutos${J.dia ? ' · ' + esc(fC(J.dia)) : ''}.`, k.con ? gHora(ancho, sel, C) : '<p class="note">Sin ingresos.</p>')}
    ${card('ECM con más ingresos tardíos', 'Ordenados por días tardíos; la barra es el atraso promedio. Clic para ver el detalle.', top.length ? gRank(ancho, top) : '<p class="note">Nadie ingresó tarde con estos filtros.</p>')}
    ${card('Línea de tiempo de la jornada', `<b>${esc(fL(dG))}</b>${J.dia ? '' : ' (el último día con datos; elige otro arriba)'}. Cada fila es un ECM ordenado por hora de ingreso. Clic en una fila para ver sus PDV.`, gan.length ? ley(C, 1) + gLinea(ancho, gan.map((r) => ({ rotulo: r.ecm, r, k: r.ecm + '|' + r.fecha })), C) : '<p class="note">Sin ECM con ingreso para este filtro.</p>', 'jLin')}
    <div class="card"><h3>Detalle</h3><p class="note" style="margin:2px 0 10px">Clic en una fila para ver los puntos de venta con entrada, salida y traslado.</p><div class="jtb"><div class="seg" role="group" aria-label="Tipo de detalle">${[['ecm', 'Resumen por ECM'], ['dia', 'Detalle por día'], ['pdv', 'Por PDV']].map(([v, t]) => `<button type="button" data-jt="${v}" class="${v === J.tab ? 'on' : ''}" aria-pressed="${v === J.tab}">${t}</button>`).join('')}</div><input type="search" id="j_q" value="${esc(J.q)}" placeholder="Buscar ECM, supervisor o PDV…" aria-label="Buscar ECM, supervisor o PDV"></div><div id="jTab">${tabla(V)}</div></div>
    <div class="card" data-dl="1"><h3>Para enviar por WhatsApp</h3><p class="note" style="margin:2px 0 10px">Imagen y texto del periodo y los filtros elegidos.</p><div class="jwa"><div>${tarjeta(V)}</div><div style="display:grid;gap:8px;align-content:start"><textarea id="j_txt" rows="13" readonly aria-label="Texto para WhatsApp">${esc(texto(V))}</textarea><div class="bar" style="margin:0"><button type="button" class="pri" id="j_cp">Copiar imagen</button><button type="button" id="j_tx">Copiar texto</button></div></div></div></div>
    <details class="card jdet" data-dl="1"><summary>Cómo se calcula</summary><p><b>Ingreso:</b> inicio de la primera visita del día. Es tardío si pasa de las ${hm(C.lim)}; justo a esa hora cuenta como a tiempo.</p><p><b>Jornada:</b> desde el primer inicio hasta la última salida válida${C.alm ? `, menos ${C.alm} min de almuerzo` : ''}. Cumple si llega a ${dur(C.dur)}.</p><p><b>Eficiencia:</b> minutos dentro de un PDV ÷ minutos de jornada. Si dos visitas se cruzan, el tiempo se cuenta una sola vez. El resto es traslado, espera o tiempo sin visita.</p><p><b>No calculable:</b> días con una salida cerrada por el sistema a las 23:59 o con menos de 2 PDV con entrada y salida.</p><p>Las visitas programadas para fechas futuras no se cuentan. Las reglas que cambies arriba se guardan solo en este navegador.</p></details></div>`;
  }
  CN.vtTabs = Object.assign(CN.vtTabs || {}, { jor });
})();
