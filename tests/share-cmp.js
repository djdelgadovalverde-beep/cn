const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web');
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'application/javascript' : f.endsWith('.html') ? 'text/html' : 'text/css' }); res.end(fs.readFileSync(f)); });
(async () => { await new Promise((r) => srv.listen(8808, r)); const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js')); if (/html2canvas/.test(u)) return S(path.join(__dirname, '..', 'node_modules', 'html2canvas', 'dist', 'html2canvas.min.js')); return r.continue(); });
  await p.addInitScript(() => { window.__CK = 1; });
  await p.goto('http://localhost:8808/#sos'); await p.waitForSelector('[data-sub="sos|cmp"]'); await p.click('[data-sub="sos|cmp"]'); await p.waitForSelector('#c_med'); await p.waitForTimeout(600);
  const kp = () => p.$$eval('#main .k', (a) => a.map((x) => x.innerText.replace(/\n/g, ' ')).join(' | '));
  console.log('total percha:', await kp());
  for (const [id, v] of [['c_med', 'ESP'], ['c_dim', 'pdv'], ['c_vs', 'per'], ['c_dim', 'supervisor'], ['c_med', 'RUMA']]) { await p.selectOption('#' + id, v); await p.waitForTimeout(700); console.log(id, v, '→ filas:', await p.$$eval('#main tbody tr', (a) => a.length), '|', (await p.innerText('#main .note')).slice(0, 110)); }
  await p.selectOption('#c_dim', 'cadena'); await p.waitForTimeout(600); const n0 = await p.$$eval('#main tbody tr', (a) => a.length); await p.fill('#c_q', 'tia'); await p.waitForTimeout(1200); console.log('cadena filas', n0, '→ buscando tia:', await p.$$eval('#main tbody tr td:first-child', (a) => a.map((x) => x.innerText).join(',')), '· foco:', await p.evaluate(() => document.activeElement.id));
  await p.selectOption('#c_dim', 'pdv'); await p.waitForTimeout(600); await p.fill('#c_q', '1003'); await p.waitForTimeout(1200); console.log('pdv 1003 →', await p.$$eval('#main tbody tr td:first-child', (a) => a.map((x) => x.innerText).join(',')));
  await p.screenshot({ path: path.join(__dirname, 'cmp.png') });
  console.log('errores:', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); })();
