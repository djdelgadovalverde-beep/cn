const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web');
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.html') ? 'text/html' : 'text/css' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8806, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); if (/html2canvas/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'html2canvas', 'dist', 'html2canvas.min.js')); return r.continue(); });
  await p.addInitScript(() => { window.__CK = 1; });
  await p.goto('http://localhost:8806/#visitas'); await p.waitForSelector('[data-sub="visitas|jor"]');
  await p.click('[data-sub="visitas|jor"]'); await p.waitForTimeout(800);
  await p.waitForSelector('#jorBox'); console.log('KPIs:', (await p.$$eval('#jorBox .k', (a) => a.map((x) => x.innerText.replace(/\n/g, ' ')))).join(' | ')); console.log('tablas:', await p.$$eval('#pan .tw', (a) => a.map((x) => x.querySelectorAll('tbody tr').length)));
  await p.selectOption('#j_mos', 'tarde'); await p.waitForTimeout(500); console.log('solo tardíos:', (await p.$$eval('#jorBox .k', (a) => a[2].innerText.replace(/\n/g, ' '))));
  await p.fill('#j_lim', '08:00'); await p.dispatchEvent('#j_lim', 'change'); await p.waitForTimeout(500); console.log('lim 08:00:', await p.$$eval('#jorBox .k', (a) => a[2].innerText.replace(/\n/g, ' ')));
  for (const f of ['inv', 'cmp']) { await p.selectOption('#j_fue', f); await p.waitForTimeout(700); console.log(f, '→', (await p.innerText('#pan')).slice(0, 160).replace(/\n/g, ' ')); }
  await p.screenshot({ path: path.join(__dirname, 'jor.png') });
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
