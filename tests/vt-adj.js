const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web');
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8803, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1700, height: 1000 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); r.abort(); });
  await p.goto('http://localhost:8803/#visitas'); await p.waitForSelector('#f_adj'); await p.waitForTimeout(1200);
  const ver = async (t) => { const x = await p.$eval('#main', (m) => m.innerText); return { conjust: /Con justificadas CN/.test(x), ajustada: /ajustada/i.test(x), sinCN: /Sin las CN/.test(x), ef: (x.match(/Efectividad\s+([\d.]+%)/) || [])[1] }; };
  console.log('Dashboard activado   :', JSON.stringify(await ver()));
  await p.click('#f_adj'); await p.waitForTimeout(900); console.log('Dashboard desactivado:', JSON.stringify(await ver()));
  for (const t of ['sbd', 'afe', 'time', 'ins']) { await p.click(`[data-sub="visitas|${t}"]`).catch(() => {}); await p.waitForTimeout(700); const x = await p.$eval('#main', (m) => m.innerText); console.log(t, 'desactivado → "Ajustada" aparece:', /ajustada|justif\. válidas/i.test(x)); }
  await p.click('#f_adj'); await p.waitForTimeout(900); await p.click('[data-sub="visitas|sbd"]'); await p.waitForTimeout(700); console.log('Ranking activado → "Ajustada" aparece:', /ajustada/i.test(await p.$eval('#main', (m) => m.innerText)));
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
