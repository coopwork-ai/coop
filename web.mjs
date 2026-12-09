// Coop — API de la web: entrar con código por correo, planes con Stripe, proyectos y plazas.
import crypto from 'node:crypto';
import { enviarCodigo, correoListo, enviarBienvenida, enviarPagoFallido, enviarInvitacion } from './correo.mjs';
import { bloqueada } from './mcp.mjs';
import { usosDePlaza } from './usos.mjs';
import { abrirVivo, oficina, publicar, ponerEstado, vozAccion, senal, iceServers, guardarDecor } from './vivo.mjs';
import { db, q1, qa, run, ahora, sha, codigoPlaza, PLANES, registrar, TIPOS_NOTA, plazaPorCodigo } from './db.mjs';
import { crearCarpetas, discoMB } from './proyecto.mjs';
import { existeGaleria, indiceGaleria } from './galeria.mjs';
import { urlVista } from './mcp.mjs';
import { base, sitio, urlMcp, idioma, _, CODIGOS } from './ctx.mjs';
import { errorEn } from './errores.mjs';
import { apiProyecto } from './codigo.mjs';
import { ajustes, guardarAjustes, datosResumen, mailResumen, enviarResumen, PLAN_CON_RESUMEN } from './resumen.mjs';

const STRIPE = process.env.STRIPE_SECRET_KEY || '';
const PLAN_INICIAL = STRIPE ? 'gratis' : 'local';
export const MODO_PRUEBA = STRIPE.startsWith('sk_test');

try { db.exec('ALTER TABLE cuentas ADD COLUMN apple_sub TEXT'); } catch {}
const revisor = () => ({ email: String(process.env.COOP_REVIEW_EMAIL || '').toLowerCase(), code: String(process.env.COOP_REVIEW_CODE || '') });

for (const [col, ty] of [['apple_otid', 'TEXT'], ['apple_plan', 'TEXT'], ['apple_periodo', 'TEXT'], ['apple_expira', 'INTEGER'], ['apple_token', 'TEXT'], ['plan_fuente', 'TEXT']]) { try { db.exec(`ALTER TABLE cuentas ADD COLUMN ${col} ${ty}`); } catch {} }
try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS cuentas_apple_otid ON cuentas(apple_otid)'); } catch {}
class E extends Error { constructor(m, s = 400) { super(m); this.s = s; } }

