// Coop — pestañas «Código» (repositorio git) y «Archivos» (carpeta compartida .archivos/).
// git y el procesado de ficheros subidos se ejecutan SIEMPRE dentro de la caja del proyecto:
// el repositorio lo controlan los usuarios (config, atributos…) y no debe ejecutar nada en el servidor.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { q1, qa, run, ahora, registrar, PLANES } from './db.mjs';
import { base, rel, q, rutaSegura, leerSeguro, enCaja, discoMB, olvidarDisco, PROY, Fallo } from './proyecto.mjs';

import { VISTAS, HERRAMIENTAS } from './rutas.mjs';
export const HOST_VER = new URL(VISTAS).host;
const DIR_ARCH = '.archivos';
const OCULTOS = new Set(['.git', '.home', DIR_ARCH]);
const MAX_SUBIDA = 100 * 1048576;

db_init();
function db_init() {
  run('CREATE TABLE IF NOT EXISTS subidas (proyecto TEXT NOT NULL, ruta TEXT NOT NULL, persona TEXT, t INTEGER NOT NULL, PRIMARY KEY (proyecto, ruta))');
}

// ---------- enlaces firmados (se sirven desde el dominio de vistas previas, never from Coop’s own origin) ----------
const FIRMA = () => process.env.COOP_FIRMA || '';
function firmar(id, ruta, exp) { return crypto.createHmac('sha256', FIRMA()).update(`${id}\n${ruta}\n${exp}`).digest('base64url').slice(0, 32); }
export function urlFirmada(id, ruta, tipo = 'a', extra = '') {
  const exp = Math.ceil(Date.now() / 3600000) * 3600000 + 3600000; // caduca en 1–2 h; estable dentro de la hora (caché)
  return `${VISTAS}/_${tipo}/${exp}.${firmar(id, ruta, exp)}/${id}/${ruta.split('/').map(encodeURIComponent).join('/')}${extra}`;
}
export function comprobarFirma(token, id, ruta) {
  const [exp, sig] = String(token).split('.');
  if (!/^\d{13}$/.test(exp) || Number(exp) < Date.now() || !sig) return false;
  const bien = firmar(id, ruta, exp);
  return sig.length === bien.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(bien));
}

const EXT = (n) => path.extname(n).slice(1).toLowerCase();
const IMG = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'svg', 'heic', 'tif', 'tiff']);
const RASTER = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'tif', 'tiff', 'heic']);
const VIDEO = new Set(['mp4', 'webm', 'mov', 'm4v']);
const AUDIO = new Set(['mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac']);
const TEXTO = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'log', 'xml', 'yml', 'yaml', 'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'sql', 'sh', 'ini', 'toml', 'env', 'swift', 'kt', 'java', 'c', 'h', 'cpp', 'go', 'rs', 'php', 'rb', 'vue', 'svelte', 'gitignore']);
export function tipoDe(nombre) {
  const e = EXT(nombre);
  if (IMG.has(e)) return 'imagen'; if (e === 'pdf') return 'pdf'; if (VIDEO.has(e)) return 'video'; if (AUDIO.has(e)) return 'audio';
  if (e === 'csv' || e === 'tsv') return 'tabla'; if (['xls', 'xlsx', 'ods', 'numbers'].includes(e)) return 'hoja';
  if (['doc', 'docx', 'odt', 'pages', 'rtf'].includes(e)) return 'documento'; if (['zip', 'rar', '7z', 'gz', 'tar'].includes(e)) return 'comprimido';
  if (TEXTO.has(e) || !e) return 'texto'; return 'otro';
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };

