// Recorre todas las pantallas y pestañas (escritorio y celular) con el Supabase simulado:
// mide tiempo de armado, consultas, errores de consola y desbordes horizontales.
// Uso: node tests/auditoria.js [ancho]   (por defecto 1400 y 390)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.join(__dirname, '..', 'web'), NM = path.join(__dirname, '..', 'node_modules');
const TYPES = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css' };
const srv = http.createServer((req, res) => { const f = path.join(WEB, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'text/plain' }); res.end(fs.readFileSync(f)); });
const anchos = process.argv[2] ? [+process.argv[2]] : [1400, 390];
(async () => {
  await new Promise((r) => srv.listen(8811, r)); const b = await chromium.launch(); const out = [];
  for (const W of anchos) {
    const p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await p.route('https://cdn.jsdelivr.net/**', (r) => { const u = r.request().url(); const S = (f) => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(f) }); if (/supabase/.test(u)) return S(path.join(__dirname, 'fake.js')); if (/xlsx/.test(u)) return S(path.join(NM, 'xlsx', 'dist', 'xlsx.full.min.js')); if (/html2canvas/.test(u)) return S(path.join(NM, 'html2canvas', 'dist', 'html2canvas.min.js')); return r.abort(); });
    const t0 = Date.now(); await p.goto('http://localhost:8811/'); await p.waitForSelector('#nav [data-go]'); const arranque = Date.now() - t0;
    await p.evaluate(() => { window.__Q = 0; const f = sb.from.bind(sb), r = sb.rpc.bind(sb); sb.from = (...a) => { window.__Q++; return f(...a); }; sb.rpc = (...a) => { window.__Q++; return r(...a); }; });
    const vistas = await p.$$eval('#nav [data-go]', (a) => [...new Set(a.map((x) => x.dataset.go))]);
    const listo = async () => { const t = Date.now(); let prev = '', same = 0; while (Date.now() - t < 15000) { const s = await p.evaluate(() => { const m = document.getElementById('main'); return m ? m.innerText.length + '|' + /Cargando|Preparando/.test(m.innerText.slice(0, 400)) : ''; }); if (s === prev && !s.endsWith('true')) { if (++same >= 3) break; } else same = 0; prev = s; await p.waitForTimeout(120); } return Date.now() - t; };
    const medir = async (nombre, accion) => {
      const e0 = errs.length; await p.evaluate(() => { window.__Q = 0; }); const t = Date.now(); await accion(); await listo(); const ms = Date.now() - t - 360;
      const m = await p.evaluate((W) => { const de = document.documentElement, main = document.getElementById('main'); const conScroll = (el) => { for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; }; const anchos = []; main && main.querySelectorAll('*').forEach((el) => { const r = el.getBoundingClientRect(); if (r.right > W + 2 && r.width > 0 && !el.closest('.tw,.tws,.twin,svg,.tabs,.hubtabs,details:not([open])') && !conScroll(el)) anchos.push((el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName) + ':' + Math.round(r.right)); }); return { q: window.__Q, sx: de.scrollWidth > W + 1 ? de.scrollWidth : 0, anchos: [...new Set(anchos)].slice(0, 4), err: (main && /No se pudo armar/.test(main.innerText)) ? main.innerText.match(/No se pudo armar[^\n]*/)[0].slice(0, 120) : '' }; }, W);
      out.push({ W, nombre, ms: Math.max(0, ms), ...m, errs: errs.slice(e0).map((x) => x.slice(0, 140)) });
    };
    for (const v of vistas) {
      await medir(v, () => p.evaluate((v) => { location.hash = '#' + v; }, v));
      const subs = await p.evaluate((v) => (CN.sub && CN.sub[v] ? CN.sub[v].tabs().map((x) => x[0]) : []), v);
      for (const s of subs.slice(1)) await medir(v + '|' + s, () => p.evaluate(([v, s]) => CN.sub[v].set(s), [v, s]));
    }
    out.push({ W, nombre: '(arranque)', ms: arranque });
    await p.close();
  }
  await b.close(); srv.close();
  const mal = out.filter((x) => x.sx || (x.anchos && x.anchos.length) || x.err || (x.errs && x.errs.length));
  console.log('pantallas medidas:', out.length);
  console.log('más lentas:'); out.filter((x) => x.nombre !== '(arranque)').sort((a, b) => b.ms - a.ms).slice(0, 10).forEach((x) => console.log(`  ${x.W}px ${x.nombre}: ${x.ms} ms · ${x.q} consultas`));
  console.log('más consultas:'); out.filter((x) => x.q).sort((a, b) => b.q - a.q).slice(0, 8).forEach((x) => console.log(`  ${x.W}px ${x.nombre}: ${x.q} consultas`));
  console.log('arranque:', out.filter((x) => x.nombre === '(arranque)').map((x) => x.W + 'px ' + x.ms + ' ms').join(' · '));
  console.log('problemas:', mal.length); mal.forEach((x) => console.log(`  ${x.W}px ${x.nombre}:${x.sx ? ' scroll horizontal ' + x.sx + 'px' : ''}${x.anchos && x.anchos.length ? ' se sale: ' + x.anchos.join(' ') : ''}${x.err ? ' ' + x.err : ''}${x.errs && x.errs.length ? ' errores: ' + x.errs.join(' / ') : ''}`));
  fs.writeFileSync(path.join(require('os').tmpdir(), 'auditoria.json'), JSON.stringify(out, null, 1));
})();
