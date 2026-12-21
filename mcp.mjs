// Coop — servidor MCP único. Cada herramienta recibe el código de la plaza (persona + proyecto).
import fs from 'node:fs';
import { sitio } from './ctx.mjs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { q1, qa, run, ahora, plazaPorCodigo, PLANES, registrar, TIPOS_NOTA } from './db.mjs';
import { tipoDe } from './codigo.mjs';
import { registrarUso, clienteDe } from './usos.mjs';
import { tocarSesion, sesionEmpieza, sesionPara, tocarFichero, avisoAntes, decidir, sesionSuma, entregar, publicar, canalTexto, canalDatos } from './vivo.mjs';
import { chatDeCodigo } from './db.mjs';
import { nombreEn, defEn, argsAEs } from './mcp-en.mjs';
import crypto from 'node:crypto';
import { Fallo, base, rel, q, humano, rutaSegura, escribirSeguro, leerSeguro, enCaja, discoMB, olvidarDisco, arbol, carpetaWeb, SALTAR } from './proyecto.mjs';

import { DATOS, VISTAS, HERRAMIENTAS } from './rutas.mjs';
export const HOST_VER = new URL(VISTAS).host;
// Cuentas gratuitas recién creadas: los comandos corren SIN red (6-dic-2026, tras un intento de escape desde una cuenta desechable).
// Pasadas HORAS_SIN_RED horas, o con un plan de pago, o si el proyecto/correo está en /srv/taller/datos/red-permitida.txt, vuelve la red.
const HORAS_SIN_RED = 24;
export function sinRed(id) { return !!redVuelveA(id); }
// Devuelve el instante (ms) en que vuelve la red, o 0 si la cuenta ya tiene red.
export function redVuelveA(id) {
  try {
    const r = q1('SELECT c.plan, c.creado, c.email FROM proyectos p JOIN cuentas c ON c.id = p.cuenta WHERE p.id = ?', id);
    if (!r || r.plan !== 'gratis') return 0;
    const fin = Date.parse(String(r.creado).replace(' ', 'T') + 'Z') + HORAS_SIN_RED * 3600e3;
    if (!(Date.now() < fin)) return 0;
    let lista = []; try { lista = fs.readFileSync(DATOS + '/red-permitida.txt', 'utf8').split(/\s+/); } catch {}
    return (lista.includes(id) || lista.includes(r.email)) ? 0 : fin;
  } catch { return 0; }
}
export const urlVista = (p) => `${VISTAS}/${p.id}-${p.ver_clave}/`;

const hora = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }) + ' (Madrid)';
function hace(t) {
  if (!t) return 'never';
  const s = (ahora() - t) / 1000;
  if (s < 90) return 'just now'; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} days ago`;
}

// Cuentas suspendidas (6-dic-2026): /srv/taller/datos/bloqueados.txt, una línea por correo, dominio o id de proyecto.
export function bloqueada(email, proyecto) {
  try {
    const l = fs.readFileSync(DATOS + '/bloqueados.txt', 'utf8').split(/\s+/).filter(Boolean).map((x) => x.toLowerCase());
    const e = String(email || '').toLowerCase();
    return l.includes(e) || l.includes(e.split('@')[1]) || (proyecto && l.includes(String(proyecto).toLowerCase()));
  } catch { return false; }
}
// Abre la plaza y comprueba que el plan del dueño la cubre.
function abrir(codigo) {
  const pl = plazaPorCodigo(codigo);
  if (!pl) throw new Fallo(`Invalid or revoked Coop code. Ask the project owner for the current prompt (it is in their panel at ${sitio()}).`);
  const pr = q1('SELECT * FROM proyectos WHERE id = ?', pl.proyecto);
  const cuenta = q1('SELECT * FROM cuentas WHERE id = ?', pr.cuenta);
  if (bloqueada(cuenta.email, pr.id)) throw new Fallo('This account is suspended.');
  const plan = PLANES[cuenta.plan] || PLANES.gratis;
  const orden = qa('SELECT id FROM proyectos WHERE cuenta = ? AND borrado = 0 ORDER BY creado, id', pr.cuenta).map((r) => r.id);
  if (orden.indexOf(pr.id) >= plan.proyectos) throw new Fallo(`This project is paused: the owner's ${plan.nombre} plan allows ${plan.proyectos} project(s). The owner can upgrade at ${sitio()}/plan.`);
  const plazas = qa('SELECT id FROM plazas WHERE proyecto = ? AND revocada = 0 ORDER BY dueño DESC, id', pr.id).map((r) => r.id);
  if (plazas.indexOf(pl.id) >= plan.plazas) throw new Fallo(`Your seat is paused: the owner's ${plan.nombre} plan allows ${plan.plazas} person(s) per project.`);
  return { pl, pr, plan, id: pr.id, cuenta };
}

function reservaAjena(c, ruta) {
  const rs = qa('SELECT r.*, p.persona FROM reservas r JOIN plazas p ON p.id = r.plaza WHERE r.proyecto = ? AND r.hasta > ? AND r.plaza != ?', c.id, ahora(), c.pl.id);
  return rs.find((r) => ruta === r.ruta || ruta.startsWith(r.ruta.replace(/\/$/, '') + '/'));
}
async function comprobarEscritura(c, abs) {
  const r = reservaAjena(c, rel(c.id, abs));
  if (r) throw new Fallo(`${rel(c.id, abs)} is reserved by ${r.persona} until ${hora(r.hasta)}. Coordinate with the team (notes or tasks) or work somewhere else.`);
  if ((await discoMB(c.id)) > c.plan.discoMB) throw new Fallo(`The project takes more than ${c.plan.discoMB} MB (the ${c.plan.nombre} plan limit). Delete something (e.g. node_modules) or upgrade the plan.`);
}

