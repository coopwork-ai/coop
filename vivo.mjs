// Coop — la oficina en directo: conexiones (SSE), presencia, canal, sesiones de IA, avisos de choque,
// estadísticas del día, señalización de la sala de voz y eventos del plugin de Claude Code.
import crypto from 'node:crypto';
import { q1, qa, run, ahora, hoy, oyentes, plazaPorCodigo, registrar, db } from './db.mjs';

// Decoración del espacio de cada persona en la oficina dibujada: suelo, mesa, silla y objetos colocados.
db.exec('CREATE TABLE IF NOT EXISTS decor (plaza INTEGER PRIMARY KEY, datos TEXT NOT NULL, t INTEGER NOT NULL)');
import { traducir } from './ctx.mjs';
const clave = (k, v) => `@${k} ${JSON.stringify(v)}`;
// Texto legible de un mensaje del canal (para las IAs: en español).
export function textoCanalSrv(t, l = 'es') { const m = /^@([\w.]+)\s+(\{.*\})$/s.exec(t || ''); if (!m) return t; try { return traducir(l, m[1], JSON.parse(m[2])); } catch { return t; } }

const conexiones = new Map(); // proyecto -> Map(idConexion -> { res, plaza, desde })
const voz = new Map();        // proyecto -> Map(plaza -> { silenciado, pantalla, desde })
const ACTIVA_MS = 5 * 60000, TRABAJANDO_MS = 2 * 60000, VENTANA_CHOQUE = 30 * 60000;

// ---------- emisión ----------
const espera = new Map();
function avisarCambio(proyecto, que = 'todo') {
  // se agrupan los cambios seguidos (una IA puede hacer 10 acciones en un segundo)
  if (espera.has(proyecto)) { espera.get(proyecto).add(que); return; }
  espera.set(proyecto, new Set([que]));
  setTimeout(() => { const s = espera.get(proyecto); espera.delete(proyecto); enviar(proyecto, { tipo: 'cambio', que: [...s] }); }, 350);
}
function enviar(proyecto, obj, soloPlaza = null) {
  const cs = conexiones.get(proyecto); if (!cs) return;
  const linea = `data: ${JSON.stringify(obj)}\n\n`;
  for (const c of cs.values()) if (soloPlaza == null || c.plaza === soloPlaza) { try { c.res.write(linea); } catch {} }
}
oyentes.registrar = (proyecto) => avisarCambio(proyecto, 'actividad');

export function abrirVivo(req, res, proyecto, plaza) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write(`retry: 3000\ndata: ${JSON.stringify({ tipo: 'hola' })}\n\n`);
  if (!conexiones.has(proyecto)) conexiones.set(proyecto, new Map());
  const id = crypto.randomBytes(6).toString('hex');
  const estaba = enLinea(proyecto).has(plaza);
  conexiones.get(proyecto).set(id, { res, plaza, desde: ahora() });
  if (!estaba) { avisarCambio(proyecto, 'personas'); }
  const latido = setInterval(() => { try { res.write(': ·\n\n'); } catch {} }, 25000);
  req.on('close', () => {
    clearInterval(latido);
    conexiones.get(proyecto)?.delete(id);
    if (!enLinea(proyecto).has(plaza)) { salirVoz(proyecto, plaza); avisarCambio(proyecto, 'personas'); }
  });
}
export function enLinea(proyecto) { return new Set([...(conexiones.get(proyecto)?.values() || [])].map((c) => c.plaza)); }

// Cada minuto: tiempo en la oficina de cada persona conectada y «tiempo juntos».
setInterval(() => {
  const d = hoy();
  for (const [proyecto, cs] of conexiones) {
    const dentro = [...new Set([...cs.values()].map((c) => c.plaza))].filter((pl) => q1('SELECT estado FROM estados WHERE plaza = ?', pl)?.estado !== 'fuera');
    for (const pl of dentro) run('INSERT INTO tiempo (plaza, dia, seg) VALUES (?,?,60) ON CONFLICT(plaza, dia) DO UPDATE SET seg = seg + 60', pl, d);
    if (dentro.length >= 2) run('INSERT INTO dias (proyecto, dia, juntos) VALUES (?,?,60) ON CONFLICT(proyecto, dia) DO UPDATE SET juntos = juntos + 60', proyecto, d);
    if (cs.size) avisarCambio(proyecto, 'personas');
  }
}, 60000).unref();

