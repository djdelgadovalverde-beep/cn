const { chromium } = require('playwright'); const XLSX = require('xlsx'); const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
const WEB = path.join(__dirname, '..', 'web');
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8801, r)); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1800, height: 1000 }, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); r.abort(); });
  await p.goto('http://localhost:8801/#registro'); await p.waitForSelector('[data-act="xls"]');
  for (const est of ['pend', 'all']) { await p.selectOption('[data-f="est"], select[data-rg="est"], .fbar select >> nth=0', est).catch(() => {}); await p.waitForTimeout(400);
    const txt = await p.$eval('[data-act="xls"]', (e) => e.innerText); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="xls"]')]); const f = path.join(os.tmpdir(), dl.suggestedFilename()); await dl.saveAs(f);
    const ws = XLSX.readFile(f).Sheets.Visitas, j = XLSX.utils.sheet_to_json(ws, { header: 1 }); console.log('duraciones:', j.slice(1, 7).map((r) => r[1]).join(' | ')); console.log(est, '→ botón:', txt, '| archivo:', dl.suggestedFilename(), '| filas:', j.length - 1, '| columnas:', j[0].join(', ')); }
  /* incluir efectivas: mismas no efectivas + las efectivas, sin motivo, y la tabla no cambia */
  let mal = 0; const ok = (n, c, x) => { if (!c) mal++; console.log(c ? 'ok   ' : 'FALLA', n, x == null ? '' : x); };
  for (const [tipo, hoja] of [['vis', 'Visitas'], ['tar', 'Tareas']]) {
    await p.click(`[data-rt="${tipo}"]`); await p.waitForTimeout(500); if (await p.isChecked('[data-rgc="ef"]')) { await p.click('[data-rgc="ef"]'); await p.waitForTimeout(300); }
    const baja = async () => { const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="xls"]')]), f = path.join(os.tmpdir(), 'ef-' + dl.suggestedFilename()); await dl.saveAs(f); return XLSX.utils.sheet_to_json(XLSX.readFile(f).Sheets[hoja], { defval: '' }); };
    const filas = () => p.$$eval('.rt tbody tr[data-id]', (a) => a.map((x) => x.dataset.id).join()), t0 = await filas(), A = await baja(); await p.click('[data-rgc="ef"]'); await p.waitForTimeout(400); const B = await baja(), E = B.filter((r) => r['Categoría'] === 'Efectiva');
    const total = await p.evaluate(async (t) => (await CN.cargarVT(t, document.querySelector('[data-rg="from"]').value, document.querySelector('[data-rg="to"]').value)).R.filter((r) => r.c === 'E').length, tipo);
    ok(tipo + ': sin marcar no salen efectivas', !A.some((r) => r['Categoría'] === 'Efectiva'), A.length); ok(tipo + ': marcado agrega todas las efectivas', E.length === total && total > 0 && B.length === A.length + total, B.length + ' = ' + A.length + ' + ' + total);
    ok(tipo + ': las efectivas van sin motivo y con estado Efectiva', E.every((r) => !r.Motivo && !r.Responsable && r.Estado === 'Efectiva')); ok(tipo + ': la tabla no cambia', t0 === (await filas())); ok(tipo + ': botón', /\+ .*efectivas/.test(await p.$eval('[data-act="xls"]', (e) => e.innerText)));
    const ecm = E[0][tipo === 'vis' ? 'BDR' : 'ECM']; await p.evaluate((e) => VZ.mselHandler('ecm', [e]), ecm); await p.waitForTimeout(400); const C = await baja(); ok(tipo + ': respeta el filtro de ECM', C.length > 0 && C.every((r) => r[tipo === 'vis' ? 'BDR' : 'ECM'] === ecm), C.length); await p.evaluate(() => VZ.mselHandler('ecm', [])); await p.waitForTimeout(400);
  }
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  console.log('fallas:', mal); if (mal) process.exitCode = 1;
  console.log('errores:', errs.length, errs.slice(0, 2)); await b.close(); srv.close(); })();