// ---------- utilidades HTTP ----------
function cookies(req) { const o = {}; for (const p of String(req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } return o; }
function ponerCookie(res, nombre, valor, dias) {
  const v = `${nombre}=${encodeURIComponent(valor)}; Path=${base() || '/'}; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.round(dias * 86400)}`;
  const prev = res.getHeader('set-cookie'); res.setHeader('set-cookie', prev ? [].concat(prev, v) : v);
}
function cuentaDe(req) {
  const t = cookies(req).coop_s; if (!t) return null;
  const s = q1('SELECT * FROM sesiones WHERE hash = ? AND expira > ?', sha(t), ahora());
  if (!s) return null;
  if (s.expira - ahora() < 150 * 86400000) run('UPDATE sesiones SET expira = ? WHERE hash = ?', ahora() + 180 * 86400000, s.hash);
  return q1('SELECT * FROM cuentas WHERE id = ?', s.cuenta);
}
// Idioma guardado en la cuenta (para las páginas de la app cuando no hay cookie de idioma).
export function idiomaGuardado(req) {
  const t = cookies(req).coop_s; if (!t) return null;
  return q1('SELECT c.idioma FROM sesiones s JOIN cuentas c ON c.id = s.cuenta WHERE s.hash = ? AND s.expira > ?', sha(t), ahora())?.idioma || null;
}
const json = (res, s, o) => { if (o && idioma() !== 'es' && (o.error || o.aviso)) o = { ...o, ...(o.error ? { error: errorEn(o.error) } : {}), ...(o.aviso ? { aviso: errorEn(o.aviso) } : {}) }; res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

// ---------- Stripe (sin librería) ----------
function form(o, pre = '') {
  const p = [];
  for (const [k, v] of Object.entries(o)) { if (v === undefined || v === null) continue; const kk = pre ? `${pre}[${k}]` : k; if (typeof v === 'object') p.push(form(v, kk)); else p.push(`${encodeURIComponent(kk)}=${encodeURIComponent(v)}`); }
  return p.filter(Boolean).join('&');
}
async function stripe(metodo, ruta, datos) {
  if (!STRIPE) throw new E('Pagos no configurados todavía.', 503);
  const r = await fetch('https://api.stripe.com/v1' + ruta, { method: metodo, headers: { authorization: 'Bearer ' + STRIPE, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': '2024-06-20' }, body: datos ? form(datos) : undefined });
  const j = await r.json();
  if (!r.ok) { console.error('stripe', ruta, j.error?.message); throw new E('Error con el pago: ' + (j.error?.message || r.status), 502); }
  return j;
}
// Moneda de los precios (los de euros de antes se quedan en Stripe sin usarse).
const MONEDA = 'usd';
// Precios por plan y periodo (mensual, o anual con dos meses gratis). El anual cuelga del mismo producto que el mensual.
const precios = {};
async function precioDe(plan, periodo = 'mensual') {
  const k = `${plan}_${periodo}`;
  if (precios[k]) return precios[k];
  const lk = `coop_${plan}_${periodo}_${MONEDA}`;
  const l = await stripe('GET', `/prices?lookup_keys[]=${lk}&active=true`);
  if (l.data[0]) return (precios[k] = l.data[0].id);
  let producto = null;
  // Mismo producto que los demás precios del plan (mensual o en otra moneda).
  const prev = await stripe('GET', `/prices?lookup_keys[]=coop_${plan}_mensual_${MONEDA}&lookup_keys[]=coop_${plan}_mensual&lookup_keys[]=coop_${plan}_anual`);
  producto = prev.data[0]?.product || null;
  if (!producto) producto = (await stripe('POST', '/products', { name: `Coop ${PLANES[plan].nombre}`, metadata: { app: 'coop' } })).id;
  const anual = periodo === 'anual';
  const p = await stripe('POST', '/prices', { product: producto, currency: MONEDA, unit_amount: (anual ? PLANES[plan].anual : PLANES[plan].precio) * 100, recurring: { interval: anual ? 'year' : 'month' }, lookup_key: lk, nickname: anual ? 'Anual' : 'Mensual', metadata: { app: 'coop', plan, periodo } });
  return (precios[k] = p.id);
}
// Idiomas que Stripe muestra en el pago y en el portal.
const LOCALE_STRIPE = { es: 'es', en: 'en', pt: 'pt-BR', fr: 'fr', de: 'de', it: 'it', nl: 'nl', pl: 'pl', sv: 'sv', da: 'da', nb: 'nb', fi: 'fi', cs: 'cs', ro: 'ro', hu: 'hu', el: 'el', tr: 'tr', ru: 'ru', uk: 'auto', ar: 'auto', hi: 'auto', ja: 'ja', ko: 'ko', zh: 'zh', id: 'id', vi: 'vi', th: 'th' };
// Portal de facturación solo de Coop: facturas, tarjeta, datos fiscales y cancelar al final del periodo (los cambios de plan van por la web).
let portalId = null;
async function portalCoop() {
  if (portalId) return portalId;
  const l = await stripe('GET', '/billing_portal/configurations?active=true&limit=100');
  const ya = l.data.find((x) => x.metadata?.app === 'coop');
  if (ya) return (portalId = ya.id);
  const n = await stripe('POST', '/billing_portal/configurations', {
    business_profile: { headline: 'Coop', privacy_policy_url: process.env.COOP_PRIVACY_URL || sitio(), terms_of_service_url: process.env.COOP_TERMS_URL || sitio() },
    features: { invoice_history: { enabled: 'true' }, payment_method_update: { enabled: 'true' }, customer_update: { enabled: 'true', allowed_updates: { 0: 'email', 1: 'address', 2: 'tax_id', 3: 'name' } }, subscription_cancel: { enabled: 'true', mode: 'at_period_end' } },
    metadata: { app: 'coop' },
  });
  return (portalId = n.id);
}
// Al pasar de pruebas a real, los clientes y suscripciones de prueba no existen en la cuenta real: se olvidan (el plan de cada cuenta no se toca).
{
  const modo = MODO_PRUEBA ? 'test' : (STRIPE ? 'live' : '');
  db.exec('CREATE TABLE IF NOT EXISTS ajustes (k TEXT PRIMARY KEY, v TEXT)');
  const antes = q1("SELECT v FROM ajustes WHERE k = 'stripe_modo'")?.v;
  if (modo && antes !== modo) {
    if (antes || modo === 'live') run('UPDATE cuentas SET stripe_cliente = NULL, stripe_sub = NULL');
    run("INSERT INTO ajustes (k, v) VALUES ('stripe_modo', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", modo);
  }
}
const planDePrecio = (precio) => (precio?.lookup_key || '').match(/^coop_(pro|equipo)_(mensual|anual)(?:_[a-z]{3})?$/)?.[1] || null;
const periodoDePrecio = (precio) => (precio?.lookup_key || '').match(/^coop_(?:pro|equipo)_(mensual|anual)(?:_[a-z]{3})?$/)?.[1] || 'mensual';
async function sincronizarStripe(c, forzar = false) {
  if (!c.stripe_sub || (!forzar && ahora() - (c.sub_revisada || 0) < 3600000)) return c;
  try {
    const s = await stripe('GET', `/subscriptions/${c.stripe_sub}`);
    const activa = ['active', 'trialing', 'past_due'].includes(s.status);
    const plan = activa ? (planDePrecio(s.items.data[0]?.price) || c.plan) : 'gratis';
    const periodo = activa ? periodoDePrecio(s.items.data[0]?.price) : 'mensual';
    run('UPDATE cuentas SET plan = ?, periodo = ?, stripe_sub = ?, sub_revisada = ? WHERE id = ?', plan, periodo, activa ? c.stripe_sub : null, ahora(), c.id);
  } catch (e) { console.error('sync', e.message); }
  return q1('SELECT * FROM cuentas WHERE id = ?', c.id);
}

// El plan efectivo es el mayor entre el de Stripe y el de una suscripción de Apple vigente.
const RANGO = { gratis: 0, pro: 1, equipo: 2 };
async function sincronizar(c, forzar = false) {
  c = await sincronizarStripe(c, forzar);
  if (c.apple_plan && c.apple_expira > ahora()) {
    if ((RANGO[c.apple_plan] || 0) > (RANGO[c.plan] || 0)) { run("UPDATE cuentas SET plan = ?, periodo = ?, plan_fuente = 'apple' WHERE id = ?", c.apple_plan, c.apple_periodo || 'mensual', c.id); return q1('SELECT * FROM cuentas WHERE id = ?', c.id); }
  } else if (c.plan_fuente === 'apple') {
    if (c.stripe_sub) run('UPDATE cuentas SET plan_fuente = NULL WHERE id = ?', c.id);
    else run("UPDATE cuentas SET plan = 'gratis', periodo = 'mensual', plan_fuente = NULL WHERE id = ?", c.id);
    return q1('SELECT * FROM cuentas WHERE id = ?', c.id);
  }
  return c;
}

// ---------- webhook de Stripe: los cambios de suscripción llegan al momento ----------
// La cuenta de Stripe es compartida (Open Highlights, webs): solo se atiende lo que lleva metadata.app=coop.
const EVENTOS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed'];
const claveWh = () => `stripe_whsec_${MODO_PRUEBA ? 'test' : 'live'}`;
let secretoWh = q1('SELECT v FROM ajustes WHERE k = ?', claveWh())?.v || process.env.STRIPE_WEBHOOK_SECRET || '';
export async function registrarWebhook() {
  const url = `${process.env.SITIO || ''}/api/stripe/webhook`;
  if (!STRIPE || !/^https:\/\//.test(url)) return;
  try {
    const l = await stripe('GET', '/webhook_endpoints?limit=100');
    const mios = l.data.filter((w) => w.metadata?.app === 'coop');
    const bueno = mios.find((w) => w.url === url && w.status === 'enabled' && EVENTOS.every((e) => w.enabled_events.includes(e)));
    if (bueno && secretoWh) { for (const w of mios) if (w !== bueno) await stripe('DELETE', `/webhook_endpoints/${w.id}`); return; }
    for (const w of mios) await stripe('DELETE', `/webhook_endpoints/${w.id}`); // sin secreto guardado no sirve: se rehace
    const n = await stripe('POST', '/webhook_endpoints', { url, enabled_events: Object.fromEntries(EVENTOS.map((e, i) => [i, e])), api_version: '2024-06-20', description: 'Coop', metadata: { app: 'coop' } });
    secretoWh = n.secret;
    run('INSERT INTO ajustes (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', claveWh(), secretoWh);
    console.log('webhook de Stripe creado', n.id);
  } catch (e) { console.error('webhook', e.message); }
}
export function firmaValida(raw, cabecera, secreto = secretoWh, ahoraS = Math.floor(Date.now() / 1000)) {
  if (!secreto || !cabecera) return false;
  const partes = String(cabecera).split(','), t = Number((partes.find((x) => x.startsWith('t=')) || '').slice(2));
  if (!t || Math.abs(ahoraS - t) > 300) return false;
  const esperado = Buffer.from(crypto.createHmac('sha256', secreto).update(`${t}.`).update(raw).digest('hex'));
  return partes.filter((x) => x.startsWith('v1=')).some((x) => { const b = Buffer.from(x.slice(3)); return b.length === esperado.length && crypto.timingSafeEqual(b, esperado); });
}
// Un correo por factura e intento (Stripe reintenta el cobro varias veces en los días siguientes).
function avisarPagoFallido(c, inv) {
  const k = `aviso_fallo_${inv.id}_${inv.attempt_count || 1}`;
  if (!correoListo() || q1('SELECT 1 FROM ajustes WHERE k = ?', k)) return;
  run('INSERT INTO ajustes (k, v) VALUES (?, ?)', k, String(ahora()));
  const plan = PLANES[c.plan]?.nombre || 'Pro';
  const importe = new Intl.NumberFormat('es-ES', { style: 'currency', currency: (inv.currency || MONEDA).toUpperCase() }).format((inv.amount_due || 0) / 100);
  enviarPagoFallido(c.email, { plan, importe, url: inv.hosted_invoice_url || `${sitio()}/plan` }, c.idioma || 'es')
    .then(() => console.log('aviso de pago fallido a la cuenta', c.id)).catch((e) => console.error('aviso pago', e.message));
}
export async function webhookStripe(req, res, raw) {
  const fin = (s) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(s === 200 ? '{"ok":true}' : '{}'); };
  if (!firmaValida(raw, req.headers['stripe-signature'])) return fin(400);
  let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch { return fin(400); }
  if (!!ev.livemode === MODO_PRUEBA) return fin(200);
  const o = ev.data?.object || {};
  try {
    let c = null;
    if (ev.type === 'checkout.session.completed') {
      if (o.metadata?.app !== 'coop' || o.mode !== 'subscription' || !o.subscription) return fin(200);
      c = q1('SELECT * FROM cuentas WHERE id = ? AND stripe_cliente = ?', Number(o.client_reference_id), o.customer);
      if (c) { run('UPDATE cuentas SET stripe_sub = ? WHERE id = ?', o.subscription, c.id); c.stripe_sub = o.subscription; }
    } else if (ev.type.startsWith('customer.subscription.')) {
      if (o.metadata?.app !== 'coop') return fin(200);
      c = q1('SELECT * FROM cuentas WHERE stripe_sub = ?', o.id);
      if (!c && ev.type !== 'customer.subscription.deleted' && ['active', 'trialing'].includes(o.status)) {
        c = q1('SELECT * FROM cuentas WHERE id = ? AND stripe_cliente = ?', Number(o.metadata.cuenta), o.customer);
        if (c) { run('UPDATE cuentas SET stripe_sub = ? WHERE id = ?', o.id, c.id); c.stripe_sub = o.id; }
      }
    } else if (ev.type.startsWith('invoice.')) {
      if (o.subscription_details?.metadata?.app !== 'coop' && !q1('SELECT 1 FROM cuentas WHERE stripe_sub = ?', o.subscription)) return fin(200);
      c = q1('SELECT * FROM cuentas WHERE stripe_sub = ?', o.subscription);
      if (c && ev.type === 'invoice.payment_failed') avisarPagoFallido(c, o);
    }
    if (c) { await sincronizar(c, true); console.log('stripe', ev.type, 'cuenta', c.id, '→', q1('SELECT plan FROM cuentas WHERE id = ?', c.id)?.plan); }
    fin(200);
  } catch (e) { console.error('webhook', ev.type, e.message); fin(500); } // Stripe lo reintenta
}

// ---------- vistas ----------
export function promptDe(p, plaza) {
  return _('srv.prompt', { proyecto: p.nombre, codigo: plaza.codigo, mcp: urlMcp(), guia: `${sitio()}/${idioma()}/connect` });
}
async function resumenProyecto(p, i, plan, soloPlaza = null) {
  const plazas = qa('SELECT * FROM plazas WHERE proyecto = ? AND revocada = 0 ORDER BY dueño DESC, id', p.id);
  const ult = q1("SELECT a.accion, a.detalle, a.t, pl.persona FROM actividad a LEFT JOIN plazas pl ON pl.id = a.plaza WHERE a.proyecto = ? AND a.accion NOT IN ('leer','ver_ficheros','buscar','historial','tareas','notas','novedades','vista_previa','canal') ORDER BY a.id DESC LIMIT 1", p.id);
  return {
    id: p.id, nombre: p.nombre, creado: p.creado, vista: urlVista(p), pausado: i >= plan.proyectos, disco: await discoMB(p.id), ultima: ult || null,
    turno: q1('SELECT tu.peticion, tu.t_fin, p.persona FROM turnos tu LEFT JOIN plazas p ON p.id = tu.plaza WHERE tu.proyecto = ? ORDER BY tu.id DESC LIMIT 1', p.id) || null,
    abiertas: q1("SELECT COUNT(*) n FROM tareas WHERE proyecto = ? AND estado != 'hecha'", p.id).n,
    encurso: q1("SELECT COUNT(*) n FROM tareas WHERE proyecto = ? AND estado = 'en_curso'", p.id).n,
    plazas: plazas.map((pl, j) => ({ id: pl.id, persona: pl.persona, dueño: !!pl.dueño, ia: pl.ia, ultima_vez: pl.ultima_vez, pausada: j >= plan.plazas,
      ...(soloPlaza == null || soloPlaza === pl.id ? { prompt: promptDe(p, pl), enlace: `${sitio()}/o/${pl.codigo}` } : {}), ...(soloPlaza == null ? { ...usosDePlaza(pl), email: pl.email || '', invitacion: pl.invitacion || null } : { usos: [], alerta: null }) })),
  };
}
async function resumenCuenta(c) {
  const plan = PLANES[c.plan] || PLANES.gratis;
  const proys = qa('SELECT * FROM proyectos WHERE cuenta = ? AND borrado = 0 ORDER BY creado, id', c.id);
  const lista = [];
  for (const [i, p] of proys.entries()) lista.push(await resumenProyecto(p, i, plan));
  const invitaciones = qa(`SELECT pl.id plaza, pl.persona, pr.id proyecto, pr.nombre, cu.nombre dueño FROM plazas pl JOIN proyectos pr ON pr.id = pl.proyecto JOIN cuentas cu ON cu.id = pr.cuenta
    WHERE lower(pl.email) = ? AND pl.invitacion = 'pendiente' AND pl.revocada = 0 AND pr.borrado = 0 AND pr.cuenta != ? ORDER BY pl.id DESC`, c.email.toLowerCase(), c.id);
  const colabora = [];
  for (const pl of qa(`SELECT pl.* FROM plazas pl JOIN proyectos pr ON pr.id = pl.proyecto WHERE pl.cuenta = ? AND pl.invitacion = 'aceptada' AND pl.revocada = 0 AND pr.borrado = 0 AND pr.cuenta != ? ORDER BY pl.id`, c.id, c.id)) {
    const r = await resumenMiembro(pl); colabora.push({ ...r.proyecto, dueñoNombre: q1('SELECT cu.nombre FROM proyectos pr JOIN cuentas cu ON cu.id = pr.cuenta WHERE pr.id = ?', pl.proyecto)?.nombre || '', plazaPropia: pl.id });
  }
  return { invitaciones, colabora, cuenta: { email: c.email, nombre: c.nombre, nombreOk: !!c.nombre_ok, idioma: c.idioma, plan: c.plan, periodo: c.periodo || 'mensual', suscrito: !!c.stripe_sub }, plan, tiposNota: TIPOS_NOTA, planes: PLANES, proyectos: lista, mcp: urlMcp(), modoPrueba: MODO_PRUEBA };
}
// Correo de un invitado: vacío o válido y sin repetir dentro del proyecto.
function correoInvitado(p, v, plazaActual = 0) {
  const email = String(v || '').trim().toLowerCase().slice(0, 120);
  if (!email) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new E('Ese correo no parece válido.');
  if (q1('SELECT 1 FROM plazas WHERE proyecto = ? AND lower(email) = ? AND revocada = 0 AND id != ?', p.id, email, plazaActual)) throw new E('Ese correo ya está invitado en este proyecto.');
  return email;
}
function mandarInvitacion(c, p, email) {
  if (!correoListo()) return;
  const l = q1('SELECT idioma FROM cuentas WHERE lower(email) = ?', email)?.idioma || c.idioma || 'es';
  enviarInvitacion(email, { dueño: c.nombre || c.email.split('@')[0], proyecto: p.nombre, email, url: `${sitio()}/entrar` }, l).catch((e) => console.error('invitación', e.message));
}
// Quien abre su enlace personal con la sesión de su cuenta abierta queda vinculado a esa plaza (ya tenía el enlace: es su sitio).
export function vincularPlaza(req, pl) {
  const c = cuentaDe(req); if (!c || pl.cuenta || q1('SELECT 1 FROM proyectos WHERE id = ? AND cuenta = ?', pl.proyecto, c.id)) return;
  run("UPDATE plazas SET cuenta = ?, invitacion = 'aceptada', email = COALESCE(email, ?) WHERE id = ?", c.id, c.email, pl.id);
}
// Miembro que entra en la web con su enlace personal (/coop/o/<código>): sesión ligada a su plaza.
export function entrarMiembro(res, codigo) {
  const pl = plazaPorCodigo(codigo); if (!pl) return null;
  const t = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sesiones_plaza (hash, plaza, expira) VALUES (?,?,?)', sha(t), pl.id, ahora() + 180 * 86400000);
  ponerCookie(res, 'coop_m', t, 180);
  return pl;
}
function miembroDe(req) {
  const t = cookies(req).coop_m; if (!t) return null;
  const s = q1('SELECT sp.plaza FROM sesiones_plaza sp WHERE sp.hash = ? AND sp.expira > ?', sha(t), ahora()); if (!s) return null;
  return q1('SELECT pl.* FROM plazas pl JOIN proyectos p ON p.id = pl.proyecto WHERE pl.id = ? AND pl.revocada = 0 AND p.borrado = 0', s.plaza) || null;
}
async function resumenMiembro(pl) {
  const p = q1('SELECT * FROM proyectos WHERE id = ?', pl.proyecto);
  const dueño = q1('SELECT * FROM cuentas WHERE id = ?', p.cuenta);
  const plan = PLANES[dueño.plan] || PLANES.gratis;
  const i = qa('SELECT id FROM proyectos WHERE cuenta = ? AND borrado = 0 ORDER BY creado, id', p.cuenta).findIndex((x) => x.id === p.id);
  return { plaza: pl.id, persona: pl.persona, plan, proyecto: await resumenProyecto(p, i, plan, pl.id) };
}
// Quién accede a un proyecto: su dueño (cuenta) o un miembro con su sesión de plaza.
function acceso(req, c, id) {
  const p = q1('SELECT * FROM proyectos WHERE id = ? AND borrado = 0', String(id));
  if (!p) throw new E('Proyecto no encontrado.', 404);
  if (c && p.cuenta === c.id) return { p, dueño: true, plaza: q1('SELECT id FROM plazas WHERE proyecto = ? AND dueño = 1 AND revocada = 0', p.id)?.id ?? null, cuenta: c };
  const inv = c && q1("SELECT * FROM plazas WHERE proyecto = ? AND cuenta = ? AND invitacion = 'aceptada' AND revocada = 0", p.id, c.id);
  if (inv) return { p, dueño: false, plaza: inv.id, cuenta: { nombre: inv.persona, email: c.email } };
  const m = miembroDe(req);
  if (m && m.proyecto === p.id) return { p, dueño: false, plaza: m.id, cuenta: { nombre: m.persona, email: '' } };
  throw new E('No tienes acceso a este proyecto.', 403);
}
function proyectoMio(c, id) {
  const p = q1('SELECT * FROM proyectos WHERE id = ? AND cuenta = ? AND borrado = 0', String(id), c.id);
  if (!p) throw new E('Proyecto no encontrado.', 404);
  return p;
}

// ---------- rutas ----------
export async function api(req, res, ruta, cuerpo) {
  try {
    if ((req.method === 'POST' || req.method === 'PUT') && req.headers['x-coop'] !== '1') throw new E('Petición no válida.', 403);
    const nav = cookies(req).coop_n || '';

    if (ruta === 'login/pedir' && req.method === 'POST') {
      const email = String(cuerpo.email || '').trim().toLowerCase();
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(email)) throw new E('Escribe un correo válido.');
      if (revisor().email && email === revisor().email) return json(res, 200, { ok: true });
      if (bloqueada(email)) return json(res, 200, { ok: true }); // cuenta suspendida: se responde igual, sin enviar nada
      let n = nav; if (!/^[a-f0-9]{32}$/.test(n)) { n = crypto.randomBytes(16).toString('hex'); ponerCookie(res, 'coop_n', n, 365); }
      const prev = q1('SELECT * FROM codigos_login WHERE email = ?', email);
      const enVentana = prev && ahora() - prev.ventana < 3600000;
      if (enVentana && prev.enviados >= 5) throw new E('Has pedido demasiados códigos. Espera una hora.', 429);
      const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      run(`INSERT INTO codigos_login (email, hash, expira, intentos, navegador, enviados, ventana) VALUES (?,?,?,0,?,1,?)
        ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, expira = excluded.expira, intentos = 0, navegador = excluded.navegador,
        enviados = CASE WHEN ? THEN codigos_login.enviados + 1 ELSE 1 END, ventana = CASE WHEN ? THEN codigos_login.ventana ELSE excluded.ventana END`,
        email, sha(codigo + email), ahora() + 600000, n, ahora(), enVentana ? 1 : 0, enVentana ? 1 : 0);
      if (!correoListo()) { console.log(`\n  Coop login code for ${email}: ${codigo}  (set SMTP_HOST to send it by email)\n`); return json(res, 200, { ok: true }); }
      await enviarCodigo(email, codigo, String(req.headers['user-agent'] || ''), idioma());
      return json(res, 200, { ok: true });
    }
    if (ruta === 'login/entrar' && req.method === 'POST') {
      const email = String(cuerpo.email || '').trim().toLowerCase();
      const rev = revisor(); const esRevisor = !!rev.email && !!rev.code && email === rev.email;
      if (esRevisor) { if (String(cuerpo.codigo || '').replace(/\D/g, '') !== rev.code) throw new E('Código incorrecto.'); }
      else {
        const c = q1('SELECT * FROM codigos_login WHERE email = ?', email);
        if (!c || c.expira < ahora() || c.navegador !== nav) throw new E('El código ha caducado. Pide otro.');
        if (c.intentos >= 5) throw new E('Demasiados intentos. Pide otro código.', 429);
        if (sha(String(cuerpo.codigo || '').replace(/\D/g, '') + email) !== c.hash) { run('UPDATE codigos_login SET intentos = intentos + 1 WHERE email = ?', email); throw new E('Código incorrecto.'); }
        run('DELETE FROM codigos_login WHERE email = ?', email);
      }
      const lg = CODIGOS.includes(idioma()) ? idioma() : 'es';
      let cu = q1('SELECT * FROM cuentas WHERE email = ?', email);
      if (!cu) {
        run('INSERT INTO cuentas (email, nombre, idioma, plan) VALUES (?, ?, ?, ?)', email, email.split('@')[0].slice(0, 40), lg, PLAN_INICIAL); cu = q1('SELECT * FROM cuentas WHERE email = ?', email);
        if (correoListo()) enviarBienvenida(email, lg).catch((e) => console.error('bienvenida', e.message));
      }
      const t = crypto.randomBytes(32).toString('base64url');
      run('INSERT INTO sesiones (hash, cuenta, expira) VALUES (?,?,?)', sha(t), cu.id, ahora() + 180 * 86400000);
      ponerCookie(res, 'coop_s', t, 180);
      return json(res, 200, { ok: true });
    }


    let c = cuentaDe(req);
    let m;
    if (ruta === 'galeria' && req.method === 'GET') return json(res, 200, indiceGaleria());
    if (ruta === 'yo' && req.method === 'GET') {
      const mb = miembroDe(req); const miembro = mb ? await resumenMiembro(mb) : null;
      if (!c) return json(res, 200, { cuenta: null, planes: PLANES, modoPrueba: MODO_PRUEBA, tiposNota: TIPOS_NOTA, mcp: urlMcp(), miembro });
      c = await sincronizar(c); return json(res, 200, { ...(await resumenCuenta(c)), miembro: miembro && !q1('SELECT 1 FROM proyectos WHERE id = ? AND cuenta = ?', miembro.proyecto.id, c.id) ? miembro : null });
    }
    if (ruta === 'salir-miembro' && req.method === 'POST') { const t = cookies(req).coop_m; if (t) run('DELETE FROM sesiones_plaza WHERE hash = ?', sha(t)); ponerCookie(res, 'coop_m', '', 0); return json(res, 200, { ok: true }); }
    // ---- rutas de proyecto: dueño o miembro ----
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)\/(vivo|oficina|canal|estado|voz|senal|turn|decor)$/))) {
      const a = acceso(req, c, m[1]);
      if (m[2] === 'vivo' && req.method === 'GET') return abrirVivo(req, res, a.p.id, a.plaza);
      if (m[2] === 'oficina' && req.method === 'GET') return json(res, 200, oficina(a.p.id, a.plaza));
      if (m[2] === 'turn' && req.method === 'GET') return json(res, 200, iceServers(a.plaza));
      if (m[2] === 'decor' && req.method === 'POST') { if (!a.plaza) throw new E('No tienes puesto en este proyecto.', 403); if (!guardarDecor(a.p.id, a.plaza, cuerpo)) throw new E('No se pudo guardar la decoración.'); return json(res, 200, { ok: true }); }
      if (m[2] === 'canal' && req.method === 'POST') { const tx = String(cuerpo.texto || '').trim().slice(0, 2000); if (!tx) throw new E('Escribe algo.'); publicar(a.p.id, a.plaza, 'persona', tx); return json(res, 200, { ok: true }); }
      if (m[2] === 'estado' && req.method === 'POST') { const e = ['dentro', 'fuera', 'ocupado'].includes(cuerpo.estado) ? cuerpo.estado : 'dentro'; ponerEstado(a.p.id, a.plaza, e, String(cuerpo.texto || '').slice(0, 80)); if (e === 'fuera') publicar(a.p.id, a.plaza, 'evento', cuerpo.texto ? `@cv.seVaTexto ${JSON.stringify({ texto: String(cuerpo.texto).slice(0, 80) })}` : '@cv.seVa {}'); else if (cuerpo.volver) publicar(a.p.id, a.plaza, 'evento', '@cv.vuelto {}'); return json(res, 200, { ok: true }); }
      if (m[2] === 'voz' && req.method === 'POST') { const ac = ['entrar', 'salir', 'cambiar'].includes(cuerpo.accion) ? cuerpo.accion : 'cambiar'; const dentro = vozAccion(a.p.id, a.plaza, ac, { silenciado: cuerpo.silenciado, pantalla: cuerpo.pantalla }); return json(res, 200, { ok: true, dentro, yo: a.plaza }); }
      if (m[2] === 'senal' && req.method === 'POST') { if (JSON.stringify(cuerpo.datos || {}).length > 60000) throw new E('Señal demasiado grande.'); senal(a.p.id, a.plaza, cuerpo.para, cuerpo.datos); return json(res, 200, { ok: true }); }
    }
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)$/)) && req.method === 'GET') {
      const { p } = acceso(req, c, m[1]);
      const tareas = qa('SELECT t.id, t.titulo, t.detalle, t.estado, t.actualizada, p.persona FROM tareas t LEFT JOIN plazas p ON p.id = t.plaza WHERE t.proyecto = ? ORDER BY t.id DESC LIMIT 200', p.id);
      const notas = qa('SELECT n.id, n.tipo, n.titulo, n.detalle, n.t, p.persona FROM notas n LEFT JOIN plazas p ON p.id = n.plaza WHERE n.proyecto = ? AND n.borrada = 0 ORDER BY n.id DESC LIMIT 200', p.id);
      const actividad = qa('SELECT a.id, a.accion, a.detalle, a.t, a.turno, p.persona FROM actividad a LEFT JOIN plazas p ON p.id = a.plaza WHERE a.proyecto = ? ORDER BY a.id DESC LIMIT 800', p.id);
      const turnos = qa('SELECT tu.id, tu.peticion, tu.hecho, tu.t_inicio, tu.t_fin, p.persona, p.ia FROM turnos tu LEFT JOIN plazas p ON p.id = tu.plaza WHERE tu.proyecto = ? ORDER BY tu.id DESC LIMIT 80', p.id);
      return json(res, 200, { tareas, notas, actividad, turnos });
    }
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)\/(tareas|notas)$/)) && req.method === 'POST') {
      const a = acceso(req, c, m[1]); const p = a.p; const yo = { id: a.plaza };
      const titulo = String(cuerpo.titulo || '').trim().slice(0, 120); if (titulo.length < 2) throw new E('Escribe un título.');
      const detalle = String(cuerpo.detalle || '').trim().slice(0, 4000);
      if (m[2] === 'tareas') { run('INSERT INTO tareas (proyecto, titulo, detalle, estado, creada_por, actualizada) VALUES (?,?,?,?,?,?)', p.id, titulo, detalle, 'pendiente', yo?.id ?? null, ahora()); registrar(p.id, null, 'tarea_nueva', titulo); }
      else { const tipo = TIPOS_NOTA[cuerpo.tipo] ? cuerpo.tipo : 'nota'; run('INSERT INTO notas (proyecto, plaza, tipo, titulo, detalle, t) VALUES (?,?,?,?,?,?)', p.id, yo?.id ?? null, tipo, titulo.slice(0, 90), detalle, ahora()); registrar(p.id, null, 'nota_nueva', titulo); }
      return json(res, 200, { ok: true });
    }
    if ((m = ruta.match(/^(tareas|notas)\/(\d+)$/)) && req.method === 'POST') {
      const tabla = m[1];
      const fila = q1(`SELECT x.* FROM ${tabla} x WHERE x.id = ?`, Number(m[2]));
      if (!fila) throw new E('No encontrado.', 404);
      acceso(req, c, fila.proyecto);
      if (tabla === 'notas') { if (cuerpo.borrar) { run('UPDATE notas SET borrada = 1 WHERE id = ?', fila.id); registrar(fila.proyecto, null, 'nota_borrar', '#' + fila.id); } }
      else if (cuerpo.borrar) { run('DELETE FROM tareas WHERE id = ?', fila.id); registrar(fila.proyecto, null, 'tarea_borrada', fila.titulo); }
      else if (['pendiente', 'en_curso', 'hecha'].includes(cuerpo.estado)) { run('UPDATE tareas SET estado = ?, plaza = CASE WHEN ? = \'pendiente\' THEN NULL ELSE plaza END, actualizada = ? WHERE id = ?', cuerpo.estado, cuerpo.estado, ahora(), fila.id); registrar(fila.proyecto, null, 'tarea_actualizar', `«${fila.titulo}» → ${cuerpo.estado.replace('_', ' ')}`); }
      return json(res, 200, { ok: true });
    }
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)\/(codigo|archivos)\/([a-z]+)$/))) {
      const a = acceso(req, c, m[1]);
      return apiProyecto(req, res, a.p, a.cuenta, m[2], m[3], cuerpo);
    }
    if (!c) throw new E('Tienes que entrar.', 401);

    if (ruta === 'resumenes' || ruta === 'resumenes/prueba') {
      const permitido = PLAN_CON_RESUMEN(c.plan);
      if (ruta === 'resumenes/prueba' && req.method === 'POST') {
        if (!permitido) throw new E('Los resúmenes por correo son de los planes Pro y Equipo.', 403);
        if (!correoListo()) throw new E('El correo no está configurado.', 503);
        await enviarResumen(c, true); return json(res, 200, { ok: true, email: c.email });
      }
      if (req.method === 'POST') { if (!permitido && cuerpo.activo) throw new E('Los resúmenes por correo son de los planes Pro y Equipo.', 403); guardarAjustes(c.id, cuerpo); }
      const cfg = ajustes(c.id);
      const vista = mailResumen(c, datosResumen(c, cfg));
      return json(res, 200, { ajustes: cfg, permitido, email: c.email, proyectos: qa('SELECT id, nombre FROM proyectos WHERE cuenta = ? AND borrado = 0 ORDER BY creado, id', c.id), vista: { asunto: vista.subject, html: vista.html } });
    }
    if (ruta === 'idioma' && req.method === 'POST') { const l = String(cuerpo.idioma || ''); if (CODIGOS.includes(l)) run('UPDATE cuentas SET idioma = ? WHERE id = ?', l, c.id); return json(res, 200, { ok: true }); }
    if (ruta === 'salir' && req.method === 'POST') { run('DELETE FROM sesiones WHERE hash = ?', sha(cookies(req).coop_s)); ponerCookie(res, 'coop_s', '', 0); return json(res, 200, { ok: true }); }
    if (ruta === 'nombre' && req.method === 'POST') { const n = String(cuerpo.nombre || '').trim().slice(0, 40); if (!n) throw new E('Escribe un nombre.'); run('UPDATE cuentas SET nombre = ?, nombre_ok = 1 WHERE id = ?', n, c.id); run('UPDATE plazas SET persona = ? WHERE dueño = 1 AND proyecto IN (SELECT id FROM proyectos WHERE cuenta = ?)', n, c.id); return json(res, 200, { ok: true }); }

    // Borrado de la cuenta (lo exige Apple dentro de la app): cancela la suscripción, cierra proyectos y plazas y anonimiza la cuenta.
    if (ruta === 'cuenta/borrar' && req.method === 'POST') {
      if (String(cuerpo.confirmar || '').trim().toLowerCase() !== c.email.toLowerCase()) throw new E('Escribe tu correo para confirmar.');
      if (c.stripe_sub) {
        try { await stripe('DELETE', `/subscriptions/${c.stripe_sub}`); }
        catch (e) { if (!/No such subscription/i.test(String(e.message))) throw new E('No se pudo cancelar tu suscripción. Inténtalo de nuevo.', 502); }
      }
      const correo = c.email.toLowerCase();
      db.exec('BEGIN');
      try {
        run('UPDATE plazas SET revocada = 1 WHERE proyecto IN (SELECT id FROM proyectos WHERE cuenta = ?)', c.id);
        run('UPDATE proyectos SET borrado = 1 WHERE cuenta = ?', c.id);
        run('UPDATE plazas SET revocada = 1 WHERE cuenta = ?', c.id);
        run("UPDATE plazas SET email = NULL, invitacion = NULL WHERE lower(email) = ?", correo);
        run('DELETE FROM reservas WHERE plaza IN (SELECT id FROM plazas WHERE revocada = 1)');
        run('DELETE FROM sesiones WHERE cuenta = ?', c.id);
        run('DELETE FROM codigos_login WHERE email = ?', correo);
        run('DELETE FROM resumenes WHERE cuenta = ?', c.id);
        run("UPDATE cuentas SET email = ?, nombre = '', plan = 'gratis', stripe_sub = NULL, apple_sub = NULL WHERE id = ?", `borrada-${c.id}@coopwork.invalid`, c.id);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      console.log('cuenta borrada', c.id);
      ponerCookie(res, 'coop_s', '', 0);
      return json(res, 200, { ok: true });
    }
    if (ruta === 'proyectos' && req.method === 'POST') {
      const plan = PLANES[c.plan] || PLANES.gratis;
      const n = q1('SELECT COUNT(*) n FROM proyectos WHERE cuenta = ? AND borrado = 0', c.id).n;
      if (n >= plan.proyectos) throw new E(`Tu plan ${plan.nombre} permite ${plan.proyectos} proyecto(s). Mejora el plan para crear más.`);
      const nombre = String(cuerpo.nombre || '').trim().slice(0, 60); if (!nombre) throw new E('Ponle nombre al proyecto.');
      const pg = String(cuerpo.plantilla || ''), plantilla = ['vacio', 'web', 'app', 'juego', 'documento'].includes(pg) ? pg : pg.startsWith('g:') && existeGaleria(pg.slice(2)) ? pg : 'web';
      const slug = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'proyecto';
      const id = `${slug}-${crypto.randomBytes(3).toString('hex')}`;
      run('INSERT INTO proyectos (id, nombre, cuenta, ver_clave) VALUES (?,?,?,?)', id, nombre, c.id, crypto.randomBytes(9).toString('base64url'));
      run('INSERT INTO plazas (proyecto, persona, codigo, dueño) VALUES (?,?,?,1)', id, c.nombre || c.email.split('@')[0], codigoPlaza());
      await crearCarpetas(id, nombre, plantilla, c.nombre || 'Coop', idioma());
      const corto = plantilla.startsWith('g:') ? 'gal' : { documento: 'doc' }[plantilla] || plantilla;
      if (plantilla !== 'vacio') for (const n of [1, 2, 3]) run('INSERT INTO tareas (proyecto, titulo, actualizada) VALUES (?,?,?)', id, _(`tpl.${corto}.${n}`), ahora() + n);
      registrar(id, null, 'crear', nombre);
      return json(res, 200, { ok: true, id });
    }
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)\/plazas$/)) && req.method === 'POST') {
      const p = proyectoMio(c, m[1]); const plan = PLANES[c.plan] || PLANES.gratis;
      const n = q1('SELECT COUNT(*) n FROM plazas WHERE proyecto = ? AND revocada = 0', p.id).n;
      if (n >= plan.plazas) throw new E(plan.plazas === 1 ? 'El plan Gratis es solo para ti. Con Pro puedes trabajar con 3 personas y con Equipo con 10.' : `Tu plan ${plan.nombre} permite ${plan.plazas} personas por proyecto.`);
      const persona = String(cuerpo.persona || '').trim().slice(0, 40); if (!persona) throw new E('Escribe el nombre de la persona.');
      const email = correoInvitado(p, cuerpo.email);
      const nueva = run('INSERT INTO plazas (proyecto, persona, codigo, email, invitacion) VALUES (?,?,?,?,?)', p.id, persona, codigoPlaza(), email || null, email ? 'pendiente' : null);
      registrar(p.id, null, 'nueva plaza', persona);
      if (email) mandarInvitacion(c, p, email);
      return json(res, 200, { ok: true, id: Number(nueva.lastInsertRowid) });
    }
    if ((m = ruta.match(/^plazas\/(\d+)\/correo$/)) && req.method === 'POST') {
      const pl = q1('SELECT pl.* FROM plazas pl JOIN proyectos p ON p.id = pl.proyecto WHERE pl.id = ? AND p.cuenta = ? AND pl.revocada = 0 AND pl.dueño = 0', Number(m[1]), c.id);
      if (!pl) throw new E('Plaza no encontrada.', 404);
      const p = q1('SELECT * FROM proyectos WHERE id = ?', pl.proyecto);
      const email = correoInvitado(p, cuerpo.email, pl.id);
      const mismo = email && email === String(pl.email || '').toLowerCase();
      if (!mismo) run('UPDATE plazas SET email = ?, invitacion = ?, cuenta = NULL WHERE id = ?', email || null, email ? 'pendiente' : null, pl.id);
      else if (pl.invitacion !== 'aceptada') run("UPDATE plazas SET invitacion = 'pendiente' WHERE id = ?", pl.id);
      if (email && pl.invitacion !== 'aceptada' || email && !mismo) mandarInvitacion(c, p, email);
      return json(res, 200, { ok: true });
    }
    if ((m = ruta.match(/^invitaciones\/(\d+)\/(aceptar|rechazar)$/)) && req.method === 'POST') {
      const pl = q1("SELECT pl.* FROM plazas pl JOIN proyectos p ON p.id = pl.proyecto WHERE pl.id = ? AND lower(pl.email) = ? AND pl.invitacion = 'pendiente' AND pl.revocada = 0 AND p.borrado = 0", Number(m[1]), c.email.toLowerCase());
      if (!pl) throw new E('Esta invitación ya no está disponible.', 404);
      if (m[2] === 'aceptar') { run("UPDATE plazas SET invitacion = 'aceptada', cuenta = ? WHERE id = ?", c.id, pl.id); registrar(pl.proyecto, pl.id, 'invitación aceptada', pl.persona); }
      else { run("UPDATE plazas SET invitacion = 'rechazada', cuenta = NULL WHERE id = ?", pl.id); registrar(pl.proyecto, null, 'invitación rechazada', pl.persona); }
      return json(res, 200, { ok: true, proyecto: pl.proyecto });
    }
    if ((m = ruta.match(/^plazas\/(\d+)\/(regenerar|quitar|alerta-ok)$/)) && req.method === 'POST') {
      const pl = q1('SELECT pl.* FROM plazas pl JOIN proyectos p ON p.id = pl.proyecto WHERE pl.id = ? AND p.cuenta = ? AND pl.revocada = 0', Number(m[1]), c.id);
      if (!pl) throw new E('Plaza no encontrada.', 404);
      if (m[2] === 'quitar') { if (pl.dueño) throw new E('Tu propia plaza no se puede quitar; puedes regenerar su código.'); run('UPDATE plazas SET revocada = 1 WHERE id = ?', pl.id); run('DELETE FROM reservas WHERE plaza = ?', pl.id); registrar(pl.proyecto, null, 'plaza quitada', pl.persona); }
      else if (m[2] === 'alerta-ok') { run('UPDATE plazas SET alerta_ok = ? WHERE id = ?', ahora(), pl.id); }
      else { run('UPDATE plazas SET codigo = ?, alerta_ok = ? WHERE id = ?', codigoPlaza(), ahora(), pl.id); run('DELETE FROM usos WHERE plaza = ?', pl.id); registrar(pl.proyecto, null, 'código regenerado', pl.persona); }
      return json(res, 200, { ok: true });
    }
    if ((m = ruta.match(/^proyectos\/([a-z0-9-]+)\/borrar$/)) && req.method === 'POST') {
      const p = proyectoMio(c, m[1]);
      if (String(cuerpo.confirmar || '') !== p.nombre) throw new E('Escribe el nombre exacto del proyecto para confirmar.');
      run('UPDATE proyectos SET borrado = 1 WHERE id = ?', p.id); run('UPDATE plazas SET revocada = 1 WHERE proyecto = ?', p.id);
      return json(res, 200, { ok: true });
    }

    if (ruta === 'pago/plan' && req.method === 'POST') {
      const plan = String(cuerpo.plan || '');
      if (!['pro', 'equipo', 'gratis'].includes(plan)) throw new E('Plan no válido.');
      const periodo = cuerpo.periodo === 'anual' ? 'anual' : 'mensual';
      const volver = /^[a-z0-9][a-z0-9-]{1,40}$/.test(String(cuerpo.volver || '')) && q1('SELECT 1 FROM proyectos WHERE id = ? AND cuenta = ?', cuerpo.volver, c.id) ? cuerpo.volver : '';
      if (c.stripe_sub) {
        const s = await stripe('GET', `/subscriptions/${c.stripe_sub}`);
        if (plan === 'gratis') { await stripe('POST', `/subscriptions/${c.stripe_sub}`, { cancel_at_period_end: 'true' }); return json(res, 200, { ok: true, aviso: 'Tu suscripción se cancelará al final del periodo pagado.' }); }
        const precio = await precioDe(plan, periodo);
        if (s.items.data[0]?.price?.id === precio && !s.cancel_at_period_end) return json(res, 200, { ok: true });
        await stripe('POST', `/subscriptions/${c.stripe_sub}`, { cancel_at_period_end: 'false', proration_behavior: 'always_invoice', payment_behavior: 'pending_if_incomplete', items: { 0: { id: s.items.data[0].id, price: precio } }, metadata: { app: 'coop', plan, periodo } });
        await sincronizar(c, true);
        return json(res, 200, { ok: true });
      }
      if (plan === 'gratis') return json(res, 200, { ok: true });
      if (!c.stripe_cliente) { const cl = await stripe('POST', '/customers', { email: c.email, metadata: { app: 'coop', cuenta: c.id } }); run('UPDATE cuentas SET stripe_cliente = ? WHERE id = ?', cl.id, c.id); c.stripe_cliente = cl.id; }
      const s = await stripe('POST', '/checkout/sessions', {
        mode: 'subscription', customer: c.stripe_cliente, client_reference_id: String(c.id), line_items: { 0: { price: await precioDe(plan, periodo), quantity: 1 } },
        success_url: `${sitio()}/api/pago/vuelta?s={CHECKOUT_SESSION_ID}${volver ? '&v=' + volver : ''}`, cancel_url: volver ? `${sitio()}/p/${volver}#equipo` : `${sitio()}/plan`, locale: LOCALE_STRIPE[idioma()] || 'auto', allow_promotion_codes: 'true',
        tax_id_collection: { enabled: 'true' }, billing_address_collection: 'auto', customer_update: { address: 'auto', name: 'auto' },
        metadata: { app: 'coop', cuenta: c.id, plan, periodo }, subscription_data: { metadata: { app: 'coop', cuenta: c.id, plan, periodo } },
      });
      return json(res, 200, { url: s.url });
    }
    if (ruta === 'pago/vuelta' && req.method === 'GET') {
      const sid = new URL(req.url, 'http://x').searchParams.get('s') || '';
      if (/^cs_[A-Za-z0-9_]+$/.test(sid)) {
        const s = await stripe('GET', `/checkout/sessions/${sid}`);
        if (s.status === 'complete' && s.metadata?.app === 'coop' && s.client_reference_id === String(c.id) && s.subscription) {
          run('UPDATE cuentas SET stripe_sub = ?, sub_revisada = 0 WHERE id = ?', s.subscription, c.id);
          await sincronizar(q1('SELECT * FROM cuentas WHERE id = ?', c.id), true);
        }
      }
      const v = new URL(req.url, 'http://x').searchParams.get('v') || '';
      res.writeHead(302, { location: /^[a-z0-9][a-z0-9-]{1,40}$/.test(v) ? `${sitio()}/p/${v}?pago=ok#equipo` : `${sitio()}/panel?pago=ok` }); return res.end();
    }
    if (ruta === 'pago/portal' && req.method === 'POST') {
      if (!c.stripe_cliente) throw new E('Aún no tienes pagos.');
      const s = await stripe('POST', '/billing_portal/sessions', { customer: c.stripe_cliente, return_url: `${sitio()}/panel`, configuration: await portalCoop(), locale: LOCALE_STRIPE[idioma()] || 'auto' });
      return json(res, 200, { url: s.url });
    }
    throw new E('No encontrado.', 404);
  } catch (e) {
    if (e instanceof E) return json(res, e.s, { error: e.message });
    console.error('api', ruta, e); return json(res, 500, { error: 'Error interno.' });
  }
}

