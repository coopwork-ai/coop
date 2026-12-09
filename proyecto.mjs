// Coop — project files and running commands in a project's folder.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { ficherosPlantilla } from './plantillas.mjs';
import { ficherosGaleria } from './galeria.mjs';

import { DATOS } from './rutas.mjs';
export const PROY = path.join(DATOS, 'proyectos');
export const ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const SALTAR = new Set(['node_modules', '.git', '.expo', '.next', '.cache', '.home', '.archivos']);
export class Fallo extends Error {}
export const base = (id) => path.join(PROY, id, 'codigo');
export const rel = (id, abs) => path.relative(base(id), abs) || '.';
export const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
export function humano(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }

// Ruta relativa dentro del proyecto, sin escapar por ".." ni por enlaces simbólicos.
export async function rutaSegura(id, r) {
  const b = base(id);
  const abs = path.resolve(b, String(r ?? '.').replace(/^\/+/, '') || '.');
  if (abs !== b && !abs.startsWith(b + path.sep)) throw new Fallo('Ruta fuera del proyecto.');
  let p = abs;
  for (;;) { try { await fsp.lstat(p); break; } catch { if (p === b) break; p = path.dirname(p); } }
  let real;
  try { real = await fsp.realpath(p); } catch { throw new Fallo('Ruta no válida (enlace roto).'); }
  if (real !== b && !real.startsWith(b + path.sep)) throw new Fallo('Ruta fuera del proyecto (enlace).');
  return abs;
}
export async function escribirSeguro(abs, contenido) {
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const fh = await fsp.open(abs, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_NOFOLLOW, 0o664);
  try { await fh.writeFile(contenido); } finally { await fh.close(); }
}
export async function leerSeguro(abs) {
  const fh = await fsp.open(abs, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try { return await fh.readFile(); } finally { await fh.close(); }
}

// How commands run. By default, straight in the project's folder as the user running Coop (inside Docker,
// the container is the boundary). COOP_RUNNER points to your own wrapper instead (for example a systemd-run
// or bubblewrap sandbox): it gets <project> <seconds> [sinred] as arguments and the bash script on stdin.
function lanzar(id, segundos, opts = {}) {
  if (process.env.COOP_RUNNER) return spawn(process.env.COOP_RUNNER, [id, String(segundos), ...(opts.sinRed ? ['sinred'] : [])], { stdio: ['pipe', 'pipe', 'pipe'] });
  const home = path.join(PROY, id, 'home');
  const p = spawn('bash', ['-s'], {
    cwd: base(id), detached: true, stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', HOME: home, LANG: 'C.UTF-8', TERM: 'dumb', CI: '1', npm_config_update_notifier: 'false',
      PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || '', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*' },
  });
  // Time limit: kill the whole process group (the command and anything it started).
  const fin = setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} }, segundos * 1000);
  p.on('close', () => clearTimeout(fin));
  return p;
}

const enMarcha = new Map();
export function enCaja(id, script, segundos = 120, bruto = false, opts = {}) {
  const n = enMarcha.get(id) || 0;
  if (n >= 3) return Promise.reject(new Fallo('Ya hay 3 comandos en marcha en este proyecto. Espera a que terminen.'));
  enMarcha.set(id, n + 1);
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = lanzar(id, segundos, opts);
    let cab = '', cola = '', total = 0; const crudo = []; let tamCrudo = 0;
    const CAB = 4000, COLA = 9000;
    const tomar = (d) => {
      if (bruto) { if (tamCrudo < 90e6) { crudo.push(d); tamCrudo += d.length; } return; }
      const s = d.toString('utf8'); total += s.length;
      if (cab.length < CAB) { const r = CAB - cab.length; cab += s.slice(0, r); cola += s.slice(r); } else cola += s;
      if (cola.length > COLA * 4) cola = cola.slice(-COLA);
    };
    p.stdout.on('data', tomar); p.stderr.on('data', tomar);
    p.on('close', (codigo) => {
      enMarcha.set(id, (enMarcha.get(id) || 1) - 1);
      const tiempo = (Date.now() - t0) / 1000;
      const agotado = tiempo >= segundos - 0.5;
      if (bruto) return resolve({ codigo, salida: Buffer.concat(crudo).toString('utf8'), tiempo, agotado });
      let salida = cab;
      if (cola.length > COLA) salida += `\n… [${total - cab.length - COLA} caracteres omitidos] …\n` + cola.slice(-COLA); else salida += cola;
      resolve({ codigo, salida, tiempo, agotado });
    });
    p.stdin.end(script);
  });
}

// Disco usado (MB), con caché de 2 minutos.
const discoCache = new Map();
export function discoMB(id) {
  const c = discoCache.get(id);
  if (c && Date.now() - c.t < 120000) return Promise.resolve(c.mb);
  return new Promise((resolve) => execFile('du', ['-sm', path.join(PROY, id)], { timeout: 20000 }, (e, out) => {
    const mb = Number(String(out || '').split(/\s/)[0]) || 0; discoCache.set(id, { t: Date.now(), mb }); resolve(mb);
  }));
}
export const olvidarDisco = (id) => discoCache.delete(id);

export async function arbol(dir, prof, max = 400) {
  const out = []; let cortado = false;
  async function rec(d, nivel, pre) {
    let ents; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    ents.sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name));
    for (const e of ents) {
      if (out.length >= max) { cortado = true; return; }
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (SALTAR.has(e.name)) { out.push(`${pre}${e.name}/  (omitido)`); continue; }
        out.push(`${pre}${e.name}/`);
        if (nivel < prof) await rec(full, nivel + 1, pre + '  ');
      } else if (e.isSymbolicLink()) out.push(`${pre}${e.name} -> (enlace)`);
      else { let tam = ''; try { tam = humano((await fsp.stat(full)).size); } catch {} out.push(`${pre}${e.name}  ${tam}`); }
    }
  }
  await rec(dir, 1, '');
  return out.join('\n') + (cortado ? `\n… (lista cortada en ${max} entradas; pide una carpeta concreta)` : '');
}

export function carpetaWeb(id, web) {
  const b = base(id);
  const cands = web ? [web] : ['dist', 'build', 'out', 'public', 'web', '.'];
  for (const c of cands) { const d = path.resolve(b, c); if ((d === b || d.startsWith(b + path.sep)) && fs.existsSync(path.join(d, 'index.html'))) return d; }
  return null;
}

export async function crearCarpetas(id, nombre, plantilla, autor, l = 'es') {
  const d = path.join(PROY, id);
  await fsp.mkdir(path.join(d, 'codigo'), { recursive: true });
  await fsp.mkdir(path.join(d, 'home'), { recursive: true });
  const limpio = String(nombre).replace(/[<>&"`$\\]/g, '');
  const ficheros = String(plantilla).startsWith('g:') ? ficherosGaleria(plantilla.slice(2), limpio, l) || {} : ficherosPlantilla(plantilla, limpio, l);
  for (const [f, txt] of Object.entries(ficheros)) await escribirSeguro(path.join(d, 'codigo', f), txt);
  await escribirSeguro(path.join(d, 'codigo/.gitignore'), 'node_modules/\n.home/\n.archivos/\n');
  await enCaja(id, `git init -q -b main && git add -A && git -c user.name=${q(autor)} -c user.email=coop@localhost commit -q -m 'Proyecto creado'`, 60);
}
