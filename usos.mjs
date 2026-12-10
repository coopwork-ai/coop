// Coop — dónde se usa cada código de plaza y aviso si se usa desde dos sitios a la vez.
import { q1, qa, run, ahora } from './db.mjs';
import { enviarAlertaUso, correoListo } from './correo.mjs';
import { traducir } from './ctx.mjs';

const VENTANA = 30 * 60000, ENTRE_CORREOS = 6 * 3600000;
// Las IAs en la nube llaman desde los servidores de su empresa: ahí la IP no distingue personas.
const NUBE = new Set(['Claude', 'ChatGPT', 'Gemini', 'Grok', 'Perplexity']);

export function clienteDe(ua = '', ia = '') {
  const u = String(ua);
  const gw = /^([\w .-]{1,30})\/gateway$/.exec(u); if (gw) return gw[1]; // calls that come through a gateway such as Monid
  if (/claude-code/i.test(u)) return 'Claude Code';
  if (/claude|anthropic/i.test(u)) return 'Claude';
  if (/openai|chatgpt/i.test(u)) return 'ChatGPT';
  if (/cursor/i.test(u)) return 'Cursor';
  if (/gemini|google/i.test(u)) return 'Gemini';
  if (/grok|xai/i.test(u)) return 'Grok';
  if (/codex/i.test(u)) return 'Codex';
  if (/vscode|copilot/i.test(u)) return 'VS Code';
  if (/windsurf|codeium/i.test(u)) return 'Windsurf';
  const base = u.split(/[\/\s]/)[0] || 'desconocido';
  if (/python|curl|node|undici|axios|go-http|java|okhttp|wget|ruby/i.test(base)) return `Script (${base})`;
  return ia ? String(ia).slice(0, 30) : base.slice(0, 30);
}
export function redDe(ip = '') {
  const s = String(ip).replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split('.').slice(0, 3).join('.') + '.x';
  if (s.includes(':')) return s.split(':').slice(0, 3).join(':') + '::/48';
  return '';
}
const hace = (t, l = 'es') => { const s = (ahora() - t) / 1000; return s < 90 ? traducir(l, 't.ahora') : s < 3600 ? traducir(l, 't.min', { n: Math.round(s / 60) }) : traducir(l, 't.h', { n: Math.round(s / 3600) }); };

// Se llama en cada herramienta. ctx = { ua, ip } de la petición HTTP.
export function registrarUso(c, ctx = {}, ia) {
  const cliente = clienteDe(ctx.ua, ia || c.pl.ia);
  const red = NUBE.has(cliente) ? '' : redDe(ctx.ip);
  const huella = `${cliente}|${red}`;
  const t = ahora();
  run(`INSERT INTO usos (plaza, huella, cliente, red, ia, primera, ultima, n) VALUES (?,?,?,?,?,?,?,1)
       ON CONFLICT(plaza, huella) DO UPDATE SET ultima = excluded.ultima, n = n + 1, ia = COALESCE(excluded.ia, ia)`, c.pl.id, huella, cliente, red || null, ia || null, t, t);
  const pl = q1('SELECT alerta_ok, alerta_mail, persona FROM plazas WHERE id = ?', c.pl.id);
  const activos = qa('SELECT * FROM usos WHERE plaza = ? AND ultima > ? AND ultima > ? ORDER BY ultima DESC', c.pl.id, t - VENTANA, pl.alerta_ok || 0);
  if (activos.length < 2 || t - (pl.alerta_mail || 0) < ENTRE_CORREOS) return;
  run('UPDATE plazas SET alerta_mail = ? WHERE id = ?', t, c.pl.id);
  const dueño = q1('SELECT cu.email, cu.idioma FROM proyectos p JOIN cuentas cu ON cu.id = p.cuenta WHERE p.id = ?', c.id);
  if (!dueño?.email || !correoListo() || /@example\.com$/.test(dueño.email)) return;
  enviarAlertaUso(dueño.email, { proyecto: c.pr.nombre, proyectoId: c.id, persona: pl.persona, sitios: activos.map((u) => ({ cliente: u.ia && u.ia !== u.cliente && !NUBE.has(u.cliente) ? `${u.cliente} (${u.ia})` : u.cliente, red: u.red, cuando: hace(u.ultima, dueño.idioma), n: u.n })) }, dueño.idioma || 'es')
    .catch((e) => console.error('alerta uso', e.message));
}

// Para el panel: dónde se ha usado cada plaza y si hay alerta activa.
export function usosDePlaza(pl) {
  const t = ahora();
  const lista = qa('SELECT cliente, red, ia, primera, ultima, n FROM usos WHERE plaza = ? ORDER BY ultima DESC LIMIT 12', pl.id);
  const activos = lista.filter((u) => u.ultima > t - VENTANA && u.ultima > (pl.alerta_ok || 0));
  const recientes = lista.filter((u) => u.ultima > (pl.alerta_ok || 0) && u.ultima > t - 24 * 3600000);
  return { usos: lista, alerta: activos.length >= 2 ? 'ahora' : recientes.length >= 2 ? 'hoy' : null };
}
