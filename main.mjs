// Coop — server: loads the settings and routes requests (web app, API, MCP and project previews).
import fs from 'node:fs';
const ENV = process.env.COOP_ENV || `${process.env.COOP_DATA || new URL('./data', import.meta.url).pathname}/coop.env`;
for (const l of (() => { try { return fs.readFileSync(ENV, 'utf8'); } catch { return ''; } })().split('\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
}
const http = await import('node:http');
const path = await import('node:path');
const fsp = await import('node:fs/promises');
const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
const vm = await import('node:vm');
const crypto = await import('node:crypto');
const { q1, PLANES } = await import('./db.mjs');
const { SITIO, VISTAS } = await import('./rutas.mjs');
const { peticion, CODIGOS, IDIOMAS, RTL, diccionario, elegirIdioma, traducir } = await import('./ctx.mjs');
const { crearServidorMcp, HOST_VER } = await import('./mcp.mjs');
const { llamadaVieja } = await import('./mcp-en.mjs');
const { rutaGaleria } = await import('./galeria.mjs');
const { api, entrarMiembro, idiomaGuardado, webhookStripe, registrarWebhook, esAdmin, paginaAdmin, vincularPlaza } = await import('./web.mjs');
registrarWebhook();
const { eventoPlugin } = await import('./vivo.mjs');
const { carpetaWeb, ID_RE } = await import('./proyecto.mjs');

// Secret that signs file links (created once and saved in coop.env).
if (!process.env.COOP_FIRMA) {
  process.env.COOP_FIRMA = (await import('node:crypto')).randomBytes(32).toString('base64url');
  try { fs.mkdirSync(new URL('.', 'file://' + ENV).pathname, { recursive: true }); fs.appendFileSync(ENV, `COOP_FIRMA=${process.env.COOP_FIRMA}\n`); } catch (e) { console.error('no pude guardar COOP_FIRMA', e.message); }
}
const { servirFirmado } = await import('./codigo.mjs');
const LOCAL = !process.env.STRIPE_SECRET_KEY, CORREO = !!process.env.SMTP_HOST;
const PORT = Number(process.env.PORT || 8080);
const PREVIEW_PORT = Number(process.env.PREVIEW_PORT || 8081);
const HOST = process.env.HOST || '0.0.0.0';
const ESTATICOS = {
  '/static/hl.js': ['node_modules/@highlightjs/cdn-assets/highlight.min.js', 'text/javascript; charset=utf-8'],
  '/static/hl.css': ['node_modules/@highlightjs/cdn-assets/styles/github.min.css', 'text/css; charset=utf-8'],
};

// ---------- project previews (served on their own origin, never on Coop's) ----------
const TIPOS = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', txt: 'text/plain; charset=utf-8', wasm: 'application/wasm', glb: 'model/gltf-binary', gltf: 'model/gltf+json', map: 'application/json', xml: 'application/xml', pdf: 'application/pdf' };
async function servirVista(req, res) {
  const u = new URL(req.url, 'http://x');
  const fm = u.pathname.match(/^\/_(a|m)\/([0-9]{13}\.[A-Za-z0-9_-]+)\/([a-z0-9-]+)\/(.+)$/);
  if (fm) return servirFirmado(req, res, fm[1], fm[2], fm[3], fm[4]);
  const mm = u.pathname.match(/^\/([a-z0-9-]+)-([A-Za-z0-9_-]{12})(\/.*)?$/);
  const no = (s = 404, t = 'No encontrado') => { res.writeHead(s, { 'content-type': 'text/plain; charset=utf-8' }); res.end(t); };
  if (!mm) return no();
  const [, id, clave, resto] = mm;
  const p = ID_RE.test(id) ? q1('SELECT * FROM proyectos WHERE id = ? AND borrado = 0', id) : null;
  if (!p || p.ver_clave !== clave) return no();
  if (resto === undefined) { res.writeHead(301, { location: `/${id}-${clave}/` }); return res.end(); }
  const d = carpetaWeb(id, p.web);
  if (!d) return no(404, 'Este proyecto aún no tiene index.html');
  let r; try { r = decodeURIComponent(resto); } catch { return no(400, ''); }
  if (r.split('/').some((s) => s.startsWith('.'))) return no();
  let f = path.resolve(d, '.' + r);
  const dentro = (x) => x === d || x.startsWith(d + path.sep);
  if (!dentro(f)) return no();
  try {
    let real = await fsp.realpath(f).catch(() => null);
    if (real && (await fsp.stat(real)).isDirectory()) { f = path.join(f, 'index.html'); real = await fsp.realpath(f).catch(() => null); }
    if (!real && !path.extname(f)) { f = path.join(d, 'index.html'); real = await fsp.realpath(f).catch(() => null); }
    if (!real || !dentro(real)) return no();
    const st = await fsp.stat(real);
    if (!st.isFile()) return no();
    res.writeHead(200, { 'content-type': TIPOS[path.extname(real).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(real).pipe(res);
  } catch { no(500, ''); }
}

function leerCuerpo(req, max) {
  return new Promise((resolve, reject) => { const ch = []; let n = 0; req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('grande')); req.destroy(); } else ch.push(c); }); req.on('end', () => resolve(Buffer.concat(ch))); req.on('error', reject); });
}
// Gateways that call the MCP on behalf of their users (e.g. Monid) send X-Coop-Client-Key.
// COOP_CLIENT_KEYS="Name:key,Other:key2". No header = normal client; a wrong key = 401.
const CLAVES_CLIENTE = String(process.env.COOP_CLIENT_KEYS || '').split(',').map((x) => x.trim().split(':')).filter((x) => x.length === 2 && x[0] && x[1].length >= 16)
  .map(([nombre, clave]) => [nombre.slice(0, 30), crypto.createHash('sha256').update(clave).digest()]);