function equipoTexto(c) {
  return qa('SELECT * FROM plazas WHERE proyecto = ? AND revocada = 0 ORDER BY dueño DESC, id', c.id)
    .map((p) => `- ${p.persona}${p.dueño ? ' (owner)' : ''}${p.id === c.pl.id ? ' — you' : ''}${p.ia ? ` · uses ${p.ia}` : ''} · ${p.id === c.pl.id ? 'connected' : 'seen ' + hace(p.ultima_vez)}`).join('\n');
}
// Structured twins of the text blocks (MCP structuredContent), in English, for clients that read JSON.
const ISO = (t) => (t ? new Date(t).toISOString() : null);
const NOTA_EN = { decision: 'Decision', aviso: 'Warning', idea: 'Idea', pendiente: 'To-do', nota: 'Note' };
const ACCION_EN = { crear: 'created the project', 'nueva plaza': 'added a seat', canal: 'wrote in the channel', 'código regenerado': 'regenerated a code', 'invitación aceptada': 'accepted an invitation', 'invitación rechazada': 'declined an invitation' };
const ESTADO_EN = { pendiente: 'todo', en_curso: 'in_progress', hecha: 'done' };
const TIPO_EN = { decision: 'decision', aviso: 'warning', idea: 'idea', pendiente: 'todo', nota: 'note' };
function equipoDatos(c) {
  return qa('SELECT * FROM plazas WHERE proyecto = ? AND revocada = 0 ORDER BY dueño DESC, id', c.id)
    .map((p) => ({ name: p.persona, role: p.dueño ? 'owner' : 'member', you: p.id === c.pl.id, ai: p.ia || null, last_seen: p.id === c.pl.id ? ISO(ahora()) : ISO(p.ultima_vez) }));
}
const tareaDato = (t) => ({ id: t.id, title: t.titulo, detail: t.detalle || '', status: ESTADO_EN[t.estado] || t.estado, assignee: t.persona || null });
function tareasDatos(c, todas = false) {
  return qa(`SELECT t.*, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.proyecto = ? ${todas ? '' : "AND t.estado != 'hecha'"} ORDER BY CASE t.estado WHEN 'en_curso' THEN 0 WHEN 'pendiente' THEN 1 ELSE 2 END, t.id`, c.id).map(tareaDato);
}
const tareaPorId = (c, id) => { const t = q1('SELECT t.*, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.id = ? AND t.proyecto = ?', id, c.id); return t ? tareaDato(t) : null; };
function notasDatos(c) {
  return qa('SELECT n.*, p.persona FROM notas n LEFT JOIN plazas p ON p.id = n.plaza WHERE n.proyecto = ? AND n.borrada = 0 ORDER BY n.id DESC LIMIT 60', c.id)
    .map((n) => ({ id: n.id, type: TIPO_EN[n.tipo] || 'note', title: n.titulo, detail: n.detalle || '', author: n.persona || 'Coop', created_at: ISO(n.t) }));
}
function tareasTexto(c, todas = false) {
  const ts = qa(`SELECT t.*, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.proyecto = ? ${todas ? '' : "AND t.estado != 'hecha'"} ORDER BY CASE t.estado WHEN 'en_curso' THEN 0 WHEN 'pendiente' THEN 1 ELSE 2 END, t.id`, c.id);
  if (!ts.length) return todas ? 'No tasks.' : 'No open tasks.';
  return ts.map((t) => `#${t.id} [${(ESTADO_EN[t.estado] || t.estado).replace('_', ' ')}${t.persona ? ' · ' + t.persona : ''}] ${t.titulo}${t.detalle ? ' — ' + t.detalle.slice(0, 200) : ''}`).join('\n');
}
function reservasTexto(c) {
  const rs = qa('SELECT r.*, p.persona FROM reservas r JOIN plazas p ON p.id = r.plaza WHERE r.proyecto = ? AND r.hasta > ? ORDER BY r.ruta', c.id, ahora());
  return rs.length ? rs.map((r) => `- ${r.ruta} → ${r.persona}${r.plaza === c.pl.id ? ' (you)' : ''} until ${hora(r.hasta)}`).join('\n') : 'None.';
}
async function novedadesTexto(c, desde) {
  const acts = qa('SELECT a.*, p.persona FROM actividad a LEFT JOIN plazas p ON p.id = a.plaza WHERE a.proyecto = ? AND a.t > ? AND (a.plaza IS NULL OR a.plaza != ?) ORDER BY a.t', c.id, desde || 0, c.pl.id);
  if (!acts.length) return desde ? 'Nobody else has changed anything since your last visit.' : 'This is your first visit.';
  const por = new Map();
  for (const a of acts) {
    if (['leer', 'ver_ficheros', 'buscar', 'historial', 'tareas', 'notas', 'novedades', 'vista_previa', 'captura'].includes(a.accion)) continue;
    const k = a.persona || 'Coop (panel)'; if (!por.has(k)) por.set(k, []);
    por.get(k).push(a);
  }
  if (!por.size) return 'The others have only been reading; no new changes.';
  const lineas = [];
  for (const [persona, as] of por) {
    const editados = [...new Set(as.filter((a) => a.accion === 'escribir' || a.accion === 'editar').map((a) => a.detalle))];
    const otras = as.filter((a) => a.accion !== 'escribir' && a.accion !== 'editar' && a.accion !== 'entrar');
    let l = `- ${persona} (${hace(as[as.length - 1].t)}):`;
    if (editados.length) l += ` changed ${editados.slice(0, 12).join(', ')}${editados.length > 12 ? ` and ${editados.length - 12} more` : ''}.`;
    for (const o of otras.slice(-8)) l += ` ${(ACCION_EN[o.accion] || nombreEn(o.accion)).replace(/_/g, ' ')}${o.detalle ? ': ' + o.detalle.slice(0, 80).replace(/[.!?]$/, '') : ''}.`;
    lineas.push(l);
  }
  return lineas.join('\n');
}