// ---------- canal ----------
export function publicar(proyecto, plaza, tipo, texto, via = null) {
  const r = run('INSERT INTO canal (proyecto, plaza, tipo, texto, via, t) VALUES (?,?,?,?,?,?)', proyecto, plaza ?? null, tipo, String(texto).slice(0, 4000), via, ahora());
  avisarCambio(proyecto, 'canal');
  return Number(r.lastInsertRowid);
}
export function canalTexto(proyecto, n = 30, l = 'es') {
  const ms = qa('SELECT c.*, p.persona FROM canal c LEFT JOIN plazas p ON p.id = c.plaza WHERE c.proyecto = ? ORDER BY c.id DESC LIMIT ?', proyecto, n).reverse();
  const en = l === 'en';
  if (!ms.length) return en ? 'The channel is empty.' : 'El canal está vacío.';
  return ms.map((m) => `[${new Date(m.t).toLocaleTimeString(en ? 'en-GB' : 'es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}] ${m.tipo === 'aviso' ? '⚠ ' : ''}${m.persona || 'Coop'}${m.via ? ` (${en ? 'via' : 'vía'} ${m.via})` : ''}: ${textoCanalSrv(m.texto, l)}`).join('\n');
}

const CANAL_EN = { persona: 'person', ia: 'ai', aviso: 'notice' };
// The same messages as structured data (MCP structuredContent): ISO time, kind person/ai/notice, notices in English.
export function canalDatos(proyecto, n = 30) {
  return qa('SELECT c.*, p.persona FROM canal c LEFT JOIN plazas p ON p.id = c.plaza WHERE c.proyecto = ? ORDER BY c.id DESC LIMIT ?', proyecto, n).reverse()
    .map((m) => ({ id: m.id, at: new Date(m.t).toISOString(), author: m.persona || 'Coop', kind: CANAL_EN[m.tipo] || m.tipo, via: m.via || null, text: textoCanalSrv(m.texto, 'en') }));
}

// ---------- sesiones de IA (un chat = una sesión) ----------
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
export function tocarSesion({ id, proyecto, plaza, origen, cliente, repo, rama }) {
  const t = ahora();
  const s = q1('SELECT id, cerrada FROM sesiones_ia WHERE id = ?', id);
  if (!s) run('INSERT INTO sesiones_ia (id, proyecto, plaza, origen, cliente, repo, rama, inicio, ultima) VALUES (?,?,?,?,?,?,?,?,?)', id, proyecto, plaza, origen, cliente || null, repo || null, rama || null, t, t);
  else run('UPDATE sesiones_ia SET ultima = ?, cerrada = 0, cliente = COALESCE(?, cliente), repo = COALESCE(?, repo), rama = COALESCE(?, rama) WHERE id = ?', t, cliente || null, repo || null, rama || null, id);
  avisarCambio(proyecto, 'sesiones');
  return !s;
}
export function sesionEmpieza(id, tarea) {
  const s = q1('SELECT tarea, antes FROM sesiones_ia WHERE id = ?', id); if (!s) return;
  const antes = parse(s.antes, []); if (s.tarea && s.tarea !== tarea) antes.unshift(s.tarea);
  run('UPDATE sesiones_ia SET tarea = ?, antes = ?, trabajando = 1, mensajes = mensajes + 1, ultima = ? WHERE id = ?', String(tarea).slice(0, 160), JSON.stringify(antes.slice(0, 5)), ahora(), id);
}
export function sesionPara(id) { run('UPDATE sesiones_ia SET trabajando = 0, ultima = ? WHERE id = ?', ahora(), id); const s = q1('SELECT proyecto FROM sesiones_ia WHERE id = ?', id); if (s) avisarCambio(s.proyecto, 'sesiones'); }
export function sesionCierra(id) { run('UPDATE sesiones_ia SET trabajando = 0, cerrada = 1 WHERE id = ?', id); const s = q1('SELECT proyecto FROM sesiones_ia WHERE id = ?', id); if (s) avisarCambio(s.proyecto, 'sesiones'); }
export function sesionSuma(id, campo, n = 1) { if (['ediciones', 'pushes', 'mensajes'].includes(campo)) run(`UPDATE sesiones_ia SET ${campo} = ${campo} + ? WHERE id = ?`, n, id); }