function clientePasarela(cab) {
  if (cab === undefined) return null;
  const h = crypto.createHash('sha256').update(String(cab)).digest();
  return CLAVES_CLIENTE.find(([, k]) => crypto.timingSafeEqual(k, h))?.[0] || false;
}
const rpcError = (res, s, code, message) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null })); };

// ---------- páginas: portada y guía pintadas en el servidor (SEO, 27 idiomas) + la app ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HREFLANG = (l) => ({ pt: 'pt-BR', zh: 'zh-CN' }[l] || l);
const NOMBRES = Object.fromEntries(CODIGOS.map((c) => [c, IDIOMAS[c][0]]));
const ARCHIVOS_JS = ['comun.js', 'app-1-nucleo.js', 'app-2-paginas.js', 'app-3-pestanas.js', 'app-4-codigo.js', 'app-5-archivos.js', 'app-6-oficina.js', 'oficina-datos.js', 'app-6c-sala.js', 'app-7-sala-voz.js', 'app-8-arranque.js'];
const leerWeb = (f) => fs.readFileSync(new URL('./web/' + f, import.meta.url), 'utf8');
const huella = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
let REC = null;
// Todo lo que se sirve se prepara una vez al arrancar (o en cada petición con COOP_DEV=1).
function recursos() {
  if (REC && !process.env.COOP_DEV) return REC;
  const js = ARCHIVOS_JS.map(leerWeb).join('\n;\n');
  const dics = {};
  for (const l of CODIGOS) { const d = 'window.COOP.dic=' + JSON.stringify(diccionario(l)) + ';'; dics[l] = { js: d, h: huella(d) }; }
  REC = { js, jsH: huella(js), css: leerWeb('app.css'), comun: leerWeb('comun.js'), plantilla: leerWeb('plantilla.html'), dics, ssr: new Map(), fecha: new Date().toISOString().slice(0, 10) };
  return REC;
}
function enviar(req, res, estado, tipo, cuerpo, extra = {}) {
  const b = Buffer.from(cuerpo);
  res.writeHead(estado, { 'content-type': tipo, 'content-length': b.length, 'x-content-type-options': 'nosniff', ...extra });
  res.end(req.method === 'HEAD' ? undefined : b);
}
function estatico(req, res, p) {
  const R = recursos();
  const largo = { 'cache-control': 'public, max-age=31536000, immutable' };
  if (p === `/static/app-${R.jsH}.js`) return enviar(req, res, 200, 'text/javascript; charset=utf-8', R.js, largo);
  const d = p.match(/^\/static\/i18n\/([a-z]{2})-([a-f0-9]{12})\.js$/);
  if (d && R.dics[d[1]] && R.dics[d[1]].h === d[2]) return enviar(req, res, 200, 'text/javascript; charset=utf-8', R.dics[d[1]].js, largo);
  const ofi = p.match(/^\/static\/oficina\/(objetos|sala)\.png$/);
  if (ofi) { const f = new URL(`./static/oficina/${ofi[1]}.png`, import.meta.url); res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800' }); return req.method === 'HEAD' ? res.end() : fs.createReadStream(f).pipe(res); }
  const img = p.match(/^\/static\/(og\/[a-z]{2}|icono-(?:32|180|192|512))\.png$/);
  if (img) {
    let f = new URL(`./static/${img[1]}.png`, import.meta.url);
    if (!fs.existsSync(f) && img[1].startsWith('og/')) f = new URL('./static/og/en.png', import.meta.url);
    if (fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' }); return req.method === 'HEAD' ? res.end() : fs.createReadStream(f).pipe(res); }
  }
  // IBM Plex Sans / Plex Mono por alfabetos (restyle 5-dic-2026)
  const fu = p.match(/^\/static\/fuentes\/(plex-(?:sans|mono)-[a-z-]+?(?:-[4-6]00)?)\.woff2$/);
  if (fu) { const f = new URL(`./static/fuentes/${fu[1]}.woff2`, import.meta.url); if (fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'font/woff2', ...largo, 'access-control-allow-origin': '*' }); return req.method === 'HEAD' ? res.end() : fs.createReadStream(f).pipe(res); } }
  return enviar(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
}
// Portada, cabecera y guía pintadas con el mismo código que el navegador (comun.js) dentro de un contexto aislado.
function pintadoServidor(l, base, sitio) {
  const R = recursos(), k = `${l}|${base}|${sitio}`;
  if (R.ssr.has(k)) return R.ssr.get(k);
  const ctx = vm.createContext({ COOP: { base, lang: l, locale: IDIOMAS[l][1], dic: diccionario(l), idiomas: NOMBRES, mcp: sitio + '/mcp', local: LOCAL, correo: CORREO } });
  vm.runInContext(R.comun + `\nvar ESTADO = ${JSON.stringify({ planes: PLANES, cuenta: null, miembro: null })};`, ctx, { filename: 'comun.js' });
  const r = vm.runInContext('({ portada: htmlPortada(), conectar: htmlConectar(COOP.mcp, true), cab: htmlCabeceraPub(), pie: htmlPiePub() })', ctx);
  R.ssr.set(k, r);
  return r;
}
// Página completa: plantilla + CSS en línea + configuración + diccionario y app como scripts cacheables.
function pagina(req, res, { l, base, sitio, tipo, estado = 200, post = null, equipo = null }) {
  const R = recursos();
  let head = `<title>Coop</title>\n<meta name="robots" content="noindex">`, cuerpo = `<p class="suave" style="padding:40px">${esc(traducir(l, 'cargando'))}</p>`, cab = '', body = '';
  if (tipo === 'portada' || tipo === 'conectar') {
    const s = pintadoServidor(l, base, sitio);
    cuerpo = tipo === 'portada' ? s.portada : s.conectar; cab = s.cab; body = ` class="publico" data-ssr="${tipo}"`;
  }
  head += `\n<link rel="apple-touch-icon" href="${base}/static/icono-180.png">`;
  const cfg = JSON.stringify({ base, lang: l, locale: IDIOMAS[l][1], idiomas: NOMBRES, mcp: sitio + '/mcp', local: LOCAL, correo: CORREO }).replace(/</g, '\\u003c');
  const val = { LANG: HREFLANG(l), DIR: RTL.has(l) ? 'rtl' : 'ltr', HEAD: head, BASE: base, CSS: R.css.replaceAll('/coop/static/', base + '/static/'), BODY: body, CABECERA: cab, CUERPO: cuerpo, CFG: cfg,
    DIC: `${base}/static/i18n/${l}-${R.dics[l].h}.js`, JS: `${base}/static/app-${R.jsH}.js` };
  const html = R.plantilla.replace(/@@([A-Z]+)@@/g, (m, k) => (k in val ? val[k] : m));
  enviar(req, res, estado, 'text/html; charset=utf-8', html, { 'cache-control': 'no-cache', 'content-language': HREFLANG(l), vary: 'Accept-Language, Cookie', ...(tipo === 'app' || estado !== 200 ? { 'x-robots-tag': 'noindex' } : {}) });
}
const robots = () => 'User-agent: *\nDisallow: /\n';
const RUTAS_APP = /^\/(entrar|panel|plan|resumenes|p\/[a-z0-9-]+)$/;

// Project previews and signed file links: their own port and origin (COOP_PREVIEW_URL).
http.createServer((req, res) => servirVista(req, res).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end(); } }))
  .listen(PREVIEW_PORT, HOST, () => console.log(`Coop previews on ${VISTAS} (port ${PREVIEW_PORT})`));

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const base = '', sitio = SITIO, p = u.pathname;
  // Idioma: el de la ruta (/de/…), el que manda la app en cada llamada, la cookie, la cuenta o el navegador.
  const lr = p.match(/^\/([a-z]{2})(?:\/|$)/)?.[1];
  const cab = String(req.headers['x-coop-lang'] || '');
  const l = CODIGOS.includes(lr) ? lr : CODIGOS.includes(cab) ? cab : elegirIdioma(req, /(?:^|;\s*)coop_lang=/.test(req.headers.cookie || '') ? null : idiomaGuardado(req));
  peticion.run({ base, sitio, idioma: l }, () => atender(req, res, u, p, { l, base, sitio }).catch((e) => { console.error('peticion', e); if (!res.headersSent) { res.writeHead(500); res.end(); } }));
}).listen(PORT, HOST, () => console.log(`Coop on ${SITIO} (port ${PORT}). MCP connector: ${SITIO}/mcp`));