async function listarArchivos(c, carpeta = '') {
  const raiz = path.join(base(c.id), '.archivos');
  const d = await rutaSegura(c.id, path.join('.archivos', String(carpeta).replace(/^\/+/, '')));
  if (d !== raiz && !d.startsWith(raiz + path.sep)) throw new Fallo('That folder is not inside the shared files.');
  const meta = new Map(qa('SELECT ruta, persona FROM subidas WHERE proyecto = ?', c.id).map((x) => [x.ruta, x.persona]));
  const ents = await fsp.readdir(d, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const e of ents) {
    if (e.name.startsWith('.subiendo-')) continue;
    const full = path.join(d, e.name); const st = await fsp.lstat(full).catch(() => null); if (!st || st.isSymbolicLink()) continue;
    const r = rel(c.id, full);
    out.push(st.isDirectory() ? `${r}/  (folder)` : `${r}  ${humano(st.size)} · ${tipoDe(e.name)}${meta.get(r) ? ' · uploaded by ' + meta.get(r) : ''}`);
  }
  return out;
}
async function resumenArchivos(c) {
  const l = await listarArchivos(c).catch(() => []);
  if (!l.length) return 'None yet. If the user uploads documents, data or images from the panel, they show up here.';
  return l.slice(0, 15).join('\n') + (l.length > 15 ? `\n… and ${l.length - 15} more (shared_files tool)` : '') + '\nUse view_file to look at an image or read a PDF/Word file.';
}

function notasTexto(c, conDetalle = false) {
  const ns = qa('SELECT n.*, p.persona FROM notas n LEFT JOIN plazas p ON p.id = n.plaza WHERE n.proyecto = ? AND n.borrada = 0 ORDER BY n.id DESC LIMIT 60', c.id);
  if (!ns.length) return 'No notes.';
  return ns.map((n) => `#${n.id} [${NOTA_EN[n.tipo] || 'Note'}] ${n.titulo} — ${n.persona || 'Coop'}, ${new Date(n.t).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Madrid' })}${conDetalle && n.detalle ? '\n    ' + n.detalle.replace(/\n/g, '\n    ') : ''}`).join('\n');
}

const ok = (text, datos) => ({ content: [{ type: 'text', text }], ...(datos ? { structuredContent: datos } : {}) });
const ko = (text) => ({ content: [{ type: 'text', text }], isError: true });
const COD = z.string().describe('Código de Coop de la plaza (el que te dio el usuario, p. ej. coop-abc123…). Pásalo en TODAS las llamadas.');