// Registra que esta sesión ha tocado un fichero y avisa si otra persona lo está tocando también.
export function tocarFichero(sesionId, ruta) {
  const s = q1('SELECT s.*, p.persona FROM sesiones_ia s JOIN plazas p ON p.id = s.plaza WHERE s.id = ?', sesionId); if (!s) return null;
  const fs = parse(s.ficheros, []).filter((f) => f.r !== ruta); fs.unshift({ r: ruta, t: ahora() });
  run('UPDATE sesiones_ia SET ficheros = ?, ediciones = ediciones + 1, ultima = ? WHERE id = ?', JSON.stringify(fs.slice(0, 40)), ahora(), sesionId);
  const otras = qa(`SELECT s.*, p.persona FROM sesiones_ia s JOIN plazas p ON p.id = s.plaza WHERE s.proyecto = ? AND s.plaza != ? AND s.cerrada = 0 AND s.ultima > ?
    AND (s.repo IS ? OR s.repo = ? OR ? IS NULL OR s.repo IS NULL)`, s.proyecto, s.plaza, ahora() - VENTANA_CHOQUE, s.repo, s.repo, s.repo);
  for (const o of otras) {
    const f = parse(o.ficheros, []).find((x) => x.r === ruta && x.t > ahora() - VENTANA_CHOQUE);
    if (!f) continue;
    const ck = `f|${s.proyecto}|${[s.plaza, o.plaza].sort().join('-')}|${ruta}`;
    if (q1('SELECT 1 FROM choques WHERE clave = ? AND t > ?', ck, ahora() - 15 * 60000)) return null;
    run('INSERT INTO choques (clave, t) VALUES (?,?) ON CONFLICT(clave) DO UPDATE SET t = excluded.t', ck, ahora());
    run('INSERT INTO dias (proyecto, dia, pisadas) VALUES (?,?,1) ON CONFLICT(proyecto, dia) DO UPDATE SET pisadas = pisadas + 1', s.proyecto, hoy());
    const min = Math.max(1, Math.round((ahora() - f.t) / 60000));
    run('INSERT INTO pendientes (sesion, texto, t) VALUES (?,?,?)', o.id, `⚠ Aviso de Coop: ${s.persona} (con ${s.cliente || 'su IA'}) acaba de cambiar ${ruta}, que tú también has tocado. Vuelve a leerlo antes de editarlo y, si vais a seguir los dos ahí, coordinaos por el canal (herramienta send_message).`, ahora());
    publicar(s.proyecto, null, 'aviso', clave('cv.choqueFichero', { a: s.persona, b: o.persona, ruta }));
    return `⚠ Aviso de Coop: ${o.persona} (con ${o.cliente || 'su IA'}) también ha tocado ${ruta} hace ${min} min${o.tarea ? ` («${o.tarea}»)` : ''}. Antes de seguir, vuelve a leer el fichero y coordinaos por el canal (herramienta send_message) para no pisaros.`;
  }
  return null;
}
// Otra persona trabajando en el mismo repositorio ahora mismo (para el plugin de Claude Code).
export function mismoRepo(sesionId) {
  const s = q1('SELECT s.*, p.persona FROM sesiones_ia s JOIN plazas p ON p.id = s.plaza WHERE s.id = ?', sesionId); if (!s?.repo) return null;
  const o = q1('SELECT s.*, p.persona FROM sesiones_ia s JOIN plazas p ON p.id = s.plaza WHERE s.proyecto = ? AND s.plaza != ? AND s.repo = ? AND s.cerrada = 0 AND s.ultima > ? ORDER BY s.ultima DESC LIMIT 1', s.proyecto, s.plaza, s.repo, ahora() - 10 * 60000);
  if (!o) return null;
  const ck = `r|${s.proyecto}|${[s.plaza, o.plaza].sort().join('-')}|${s.repo}`;
  const nuevo = !q1('SELECT 1 FROM choques WHERE clave = ? AND t > ?', ck, ahora() - 60 * 60000);
  if (nuevo) {
    run('INSERT INTO choques (clave, t) VALUES (?,?) ON CONFLICT(clave) DO UPDATE SET t = excluded.t', ck, ahora());
    run('INSERT INTO dias (proyecto, dia, pisadas) VALUES (?,?,1) ON CONFLICT(proyecto, dia) DO UPDATE SET pisadas = pisadas + 1', s.proyecto, hoy());
    publicar(s.proyecto, null, 'aviso', o.rama ? clave('cv.mismoRepoRama', { a: s.persona, b: o.persona, repo: s.repo, rama: o.rama }) : clave('cv.mismoRepo', { a: s.persona, b: o.persona, repo: s.repo }));
    run('INSERT INTO pendientes (sesion, texto, t) VALUES (?,?,?)', o.id, `⚠ Aviso de Coop: ${s.persona} acaba de abrir un Claude en ${s.repo}${s.rama ? ` (rama ${s.rama})` : ''}. Cuidado con tocar los mismos ficheros o hacer push a la vez.`, ahora());
  }
  const min = Math.max(1, Math.round((ahora() - o.ultima) / 60000));
  return nuevo ? `⚠ Aviso de Coop: ${o.persona} tiene un Claude abierto en ${s.repo}${o.rama ? ` (rama ${o.rama})` : ''}${o.tarea ? ` con «${o.tarea}»` : ''}, activo hace ${min} min. Cuidado con tocar los mismos ficheros o hacer push a la vez.` : null;
}
// Avisos pendientes y mensajes nuevos del canal para esta sesión (se entregan una vez).
export function entregar(sesionId) {
  const s = q1('SELECT * FROM sesiones_ia WHERE id = ?', sesionId); if (!s) return '';
  const ps = qa('SELECT * FROM pendientes WHERE entregado = 0 AND (sesion = ? OR (sesion IS NULL AND plaza = ?)) ORDER BY id', sesionId, s.plaza);
  for (const p of ps) run('UPDATE pendientes SET entregado = 1 WHERE id = ?', p.id);
  const ms = qa("SELECT c.*, p.persona FROM canal c LEFT JOIN plazas p ON p.id = c.plaza WHERE c.proyecto = ? AND c.id > ? AND c.tipo IN ('persona', 'ia') AND (c.plaza IS NULL OR c.plaza != ?) ORDER BY c.id DESC LIMIT 5", s.proyecto, s.canal_visto, s.plaza).reverse();
  const max = q1('SELECT MAX(id) m FROM canal WHERE proyecto = ?', s.proyecto)?.m || 0;
  if (max > s.canal_visto) run('UPDATE sesiones_ia SET canal_visto = ? WHERE id = ?', max, sesionId);
  const lineas = [...ps.map((p) => p.texto), ...(s.canal_visto ? ms.map((m) => `💬 ${m.persona || 'Someone'} wrote in the team channel: "${m.texto}"`) : [])];
  return lineas.length ? '\n\n' + lineas.join('\n') : '';
}

