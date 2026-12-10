/* Rutero con LATITUD / LONGITUD: llena ubicaciones; y GPS nuevo queda pendiente con su distancia. */
const { chromium } = require('playwright'); const XLSX = require('xlsx'); const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
const WEB = path.join(__dirname, '..', 'web');
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8806, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); r.abort(); });
  await p.goto('http://localhost:8806/#carga'); await p.waitForSelector('#fl'); const cods = await p.evaluate(() => { window.__DB.ubicaciones = []; return window.__DB.rutero.map((r) => r.codigo); });
  const filas = cods.slice(0, 5).map((c, i) => ({ Cliente_SAP: c, NombreCliente3: 'PDV ' + c, Region: 'SIERRA', ECM: 'ECM001', Latitud: '-0,18' + i, Longitud: -78.46 - i / 100 }));
  const fx = path.join(os.tmpdir(), 'rutero_gps.xlsx'); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Rutero'); XLSX.writeFile(wb, fx);
  await p.setInputFiles('#fl', fx); await p.waitForSelector('#crut'); await p.click('#go'); await p.waitForFunction(() => document.querySelector('#main').innerText.includes('Resultado de la última carga'), { timeout: 60000 }); await p.waitForTimeout(800);
  console.log('ubicaciones:', JSON.stringify(await p.evaluate(() => (window.__DB.ubicaciones || []).map((u) => [u.codigo, u.lat, u.lng, u.origen]))).slice(0, 300));
  console.log('texto:', (await p.$$eval('.nodo', (a) => a.map((x) => x.innerText).filter((t) => /Ubicaciones:/.test(t))))[0]);
  const d = await p.evaluate(async () => { const u = { lat: -0.18, lng: -78.46 }; return CN.distTxt(CN.distM(u.lat, u.lng, -0.19, -78.46)); }); console.log('distancia 0.01° lat ≈', d);
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
