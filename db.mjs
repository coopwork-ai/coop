// Coop — base de datos (SQLite de Node) y reglas de los planes.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATOS } from './rutas.mjs';
fs.mkdirSync(DATOS, { recursive: true });

export const db = new DatabaseSync(process.env.COOP_DB || path.join(DATOS, 'coop.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS cuentas (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'gratis', stripe_cliente TEXT, stripe_sub TEXT, sub_revisada INTEGER DEFAULT 0,
  creado TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS codigos_login (
  email TEXT PRIMARY KEY, hash TEXT NOT NULL, expira INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, navegador TEXT NOT NULL, enviados INTEGER NOT NULL DEFAULT 1, ventana INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sesiones (hash TEXT PRIMARY KEY, cuenta INTEGER NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS proyectos (
  id TEXT PRIMARY KEY, nombre TEXT NOT NULL, cuenta INTEGER NOT NULL REFERENCES cuentas(id),
  ver_clave TEXT NOT NULL, web TEXT, pizarra TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL DEFAULT (datetime('now')), borrado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS plazas (
  id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL REFERENCES proyectos(id), persona TEXT NOT NULL,
  codigo TEXT UNIQUE NOT NULL, dueño INTEGER NOT NULL DEFAULT 0, ultima_vez INTEGER, ia TEXT,
  creado TEXT NOT NULL DEFAULT (datetime('now')), revocada INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tareas (
  id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL REFERENCES proyectos(id), titulo TEXT NOT NULL, detalle TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'pendiente', plaza INTEGER, creada_por INTEGER, actualizada INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reservas (proyecto TEXT NOT NULL, ruta TEXT NOT NULL, plaza INTEGER NOT NULL, hasta INTEGER NOT NULL, PRIMARY KEY (proyecto, ruta));
CREATE TABLE IF NOT EXISTS actividad (id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL, plaza INTEGER, accion TEXT NOT NULL, detalle TEXT NOT NULL DEFAULT '', t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS act_proy ON actividad(proyecto, t);
CREATE TABLE IF NOT EXISTS notas (
  id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL REFERENCES proyectos(id), plaza INTEGER, tipo TEXT NOT NULL DEFAULT 'nota',
  titulo TEXT NOT NULL, detalle TEXT NOT NULL DEFAULT '', t INTEGER NOT NULL, borrada INTEGER NOT NULL DEFAULT 0);
`);
try { db.exec('ALTER TABLE cuentas ADD COLUMN nombre_ok INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec("ALTER TABLE cuentas ADD COLUMN idioma TEXT NOT NULL DEFAULT 'es'"); } catch {}
try { db.exec("ALTER TABLE cuentas ADD COLUMN periodo TEXT NOT NULL DEFAULT 'mensual'"); } catch {}
// Turnos: cada mensaje del usuario a su IA. La IA lo resume al acabar y se le cuelgan sus acciones.
db.exec(`CREATE TABLE IF NOT EXISTS turnos (id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL REFERENCES proyectos(id), plaza INTEGER NOT NULL,
  peticion TEXT NOT NULL, hecho TEXT NOT NULL, t_inicio INTEGER NOT NULL, t_fin INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS turnos_proy ON turnos(proyecto, id);`);
try { db.exec('ALTER TABLE actividad ADD COLUMN turno INTEGER'); } catch {}
// Dónde se usa cada código (para detectar prompts compartidos).
db.exec(`CREATE TABLE IF NOT EXISTS usos (plaza INTEGER NOT NULL, huella TEXT NOT NULL, cliente TEXT NOT NULL, red TEXT, ia TEXT,
  primera INTEGER NOT NULL, ultima INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (plaza, huella))`);
for (const col of ['alerta_ok', 'alerta_mail']) { try { db.exec(`ALTER TABLE plazas ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`); } catch {} }
// Invitación por correo: a quién va (email), si la ha aceptado o rechazado (invitacion) y la cuenta que la aceptó (cuenta).
for (const col of ['email TEXT', 'invitacion TEXT', 'cuenta INTEGER']) { try { db.exec(`ALTER TABLE plazas ADD COLUMN ${col}`); } catch {} }
db.exec('CREATE INDEX IF NOT EXISTS plazas_email ON plazas(email); CREATE INDEX IF NOT EXISTS plazas_cuenta ON plazas(cuenta)');
// Oficina en directo: sesiones web de miembros, canal, sesiones de IA, avisos pendientes, estados y estadísticas del día.
db.exec(`
CREATE TABLE IF NOT EXISTS sesiones_plaza (hash TEXT PRIMARY KEY, plaza INTEGER NOT NULL, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS canal (id INTEGER PRIMARY KEY, proyecto TEXT NOT NULL, plaza INTEGER, tipo TEXT NOT NULL, texto TEXT NOT NULL, via TEXT, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS canal_proy ON canal(proyecto, id);
CREATE TABLE IF NOT EXISTS sesiones_ia (id TEXT PRIMARY KEY, proyecto TEXT NOT NULL, plaza INTEGER NOT NULL, origen TEXT NOT NULL, cliente TEXT,
  repo TEXT, rama TEXT, tarea TEXT, antes TEXT NOT NULL DEFAULT '[]', trabajando INTEGER NOT NULL DEFAULT 0, inicio INTEGER NOT NULL, ultima INTEGER NOT NULL,
  mensajes INTEGER NOT NULL DEFAULT 0, ediciones INTEGER NOT NULL DEFAULT 0, pushes INTEGER NOT NULL DEFAULT 0, ficheros TEXT NOT NULL DEFAULT '[]',
  canal_visto INTEGER NOT NULL DEFAULT 0, cerrada INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS sia_proy ON sesiones_ia(proyecto, ultima);
CREATE TABLE IF NOT EXISTS pendientes (id INTEGER PRIMARY KEY, sesion TEXT, plaza INTEGER, texto TEXT NOT NULL, t INTEGER NOT NULL, entregado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS choques (clave TEXT PRIMARY KEY, t INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS estados (plaza INTEGER PRIMARY KEY, estado TEXT NOT NULL, texto TEXT, t INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tiempo (plaza INTEGER NOT NULL, dia TEXT NOT NULL, seg INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (plaza, dia));
CREATE TABLE IF NOT EXISTS dias (proyecto TEXT NOT NULL, dia TEXT NOT NULL, juntos INTEGER NOT NULL DEFAULT 0, pisadas INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (proyecto, dia));
`);
for (const col of ['accion TEXT', "subagentes TEXT NOT NULL DEFAULT '[]'"]) { try { db.exec(`ALTER TABLE sesiones_ia ADD COLUMN ${col}`); } catch {} }
export const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
// Quien escuche (la oficina en directo) recibe cada acción registrada.
export const oyentes = { registrar: null };
// La pizarra de texto libre pasa a ser una nota (una sola vez).
for (const p of db.prepare("SELECT id, pizarra FROM proyectos WHERE pizarra != ''").all()) {
  db.prepare('INSERT INTO notas (proyecto, tipo, titulo, detalle, t) VALUES (?,?,?,?,?)').run(p.id, 'nota', 'Notas anteriores de la pizarra', p.pizarra.trim(), Date.now());
  db.prepare("UPDATE proyectos SET pizarra = '' WHERE id = ?").run(p.id);
}
export const TIPOS_NOTA = { decision: 'Decisión', aviso: 'Aviso', idea: 'Idea', pendiente: 'Pendiente', nota: 'Nota' };

export const PLANES = {
  // Self-hosted: no limits beyond your own machine. The paid plans only apply when STRIPE_SECRET_KEY is set.
  local: { nombre: 'Self-hosted', precio: 0, anual: 0, proyectos: 1000, plazas: 100, segundos: 1800, discoMB: 1000000 },
  gratis: { nombre: 'Gratis', precio: 0, anual: 0, proyectos: 1, plazas: 1, segundos: 120, discoMB: 500 },
  pro: { nombre: 'Pro', precio: 10, anual: 100, proyectos: 10, plazas: 3, segundos: 600, discoMB: 5000 },
  equipo: { nombre: 'Equipo', precio: 19, anual: 190, proyectos: 30, plazas: 10, segundos: 600, discoMB: 20000 },
};

export const ahora = () => Date.now();
export const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const ALFA = 'abcdefghjkmnpqrstuvwxyz23456789';
export function codigoPlaza() { const b = crypto.randomBytes(20); let s = ''; for (const x of b) s += ALFA[x % ALFA.length]; return s; }

export const q1 = (sql, ...a) => db.prepare(sql).get(...a);
export const qa = (sql, ...a) => db.prepare(sql).all(...a);
export const run = (sql, ...a) => db.prepare(sql).run(...a);

// Acepta «coop-XXXX» y «coop-XXXX~chat» (el sufijo identifica el chat de la IA).
export function chatDeCodigo(codigo) { const m = String(codigo || '').trim().toLowerCase().match(/~([a-z0-9]{3,12})$/); return m ? m[1] : null; }
export function plazaPorCodigo(codigo) {
  const c = String(codigo || '').trim().toLowerCase().replace(/~[a-z0-9]{3,12}$/, '').replace(/^coop[-_:\s]*/, '');
  if (!/^[a-z0-9]{16,40}$/.test(c)) return null;
  const p = q1(`SELECT pl.*, pr.nombre AS proyecto_nombre, pr.cuenta AS proyecto_cuenta FROM plazas pl JOIN proyectos pr ON pr.id = pl.proyecto WHERE pl.codigo = ? AND pl.revocada = 0 AND pr.borrado = 0`, c);
  return p || null;
}
export function planDeProyecto(id) {
  const r = q1('SELECT c.plan FROM proyectos p JOIN cuentas c ON c.id = p.cuenta WHERE p.id = ?', id);
  return PLANES[r?.plan] || PLANES.gratis;
}
export function registrar(proyecto, plaza, accion, detalle = '') {
  run('INSERT INTO actividad (proyecto, plaza, accion, detalle, t) VALUES (?,?,?,?,?)', proyecto, plaza ?? null, accion, String(detalle).slice(0, 300), ahora());
  try { oyentes.registrar?.(proyecto, plaza ?? null, accion, String(detalle).slice(0, 300)); } catch {}
}