// ---------- TURN: credenciales temporales (6 h) firmadas con el secreto compartido con coturn ----------
export function iceServers(plaza) {
  const lista = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const secreto = process.env.TURN_SECRETO, host = process.env.TURN_HOST;
  if (secreto && host) {
    const username = `${Math.floor(Date.now() / 1000) + 6 * 3600}:p${plaza}`;
    const credential = crypto.createHmac('sha1', secreto).update(username).digest('base64');
    lista.push({ urls: [`turns:${host}:8443?transport=tcp`, `turn:${host}:8447?transport=tcp`], username, credential });
  }
  return { iceServers: lista };
}

// ---------- estados y voz ----------
export function guardarDecor(proyecto, plaza, d) {
  // Un valor por hueco: suelo, mesa, silla y mueble por número; el resto, una pieza del pack (96-339) o 0 si está vacío.
  const ent = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const pieza = (v) => v === 0 || ent(v, 96, 339);
  if (!d || typeof d !== 'object' || !ent(d.s, 0, 8) || !ent(d.m, 0, 6) || !ent(d.c, 0, 3) || !ent(d.mu, 0, 16) || !ent(d.te, 96, 339)) return false;
  for (const k of ['pa', 'pb', 'en', 'di', 'fl', 'fr']) if (!pieza(d[k])) return false;
  const limpio = { v: 2, s: d.s, pa: d.pa, pb: d.pb, mu: d.mu, en: d.mu >= 1 && d.mu <= 7 ? d.en : 0, m: d.m, te: d.te, di: d.di, c: d.c, fl: d.fl, fr: d.fr };
  run('INSERT INTO decor (plaza, datos, t) VALUES (?,?,?) ON CONFLICT(plaza) DO UPDATE SET datos = excluded.datos, t = excluded.t', plaza, JSON.stringify(limpio), ahora());
  avisarCambio(proyecto, 'personas');
  return true;
}
export function ponerEstado(proyecto, plaza, estado, texto) {
  run('INSERT INTO estados (plaza, estado, texto, t) VALUES (?,?,?,?) ON CONFLICT(plaza) DO UPDATE SET estado = excluded.estado, texto = excluded.texto, t = excluded.t', plaza, estado, texto || null, ahora());
  avisarCambio(proyecto, 'personas');
}
export function vozAccion(proyecto, plaza, accion, datos = {}) {
  if (!voz.has(proyecto)) voz.set(proyecto, new Map());
  const v = voz.get(proyecto);
  if (accion === 'entrar') v.set(plaza, { silenciado: !!datos.silenciado, pantalla: false, desde: ahora() });
  else if (accion === 'salir') v.delete(plaza);
  else if (v.has(plaza)) Object.assign(v.get(plaza), { silenciado: datos.silenciado ?? v.get(plaza).silenciado, pantalla: datos.pantalla ?? v.get(plaza).pantalla });
  avisarCambio(proyecto, 'voz');
  return [...v.keys()];
}
function salirVoz(proyecto, plaza) { if (voz.get(proyecto)?.delete(plaza)) avisarCambio(proyecto, 'voz'); }
export function senal(proyecto, de, para, datos) { enviar(proyecto, { tipo: 'senal', de, datos }, Number(para)); }

