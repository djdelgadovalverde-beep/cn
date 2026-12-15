/* Sube el Excel «Respuestas de encuestas» (novedades del PDV). Uso: node tests/novedades.js ruta.xlsx */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web'), CSV = process.argv[2];
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8808, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); r.abort(); });
  await p.goto('http://localhost:8808/#carga'); await p.waitForSelector('#fl'); await p.evaluate(() => { window.__DB.novedades = []; });
  await p.setInputFiles('#fl', CSV); await p.waitForTimeout(2500); console.log('detectado:', (await p.innerText('#main')).split('\n').filter((l) => /Novedades|No reconozco|Encuestas SOS|Enlaces/.test(l)).slice(0, 3).join(' | '));
  await p.click('#go'); await p.waitForFunction(() => document.querySelector('#main').innerText.includes('Resultado de la última carga') || document.querySelector('[role=alert]'), { timeout: 90000 }); await p.waitForTimeout(800);
  console.log((await p.$$eval('.nodo, [role=alert]', (a) => a.map((x) => x.innerText.replace(/\n/g, ' ').slice(0, 260)).join(' || '))));
  console.log(await p.evaluate(() => { const t = window.__DB.novedades || []; const c = {}; t.forEach((x) => (c[x.novedad] = (c[x.novedad] || 0) + 1)); return JSON.stringify({ N: t.length, c, ej: t.find((x) => x.maps && /^http/.test(x.maps)) }); }).then((x) => x.slice(0, 700)));
  await p.goto('http://localhost:8808/#visitas'); await p.waitForTimeout(1500); await p.goto('http://localhost:8808/#registro'); await p.waitForTimeout(2500); console.log('registro:', (await p.innerText('#main')).slice(0, 80).replace(/\n/g, ' '));
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