// ---------- panel de administración (solo correos de COOP_ADMINS) ----------
const ADMINS = () => String(process.env.COOP_ADMINS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
export const esAdmin = (req) => { const c = cuentaDe(req); return c && ADMINS().includes(c.email.toLowerCase()) ? c : null; };
let cacheFacturas = { t: 0, mes: '', datos: null };
async function facturasDelMes() {
  const d = new Date(), mes = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  if (cacheFacturas.datos && cacheFacturas.mes === mes && ahora() - cacheFacturas.t < 300000) return cacheFacturas.datos;
  const desde = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  const todas = []; let tras = '';
  for (let i = 0; i < 10; i++) {
    const r = await stripe('GET', `/invoices?limit=100&created[gte]=${desde}${tras ? '&starting_after=' + tras : ''}`);
    todas.push(...r.data); if (!r.has_more) break; tras = r.data.at(-1).id;
  }
  const subs = new Set(qa('SELECT stripe_sub FROM cuentas WHERE stripe_sub IS NOT NULL').map((x) => x.stripe_sub));
  const mias = todas.filter((f) => f.subscription_details?.metadata?.app === 'coop' || subs.has(f.subscription));
  cacheFacturas = { t: ahora(), mes, datos: mias };
  return mias;
}
export async function paginaAdmin(req, res) {
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (n) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: MONEDA.toUpperCase(), maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const cuando = (t) => { if (!t) return '—'; const m = Math.round((ahora() - t) / 60000); return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
  const semana = ahora() - 7 * 86400000;
  const cuentas = qa(`SELECT c.*, (SELECT COUNT(*) FROM proyectos p WHERE p.cuenta = c.id AND p.borrado = 0) AS nproy,
    (SELECT MAX(a.t) FROM actividad a JOIN proyectos p ON p.id = a.proyecto WHERE p.cuenta = c.id) AS ultima FROM cuentas c ORDER BY c.id DESC`);
  const proys = qa(`SELECT p.id, p.nombre, p.creado, c.email, (SELECT COUNT(*) FROM plazas z WHERE z.proyecto = p.id AND z.revocada = 0) AS personas,
    (SELECT COUNT(*) FROM actividad a WHERE a.proyecto = p.id AND a.t > ?) AS acc7, (SELECT MAX(t) FROM actividad a WHERE a.proyecto = p.id) AS ultima
    FROM proyectos p JOIN cuentas c ON c.id = p.cuenta WHERE p.borrado = 0 ORDER BY ultima DESC NULLS LAST`, semana);
  const deP = cuentas.filter((c) => c.stripe_sub);
  const mrr = deP.reduce((s, c) => s + (c.periodo === 'anual' ? (PLANES[c.plan]?.anual || 0) / 12 : PLANES[c.plan]?.precio || 0), 0);
  let facturas = [], errorStripe = '';
  try { facturas = STRIPE ? await facturasDelMes() : []; } catch (x) { errorStripe = x.message; }
  const cobrado = facturas.filter((f) => f.status === 'paid').reduce((s, f) => s + f.amount_paid, 0) / 100;
  const pendiente = facturas.filter((f) => f.status === 'open').reduce((s, f) => s + f.amount_due, 0) / 100;
  const nuevas7 = cuentas.filter((c) => new Date(c.creado + 'Z').getTime() > semana).length;
  const activos = proys.filter((p) => p.acc7 > 0).length;
  const personas7 = q1('SELECT COUNT(*) n FROM plazas WHERE revocada = 0 AND ultima_vez > ?', semana).n;
  const porPlan = (k) => cuentas.filter((c) => c.plan === k).length;
  const correoDe = Object.fromEntries(cuentas.filter((c) => c.stripe_cliente).map((c) => [c.stripe_cliente, c.email]));
  const kpi = (t, v, d = '') => `<div class="k"><span>${t}</span><b>${v}</b>${d ? `<small>${d}</small>` : ''}</div>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Admin · Coop</title>
<style>:root{--bg:#f6f6f3;--papel:#fff;--tinta:#141417;--suave:#66666e;--linea:#e6e5df;--acento:#15775a;--aviso:#b0560a}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--papel:#1b1b1e;--tinta:#ececef;--suave:#a0a0a8;--linea:#2c2c31;--acento:#4cc496;--aviso:#e59a4c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tinta);font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:28px 16px 60px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:34px 0 10px}p.s{color:var(--suave);margin:0}
.ks{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-top:20px}.k{background:var(--papel);border:1px solid var(--linea);border-radius:12px;padding:14px}
.k span{display:block;color:var(--suave);font-size:12.5px}.k b{display:block;font-size:24px;letter-spacing:-.5px;margin-top:2px}.k small{color:var(--suave)}
.t{background:var(--papel);border:1px solid var(--linea);border-radius:12px;overflow-x:auto}table{width:100%;border-collapse:collapse;min-width:640px}
th,td{text-align:left;padding:9px 12px;border-top:1px solid var(--linea);white-space:nowrap}th{border-top:0;color:var(--suave);font-weight:600;font-size:12.5px}
td.n,th.n{text-align:right}.pl{display:inline-block;padding:1px 8px;border-radius:99px;border:1px solid var(--linea);font-size:12px}.pl.pro,.pl.equipo{border-color:var(--acento);color:var(--acento)}
.av{color:var(--aviso)}a{color:inherit}</style></head><body><main>
<h1>Coop · administración</h1><p class="s">${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' })}${MODO_PRUEBA ? ' · <b class="av">Stripe en modo prueba</b>' : ''}</p>
<div class="ks">
${kpi('Ingresos del mes', eur(cobrado), pendiente ? `<span class="av">${eur(pendiente)} pendiente</span>` : `${facturas.filter((f) => f.status === 'paid').length} facturas cobradas`)}
${kpi('Ingreso mensual recurrente', eur(Math.round(mrr * 100) / 100), `${deP.length} suscripciones`)}
${kpi('Cuentas', cuentas.length, `${nuevas7} nuevas esta semana`)}
${kpi('Por plan', `${porPlan('pro')} · ${porPlan('equipo')}`, `Pro · Equipo · ${porPlan('gratis')} gratis`)}
${kpi('Proyectos activos', activos, `de ${proys.length} · últimos 7 días`)}
${kpi('Personas activas', personas7, 'últimos 7 días')}
</div>
${errorStripe ? `<p class="av">No pude leer Stripe: ${e(errorStripe)}</p>` : ''}
<h2>Cuentas</h2><div class="t"><table><tr><th>Correo</th><th>Plan</th><th>Pago</th><th>Idioma</th><th class="n">Proyectos</th><th>Alta</th><th>Última actividad</th></tr>
${cuentas.map((c) => `<tr><td>${e(c.email)}</td><td><span class="pl ${e(c.plan)}">${e(PLANES[c.plan]?.nombre || c.plan)}</span></td><td>${c.stripe_sub ? (c.periodo === 'anual' ? 'Anual' : 'Mensual') : c.plan !== 'gratis' ? 'Sin cobro' : '—'}</td><td>${e(c.idioma)}</td><td class="n">${c.nproy}</td><td>${e(String(c.creado).slice(0, 10))}</td><td>${cuando(c.ultima)}</td></tr>`).join('')}
</table></div>
<h2>Proyectos</h2><div class="t"><table><tr><th>Proyecto</th><th>Dueño</th><th class="n">Personas</th><th class="n">Acciones 7 d</th><th>Última actividad</th><th>Creado</th></tr>
${proys.map((p) => `<tr><td>${e(p.nombre)}</td><td>${e(p.email)}</td><td class="n">${p.personas}</td><td class="n">${p.acc7}</td><td>${cuando(p.ultima)}</td><td>${e(String(p.creado).slice(0, 10))}</td></tr>`).join('') || '<tr><td colspan="6">Sin proyectos</td></tr>'}
</table></div>
<h2>Facturas de este mes</h2><div class="t"><table><tr><th>Fecha</th><th>Cliente</th><th>Concepto</th><th class="n">Importe</th><th>Estado</th></tr>
${facturas.map((f) => `<tr><td>${new Date(f.created * 1000).toLocaleDateString('es-ES')}</td><td>${e(correoDe[f.customer] || f.customer_email || f.customer)}</td><td>${e(f.lines?.data?.[0]?.description || '')}</td><td class="n">${eur((f.status === 'paid' ? f.amount_paid : f.amount_due) / 100)}</td><td>${{ paid: 'Cobrada', open: '<span class="av">Pendiente</span>', void: 'Anulada', uncollectible: '<span class="av">Incobrable</span>', draft: 'Borrador' }[f.status] || e(f.status)}</td></tr>`).join('') || '<tr><td colspan="5">Ninguna todavía</td></tr>'}
</table></div>
</main></body></html>`;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' });
  res.end(html);
}