// ---------- foto de la oficina para el panel ----------
function inicioDiaMadrid() {
  const ahoraD = new Date(), txt = ahoraD.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' });
  const desfase = new Date(txt.replace(' ', 'T') + 'Z').getTime() - ahoraD.getTime();
  return new Date(txt.slice(0, 10) + 'T00:00:00Z').getTime() - desfase;
}
export function oficina(proyecto, plazaYo) {
  const t = ahora(), d = hoy();
  const online = enLinea(proyecto);
  const conn = [...(conexiones.get(proyecto)?.values() || [])];
  const enVoz = voz.get(proyecto) || new Map();
  const sesiones = qa('SELECT s.*, p.persona FROM sesiones_ia s JOIN plazas p ON p.id = s.plaza WHERE s.proyecto = ? AND p.revocada = 0 AND s.ultima > ? ORDER BY s.ultima DESC LIMIT 60', proyecto, t - 12 * 3600000)
    .map((s) => ({ id: s.id, plaza: s.plaza, persona: s.persona, origen: s.origen, cliente: s.cliente, repo: s.repo, rama: s.rama, tarea: s.tarea, antes: parse(s.antes, []).slice(0, 3),
      trabajando: !s.cerrada && (s.trabajando ? t - s.ultima < 20 * 60000 : t - s.ultima < TRABAJANDO_MS), cerrada: !!s.cerrada, inicio: s.inicio, ultima: s.ultima, mensajes: s.mensajes, ediciones: s.ediciones, pushes: s.pushes,
      ficheros: parse(s.ficheros, []).slice(0, 6).map((f) => f.r), nFicheros: parse(s.ficheros, []).length }));
  const personas = qa('SELECT * FROM plazas WHERE proyecto = ? AND revocada = 0 ORDER BY dueño DESC, id', proyecto).map((pl) => {
    const e = q1('SELECT * FROM estados WHERE plaza = ?', pl.id);
    const misSes = sesiones.filter((s) => s.plaza === pl.id && !s.cerrada && t - s.ultima < ACTIVA_MS);
    const desde = Math.min(...conn.filter((c) => c.plaza === pl.id).map((c) => c.desde));
    return { id: pl.id, persona: pl.persona, dueño: !!pl.dueño, ia: pl.ia, yo: pl.id === plazaYo,
      online: online.has(pl.id), conIA: misSes.length > 0, trabajando: misSes.some((s) => s.trabajando), sesiones: misSes.length,
      estado: e?.estado || 'dentro', estadoTexto: e?.texto || '', desde: Number.isFinite(desde) ? desde : null,
      hoySeg: q1('SELECT seg FROM tiempo WHERE plaza = ? AND dia = ?', pl.id, d)?.seg || 0, totalSeg: q1('SELECT SUM(seg) s FROM tiempo WHERE plaza = ?', pl.id)?.s || 0,
      voz: enVoz.has(pl.id) ? enVoz.get(pl.id) : null, decor: parse(q1('SELECT datos FROM decor WHERE plaza = ?', pl.id)?.datos, null) };
  });
  const canal = qa('SELECT c.id, c.plaza, c.tipo, c.texto, c.via, c.t, p.persona FROM canal c LEFT JOIN plazas p ON p.id = c.plaza WHERE c.proyecto = ? ORDER BY c.id DESC LIMIT 120', proyecto).reverse();
  const inicioDia = inicioDiaMadrid();
  const dia = q1('SELECT * FROM dias WHERE proyecto = ? AND dia = ?', proyecto, d) || {};
  const hoyStats = {
    tareas: q1("SELECT COUNT(*) n FROM tareas WHERE proyecto = ? AND estado = 'hecha' AND actualizada > ?", proyecto, inicioDia).n,
    versiones: q1("SELECT COUNT(*) n FROM actividad WHERE proyecto = ? AND accion = 'guardar_version' AND t > ?", proyecto, inicioDia).n,
    pisadas: dia.pisadas || 0, juntos: dia.juntos || 0,
  };
  return { personas, sesiones, canal, hoy: hoyStats, yo: plazaYo };
}

