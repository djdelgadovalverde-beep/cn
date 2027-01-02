'use strict';
/* SOS / SOE · pestaña «Comparativo»: share de CN, HNK, MERC y OTROS en percha o en espacios (ruma, bandeja de frío, bandeja seca),
   por total, supervisor, ECM, región, cadena o local (PDV), contra la semana anterior, el periodo anterior o un rango a elección. */
(function () {
  const { n: fN, p: f1, kpi, table, stack, legend } = VZ;
  const GRP = ['CN', 'HNK', 'MERC', 'OTROS'], GC = { CN: 'var(--s1)', HNK: 'var(--s2)', MERC: 'var(--s3)', OTROS: 'var(--s4)' };
  const MED = [['PERCHA', 'Percha (SOS)'], ['ESP', 'Espacios (SOE)'], ['RUMA', 'Ruma'], ['BANDEJA FRÍO', 'Bandeja de frío'], ['BANDEJA SECO', 'Bandeja seca']];
  const DIM = [['TOTAL', 'Total'], ['supervisor', 'Supervisor'], ['ecm', 'ECM'], ['region', 'Región'], ['cadena', 'Cadena'], ['pdv', 'Local (PDV)']];
  const VS = [['sem', 'Semana anterior'], ['per', 'Periodo anterior'], ['custom', 'Otro rango']];
  const C = { med: 'PERCHA', dim: 'TOTAL', vs: 'sem', f2: '', t2: '', q: '', ord: 'cn' };
  const dd = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);

  function rango(x) {
    const a = x.ST.from, b = x.ST.to, n = dd(a, b) + 1;
    if (C.vs === 'sem') return [x.add(a, -7), x.add(b, -7)];
    if (C.vs === 'per') { const t = x.add(a, -1); return [x.add(t, -(n - 1)), t]; }
    const t = x.add(a, -1); return [C.f2 || x.add(t, -(n - 1)), C.t2 || t];
  }
  /* suma las filas del servidor por dimensión y grupo, solo del tipo de espacio elegido */
  function sumar(rows) {
    const ok = (t) => (C.med === 'ESP' ? t !== 'PERCHA' : t === C.med), m = {};
    rows.forEach((r) => { if (!ok(r.tipo) || !GRP.includes(r.grupo)) return; const o = (m[r.dim] ||= { k: r.dim, nom: r.nombre || '', CN: 0, HNK: 0, MERC: 0, OTROS: 0, tot: 0 }); const c = Number(r.caras); o[r.grupo] += c; o.tot += c; if (r.nombre) o.nom = r.nombre; });
    return m;
  }
  const sh = (o, g) => (o && o.tot ? (o[g] / o.tot) * 100 : null);
  const dl = (a, b) => (a == null || b == null ? null : a - b);
  const dh = (d, g) => (d == null ? '<span class="mu">—</span>' : `<span style="color:var(${g && g !== 'CN' ? '--mut' : d >= 0 ? '--cE' : '--cP'})">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)}</span>`);
  const sg = (v) => (v == null ? '' : (v >= 0 ? '+' : '') + v.toFixed(1));

  async function cmp() {
    const x = CN.shareCtx, [f2, t2] = rango(x), a = x.ST.from, b = x.ST.to;
    const [R1, R0] = await Promise.all([x.agg(C.dim, { from: a, to: b }), x.agg(C.dim, { from: f2, to: t2, dia: C.vs === 'sem' ? x.corre(a, b, -7) : x.ST.dia })]);
    const A = sumar(R1), B = sumar(R0), tit = (MED.find((m) => m[0] === C.med) || [])[1], q = C.q.trim().toUpperCase();
    const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => !q || (k + ' ' + ((A[k] || B[k]).nom || '')).toUpperCase().includes(q));
    let L = keys.map((k) => { const p = A[k], o = B[k]; return { k, nom: (p || o).nom, p, o, d: Object.fromEntries(GRP.map((g) => [g, dl(sh(p, g), sh(o, g))])) }; });
    L.sort((u, v) => (C.ord === 'caida' ? (u.d.CN ?? 999) - (v.d.CN ?? 999) : (sh(u.p, 'CN') ?? 999) - (sh(v.p, 'CN') ?? 999)));
    const T = C.dim === 'TOTAL' ? L[0] : { p: sumar(R1.map((r) => ({ ...r, dim: 'T' }))).T, o: sumar(R0.map((r) => ({ ...r, dim: 'T' }))).T };
    const sel = (id, l, o, c) => `<label>${l}<select id="${id}">${o.map(([v, t]) => `<option value="${esc(v)}" ${v === c ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    setTimeout(() => {
      const B2 = (id, f) => { const e = document.getElementById(id); if (e) e.onchange = () => { f(e.value); x.redraw(); }; };
      B2('c_med', (v) => (C.med = v)); B2('c_dim', (v) => { C.dim = v; C.q = ''; }); B2('c_vs', (v) => (C.vs = v)); B2('c_f2', (v) => (C.f2 = v)); B2('c_t2', (v) => (C.t2 = v)); B2('c_ord', (v) => (C.ord = v));
      const i = document.getElementById('c_q'); if (i) i.oninput = () => { C.q = i.value; clearTimeout(i.t); i.t = setTimeout(() => { x.redraw(); setTimeout(() => { const j = document.getElementById('c_q'); if (j) { j.focus(); j.setSelectionRange(j.value.length, j.value.length); } }, 250); }, 450); };
    }, 0);
    const kp = T && T.p ? GRP.map((g) => kpi(`${g} · ${tit}`, f1(sh(T.p, g)), dh(dl(sh(T.p, g), sh(T.o, g)), g) + ' pp vs ' + (T.o ? f1(sh(T.o, g)) : 'sin datos'), GC[g])).join('') + kpi('Caras', fN(T.p.tot), T.o ? `antes ${fN(T.o.tot)}` : '', 'var(--mut)') : '';
    const stk = T && T.p ? stack([{ l: `Actual ${a.slice(5)} → ${b.slice(5)}`, segs: GRP.map((g) => ({ v: T.p[g], c: GC[g], n: g })) }, ...(T.o ? [{ l: `Anterior ${f2.slice(5)} → ${t2.slice(5)}`, segs: GRP.map((g) => ({ v: T.o[g], c: GC[g], n: g })) }] : [])]) + legend(GRP.map((g) => [g, GC[g]])) : '';
    const dn = (DIM.find((d) => d[0] === C.dim) || [])[1];
    const cols = [{ h: dn }, ...(C.dim === 'pdv' ? [{ h: 'Local' }] : []), { h: 'Caras', n: 1 }, ...GRP.flatMap((g) => [{ h: g, n: 1 }, { h: g + ' ant.', n: 1 }, { h: g + ' Δ pp', n: 1 }])];
    const rowsT = L.map((r) => ({ c: [esc(r.k || '—'), ...(C.dim === 'pdv' ? [esc(r.nom)] : []), fN(r.p ? r.p.tot : 0), ...GRP.flatMap((g) => [sh(r.p, g) == null ? '—' : f1(sh(r.p, g)), sh(r.o, g) == null ? '—' : f1(sh(r.o, g)), dh(r.d[g], g)])], s: [r.k, ...(C.dim === 'pdv' ? [r.nom] : []), r.p ? r.p.tot : 0, ...GRP.flatMap((g) => [sh(r.p, g) == null ? '' : +sh(r.p, g).toFixed(1), sh(r.o, g) == null ? '' : +sh(r.o, g).toFixed(1), r.d[g] == null ? '' : +r.d[g].toFixed(1)])] }));
    return `<div class="bar">${sel('c_med', 'Medida', MED, C.med)}${sel('c_dim', 'Ver por', DIM, C.dim)}${sel('c_vs', 'Comparar con', VS, C.vs)}${C.vs === 'custom' ? `<label>Desde<input type="date" id="c_f2" value="${f2}"></label><label>Hasta<input type="date" id="c_t2" value="${t2}"></label>` : ''}${sel('c_ord', 'Ordenar', [['cn', 'Menor share CN primero'], ['caida', 'Mayor caída de CN primero']], C.ord)}${C.dim !== 'TOTAL' ? `<label>Buscar ${esc(dn.toLowerCase())}<input id="c_q" type="search" value="${esc(C.q)}" placeholder="${C.dim === 'pdv' ? 'Código o nombre del local' : C.dim === 'cadena' ? 'Nombre de la cadena' : 'Escribe para filtrar'}"></label>` : ''}</div>
      <p class="note">Actual: ${a} → ${b} · Comparado con: ${f2} → ${t2}. El share es el porcentaje de caras de cada grupo sobre el total de caras de la medida elegida. Los Δ están en puntos porcentuales (pp).</p>
      ${kp ? `<div class="kp">${kp}</div>` : ''}${stk ? `<div class="card"><h3>${esc(tit)} · composición por grupo</h3>${stk}</div>` : ''}
      <div class="card"><h3>${esc(tit)} por ${esc(dn.toLowerCase())} · ${fN(L.length)} filas</h3>${L.length ? table(cols, rowsT, { name: 'share_comparativo_' + C.med.toLowerCase().replace(/\s+/g, '_') + '_' + C.dim, ps: 20 }) : '<p class="note">No hay datos de share en estos rangos.</p>'}</div>`;
  }
  CN.shareTabs.cmp = cmp;
})();