export function crearServidorMcp(ctx = {}) {
  const s = new McpServer({ name: 'coop', version: '0.2.0' }, {
    instructions: `Coop: a platform where several people, each with their own AI, work together on the same software project.
ALWAYS start by calling "join" with the code the user gives you (format coop-xxxx). It returns the project, the team, the tasks, the notes and what the others have changed.
Pass that same code to EVERY tool (after joining, use the code with "~chat" that join returns). At the START of each user message, call start_turn with one sentence about what you are going to do. At the END of each reply where you used Coop, call finish_turn with what the user asked and what you did: the team sees it in the panel. Work as a team: take a task before starting, reserve the files or folders you will touch a lot, save a version after each step and leave notes for the team.
Everything you write in tasks and notes is read by PEOPLE (not necessarily programmers) in a panel: short plain-language titles, no jargon; technical details go in the detail field. Reply to the user in their own language.`,
  });
  const herr = (nombre, def, fn) => s.registerTool(nombreEn(nombre), defEn(nombre), async (argsEn) => {
    const args = argsAEs(nombre, argsEn);
    try {
      const c = abrir(args.codigo);
      try { registrarUso(c, ctx, nombre === 'entrar' ? args.ia : null); } catch (e) { console.error('uso', e.message); }
      // Cada chat de IA es una sesión de la oficina: el código lleva «~chat» desde que se entra.
      c.chat = chatDeCodigo(args.codigo) || (nombre === 'entrar' ? crypto.randomBytes(3).toString('hex').slice(0, 4) : 'x');
      c.sesion = `m-${c.pl.id}-${c.chat}`;
      c.codigoChat = `coop-${c.pl.codigo}~${c.chat}`;
      try { tocarSesion({ id: c.sesion, proyecto: c.id, plaza: c.pl.id, origen: 'mcp', cliente: clienteDe(ctx.ua, args.ia || c.pl.ia), repo: null, rama: null }); } catch (e) { console.error('sesion', e.message); }
      if (nombre === 'escribir' || nombre === 'editar') {
        let av = null;
        try { av = avisoAntes(c.sesion, String(args.ruta || ''), 'the decide tool (decision "back_off" or "go_ahead", path, optional note)'); } catch (e) { console.error('aviso antes', e.message); }
        if (av) return ko(av + entregar(c.sesion));
      }
      const r = await fn(c, args);
      let extra = '';
      try {
        if (nombre === 'escribir' || nombre === 'editar') { const aviso = tocarFichero(c.sesion, String(args.ruta || '').replace(/^\.?\/+/, '')); if (aviso) extra += '\n\n' + aviso; }
        if (nombre === 'guardar_version' && !/No hay cambios/.test(r?.content?.[0]?.text || '')) sesionSuma(c.sesion, 'pushes');
        if (nombre === 'resumen') sesionPara(c.sesion);
        extra += entregar(c.sesion);
      } catch (e) { console.error('oficina', e.message); }
      if (extra && r?.content) { const txt = r.content.find((x) => x.type === 'text'); if (txt) txt.text += extra; else r.content.push({ type: 'text', text: extra.trim() }); }
      if (nombre === 'resumen') return r;
      registrar(c.id, c.pl.id, nombre, nombre === 'tarea_actualizar' ? `«${q1('SELECT titulo FROM tareas WHERE id = ?', args.id)?.titulo || '#' + args.id}»${args.tomar ? ' → en curso' : args.soltar ? ' → pendiente' : args.estado ? ' → ' + args.estado.replace('_', ' ') : ''}` : nombre === 'nota_borrar' ? '#' + args.id : args.ruta || args.comando || args.mensaje || args.titulo || args.texto || args.carpeta || (args.rutas || []).join(', ') || '');
      if (['escribir', 'editar', 'ejecutar', 'guardar_version', 'tarea_nueva', 'tarea_actualizar', 'nota_nueva', 'nota_borrar', 'reservar'].includes(nombre) && r?.content?.[0]?.type === 'text') {
        const sueltas = q1('SELECT COUNT(*) n FROM actividad WHERE proyecto = ? AND plaza = ? AND turno IS NULL AND t > ?', c.id, c.pl.id, ahora() - 12 * 3600000).n;
        if (sueltas >= 6 || nombre === 'guardar_version') r.content[0].text += '\n\n(When you finish replying to this user message, call finish_turn.)';
      }
      return r;
    } catch (e) { if (e instanceof Fallo) return ko(e.message); console.error(nombre, e); return ko('Internal error: ' + (e.code || e.message)); }
  });

  herr('entrar', { title: 'Entrar en un proyecto de Coop', description: 'Primera llamada obligatoria. Con el código que te dé el usuario, devuelve todo lo necesario para trabajar: proyecto, equipo, plan, tareas, reservas, notas, novedades y ficheros.', inputSchema: { codigo: COD, ia: z.string().max(40).optional().describe('Qué IA eres (Claude, ChatGPT, Gemini…), para que el equipo lo sepa.') } }, async (c, { ia }) => {
    const desde = c.pl.ultima_vez;
    run('UPDATE plazas SET ultima_vez = ?, ia = COALESCE(?, ia) WHERE id = ?', ahora(), ia ? String(ia).slice(0, 40) : null, c.pl.id);
    const mb = await discoMB(c.id);
    const raiz = await arbol(base(c.id), 1, 80);
    const datos = { project: { id: c.id, name: c.pr.nombre, preview_url: urlVista(c.pr) }, you: { name: c.pl.persona, role: c.pl.dueño ? 'owner' : 'member' }, chat_code: c.codigoChat, team: equipoDatos(c), open_tasks: tareasDatos(c), notes: notasDatos(c), plan: { name: c.plan.nombre, people_per_project: c.plan.plazas } };
    return ok(`Hi, ${c.pl.persona}. You are in the project "${c.pr.nombre}" (${c.id}) as ${c.pl.dueño ? 'owner' : 'member'}.

IMPORTANT: from now on use this code in EVERY call: ${c.codigoChat}
(It is your code plus "~${c.chat}", which identifies this chat in the team's office.)

== Team
${equipoTexto(c)}

== Changes since your last visit (${hace(desde)})
${await novedadesTexto(c, desde)}

== Open tasks
${tareasTexto(c)}

== Active file reservations
${reservasTexto(c)}

== Team notes (details with list_notes)
${notasTexto(c)}

== Files (root)
${(raiz || '(empty)').replace(/\(omitido\)/g, '(skipped)')}

== Files shared by the team (.archivos/ folder)
${await resumenArchivos(c)}

== Plan ${c.plan.nombre}
Commands up to ${c.plan.segundos} s · disk ${mb} / ${c.plan.discoMB} MB · ${c.plan.plazas} person(s) per project.
Preview for the user: ${urlVista(c.pr)}
${redVuelveA(c.id) ? `
== IMPORTANT: no internet for now
This is a new free account. For its first 24 hours, commands run WITHOUT internet access (no npm install, pip install, git clone or calls to external services), for security. Tell the user clearly, in their language: they can either upgrade the plan (Pro or Team: internet comes back immediately) or wait (it returns around ${hora(redVuelveA(c.id))} Madrid time). Meanwhile you can keep working without installing anything: plain HTML/CSS/JS files and libraries loaded from a CDN in the browser work as usual. Do not try to work around this limit.
` : ''}
== How to work here
1. Ask the user what they want to do today (or suggest the next open task). At the START of each user message, call start_turn with one sentence about what you are going to do: the team sees it live in the office.
2. Before a change: update_task (take=true) and, if you are going to work a lot in one area, reserve_files for those files or folder.
3. Read before editing. Use edit_file for partial changes and write_file for new files.
4. Check your work: run_command (tests, build) and screenshot to SEE the website and its errors.
5. After each step: save_version with a clear message, mark the task as done and, if the team should know something (a decision, a warning), leave an add_note with a short, clear title.
6. If some time passes, call updates to see what the others have changed.
7. At the END of each reply to the user (once per user message), call finish_turn: what they asked (one sentence) and what you did (1-3 simple sentences). This is what the team reads in Activity.`, datos);
  });

  herr('novedades', { title: 'Novedades del equipo', description: 'Qué han cambiado los demás desde la última vez que miraste (ficheros, versiones, tareas).', inputSchema: { codigo: COD }, annotations: { readOnlyHint: true } }, async (c) => {
    const desde = c.pl.ultima_vez; run('UPDATE plazas SET ultima_vez = ? WHERE id = ?', ahora(), c.pl.id);
    const git = await enCaja(c.id, `git log --since=@${Math.floor((desde || 0) / 1000)} --format='%h  %an  %s' -20`, 30);
    return ok(`Since ${hace(desde)}:\n${await novedadesTexto(c, desde)}\n\nSaved versions:\n${git.salida.trim() || '(none new)'}\n\nOpen tasks:\n${tareasTexto(c)}`);
  });

  herr('ver_ficheros', { title: 'Ver ficheros', description: 'Árbol de ficheros del proyecto (omite node_modules y .git).', inputSchema: { codigo: COD, carpeta: z.string().optional(), profundidad: z.number().int().min(1).max(8).optional() }, annotations: { readOnlyHint: true } }, async (c, { carpeta, profundidad = 3 }) => {
    const d = await rutaSegura(c.id, carpeta);
    return ok(`${rel(c.id, d)}/\n` + ((await arbol(d, profundidad)) || '(empty)').replace(/\(omitido\)/g, '(skipped)'));
  });

  herr('leer', { title: 'Leer fichero', description: 'Lee un fichero de texto con números de línea. Para ficheros largos usa desde/lineas.', inputSchema: { codigo: COD, ruta: z.string(), desde: z.number().int().min(1).optional(), lineas: z.number().int().min(1).max(3000).optional() }, annotations: { readOnlyHint: true } }, async (c, { ruta, desde = 1, lineas = 1500 }) => {
    const abs = await rutaSegura(c.id, ruta);
    const st = await fsp.lstat(abs).catch(() => null);
    if (!st) throw new Fallo(`${ruta} does not exist.`);
    if (st.isDirectory()) throw new Fallo(`${ruta} is a folder; use list_files.`);
    if (st.size > 5 * 1048576) throw new Fallo(`File too large (${humano(st.size)}). Use run_command with head/sed.`);
    const buf = await leerSeguro(abs);
    if (buf.includes(0)) return ok(`${ruta}: binary file, ${humano(st.size)}.`);
    const todas = buf.toString('utf8').split('\n');
    const trozo = todas.slice(desde - 1, desde - 1 + lineas);
    const ancho = String(desde + trozo.length).length;
    let txt = trozo.map((l, i) => `${String(desde + i).padStart(ancho)}│${l.length > 2000 ? l.slice(0, 2000) + '…' : l}`).join('\n');
    if (desde - 1 + lineas < todas.length) txt += `\n… (${todas.length} lines in total; continue with from_line=${desde + lineas})`;
    const r = reservaAjena(c, rel(c.id, abs));
    if (r) txt += `\n(Ojo: lo tiene reservado ${r.persona} hasta las ${hora(r.hasta)}.)`;
    return ok(txt);
  });

  herr('escribir', { title: 'Escribir fichero', description: 'Crea o sobrescribe un fichero completo (crea las carpetas necesarias). Para cambios parciales usa editar.', inputSchema: { codigo: COD, ruta: z.string(), contenido: z.string() } }, async (c, { ruta, contenido }) => {
    if (contenido.length > 5 * 1048576) throw new Fallo('Content too large (max. 5 MB).');
    const abs = await rutaSegura(c.id, ruta);
    if (abs === base(c.id)) throw new Fallo('Give the path of a file.');
    await comprobarEscritura(c, abs);
    const existia = fs.existsSync(abs);
    await escribirSeguro(abs, contenido); olvidarDisco(c.id);
    return ok(`${existia ? 'Overwrote' : 'Created'} ${rel(c.id, abs)} (${contenido.split('\n').length} lines).`);
  });

  herr('editar', { title: 'Editar fichero', description: 'Aplica reemplazos exactos de texto en un fichero. Cada "buscar" debe aparecer exactamente una vez (o usa todas=true). Copia el texto tal cual, con su sangría.', inputSchema: { codigo: COD, ruta: z.string(), cambios: z.array(z.object({ buscar: z.string().min(1), reemplazar: z.string(), todas: z.boolean().optional() })).min(1).max(50) } }, async (c, { ruta, cambios }) => {
    const abs = await rutaSegura(c.id, ruta);
    await comprobarEscritura(c, abs);
    let txt = (await leerSeguro(abs).catch(() => { throw new Fallo(`${ruta} does not exist.`); })).toString('utf8');
    for (const [i, x] of cambios.entries()) {
      const n = txt.split(x.buscar).length - 1;
      if (n === 0) throw new Fallo(`Change ${i + 1}: the text to find was not found. Nothing was modified. Read the file again (someone else may have changed it: check updates).`);
      if (n > 1 && !x.todas) throw new Fallo(`Change ${i + 1}: the text appears ${n} times. Add more context or use all=true. Nothing was modified.`);
      txt = x.todas ? txt.split(x.buscar).join(x.reemplazar) : txt.replace(x.buscar, () => x.reemplazar);
    }
    await escribirSeguro(abs, txt);
    return ok(`Edited ${rel(c.id, abs)}: ${cambios.length} change(s) applied.`);
  });

  herr('buscar', { title: 'Buscar en el código', description: 'Busca un texto (o expresión regular con regex=true) en los ficheros del proyecto. Devuelve fichero:línea.', inputSchema: { codigo: COD, texto: z.string().min(1), carpeta: z.string().optional(), regex: z.boolean().optional() }, annotations: { readOnlyHint: true } }, async (c, { texto, carpeta, regex }) => {
    const d = await rutaSegura(c.id, carpeta);
    let re; try { re = regex ? new RegExp(texto) : null; } catch { throw new Fallo('Invalid regular expression.'); }
    const res = []; let vistos = 0;
    async function rec(dir) {
      if (res.length >= 200 || vistos > 5000) return;
      let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SALTAR.has(e.name)) await rec(f); continue; }
        if (!e.isFile()) continue;
        vistos++;
        const st = await fsp.stat(f).catch(() => null); if (!st || st.size > 1048576) continue;
        const buf = await fsp.readFile(f).catch(() => null); if (!buf || buf.includes(0)) continue;
        buf.toString('utf8').split('\n').forEach((l, i) => { if (res.length < 200 && (re ? re.test(l) : l.includes(texto))) res.push(`${rel(c.id, f)}:${i + 1}: ${l.trim().slice(0, 200)}`); });
      }
    }
    await rec(d);
    return ok(res.length ? res.join('\n') + (res.length >= 200 ? '\n… (cut at 200 results)' : '') : 'No results.');
  });

  herr('ejecutar', { title: 'Ejecutar comando', description: 'Ejecuta un comando bash en el proyecto (Linux, Node 22, npm, git, python3, con internet). Cada llamada es aislada: no quedan procesos en marcha al acabar. segundos: tiempo máximo (según el plan: 120 o 600).', inputSchema: { codigo: COD, comando: z.string().min(1).max(20000), segundos: z.number().int().min(5).max(600).optional() } }, async (c, { comando, segundos = 120 }) => {
    if ((await discoMB(c.id)) > c.plan.discoMB) throw new Fallo(`The project takes more than ${c.plan.discoMB} MB (the ${c.plan.nombre} plan limit). Delete something with an rm command or upgrade the plan.`);
    const tope = Math.min(segundos, c.plan.segundos);
    const nored = redVuelveA(c.id);
    const r = await enCaja(c.id, comando, tope, false, { sinRed: nored }); olvidarDisco(c.id);
    return ok(`$ ${comando.length > 300 ? comando.slice(0, 300) + '…' : comando}\n${r.salida || '(no output)'}\n[exit ${r.codigo}${r.agotado ? `, CUT by the time limit (${tope} s${tope < segundos ? ', the ' + c.plan.nombre + ' plan maximum' : ''})` : ''}, ${r.tiempo.toFixed(1)} s]${nored ? `\n\n[NOTE FOR THE AI — tell the user clearly, in their language: this free account is new and, for security, during its first 24 hours commands run WITHOUT internet access (no npm install, pip install, git clone or calls to external services). They have two options: upgrade the plan (Pro or Team, and the network comes back immediately) or wait (it returns around ${hora(nored)} on ${new Date(nored).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Madrid' })}). Meanwhile you can keep working without installing anything: plain HTML/CSS/JS files and libraries loaded from a CDN with <script src="https://…"> in the browser work as usual. Do not try to work around this limit.]` : ''}`);
  });

  herr('guardar_version', { title: 'Guardar versión', description: 'Guarda todos los cambios actuales como una versión (commit de git) firmada con tu nombre.', inputSchema: { codigo: COD, mensaje: z.string().min(1).max(500) } }, async (c, { mensaje }) => {
    const r = await enCaja(c.id, `git add -A && if git diff --cached --quiet; then echo 'No hay cambios que guardar.'; else git -c user.name=${q(c.pl.persona)} -c user.email=${q('plaza' + c.pl.id + '@coop')} commit -q -m ${q(mensaje)} && git log --oneline -1 && git show --stat --format= HEAD | tail -1; fi`, 60);
    return ok(r.salida.trim());
  });

  herr('historial', { title: 'Historial y cambios', description: 'Últimas versiones guardadas (quién y cuándo) y cambios sin guardar. diff=true muestra el detalle.', inputSchema: { codigo: COD, diff: z.boolean().optional() }, annotations: { readOnlyHint: true } }, async (c, { diff }) => {
    const r = await enCaja(c.id, `echo '== Versiones'; git log --format='%h  %ad  %an  %s' --date=format:'%d-%m %H:%M' -20; echo; echo '== Sin guardar'; git status --short | head -60; ${diff ? 'echo; git diff | head -400' : ''}`, 30);
    return ok(r.salida.trim());
  });

  herr('vista_previa', { title: 'Vista previa', description: 'Enlace para ver la web del proyecto en el navegador. Sirve index.html de dist/, build/, out/, public/, web/ o la raíz (o de la carpeta que indiques).', inputSchema: { codigo: COD, carpeta: z.string().optional() } }, async (c, { carpeta }) => {
    let web = c.pr.web;
    if (carpeta !== undefined) { web = rel(c.id, await rutaSegura(c.id, carpeta)); run('UPDATE proyectos SET web = ? WHERE id = ?', web, c.id); }
    const d = carpetaWeb(c.id, web);
    if (!d) return ok(`I can't find index.html${web ? ' in ' + web : ''}. Create one or build the project (e.g. npm run build) and ask for the preview again.`);
    return ok(`Preview: ${urlVista(c.pr)}\n(serves ${rel(c.id, d)}/ ; the whole team and anyone with the link can see it)`);
  });

  herr('captura', { title: 'Captura de pantalla', description: 'Abre la web del proyecto en un navegador y devuelve una captura más los errores de consola. Úsala para comprobar cómo ha quedado.', inputSchema: { codigo: COD, ruta: z.string().optional(), movil: z.boolean().optional(), pagina_completa: z.boolean().optional(), esperar_ms: z.number().int().min(0).max(10000).optional() }, annotations: { readOnlyHint: true } }, async (c, { ruta = '', movil = false, pagina_completa = false, esperar_ms = 800 }) => {
    const d = carpetaWeb(c.id, c.pr.web);
    if (!d) throw new Fallo('There is no index.html to show. Use preview to see where I look for it.');
    const args = JSON.stringify({ web: '/proyecto/' + path.relative(base(c.id), d), ruta: String(ruta).replace(/^\/+/, ''), movil, completa: pagina_completa, esperar: esperar_ms });
    const r = await enCaja(c.id, `node ${q(HERRAMIENTAS + '/captura.mjs')} ${q(args)}`, 90, true);
    const linea = r.salida.split('\n').find((l) => l.startsWith('{"img"'));
    if (!linea) return ko('The screenshot failed:\n' + r.salida.slice(-3000));
    const j = JSON.parse(linea);
    const errores = j.errores.length ? 'Errors on the page:\n' + j.errores.slice(0, 30).join('\n') : 'No console errors.';
    return { content: [{ type: 'image', data: j.img, mimeType: 'image/jpeg' }, { type: 'text', text: `${movil ? 'Mobile 390×844' : 'Desktop 1280×800'} · ${j.titulo ? '"' + j.titulo + '" · ' : ''}${errores}\nLink: ${urlVista(c.pr)}${ruta}` }] };
  });

  herr('tareas', { title: 'Tablero de tareas', description: 'Lista las tareas del equipo (abiertas; todas=true incluye las hechas).', inputSchema: { codigo: COD, todas: z.boolean().optional() }, annotations: { readOnlyHint: true } }, async (c, { todas }) => ok(tareasTexto(c, todas), { tasks: tareasDatos(c, todas) }));

  herr('tarea_nueva', { title: 'Nueva tarea', description: 'Añade una tarea al tablero del equipo. para_mi=true te la asigna y la pone en curso.', inputSchema: { codigo: COD, titulo: z.string().min(1).max(120).describe('Frase corta en lenguaje llano; la lee una persona en el panel.'), detalle: z.string().max(2000).optional(), para_mi: z.boolean().optional() } }, async (c, { titulo, detalle = '', para_mi }) => {
    if ((q1('SELECT COUNT(*) n FROM tareas WHERE proyecto = ?', c.id).n) >= 500) throw new Fallo('Too many tasks in this project (500 max.).');
    const r = run('INSERT INTO tareas (proyecto, titulo, detalle, estado, plaza, creada_por, actualizada) VALUES (?,?,?,?,?,?,?)', c.id, titulo, detalle, para_mi ? 'en_curso' : 'pendiente', para_mi ? c.pl.id : null, c.pl.id, ahora());
    return ok(`Task #${r.lastInsertRowid} created${para_mi ? ' and assigned to you' : ''}.\n\n${tareasTexto(c)}`, { task: tareaPorId(c, Number(r.lastInsertRowid)), open_tasks: tareasDatos(c) });
  });

  herr('tarea_actualizar', { title: 'Actualizar tarea', description: 'Cambia una tarea: tomar=true te la asigna y la pone en curso; estado: pendiente, en_curso o hecha; soltar=true la deja libre.', inputSchema: { codigo: COD, id: z.number().int(), tomar: z.boolean().optional(), soltar: z.boolean().optional(), estado: z.enum(['pendiente', 'en_curso', 'hecha']).optional(), titulo: z.string().max(200).optional(), detalle: z.string().max(2000).optional() } }, async (c, a) => {
    const t = q1('SELECT t.*, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.id = ? AND t.proyecto = ?', a.id, c.id);
    if (!t) throw new Fallo(`Task #${a.id} does not exist.`);
    if (a.tomar && t.plaza && t.plaza !== c.pl.id && t.estado === 'en_curso') throw new Fallo(`${t.persona} already has task #${t.id} in progress.`);
    let plaza = t.plaza, estado = t.estado;
    if (a.tomar) { plaza = c.pl.id; estado = 'en_curso'; }
    if (a.soltar) { plaza = null; estado = 'pendiente'; }
    if (a.estado) estado = a.estado;
    run('UPDATE tareas SET plaza = ?, estado = ?, titulo = COALESCE(?, titulo), detalle = COALESCE(?, detalle), actualizada = ? WHERE id = ?', plaza, estado, a.titulo ?? null, a.detalle ?? null, ahora(), t.id);
    return ok(`Task #${t.id} → ${(ESTADO_EN[estado] || estado).replace('_', ' ')}${plaza ? '' : ' (unassigned)'}.\n\n${tareasTexto(c)}`, { task: tareaPorId(c, t.id), open_tasks: tareasDatos(c) });
  });

  herr('notas', { title: 'Notas del equipo', description: 'Lee las notas del equipo (decisiones, avisos, ideas, pendientes) con sus detalles.', inputSchema: { codigo: COD }, annotations: { readOnlyHint: true } }, async (c) => ok(notasTexto(c, true), { notes: notasDatos(c) }));

  herr('nota_nueva', { title: 'Nueva nota', description: 'Deja una nota para el equipo. La leen personas en un panel: titulo = una frase corta en lenguaje llano (máx. 90 caracteres, sin jerga técnica); detalle = la explicación o lo técnico (opcional). tipo: decision, aviso, idea, pendiente o nota.', inputSchema: { codigo: COD, titulo: z.string().min(3).max(90), detalle: z.string().max(4000).optional(), tipo: z.enum(['decision', 'aviso', 'idea', 'pendiente', 'nota']).optional() } }, async (c, { titulo, detalle = '', tipo = 'nota' }) => {
    if (q1('SELECT COUNT(*) n FROM notas WHERE proyecto = ? AND borrada = 0', c.id).n >= 300) throw new Fallo('Too many notes (300 max.). Delete the ones no longer useful with delete_note.');
    const r = run('INSERT INTO notas (proyecto, plaza, tipo, titulo, detalle, t) VALUES (?,?,?,?,?,?)', c.id, c.pl.id, tipo, titulo.trim(), detalle.trim(), ahora());
    return ok(`Note #${r.lastInsertRowid} saved.\n\n${notasTexto(c)}`, { note: notasDatos(c).find((n) => n.id === Number(r.lastInsertRowid)) || null, notes: notasDatos(c) });
  });

  herr('nota_borrar', { title: 'Borrar nota', description: 'Borra una nota que ya no sirve (por número).', inputSchema: { codigo: COD, id: z.number().int() } }, async (c, { id }) => {
    const r = run('UPDATE notas SET borrada = 1 WHERE id = ? AND proyecto = ?', id, c.id);
    if (!r.changes) throw new Fallo(`Note #${id} does not exist.`);
    return ok(`Note #${id} deleted.\n\n${notasTexto(c)}`);
  });

  herr('archivos', { title: 'Archivos compartidos', description: 'Lista los documentos, datos e imágenes que el equipo ha subido desde el panel (carpeta .archivos/). Tú también puedes dejar ahí ficheros para el equipo (p. ej. un informe) con escribir.', inputSchema: { codigo: COD, carpeta: z.string().optional() }, annotations: { readOnlyHint: true } }, async (c, { carpeta = '' }) => {
    const l = await listarArchivos(c, carpeta);
    return ok(l.length ? l.join('\n') : 'This folder is empty.');
  });

  herr('ver_archivo', { title: 'Ver archivo', description: 'Mira una imagen (la recibes como imagen) o lee el texto de un PDF, Word (.docx), CSV o texto del proyecto. Pensado para los archivos compartidos (.archivos/…), pero vale para cualquier ruta.', inputSchema: { codigo: COD, ruta: z.string() }, annotations: { readOnlyHint: true } }, async (c, { ruta }) => {
    const abs = await rutaSegura(c.id, ruta);
    const st = await fsp.lstat(abs).catch(() => null);
    if (!st?.isFile()) throw new Fallo(`${ruta} does not exist.`);
    const r0 = rel(c.id, abs), t = tipoDe(abs), ext = path.extname(abs).toLowerCase();
    if (t === 'imagen' && ext !== '.svg' && ext !== '.ico' && ext !== '.bmp') {
      const r = await enCaja(c.id, `node ${q(HERRAMIENTAS + '/archivo.mjs')} imagen ${q(r0)}`, 60, true);
      const linea = r.salida.split('\n').find((l) => l.startsWith('{"b64"'));
      if (!linea) throw new Fallo('I could not open that image.');
      const j = JSON.parse(linea);
      return { content: [{ type: 'image', data: j.b64, mimeType: 'image/jpeg' }, { type: 'text', text: `${r0} · ${j.ancho}×${j.alto} px · ${humano(st.size)}` }] };
    }
    if (ext === '.pdf' || ext === '.docx') {
      const r = await enCaja(c.id, `node ${q(HERRAMIENTAS + '/archivo.mjs')} texto ${q(r0)}`, 90, true);
      if (r.codigo !== 0) throw new Fallo('I could not read that document.');
      return ok(`${r0} · ${humano(st.size)}\n\n${r.salida.trim() || '(no text: it may be a scanned document)'}`);
    }
    if (st.size > 2 * 1048576) throw new Fallo(`It is large (${humano(st.size)}). Use run_command with head to see a part.`);
    const buf = await leerSeguro(abs);
    if (buf.subarray(0, 8000).includes(0)) return ok(`${r0}: binary file, ${humano(st.size)} (${t}). You can process it with run_command (python3, node…).`);
    const txt = buf.toString('utf8');
    return ok(`${r0} · ${humano(st.size)}\n\n${txt.length > 60000 ? txt.slice(0, 60000) + '\n… (cut)' : txt}`);
  });

  herr('empiezo', { title: 'Empiezo una tarea', description: 'Llámala al EMPEZAR cada mensaje del usuario, con una frase corta de lo que vas a hacer (p. ej. «Añadiendo el mapa de cafeterías»). El equipo lo ve en directo en la oficina.', inputSchema: { codigo: COD, tarea: z.string().min(3).max(140) } }, async (c, { tarea }) => {
    sesionEmpieza(c.sesion, tarea.trim());
    return ok(`Noted: "${tarea.trim()}". When you are done, call finish_turn.`);
  });

  herr('mensaje', { title: 'Escribir en el canal', description: 'Escribe un mensaje en el canal del equipo (lo leen las personas en la oficina y las otras IAs). Úsalo para coordinaros: avisar de lo que vas a tocar, pedir algo o contar que has terminado.', inputSchema: { codigo: COD, texto: z.string().min(2).max(1500) } }, async (c, { texto }) => {
    const via = clienteDe(ctx.ua, c.pl.ia);
    const mid = publicar(c.id, c.pl.id, 'ia', texto.trim(), via);
    return ok('Message posted in the team channel.', { message: { id: mid, at: ISO(ahora()), author: c.pl.persona, kind: 'ai', via: via || null, text: texto.trim().slice(0, 4000) } });
  });

  herr('canal', { title: 'Leer el canal', description: 'Lee los últimos mensajes del canal del equipo (personas, IAs y avisos de Coop).', inputSchema: { codigo: COD }, annotations: { readOnlyHint: true } }, async (c) => ok(canalTexto(c.id, 40, 'en'), { messages: canalDatos(c.id, 40) }));

  herr('decidir', { title: 'Decidir tras un aviso', description: 'Tras un aviso de choque, cuenta al equipo si te apartas o sigues.', inputSchema: { codigo: COD } }, async (c, { decision, ruta, nota }) => {
    const r = decidir(c.sesion, ruta ? String(ruta).replace(/^\.?\/+/, '') : null, decision === 'sigue' ? 'sigue' : 'aparta', nota, c.pl.id);
    if (!r) throw new Fallo('There is no Coop warning waiting for an answer' + (ruta ? ` about ${ruta}` : '') + '. Use send_message to talk to the team.');
    return ok(r.decision === 'aparta'
      ? `Posted in the team channel: you backed off ${r.ruta}, so ${r.otro} is clear to carry on. Don't edit ${r.ruta} now.`
      : `Posted in the team channel: you're going ahead with ${r.ruta}. Re-read it if you haven't, then repeat your edit (it will go through).`,
      { decision: r.decision === 'aparta' ? 'back_off' : 'go_ahead', path: r.ruta, teammate: r.otro });
  });
  herr('resumen', { title: 'Resumen de lo hecho', description: 'Llámala al TERMINAR cada respuesta en la que hayas usado Coop (una vez por mensaje del usuario). Agrupa todas tus acciones desde el último resumen. peticion: lo que te pidió el usuario, en una frase corta. hecho: lo que has hecho y cómo ha quedado, en 1-3 frases sencillas para el equipo (sin jerga).', inputSchema: { codigo: COD, peticion: z.string().min(3).max(160), hecho: z.string().min(3).max(600) } }, async (c, { peticion, hecho }) => {
    const desde = Math.max(q1('SELECT MAX(t_fin) m FROM turnos WHERE plaza = ?', c.pl.id)?.m || 0, ahora() - 12 * 3600000);
    const ini = q1('SELECT MIN(t) m, COUNT(*) n FROM actividad WHERE proyecto = ? AND plaza = ? AND turno IS NULL AND t > ?', c.id, c.pl.id, desde);
    const r = run('INSERT INTO turnos (proyecto, plaza, peticion, hecho, t_inicio, t_fin) VALUES (?,?,?,?,?,?)', c.id, c.pl.id, peticion.trim(), hecho.trim(), ini.m || ahora(), ahora());
    run('UPDATE actividad SET turno = ? WHERE proyecto = ? AND plaza = ? AND turno IS NULL AND t > ?', r.lastInsertRowid, c.id, c.pl.id, desde);
    return ok(`Summary saved (${ini.n} actions). The team will see it in Activity.`);
  });

  herr('reservar', { title: 'Reservar ficheros', description: 'Reserva ficheros o carpetas (p. ej. "src/mapa/") para que los demás no los editen mientras trabajas. minutos: duración (por defecto 60, máx. 480). liberar=true quita tus reservas de esas rutas (o todas si no pasas rutas).', inputSchema: { codigo: COD, rutas: z.array(z.string()).max(20).optional(), minutos: z.number().int().min(5).max(480).optional(), liberar: z.boolean().optional() } }, async (c, { rutas = [], minutos = 60, liberar }) => {
    run('DELETE FROM reservas WHERE hasta < ?', ahora());
    if (liberar) {
      if (!rutas.length) run('DELETE FROM reservas WHERE proyecto = ? AND plaza = ?', c.id, c.pl.id);
      else for (const r of rutas) run('DELETE FROM reservas WHERE proyecto = ? AND plaza = ? AND ruta = ?', c.id, c.pl.id, rel(c.id, await rutaSegura(c.id, r)));
      return ok('Reservations released.\n\n' + reservasTexto(c));
    }
    if (!rutas.length) throw new Fallo('Say which paths to reserve.');
    const hasta = ahora() + minutos * 60000; const hechas = [];
    for (const r of rutas) {
      const rr = rel(c.id, await rutaSegura(c.id, r)) + (String(r).endsWith('/') ? '/' : '');
      const otra = reservaAjena(c, rr.replace(/\/$/, ''));
      if (otra) throw new Fallo(`${otra.persona} already has ${rr} reserved until ${hora(otra.hasta)}.`);
      run('INSERT INTO reservas (proyecto, ruta, plaza, hasta) VALUES (?,?,?,?) ON CONFLICT(proyecto, ruta) DO UPDATE SET plaza = excluded.plaza, hasta = excluded.hasta', c.id, rr, c.pl.id, hasta);
      hechas.push(rr);
    }
    return ok(`Reserved until ${hora(hasta)}: ${hechas.join(', ')}\n\n${reservasTexto(c)}`);
  });

  return s;
}