// ---------- plugin de Claude Code ----------
// El plugin manda eventos de las sesiones locales: inicio, mensaje del usuario, fichero editado, comando, fin.
export function eventoPlugin(b) {
  const pl = plazaPorCodigo(b.codigo);
  if (!pl) return { error: 'Código de Coop no válido o revocado.' };
  if (b.evento === 'decir') {
    const tx = String(b.texto || '').trim().slice(0, 1500); if (!tx) return { error: 'Mensaje vacío.' };
    publicar(pl.proyecto, pl.id, 'ia', tx, 'Claude Code'); registrar(pl.proyecto, pl.id, 'mensaje', tx.slice(0, 120));
    return { ok: true };
  }
  const sid = 'p-' + String(b.sesion || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  if (sid.length < 6) return { error: 'Falta la sesión.' };
  const repo = String(b.repo || '').slice(0, 80) || null, rama = String(b.rama || '').slice(0, 80) || null;
  tocarSesion({ id: sid, proyecto: pl.proyecto, plaza: pl.id, origen: 'claude-code', cliente: 'Claude Code', repo, rama });
  run('UPDATE plazas SET ultima_vez = ?, ia = COALESCE(ia, ?) WHERE id = ?', ahora(), 'Claude Code', pl.id);
  const ev = String(b.evento || '');
  let contexto = '', aviso = null;
  if (ev === 'inicio') { aviso = mismoRepo(sid); registrar(pl.proyecto, pl.id, 'sesion_local', `${repo || 'repositorio'}${rama ? ' · ' + rama : ''}`); contexto = resumenEquipo(pl.proyecto, pl.id); }
  else if (ev === 'mensaje') {
    const titulo = String(b.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (titulo) sesionEmpieza(sid, titulo);
    aviso = mismoRepo(sid);
  } else if (ev === 'fichero' && b.fichero) {
    const ruta = String(b.fichero).replace(/^\/+/, '').slice(0, 300);
    aviso = tocarFichero(sid, ruta);
    registrar(pl.proyecto, pl.id, 'editar', `${repo ? repo + ': ' : ''}${ruta}`);
  } else if (ev === 'comando') {
    const cmd = String(b.comando || '');
    if (/\bgit\s+push\b/.test(cmd)) { sesionSuma(sid, 'pushes'); registrar(pl.proyecto, pl.id, 'push', `${repo || ''}${rama ? ' · ' + rama : ''}`); publicar(pl.proyecto, pl.id, 'evento', rama ? clave('cv.pushRama', { repo: repo || 'repo', rama }) : clave('cv.push', { repo: repo || 'repo' }), 'Claude Code'); }
    else if (/\bgit\s+commit\b/.test(cmd)) registrar(pl.proyecto, pl.id, 'commit', repo || '');
  } else if (ev === 'para') sesionPara(sid);
  else if (ev === 'fin') sesionCierra(sid);
  contexto = [contexto, entregar(sid).trim()].filter(Boolean).join('\n');
  return { ok: true, contexto: [aviso, contexto].filter(Boolean).join('\n') || null, aviso };
}

// Lo que una sesión nueva de Claude Code necesita saber del equipo al arrancar.
function resumenEquipo(proyecto, plaza) {
  const p = q1('SELECT nombre FROM proyectos WHERE id = ?', proyecto);
  const of = oficina(proyecto, plaza);
  const gente = of.personas.filter((x) => x.id !== plaza).map((x) => {
    const ses = of.sesiones.filter((s) => s.plaza === x.id && !s.cerrada && ahora() - s.ultima < ACTIVA_MS);
    return `- ${x.persona}: ${x.online ? (x.estado === 'fuera' ? 'fuera un rato' : 'en la oficina') : 'no está'}${ses.length ? '; ' + ses.map((s) => `${s.cliente || 'IA'}${s.repo ? ' en ' + s.repo : ''}${s.rama ? ' (' + s.rama + ')' : ''}${s.tarea ? ': «' + s.tarea + '»' : ''}`).join(' · ') : ''}`;
  });
  const tareas = qa("SELECT t.id, t.titulo, t.estado, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.proyecto = ? AND t.estado != 'hecha' ORDER BY t.id LIMIT 8", proyecto);
  return `Este repositorio está conectado a Coop (oficina «${p?.nombre}»): el equipo ve en directo qué haces en este chat y Coop te avisará si alguien toca los mismos ficheros o el mismo repositorio.
Equipo:
${gente.join('\n') || '- (nadie más todavía)'}${tareas.length ? `\nTareas abiertas:\n${tareas.map((t) => `- #${t.id} [${t.estado.replace('_', ' ')}${t.persona ? ' · ' + t.persona : ''}] ${t.titulo}`).join('\n')}` : ''}`;
}