async function atender(req, res, u, p, { l, base, sitio }) {
  if (p === '/mcp' || p === '/mcp/') {
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
    let body;
    try { const raw = await leerCuerpo(req, 30 * 1048576); body = raw.length ? JSON.parse(raw.toString('utf8')) : undefined; }
    catch { return rpcError(res, 400, -32700, 'Parse error'); }
    // 3-dic-2026: las herramientas pasaron a llamarse en inglés; los clientes que llaman con el nombre viejo siguen funcionando.
    try { if (body) body = llamadaVieja(body); } catch (e) { console.error('mcp alias', e.message); }
    try {
      const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const pasarela = clientePasarela(req.headers['x-coop-client-key']);
      if (pasarela === false) return rpcError(res, 401, -32001, 'Unknown X-Coop-Client-Key');
      const server = crearServidorMcp({ ua: pasarela ? pasarela + '/gateway' : String(req.headers['user-agent'] || ''), ip: xff || req.socket.remoteAddress });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => { transport.close(); server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) { console.error('mcp', e); if (!res.headersSent) rpcError(res, 500, -32603, 'Internal error'); }
    return;
  }
  // Enlace personal de un miembro: /coop/o/<código> → sesión de su plaza y a la oficina.
  const om = p.match(/^\/o\/(?:coop-)?([a-z0-9]{16,40})\/?$/);
  if (om && req.method === 'GET') {
    const pl = entrarMiembro(res, om[1]);
    if (pl) vincularPlaza(req, pl);
    if (!pl) { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' }); return res.end(`<!doctype html><html lang="${HREFLANG(l)}" dir="${RTL.has(l) ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coop</title><p style="font:16px/1.5 system-ui,sans-serif;margin:20vh auto;max-width:420px;padding:0 20px">${esc(traducir(l, 'srv.enlaceInvalido'))}</p><p style="font:15px system-ui,sans-serif;max-width:420px;margin:0 auto;padding:0 20px"><a href="${base}/${l}/">coop</a></p>`); }
    res.writeHead(302, { location: `${base}/p/${pl.proyecto}#oficina`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); return res.end();
  }
  // Eventos del plugin de Claude Code.
  if (p === '/plugin/evento' && req.method === 'POST') {
    let b = {}; try { b = JSON.parse((await leerCuerpo(req, 50000)).toString('utf8') || '{}'); } catch { res.writeHead(400); return res.end(); }
    const r = (() => { try { return eventoPlugin(b); } catch (e) { console.error('plugin', e); return { error: 'interno' }; } })();
    res.writeHead(r.error ? 400 : 200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(JSON.stringify(r));
  }
  // The Claude Code plugin lives on GitHub.
  if (p.startsWith('/plugin.git')) { res.writeHead(302, { location: 'https://github.com/coopwork-ai/coop-claude-code' }); return res.end(); }
  if (ESTATICOS[p]) {
    const [f, ct] = ESTATICOS[p];
    res.writeHead(200, { 'content-type': ct, 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' });
    return fs.createReadStream(new URL('./' + f, import.meta.url)).pipe(res);
  }
  if (p.startsWith('/static/')) return estatico(req, res, p);
  if (p === '/api/stripe/webhook' && req.method === 'POST') {
    try { return webhookStripe(req, res, await leerCuerpo(req, 1000000)); } catch { res.writeHead(400); return res.end(); }
  }
  if (p.startsWith('/api/')) {
    let cuerpo = {};
    if (req.method === 'POST') { try { const raw = await leerCuerpo(req, 100000); cuerpo = raw.length ? JSON.parse(raw.toString('utf8')) : {}; } catch { res.writeHead(400); return res.end(); } }
    return api(req, res, p.slice(5), cuerpo);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (p === '/robots.txt') return enviar(req, res, 200, 'text/plain; charset=utf-8', robots(), { 'cache-control': 'public, max-age=3600' });
  if (p === '/admin' || p === '/admin/') { if (!esAdmin(req)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); } return paginaAdmin(req, res); }
  if (p === '/favicon.ico') { req.url = '/static/icono-32.png'; return estatico(req, res, '/static/icono-32.png'); }
  const ir = (a, s = 302) => { res.writeHead(s, { location: base + a + u.search, vary: 'Accept-Language, Cookie', 'cache-control': s === 301 ? 'public, max-age=86400' : 'no-store' }); res.end(); };
  // Sin idioma en la ruta: inglés, salvo que el visitante haya elegido otro (cookie o cuenta).
  if (p === '/' || p === '') return ir('/panel');
  if (/^\/(connect|conectar)\/?$/.test(p)) return ir(`/${l}/connect`);
  const ga = p.match(/^\/galeria\/([a-z0-9-]{2,30})\/(.*)$/);
  if (ga) {
    const r = rutaGaleria(ga[1], ga[2]);
    if (!r || !fs.existsSync(r[0])) return enviar(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
    res.writeHead(200, { 'content-type': r[1], 'cache-control': 'public, max-age=86400', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(r[0]).pipe(res);
  }
  if (/^\/galeria\/[a-z0-9-]{2,30}$/.test(p)) return ir(p + '/');
  const pl = p.match(/^\/([a-z]{2})(\/connect)?(\/?)$/);
  if (pl && CODIGOS.includes(pl[1])) {
    if (!pl[2] && !pl[3]) return ir(`/${pl[1]}/`, 301);
    if (pl[2] && pl[3]) return ir(`/${pl[1]}/connect`, 301);
    if (!pl[2]) return ir('/panel');
    return pagina(req, res, { l, base, sitio, tipo: 'conectar' });
  }
  const limpio = p.replace(/\/+$/, '');
  if (RUTAS_APP.test(limpio)) return pagina(req, res, { l, base, sitio, tipo: 'app' });
  return pagina(req, res, { l, base, sitio, tipo: 'app', estado: 404 });
}
