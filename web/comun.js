// ================= Común (navegador y servidor): idioma, utilidades, iconos, portada y guía =================
const CFG = (typeof window !== 'undefined' && window.COOP) || globalThis.COOP || {};
const LANG = CFG.lang || 'es', LOC = CFG.locale || 'es-ES', DIC = CFG.dic || {}, IDIOMAS_C = CFG.idiomas || {};
const B = CFG.base ?? '/coop';
const REGLAS = new Intl.PluralRules(LOC);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Traducción: _('clave', { n: 3, nombre: 'x' }). {var} se escapa; {!var} va tal cual (HTML ya seguro). Plurales con «uno|otros» u objeto por categoría.
function _(k, v) {
  let s = DIC[k] ?? k;
  if (s && typeof s === 'object') s = s[REGLAS.select(Number(v?.n) || 0)] ?? s.other;
  else if (typeof s === 'string' && s.includes('|') && v && 'n' in v) { const [uno, otros] = s.split('|'); s = REGLAS.select(Number(v.n)) === 'one' ? uno : otros; }
  return v ? String(s).replace(/\{(!?)(\w+)\}/g, (m, crudo, n) => (n in v ? (crudo ? String(v[n]) : esc(v[n])) : m)) : s;
}
function hace(t) {
  if (!t) return _('t.nunca');
  const s = (Date.now() - t) / 1000;
  if (s < 90) return _('t.ahora');
  if (s < 3600) return _('t.min', { n: Math.round(s / 60) });
  if (s < 86400) return _('t.h', { n: Math.round(s / 3600) });
  if (s < 172800) return _('t.ayer');
  return _('t.dias', { n: Math.round(s / 86400) });
}
const fecha = (t) => new Date(t).toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
const horaDe = (t) => new Date(t).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' });
const fmtDur = (seg) => { const h = Math.floor(seg / 3600), m = Math.round((seg % 3600) / 60); return h ? _('t.hmin', { h, m: String(m).padStart(2, '0') }) : _('t.soloMin', { n: m }); };
const COLORES = ['#146c4e', '#2c5cb8', '#7350c0', '#b04a37', '#8f6a0f', '#2a6f82', '#56682a', '#8a3f62'];
const colorDe = (nombre) => { let h = 0; for (const ch of String(nombre || '?')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORES[h % COLORES.length]; };
function av(nombre, grande) { const n = String(nombre || '?'); const ini = n.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'; return `<span class="av ${grande ? 'g' : ''}" style="background:${colorDe(n)}" title="${esc(n)}">${esc(ini)}</span>`; }

const ICONOS = {
  x: '<path d="M18 6 6 18M6 6l12 12"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  atras: '<path d="m12 19-7-7 7-7M19 12H5"/>', chev: '<path d="m9 18 6-6-6-6"/>', chevAbajo: '<path d="m6 9 6 6 6-6"/>', chevIzq: '<path d="m15 18-6-6 6-6"/>',
  externo: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  mas: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  rejilla: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  equipo: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  micOff: '<path d="m2 2 20 20M18.89 13.23A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.34V5a3 3 0 0 0-5.68-1.33M9 9v3a3 3 0 0 0 5.12 2.12M12 19v3"/>',
  pantalla: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  cascos: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  salir: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  campana: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  cafe: '<path d="M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4ZM6 2v2M10 2v2M14 2v2"/>',
  carpeta: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  fichero: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  subir: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  bajar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  rama: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  commit: '<circle cx="12" cy="12" r="3"/><path d="M3 12h6M15 12h6"/>',
  mensaje: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  oficina: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  resumen: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
  tareas: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  notas: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
  codigo: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>', actividad: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  ojo: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  recargar: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  papelera: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  buscar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  enlace: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  tarjeta: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  enchufe: '<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  enviar: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>', escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  imagen: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  menu: '<path d="M4 12h16M4 6h16M4 18h16"/>', editar: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  luna: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>', correo: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  reloj: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>', globo: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  candado: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', chispa: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
};
const ICO_DIR = new Set(['chev', 'atras', 'enviar']);
function ico(n, cls = '') { return `<svg class="ico ${ICO_DIR.has(n) ? 'dir ' : ''}${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ''}</svg>`; }
const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="9" fill="var(--tinta)"/><circle cx="12.5" cy="16" r="6.2" fill="none" stroke="var(--bg)" stroke-width="2.6"/><circle cx="19.5" cy="16" r="6.2" fill="none" stroke="#3ddc97" stroke-width="2.6"/></svg>';
const marcaHTML = (href = B + '/' + LANG + '/') => `<a class="marca" href="${href}" data-ir>${LOGO}<span>coop</span></a>`;
const RUTA_PUB = (r = '') => `${B}/${LANG}/${r}`;

// ---------- planes ----------
const FILAS_PLAN = {
  gratis: ['plan.f.1proy', 'plan.f.solo', 'plan.f.cmd2', 'plan.f.500mb'],
  pro: ['plan.f.10proy', 'plan.f.3pers', 'plan.f.cmd10', 'plan.f.5gb', 'plan.f.resumen'],
  equipo: ['plan.f.30proy', 'plan.f.10pers', 'plan.f.cmd10', 'plan.f.20gb', 'plan.f.resumen'],
};
function precioTxt(p) { return new Intl.NumberFormat(LOC, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(p); }
// Mensual o anual (dos meses gratis). Si no se ha elegido, el de la cuenta.
let PERIODO_ELEGIDO = null;
const periodoPlanes = () => PERIODO_ELEGIDO || (typeof ESTADO !== 'undefined' && ESTADO?.cuenta?.periodo) || 'mensual';
function tarjetasPlanes(actual) {
  const P = ESTADO.planes, per = periodoPlanes(), anual = per === 'anual';
  const mio = (k) => actual === k && (k === 'gratis' || !ESTADO?.cuenta?.suscrito || (ESTADO.cuenta.periodo || 'mensual') === per);
  return `<div class="bloque-planes" data-actual="${actual ?? '-'}">
  <div class="periodos" role="radiogroup" aria-label="${esc(_('plan.periodo'))}"><button type="button" role="radio" aria-checked="${!anual}" data-periodo="mensual">${_('plan.mensual')}</button><button type="button" role="radio" aria-checked="${anual}" data-periodo="anual">${_('plan.anual')} <span class="ahorro">${_('plan.dosMeses')}</span></button></div>
  <div class="planes">${Object.entries(P).filter(([k]) => FILAS_PLAN[k]).map(([k, p]) => `
    <div class="caja plan ${actual === k ? 'actual' : ''} ${actual === undefined && k === 'pro' ? 'destacado' : ''}">
      ${actual === k ? `<span class="etq sello">${_('plan.tuyo')}</span>` : ''}
      <h3 style="margin:0;font-size:15px">${_('plan.n.' + k)}</h3>
      <div class="precio">${precioTxt(anual ? p.anual : p.precio)}<small>${p.precio ? ' ' + _(anual ? 'plan.alano' : 'plan.almes') : ' ' + _('plan.siempre')}</small></div>
      ${p.precio ? `<div class="precio-nota">${anual ? _('plan.ahorras', { precio: precioTxt(p.precio * 12 - p.anual) }) : _('plan.oAnual', { precio: precioTxt(p.anual) })}</div>` : '<div class="precio-nota">&nbsp;</div>'}
      <p class="desc">${_('plan.d.' + k)}</p>
      <ul>${FILAS_PLAN[k].map((f) => `<li>${ico('check')}<span>${_(f)}</span></li>`).join('')}</ul>
      ${actual === undefined ? `<a class="btn ${k === 'pro' ? 'acento' : 'sec'}" href="${B}/entrar" data-ir>${k === 'gratis' ? _('cta.gratis') : _('plan.elegir', { plan: _('plan.n.' + k) })}</a>`
        : mio(k) ? `<button class="btn sec" disabled>${_('plan.actual')}</button>` : actual === k ? `<button class="btn acento" data-plan="${k}">${_(anual ? 'plan.aAnual' : 'plan.aMensual')}</button>` : `<button class="btn ${k === 'gratis' ? 'sec' : 'acento'}" data-plan="${k}">${_('plan.pasarA', { plan: _('plan.n.' + k) })}</button>`}
    </div>`).join('')}</div></div>`;
}

// ---------- portada (también se genera en el servidor para buscadores) ----------
function maquetaOficina() {
  const ses = (repo, rama, estado, tarea, fichs, quien, aviso) => `<div class="of-ses ${estado ? 'activa' : ''}">
    <div class="fila entre" style="flex-wrap:nowrap"><span class="of-repo">${ico('rama')}${repo} <span class="tenue">${rama}</span></span><span class="of-estado ${estado ? 'on' : ''}">${estado ? `<span class="pulso on"></span>${_('of.trabajando')}` : _('of.parado', { t: '6 min' })}</span></div>
    <div class="of-tarea">${tarea}</div><div class="of-fichs">${fichs.map((f) => `<span class="${aviso && f === aviso ? 'choca' : ''}">${f}</span>`).join('')}</div>
    <div class="of-pie"><span>${quien}</span></div></div>`;
  const nombre = _('maq.proyecto');
  return `<div class="maqueta" aria-hidden="true">
    <div class="maq-barra">
      <div class="maq-proy"><span class="logo-p" style="background:#7350c0">${esc((nombre.trim()[0] || 'G').toUpperCase())}</span><b>${nombre}</b><span class="tenue">${_('maq.estado2')}</span></div>
      <span class="etq aviso">${ico('alerta')} ${_('maq.choque')}</span>
    </div>
    <div class="maq-cuerpo">
      <div class="maq-centro">
        <div class="of-sala-dibujo demo"><canvas id="demo-canvas" width="704" height="392"></canvas><div class="of-etiquetas" id="demo-etiquetas"></div></div>
        <div class="of-cols maq-ses" style="--n:3">
          <div class="of-col">${ses('web-studio', 'main', 1, _('maq.t1'), ['index.html', 'styles.css'], 'Claude')}</div>
          <div class="of-col">${ses('billing-api', 'staging', 1, _('maq.t2'), ['billing.py'], 'Claude Code', 'billing.py')}</div>
          <div class="of-col">${ses('billing-api', 'staging', 0, _('maq.t3'), ['billing.py', 'test_ads.py'], 'ChatGPT', 'billing.py')}</div>
        </div>
      </div>
      <div class="maq-canal">
        <div class="fila entre"><b>${_('of.canal')}</b><span class="etq"><span class="pulso on"></span>${_('of.endirecto')}</span></div>
        <div class="of-msg">${av('Alex')}<div><div class="quien"><b>Alex</b> <span class="tenue">10:02</span></div><div class="of-txt">${_('maq.m1')}</div></div></div>
        <div class="of-msg aviso">${ico('alerta')}<div>${_('maq.m2')}</div></div>
        <div class="of-msg ia">${av('Gone')}<div><div class="quien"><b>Gone</b><span class="via">Claude Code</span></div><div class="of-txt">${_('maq.m3')}</div></div></div>
        <div class="of-form maq-form"><span>${_('of.escribe')}</span><span class="btn acento peq icono">${ico('enviar')}</span></div>
      </div>
    </div>
  </div>`;
}
function htmlPortada() {
  const dentro = ESTADO?.cuenta || ESTADO?.miembro;
  const destino = ESTADO?.cuenta ? B + '/panel' : dentro ? `${B}/p/${ESTADO.miembro.proyecto.id}#oficina` : `${B}/entrar`;
  const textoCta = ESTADO?.cuenta ? _('cta.misProyectos') : dentro ? _('cta.miOficina') : _('cta.gratis');
  const paso = (n, extra = '') => `<div class="paso"><h3>${_('por.p' + n + 't')}</h3><div><p>${_('por.p' + n + 'd')}</p>${extra}</div></div>`;
  return `
  <section class="heroe">
    <h1>${_('por.h1')}</h1>
    <p class="lead">${_('por.lead')}</p>
    <div class="heroe-acc"><a class="btn acento grande" href="${destino}" data-ir>${textoCta}</a><a class="enlace-sec" href="${RUTA_PUB('connect')}" data-ir>${_('nav.conectar')}</a></div>
    <p class="nota-cta">${_('por.notaCta2')}</p>
  </section>
  <section class="escena">${maquetaOficina()}</section>
  <section class="bloque" id="como">
    <h2>${_('por.como')}</h2>
    <p class="bloque-d">${_('por.pasosD')}</p>
    <div class="pasos">${paso(1)}${paso(2, `<pre class="muestra">${_('por.p2m').replace(/<br>/g, '\n')}</pre>`)}${paso(3)}</div>
  </section>
  <section class="bloque">
    <h2>${_('por.incluyeT')}</h2>
    <p class="bloque-d">${_('por.iasFrase')}</p>
    <dl class="incluye">${[1, 2, 3, 4, 5, 6].map((n) => `<div><dt>${_('por.r' + n + 't')}</dt><dd>${_('por.r' + n + 'd')}</dd></div>`).join('')}</dl>
  </section>
  <section class="bloque" id="precios">
    <h2>${_('por.preciosT2')}</h2>
    <p class="bloque-d">${_('por.preciosD')}</p>
    ${tarjetasPlanes(ESTADO?.cuenta ? ESTADO.cuenta.plan : undefined)}
  </section>
  <section class="bloque">
    <h2>${_('por.faqT')}</h2>
    <div class="faq">${[6, 7, 1, 2, 3, 4, 5].map((n) => `<details><summary>${_('faq.' + n + 'q')}</summary><p>${_('faq.' + n + 'r')}</p></details>`).join('')}</div>
  </section>
  <section class="bloque cierre">
    <h2>${_('por.cierreT2')}</h2>
    <p class="bloque-d">${_('por.cierreD2')}</p>
    <a class="btn acento grande" href="${destino}" data-ir>${textoCta}</a>
  </section>
  ${htmlPiePub()}`;
}
// Comparativas y guías (solo existen en inglés y español).
const PIE_CMP = {
  en: [['compare/claude-team', 'Coop vs Claude Team'], ['compare/shared-chatgpt-account', 'Sharing a ChatGPT account'], ['guides/claude-code-for-teams', 'Claude Code for teams']],
  es: [['compare/claude-team', 'Coop o Claude Team'], ['compare/shared-chatgpt-account', 'Compartir cuenta de ChatGPT'], ['guides/claude-code-for-teams', 'Claude Code en equipo']],
};
// Pie de todas las páginas públicas: producto, páginas por tipo de equipo y recursos.
function htmlPiePub() {
  if (COOP.local) return `<footer class="pie-pub"><div class="pie-fin"><span>${marcaHTML()}</span><span class="fila" style="gap:14px"><a href="https://github.com/coopwork-ai/coop" rel="noopener">Self-hosted Coop · AGPL-3.0</a>${selectorIdioma()}</span></div></footer>`;
  const E = [['dev', 'teams/developers'], ['age', 'teams/agencies'], ['fre', 'teams/freelancers'], ['sta', 'teams/startups'], ['est', 'teams/students']];
  return `<footer class="pie-pub"><div class="pie-cols">
    <div><b>Coop</b><a href="${RUTA_PUB()}#como">${_('por.como')}</a><a href="${RUTA_PUB()}#precios">${_('nav.precios')}</a><a href="${RUTA_PUB('connect')}" data-ir>${_('nav.conectar')}</a><a href="${RUTA_PUB('virtual-office')}">${_('eq.ofi.nav')}</a></div>
    <div><b>${_('pie.equipos')}</b>${E.map(([k, r]) => `<a href="${RUTA_PUB(r)}">${_('eq.' + k + '.nav')}</a>`).join('')}</div>
    <div><b>${_('pie.recursos')}</b><a href="${RUTA_PUB('templates')}">${_('gal.nav')}</a>${(PIE_CMP[LANG] || []).map(([r, t]) => `<a href="${RUTA_PUB(r)}">${t}</a>`).join('')}<a href="${RUTA_PUB('blog')}">${_('nav.blog')}</a><a href="${RUTA_PUB('legal')}">${_('legal')}</a></div>
  </div><div class="pie-fin"><span>${marcaHTML()}</span><span class="fila" style="gap:14px"><span>${_('por.pie')}</span>${selectorIdioma()}</span></div></footer>`;
}
function htmlCabeceraPub() {
  const dentro = ESTADO?.cuenta || ESTADO?.miembro;
  return `<div class="cab-in">${marcaHTML()}<nav class="nav-pub">
      ${COOP.local ? `<a href="${RUTA_PUB('connect')}" data-ir class="ocultar">${_('nav.conectar')}</a>` : `<a href="${RUTA_PUB()}#como" class="ocultar">${_('por.como')}</a><a href="${RUTA_PUB()}#precios" class="ocultar">${_('nav.precios')}</a><a href="${RUTA_PUB('connect')}" data-ir class="ocultar">${_('nav.conectar')}</a><a href="${RUTA_PUB('blog')}" class="ocultar">${_('nav.blog')}</a>`}
      ${dentro ? `<a class="btn acento peq" href="${ESTADO.cuenta ? B + '/panel' : `${B}/p/${ESTADO.miembro.proyecto.id}#oficina`}" data-ir>${ESTADO.cuenta ? _('nav.misProyectos') : _('nav.miOficina')}</a>` : `<a href="${B}/entrar" data-ir>${_('nav.entrar')}</a><a class="btn acento peq" href="${B}/entrar" data-ir>${_('cta.gratis')}</a>`}
    </nav></div>`;
}
function selectorIdioma() {
  return `<label class="sel-idioma">${ico('globo')}<select id="sel-idioma" aria-label="${esc(_('idioma'))}">${Object.entries(IDIOMAS_C).map(([c, n]) => `<option value="${c}" ${c === LANG ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
}
function htmlConectar(url, pub) {
  return `
  <div class="pagina-cab" style="${pub ? 'margin-top:56px' : ''}"><div><h1>${_('con.h1')}</h1><p>${_('con.lead')}</p></div></div>
  <div class="caja con-url"><div style="min-width:0"><div class="tenue" style="margin-bottom:6px">${_('con.direccion')}</div><code>${esc(url)}</code></div><button class="btn sec" id="copiarurl">${ico('copiar')}<span>${_('copiar')}</span></button></div>
  <div class="con-pasos">
    <section class="con-paso"><h3>${_('con.claudeT')}</h3><ol><li>${_('con.c1')}</li><li>${_('con.c2')}</li><li>${_('con.c3')}</li><li>${_('con.c4')}</li></ol></section>
    <section class="con-paso"><h3>ChatGPT</h3><ol><li>${_('con.g1')}</li><li>${_('con.g2')}</li><li>${_('con.g3')}</li></ol></section>
    <section class="con-paso"><h3>${_('con.ccT')}</h3><div><p>${_('con.ccD')}</p>
      <pre class="cmd" dir="ltr">${COOP.local ? `# in your shell, before starting claude:
export COOP_SERVIDOR=${esc(url.replace(/\/mcp$/, ''))}

/plugin marketplace add https://github.com/coopwork-ai/coop-claude-code` : `/plugin marketplace add ${esc(url.replace(/\/mcp$/, ''))}/plugin.git`}
/plugin install coop@coop</pre><p>${_('con.ccD2')}</p><pre class="cmd" dir="ltr">/coop:conectar coop-…</pre></div></section>
    <section class="con-paso"><h3>${_('con.otrasT')}</h3><div><p>${_('con.otrasD')}</p></div></section>
  </div>
  <div class="info-caja">${ico('info')}<div>${_('con.despues')}</div></div>`;
}