// Sirve un fichero del proyecto en el dominio de vistas previas (enlace firmado). Nada se ejecuta: CSP sandbox.
export async function servirFirmado(req, res, tipo, token, id, rutaEnc) {
  const no = (s = 404) => { res.writeHead(s, { 'content-type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); };
  let ruta; try { ruta = rutaEnc.split('/').map(decodeURIComponent).join('/'); } catch { return no(400); }
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id) || !comprobarFirma(token, id, ruta)) return no(403);
  if (!q1('SELECT 1 FROM proyectos WHERE id = ? AND borrado = 0', id)) return no();
  let abs; try { abs = await rutaSegura(id, ruta); } catch { return no(); }
  const st = await fsp.lstat(abs).catch(() => null);
  if (!st || !st.isFile()) return no();
  const cab = { 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'; img-src data: blob:; media-src 'self'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'cross-origin' };
  if (tipo === 'm') { // miniatura WebP, generada en la caja y guardada en caché
    const e = EXT(abs);
    if (!RASTER.has(e) || st.size > 60 * 1048576) return no();
    const lado = Math.min(Number(new URL(req.url, 'http://x').searchParams.get('l')) || 480, 1200);
    const clave = crypto.createHash('sha1').update(`${ruta}|${st.size}|${st.mtimeMs}|${lado}`).digest('hex');
    const dirCache = path.join(PROY, id, 'home', '.miniaturas'); const fCache = path.join(dirCache, clave + '.webp');
    let buf = await fsp.readFile(fCache).catch(() => null);
    if (!buf) {
      const r = await enCaja(id, `node ${q(HERRAMIENTAS + '/archivo.mjs')} miniatura ${q(ruta)} ${lado}`, 60, true).catch(() => null);
      const linea = r?.salida.split('\n').find((l) => l.startsWith('{"b64"'));
      if (!linea) return no(415);
      buf = Buffer.from(JSON.parse(linea).b64, 'base64');
      await fsp.mkdir(dirCache, { recursive: true }).catch(() => {}); await fsp.writeFile(fCache, buf).catch(() => {});
    }
    res.writeHead(200, { ...cab, 'content-type': 'image/webp', 'content-length': buf.length });
    return res.end(buf);
  }
  const e = EXT(abs);
  const descarga = new URL(req.url, 'http://x').searchParams.has('d');
  const ct = MIME[e] || (TEXTO.has(e) || tipoDe(abs) === 'tabla' ? 'text/plain; charset=utf-8' : 'application/octet-stream');
  const nombre = path.basename(abs);
  res.writeHead(200, { ...cab, 'content-type': ct, 'content-length': st.size, 'content-disposition': `${descarga || ct === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(nombre)}` });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs).pipe(res);
}

// ---------- utilidades ----------
class E extends Error { constructor(m, s = 400) { super(m); this.s = s; } }
const json = (res, s, o) => { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
async function segura(id, r) { try { return await rutaSegura(id, r); } catch (e) { throw new E(e.message); } }
function limpiarNombre(n) {
  const s = String(n || '').normalize('NFC').replace(/[\/\\\0<>:"|?*\x00-\x1f]/g, '-').replace(/^\.+/, '').trim().slice(0, 150);
  if (!s || s === '.' || s === '..') throw new E('Nombre de archivo no válido.');
  return s;
}
async function libre(dir, nombre) {
  let n = nombre, i = 2; const ext = path.extname(nombre), raiz = nombre.slice(0, nombre.length - ext.length);
  while (await fsp.lstat(path.join(dir, n)).then(() => true, () => false)) n = `${raiz} (${i++})${ext}`;
  return n;
}
async function asegurarGitignore(id) {
  const f = path.join(base(id), '.gitignore');
  const txt = (await leerSeguro(f).catch(() => Buffer.from(''))).toString('utf8');
  if (!txt.split('\n').some((l) => l.trim() === `${DIR_ARCH}/` || l.trim() === DIR_ARCH)) {
    const fh = await fsp.open(f, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW, 0o664);
    try { await fh.writeFile((txt && !txt.endsWith('\n') ? '\n' : '') + `${DIR_ARCH}/\n`); } finally { await fh.close(); }
  }
}

// ---------- Código ----------
async function arbol(p, r) {
  const d = await segura(p.id, r || '.');
  const st = await fsp.lstat(d).catch(() => null);
  if (!st?.isDirectory()) throw new E('No es una carpeta.');
  const ents = await fsp.readdir(d, { withFileTypes: true });
  const out = [];
  for (const e of ents) {
    if (d === base(p.id) && OCULTOS.has(e.name)) continue;
    if (e.name === '.git') continue;
    const full = path.join(d, e.name);
    const s = await fsp.lstat(full).catch(() => null); if (!s) continue;
    out.push({ nombre: e.name, ruta: rel(p.id, full), dir: s.isDirectory(), enlace: s.isSymbolicLink(), tam: s.isFile() ? s.size : null, mtime: s.mtimeMs, pesado: e.name === 'node_modules' });
  }
  out.sort((a, b) => (b.dir - a.dir) || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  return { ruta: rel(p.id, d), entradas: out.slice(0, 2000), cortado: out.length > 2000 };
}
async function fichero(p, r) {
  const abs = await segura(p.id, r);
  const st = await fsp.lstat(abs).catch(() => null);
  if (!st?.isFile()) throw new E('No existe ese fichero.');
  const ruta = rel(p.id, abs), tipo = tipoDe(abs);
  const info = { ruta, tam: st.size, mtime: st.mtimeMs, tipo, url: urlFirmada(p.id, ruta), descarga: urlFirmada(p.id, ruta, 'a', '?d=1') };
  if (tipo === 'imagen' || tipo === 'pdf' || tipo === 'video' || tipo === 'audio') return info;
  if (st.size > 2 * 1048576) return { ...info, grande: true };
  const buf = await leerSeguro(abs);
  if (buf.subarray(0, 8000).includes(0)) return { ...info, binario: true };
  return { ...info, texto: buf.toString('utf8') };
}
const SEP = '\x1f', REG = '\x1e';
async function versiones(p, desde) {
  const r = await enCaja(p.id, `git -c core.quotepath=off --no-pager log --format='${REG}%H${SEP}%h${SEP}%an${SEP}%at${SEP}%s' --shortstat -n 40 --skip=${Number(desde) || 0} 2>/dev/null; printf '${REG}TOTAL'; git rev-list --count HEAD 2>/dev/null; printf '${REG}RAMA'; git branch --show-current 2>/dev/null`, 30, true);
  const partes = r.salida.split(REG).filter(Boolean);
  const lista = []; let total = 0, rama = 'main';
  for (const x of partes) {
    if (x.startsWith('TOTAL')) { total = Number(x.slice(5).trim()) || 0; continue; }
    if (x.startsWith('RAMA')) { rama = x.slice(4).trim() || 'main'; continue; }
    const [cabecera, ...resto] = x.split('\n');
    const [sha, corto, autor, t, ...msg] = cabecera.split(SEP);
    const est = resto.join(' ');
    lista.push({ sha, corto, autor, t: Number(t) * 1000, mensaje: msg.join(SEP), ficheros: Number(est.match(/(\d+) files? changed/)?.[1] || 0), mas: Number(est.match(/(\d+) insertions?/)?.[1] || 0), menos: Number(est.match(/(\d+) deletions?/)?.[1] || 0) });
  }
  return { lista, total, rama };
}
async function version(p, sha) {
  if (!/^[0-9a-f]{4,40}$/.test(String(sha))) throw new E('Versión no válida.');
  const r = await enCaja(p.id, `git -c core.quotepath=off --no-pager show --no-ext-diff --no-textconv --no-color -M --format='%H${SEP}%h${SEP}%an${SEP}%at${SEP}%P${SEP}%B${REG}' --patch ${sha} 2>&1 | head -c 800000`, 30, true);
  const i = r.salida.indexOf(REG);
  if (i < 0) throw new E('No encuentro esa versión.', 404);
  const [lsha, corto, autor, t, padres, ...msg] = r.salida.slice(0, i).split(SEP);
  return { sha: lsha, corto, autor, t: Number(t) * 1000, padres: padres.split(' ').filter(Boolean), mensaje: msg.join(SEP).trim(), diff: r.salida.slice(i + 1), cortado: r.salida.length >= 799000 };
}
async function cambios(p) {
  const r = await enCaja(p.id, `git -c core.quotepath=off status --porcelain=v1 -uall 2>/dev/null | head -500; printf '${REG}'; git -c core.quotepath=off --no-pager diff --no-ext-diff --no-textconv --no-color HEAD 2>/dev/null | head -c 600000`, 30, true);
  const [st, diff = ''] = r.salida.split(REG);
  const ficheros = st.split('\n').filter(Boolean).map((l) => ({ estado: l.slice(0, 2).trim() || '?', ruta: l.slice(3) }));
  return { ficheros, diff };
}

// ---------- Archivos ----------
async function listaArchivos(p, carpeta) {
  const raiz = path.join(base(p.id), DIR_ARCH);
  await fsp.mkdir(raiz, { recursive: true }).catch(() => {});
  const d = await segura(p.id, path.join(DIR_ARCH, String(carpeta || '').replace(/^\/+/, '')));
  if (d !== raiz && !d.startsWith(raiz + path.sep)) throw new E('Carpeta no válida.');
  const st = await fsp.lstat(d).catch(() => null); if (!st?.isDirectory()) throw new E('Esa carpeta no existe.', 404);
  const meta = new Map(qa('SELECT ruta, persona, t FROM subidas WHERE proyecto = ?', p.id).map((x) => [x.ruta, x]));
  const ents = await fsp.readdir(d, { withFileTypes: true }); const out = [];
  for (const e of ents) {
    if (e.name.startsWith('.subiendo-')) continue;
    const full = path.join(d, e.name); const s = await fsp.lstat(full).catch(() => null); if (!s || s.isSymbolicLink()) continue;
    const ruta = rel(p.id, full); const m = meta.get(ruta);
    const x = { nombre: e.name, ruta, enArchivos: path.relative(raiz, full), dir: s.isDirectory(), tam: s.isFile() ? s.size : null, mtime: s.mtimeMs, persona: m?.persona || null };
    if (s.isDirectory()) { try { x.elementos = (await fsp.readdir(full)).filter((n) => !n.startsWith('.subiendo-')).length; } catch { x.elementos = 0; } }
    else {
      x.tipo = tipoDe(e.name); x.url = urlFirmada(p.id, ruta); x.descarga = urlFirmada(p.id, ruta, 'a', '?d=1');
      if (RASTER.has(EXT(e.name))) x.mini = urlFirmada(p.id, ruta, 'm', '?l=480');
      else if (EXT(e.name) === 'svg') x.mini = x.url;
    }
    out.push(x);
  }
  out.sort((a, b) => (b.dir - a.dir) || (b.mtime - a.mtime));
  const plan = PLANES[q1('SELECT c.plan FROM proyectos pr JOIN cuentas c ON c.id = pr.cuenta WHERE pr.id = ?', p.id)?.plan] || PLANES.gratis;
  return { carpeta: path.relative(raiz, d), entradas: out, discoMB: await discoMB(p.id), limiteMB: plan.discoMB };
}
async function subir(p, persona, req, carpeta, nombre) {
  const tam = Number(req.headers['content-length'] || 0);
  if (!tam) throw new E('Archivo vacío.');
  if (tam > MAX_SUBIDA) throw new E('El archivo pasa de 100 MB.', 413);
  const plan = PLANES[q1('SELECT c.plan FROM proyectos pr JOIN cuentas c ON c.id = pr.cuenta WHERE pr.id = ?', p.id)?.plan] || PLANES.gratis;
  if ((await discoMB(p.id)) + tam / 1048576 > plan.discoMB) throw new E(`No cabe: el proyecto llegaría al límite de ${plan.discoMB} MB del plan ${plan.nombre}.`, 413);
  const raiz = path.join(base(p.id), DIR_ARCH);
  await fsp.mkdir(raiz, { recursive: true });
  const d = await segura(p.id, path.join(DIR_ARCH, String(carpeta || '').replace(/^\/+/, '')));
  if (d !== raiz && !d.startsWith(raiz + path.sep)) throw new E('Carpeta no válida.');
  await fsp.mkdir(d, { recursive: true });
  const limpio = limpiarNombre(nombre);
  const tmp = path.join(d, `.subiendo-${crypto.randomBytes(6).toString('hex')}`);
  let escritos = 0;
  const fh = await fsp.open(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o664);
  try {
    const ws = fh.createWriteStream();
    req.on('data', (c) => { escritos += c.length; if (escritos > MAX_SUBIDA) req.destroy(new Error('grande')); });
    await pipeline(req, ws);
  } catch (e) { await fsp.rm(tmp, { force: true }); throw new E('La subida se cortó. Vuelve a intentarlo.'); }
  const final = await libre(d, limpio);
  await fsp.rename(tmp, path.join(d, final));
  olvidarDisco(p.id);
  await asegurarGitignore(p.id).catch(() => {});
  const ruta = rel(p.id, path.join(d, final));
  run('INSERT INTO subidas (proyecto, ruta, persona, t) VALUES (?,?,?,?) ON CONFLICT(proyecto, ruta) DO UPDATE SET persona = excluded.persona, t = excluded.t', p.id, ruta, persona, ahora());
  registrar(p.id, null, 'subir', ruta.slice(DIR_ARCH.length + 1));
  return { ok: true, ruta, nombre: final };
}

// ---------- rutas: /api/proyectos/:id/(codigo|archivos)/:accion ----------
export async function apiProyecto(req, res, p, cuenta, seccion, accion, cuerpo) {
  try {
    const u = new URL(req.url, 'http://x'); const qs = (k) => u.searchParams.get(k) || '';
    if (seccion === 'codigo' && req.method === 'GET') {
      if (accion === 'arbol') return json(res, 200, await arbol(p, qs('ruta')));
      if (accion === 'fichero') return json(res, 200, await fichero(p, qs('ruta')));
      if (accion === 'versiones') return json(res, 200, await versiones(p, qs('desde')));
      if (accion === 'version') return json(res, 200, await version(p, qs('sha')));
      if (accion === 'cambios') return json(res, 200, await cambios(p));
      if (accion === 'zip') {
        const r = await enCaja(p.id, `git archive --format=zip --prefix=${q(p.id + '/')} HEAD | base64 -w0`, 120, true);
        if (r.codigo !== 0 || !r.salida) throw new E('Aún no hay ninguna versión guardada que descargar.');
        const buf = Buffer.from(r.salida.trim(), 'base64');
        res.writeHead(200, { 'content-type': 'application/zip', 'content-length': buf.length, 'content-disposition': `attachment; filename="${p.id}.zip"`, 'cache-control': 'no-store' });
        return res.end(buf);
      }
    }
    if (seccion === 'archivos') {
      const persona = cuenta.nombre || cuenta.email.split('@')[0];
      if (accion === 'lista' && req.method === 'GET') return json(res, 200, await listaArchivos(p, qs('carpeta')));
      if (accion === 'subir' && req.method === 'PUT') return json(res, 200, await subir(p, persona, req, qs('carpeta'), qs('nombre')));
      if (accion === 'tabla' && req.method === 'GET') {
        const abs = await segura(p.id, qs('ruta')); const buf = await leerSeguro(abs).catch(() => null);
        if (!buf) throw new E('No existe.', 404);
        return json(res, 200, { filas: parseCSV(buf.subarray(0, 2 * 1048576).toString('utf8'), EXT(abs) === 'tsv' ? '\t' : null).slice(0, 301) });
      }
      if (accion === 'carpeta' && req.method === 'POST') {
        const raiz = path.join(base(p.id), DIR_ARCH); await fsp.mkdir(raiz, { recursive: true });
        const d = await segura(p.id, path.join(DIR_ARCH, String(cuerpo.carpeta || '')));
        if (d !== raiz && !d.startsWith(raiz + path.sep)) throw new E('Carpeta no válida.');
        const n = limpiarNombre(cuerpo.nombre);
        await fsp.mkdir(path.join(d, n)).catch(() => { throw new E('Ya existe una carpeta o archivo con ese nombre.'); });
        await asegurarGitignore(p.id).catch(() => {});
        registrar(p.id, null, 'carpeta', path.relative(raiz, path.join(d, n)));
        return json(res, 200, { ok: true });
      }
      if ((accion === 'borrar' || accion === 'renombrar') && req.method === 'POST') {
        const raiz = path.join(base(p.id), DIR_ARCH);
        const abs = await segura(p.id, String(cuerpo.ruta || ''));
        if (!abs.startsWith(raiz + path.sep)) throw new E('Solo se puede tocar lo que hay en Archivos.');
        const st = await fsp.lstat(abs).catch(() => null); if (!st) throw new E('No existe.', 404);
        const corto = path.relative(raiz, abs);
        if (accion === 'borrar') { await fsp.rm(abs, { recursive: true, force: true }); run('DELETE FROM subidas WHERE proyecto = ? AND (ruta = ? OR ruta LIKE ?)', p.id, rel(p.id, abs), rel(p.id, abs) + '/%'); registrar(p.id, null, 'borrar_archivo', corto); }
        else {
          const n = limpiarNombre(cuerpo.nombre); const dest = path.join(path.dirname(abs), n);
          if (await fsp.lstat(dest).then(() => true, () => false)) throw new E('Ya hay algo con ese nombre.');
          await fsp.rename(abs, dest); run('UPDATE subidas SET ruta = ? WHERE proyecto = ? AND ruta = ?', rel(p.id, dest), p.id, rel(p.id, abs));
          registrar(p.id, null, 'renombrar', `${corto} → ${n}`);
        }
        olvidarDisco(p.id);
        return json(res, 200, { ok: true });
      }
    }
    throw new E('No encontrado.', 404);
  } catch (e) {
    if (e instanceof E) return json(res, e.s, { error: e.message });
    if (e instanceof Fallo) return json(res, 400, { error: e.message });
    console.error('codigo', seccion, accion, e); return json(res, 500, { error: 'Error interno.' });
  }
}

export function parseCSV(txt, sep) {
  if (!sep) { const l = txt.split('\n', 1)[0]; sep = [',', ';', '\t', '|'].map((s) => [s, l.split(s).length]).sort((a, b) => b[1] - a[1])[0][0]; }
  const filas = []; let fila = [], campo = '', comillas = false;
  for (let i = 0; i < txt.length && filas.length <= 300; i++) {
    const ch = txt[i];
    if (comillas) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else comillas = false; } else campo += ch; }
    else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n') { fila.push(campo.replace(/\r$/, '')); filas.push(fila.slice(0, 60)); fila = []; campo = ''; }
    else campo += ch;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila.slice(0, 60)); }
  return filas;
}
