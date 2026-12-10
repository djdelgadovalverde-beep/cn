/* Sube el «Informe de Punto de Venta» real (CSV ; latin-1) como rutero. Uso: node tests/rutero-informe.js ruta.csv */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web'), CSV = process.argv[2];
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8807, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); r.abort(); });
  await p.goto('http://localhost:8807/#carga'); await p.waitForSelector('#fl'); await p.evaluate(() => { window.__DB.ubicaciones = []; });
  await p.setInputFiles('#fl', CSV); await p.waitForTimeout(2500); console.log('detectado:', (await p.innerText('#main')).split('\n').filter((l) => /Rutero|No reconozco/.test(l)).slice(0, 3).join(' | '));
  await p.waitForSelector('#crut'); await p.click('#go'); await p.waitForFunction(() => document.querySelector('#main').innerText.includes('Resultado de la última carga'), { timeout: 90000 }); await p.waitForTimeout(800);
  console.log(await p.$$eval('.nodo', (a) => a.map((x) => x.innerText.replace(/\n/g, ' ').slice(0, 260)).join(' || ')));
  console.log(await p.evaluate(() => { const t = window.__DB.rutero, N = t.length; const x = t.find((r) => r.codigo === '13188271'); return JSON.stringify({ N, activos: t.filter((r) => r.activo !== false).length, ubic: (window.__DB.ubicaciones || []).length, ejemplo: x && { pdv: x.pdv, region: x.region, cadena: x.cadena, ciudad: x.ciudad, sub: x.sub_cadena, grupo: x.grupo_cadena, activo: x.activo } }); }));
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
