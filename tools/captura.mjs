// Se ejecuta DENTRO de la caja del proyecto. Sirve los ficheros de la web desde disco
// bajo un origen ficticio (https://vista.taller/) y hace la captura con Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const a = JSON.parse(process.argv[2]);
const WEB = path.resolve(a.web);
const ORIGEN = 'https://vista.taller';
const TIPOS = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm', glb: 'model/gltf-binary', gltf: 'model/gltf+json', txt: 'text/plain' };
const errores = [];
const navegador = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await navegador.newContext(a.movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
  await ctx.route(ORIGEN + '/**', async (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname);
    let f = path.resolve(WEB, '.' + p);
    if (f !== WEB && !f.startsWith(WEB + path.sep)) return route.fulfill({ status: 404 });
    try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch { if (!path.extname(f)) f = path.join(WEB, 'index.html'); }
    try { const real = fs.realpathSync(f); if (!real.startsWith(WEB + path.sep)) throw 0; return route.fulfill({ status: 200, body: fs.readFileSync(real), contentType: TIPOS[path.extname(real).slice(1).toLowerCase()] || 'application/octet-stream' }); }
    catch { return route.fulfill({ status: 404, body: 'no encontrado' }); }
  });
  const pag = await ctx.newPage();
  pag.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errores.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
  pag.on('pageerror', (e) => errores.push(`[excepción] ${String(e.message || e).slice(0, 300)}`));
  pag.on('requestfailed', (r) => errores.push(`[red] ${r.url().replace(ORIGEN, '').slice(0, 200)} → ${r.failure()?.errorText}`));
  pag.on('response', (r) => { if (r.status() >= 400) errores.push(`[${r.status()}] ${r.url().replace(ORIGEN, '').slice(0, 200)}`); });
  await pag.goto(`${ORIGEN}/${a.ruta || ''}`, { waitUntil: 'load', timeout: 30000 }).catch((e) => errores.push('[carga] ' + e.message.split('\n')[0]));
  await pag.waitForTimeout(a.esperar ?? 800);
  const img = await pag.screenshot({ type: 'jpeg', quality: 70, fullPage: !!a.completa });
  const titulo = await pag.title().catch(() => '');
  console.log(JSON.stringify({ img: img.toString('base64'), errores, titulo }));
} finally { await navegador.close(); }
