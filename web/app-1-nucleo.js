// ================= Aplicación: núcleo =================
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
let ESTADO = CFG.estado || null;

async function llamar(ruta, datos) {
  const h = { 'x-coop-lang': LANG };
  const r = await fetch(B + '/api/' + ruta, datos === undefined ? { credentials: 'same-origin', headers: h } : { method: 'POST', credentials: 'same-origin', headers: { ...h, 'content-type': 'application/json', 'x-coop': '1' }, body: JSON.stringify(datos) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || _('err.generico'));
  return j;
}
function ir(url) { history.pushState(null, '', url); pintar(); }
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-ir]'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); ir(a.getAttribute('href')); } });
window.addEventListener('popstate', pintar);
const marcaHTMLApp = () => marcaHTML(ESTADO?.cuenta ? B + '/panel' : B + '/' + LANG + '/');

// ---------- idioma ----------
function cambiarIdioma(l) {
  if (!IDIOMAS_C[l] || l === LANG) return;
  document.cookie = `coop_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
  if (ESTADO?.cuenta) llamar('idioma', { idioma: l }).catch(() => {});
  const r = location.pathname.slice(B.length), m = r.match(/^\/([a-z]{2})(\/.*)?$/);
  location.href = m && IDIOMAS_C[m[1]] ? `${B}/${l}${m[2] || '/'}${location.hash}` : location.href;
}
document.addEventListener('change', (e) => { if (e.target.id === 'sel-idioma') cambiarIdioma(e.target.value); });

// ---------- tema claro / oscuro ----------
function temaGuardado() { try { return localStorage.getItem('coop-tema') || 'auto'; } catch { return 'auto'; } }
function aplicarTema() { const t = temaGuardado(); document.documentElement.dataset.tema = t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'oscuro' : 'claro'; }
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', aplicarTema);

// ---------- avisos (tostadas) y diálogos propios ----------
function toast(msg, tipo = 'ok') {
  let c = $('#tostadas'); if (!c) { c = document.createElement('div'); c.id = 'tostadas'; document.body.append(c); }
  const t = document.createElement('div'); t.className = 'tostada ' + tipo;
  t.innerHTML = `${ico(tipo === 'error' ? 'alerta' : tipo === 'info' ? 'info' : 'check')}<span>${esc(msg)}</span>`;
  c.append(t); setTimeout(() => { t.style.transition = 'opacity .25s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 260); }, tipo === 'error' ? 4800 : 2600);
}
function dialogo({ titulo, texto = '', html = '', campos = [], aceptar = _('aceptar'), cancelar = _('cancelar'), peligro = false, soloAceptar = false, alAceptar = null }) {
  return new Promise((resolver) => {
    const f = document.createElement('div'); f.className = 'dlg-fondo';
    f.innerHTML = `<form class="dlg" role="dialog" aria-modal="true"><h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}${html}
      ${campos.length ? `<div class="campos">${campos.map((c, i) => `<label class="campo">${esc(c.etiqueta || '')}${c.tipo === 'textarea' ? `<textarea name="c${i}" placeholder="${esc(c.placeholder || '')}" maxlength="${c.max || 500}">${esc(c.valor || '')}</textarea>` : `<input name="c${i}" value="${esc(c.valor || '')}" placeholder="${esc(c.placeholder || '')}" maxlength="${c.max || 200}" ${c.requerido ? 'required' : ''} autocomplete="off">`}</label>`).join('')}</div>` : ''}
      <div class="acciones">${soloAceptar ? '' : `<button type="button" class="btn sec" data-c>${esc(cancelar)}</button>`}<button class="btn ${peligro ? 'malo' : 'acento'}">${esc(aceptar)}</button></div></form>`;
    document.body.append(f);
    const cerrar = (v) => { document.removeEventListener('keydown', tecla); f.remove(); resolver(v); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(null); };
    document.addEventListener('keydown', tecla);
    f.addEventListener('mousedown', (e) => { if (e.target === f) cerrar(null); });
    f.querySelector('[data-c]')?.addEventListener('click', () => cerrar(null));
    f.querySelector('form').onsubmit = (e) => { e.preventDefault(); cerrar(alAceptar ? alAceptar() : campos.length ? campos.map((_x, i) => f.querySelector(`[name=c${i}]`).value) : true); };
    setTimeout(() => (f.querySelector('input,textarea') || f.querySelector('.btn:not(.sec)')).focus(), 30);
  });
}
const confirmar = (titulo, texto = '', o = {}) => dialogo({ titulo, texto, aceptar: o.aceptar || _('confirmar'), peligro: !!o.peligro }).then((v) => !!v);
const pedir = (titulo, o = {}) => dialogo({ titulo, texto: o.texto, campos: [{ etiqueta: o.etiqueta || '', valor: o.valor || '', placeholder: o.placeholder || '', tipo: o.tipo, max: o.max, requerido: o.requerido !== false }], aceptar: o.aceptar || _('guardar') }).then((v) => (v ? v[0].trim() : null));
function menuFlotante(boton, items) {
  document.querySelectorAll('.menu-flot').forEach((m) => m.remove());
  const m = document.createElement('div'); m.className = 'menu-flot';
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}" class="${it.peligro ? 'malo' : ''}">${it.icono ? ico(it.icono) : ''}<span>${esc(it.texto)}</span>${it.marcado ? `<span style="margin-inline-start:auto">${ico('check')}</span>` : ''}</button>`).join('');
  document.body.append(m);
  const r = boton.getBoundingClientRect(), ancho = 220;
  let top = window.scrollY + r.bottom + 6; const alto = m.offsetHeight;
  if (r.bottom + alto + 10 > innerHeight && r.top > alto) top = window.scrollY + r.top - alto - 6;
  m.style.top = top + 'px'; m.style.left = Math.max(8, Math.min(window.scrollX + (document.dir === 'rtl' ? r.left : r.right - ancho), document.documentElement.clientWidth - ancho - 8)) + 'px'; m.style.minWidth = ancho + 'px';
  const cerrar = () => { m.remove(); document.removeEventListener('mousedown', fuera); };
  const fuera = (e) => { if (!m.contains(e.target)) cerrar(); };
  setTimeout(() => document.addEventListener('mousedown', fuera), 0);
  m.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; cerrar(); items[b.dataset.i].accion?.(); };
}
function copiar(texto, boton) {
  navigator.clipboard.writeText(texto).then(() => {
    toast(_('copiado'));
    if (boton) { const antes = boton.innerHTML; boton.innerHTML = `${ico('check')}<span>${_('copiadoCorto')}</span>`; setTimeout(() => { if (boton.isConnected) boton.innerHTML = antes; }, 1600); }
  }).catch(() => dialogo({ titulo: _('copiaTexto'), html: `<pre class="prompt" style="margin-top:12px">${esc(texto)}</pre>`, aceptar: _('hecho'), soloAceptar: true }));
}

// ---------- estructura: barra lateral, cabecera y barra inferior del móvil ----------
let PROY_ACTUAL = null, TAB_ACTUAL = 'oficina';
const SECCIONES = [['oficina', 'oficina'], ['resumen', 'resumen'], ['tareas', 'tareas'], ['notas', 'notas'], ['archivos', 'carpeta'], ['codigo', 'codigo'], ['equipo', 'equipo'], ['actividad', 'actividad']];
function esPublica(ruta) { return ruta === B || ruta === B + '/entrar' || ruta === B + '/conectar' && !ESTADO?.cuenta && !ESTADO?.miembro; }
function seccionesDe(p) { return SECCIONES.filter(([k]) => k !== 'equipo' || p?._mio); }

function pintarEstructura(ruta) {
  const pub = esPublica(ruta);
  document.body.classList.toggle('app', !pub); document.body.classList.toggle('publico', pub);
  document.body.classList.toggle('en-proyecto', !pub && ruta.startsWith(B + '/p/'));
  document.body.classList.remove('cajon-abierto');
  pintarCabecera(ruta, pub);
  if (!pub) pintarLateral(ruta);
  pintarBarraMovil();
}
function pintarCabecera(ruta, pub) {
  const cab = $('#cabecera');
  if (pub) {
    cab.innerHTML = htmlCabeceraPub();
    return;
  }
  cab.innerHTML = `<div class="cab-in"><div class="migas-cab"><button class="btn fant icono menu-movil" id="abrir-cajon" aria-label="${esc(_('menu'))}">${ico('menu')}</button><span id="migas"></span></div><div class="cab-acc" id="cab-acc"></div></div>`;
  $('#abrir-cajon').onclick = () => document.body.classList.add('cajon-abierto');
}
function migas(partes) {
  const el = $('#migas'); if (!el) return;
  el.innerHTML = partes.map((x, i) => (i < partes.length - 1 && x[1] ? `<a href="${x[1]}" data-ir class="${i === 0 && partes.length > 2 ? 'ocultar-m' : ''}">${esc(x[0])}</a><span class="sep ${i === 0 && partes.length > 2 ? 'ocultar-m' : ''}">/</span>` : i < partes.length - 1 ? `<span>${esc(x[0])}</span><span class="sep">/</span>` : `<b>${esc(x[0])}</b>`)).join('');
}
function accionesCabecera(html) { const el = $('#cab-acc'); if (el) el.innerHTML = html; return el; }
function pintarLateral(ruta) {
  const lat = $('#lateral'), c = ESTADO?.cuenta, p = ruta.startsWith(B + '/p/') ? PROY_ACTUAL : null;
  const act = (r) => (ruta === B + r ? 'activo' : '');
  const proyItems = p ? seccionesDe(p).map(([k, icn]) => {
    const n = k === 'tareas' ? DET?.tareas?.filter((x) => x.estado !== 'hecha').length : k === 'notas' ? DET?.notas?.length : k === 'equipo' ? p.plazas.length : 0;
    const extra = k === 'oficina' ? '<span class="punto-vivo"><span class="pulso on"></span></span>' : k === 'equipo' && p.plazas.some((x) => x.alerta) ? `<span class="n" style="color:var(--rojo)">${ico('alerta')}</span>` : n ? `<span class="n">${n}</span>` : '';
    return `<a class="lat-item ${TAB_ACTUAL === k ? 'activo' : ''}" href="#${k}" data-tab="${k}">${ico(icn)}<span>${_('sec.' + k)}</span>${extra}</a>`;
  }).join('') : '';
  const yoNombre = c ? c.nombre : ESTADO?.miembro?.persona || '';
  lat.innerHTML = `
    <div class="lat-marca">${marcaHTMLApp()}</div>
    ${p ? `<button class="lat-proy" id="cambiar-proy" type="button" style="text-align:start;cursor:pointer;width:100%"><span class="logo-p" style="background:${colorDe(p.nombre)}">${esc(p.nombre.trim()[0] || '?').toUpperCase()}</span><span style="min-width:0;flex:1"><div class="nom">${esc(p.nombre)}</div><div class="tenue">${_('n.personas', { n: p.plazas.length })}${p._mio ? '' : ' · ' + _('invitado')}</div></span>${c ? ico('chevAbajo') : ''}</button>${proyItems}` : ''}
    ${c ? `<div class="lat-tit">${_('lat.general')}</div>
      <a class="lat-item ${act('/panel')}" href="${B}/panel" data-ir>${ico('rejilla')}<span>${_('lat.proyectos')}</span><span class="n">${ESTADO.proyectos.length}</span></a>
      ${COOP.correo && c.plan !== 'gratis' ? `<a class="lat-item ${act('/resumenes')}" href="${B}/resumenes" data-ir>${ico('correo')}<span>${_('lat.resumenes')}</span></a>` : ''}
      ${COOP.local ? '' : `<a class="lat-item ${act('/plan')}" href="${B}/plan" data-ir>${ico('tarjeta')}<span>${_('lat.plan')}</span><span class="etq ${c.plan === 'gratis' ? 'gris' : ''} plan-chip">${_('plan.n.' + c.plan)}</span></a>`}` : ''}
    <a class="lat-item ${act('/conectar')}" href="${B}/conectar" data-ir>${ico('enchufe')}<span>${_('nav.conectar')}</span></a>
    <div class="lat-pie">
      <button class="lat-yo" id="menu-yo" type="button">${av(yoNombre)}<span style="min-width:0;flex:1"><div class="nom">${esc(yoNombre)}</div><div class="tenue">${esc(c ? c.email : _('invitadoEn', { proyecto: ESTADO?.miembro?.proyecto?.nombre || '' }))}</div></span>${ico('mas')}</button>
    </div>`;
  lat.querySelectorAll('[data-tab]').forEach((a) => a.onclick = (e) => { e.preventDefault(); cambiarTab(a.dataset.tab); });
  lat.querySelectorAll('a[data-ir]').forEach((a) => a.addEventListener('click', () => document.body.classList.remove('cajon-abierto')));
  const cp = $('#cambiar-proy'); if (cp && c) cp.onclick = () => menuFlotante(cp, [...[...ESTADO.proyectos, ...(ESTADO.colabora || [])].map((x) => ({ texto: x.nombre, icono: 'carpeta', marcado: x.id === p.id, accion: () => ir(B + '/p/' + x.id + '#oficina') })), '-', { texto: _('lat.todos'), icono: 'rejilla', accion: () => ir(B + '/panel') }]);
  $('#menu-yo').onclick = (e) => menuCuenta(e.currentTarget);
}
function menuCuenta(boton) {
  const t = temaGuardado(), c = ESTADO?.cuenta;
  menuFlotante(boton, [
    ...(c ? [{ texto: _('cuenta.nombre'), icono: 'editar', accion: cambiarNombre }] : []),
    { texto: _('cuenta.idioma', { idioma: IDIOMAS_C[LANG] }), icono: 'globo', accion: elegirIdiomaDialogo },
    { texto: _('tema.claro'), icono: 'sol', marcado: t === 'claro', accion: () => fijarTema('claro') },
    { texto: _('tema.oscuro'), icono: 'luna', marcado: t === 'oscuro', accion: () => fijarTema('oscuro') },
    { texto: _('tema.auto'), icono: 'pantalla', marcado: t === 'auto', accion: () => fijarTema('auto') },
    '-',
    { texto: _('cuenta.salir'), icono: 'salir', peligro: true, accion: async () => { desconectarVivo(); if (c) await llamar('salir', {}); else await llamar('salir-miembro', {}); await cargar(); ir(B + '/' + LANG + '/'); } },
  ]);
}
async function elegirIdiomaDialogo() {
  const r = await dialogo({ titulo: _('idioma'), html: `<div class="campos">${selectorIdioma().replace('id="sel-idioma"', 'id="sel-idioma-dlg"')}</div>`, aceptar: _('guardar'), alAceptar: () => $('#sel-idioma-dlg').value });
  if (r) cambiarIdioma(r);
}
function fijarTema(t) { try { localStorage.setItem('coop-tema', t); } catch {} aplicarTema(); }
async function cambiarNombre() {
  const n = await pedir(_('nombre.t'), { texto: _('nombre.d'), valor: ESTADO.cuenta.nombre, max: 40 });
  if (!n) return;
  try { await llamar('nombre', { nombre: n }); await cargar(); pintar(); toast(_('nombre.ok')); } catch (x) { toast(x.message, 'error'); }
}
function pintarBarraMovil() {
  const b = $('#barra-movil'); if (!b) return;
  const p = PROY_ACTUAL;
  if (!document.body.classList.contains('en-proyecto') || !p) { b.innerHTML = ''; return; }
  const items = [['oficina', 'oficina'], ['tareas', 'tareas'], ['archivos', 'carpeta'], ['codigo', 'codigo']];
  b.innerHTML = items.map(([k, icn]) => `<a href="#${k}" data-tab="${k}" class="${TAB_ACTUAL === k ? 'activo' : ''}">${ico(icn)}<span>${_('sec.' + k)}</span></a>`).join('') + `<a href="#" id="barra-mas" class="${['resumen', 'notas', 'equipo', 'actividad'].includes(TAB_ACTUAL) ? 'activo' : ''}">${ico('menu')}<span>${_('mas')}</span></a>`;
  b.querySelectorAll('[data-tab]').forEach((a) => a.onclick = (e) => { e.preventDefault(); cambiarTab(a.dataset.tab); });
  $('#barra-mas').onclick = (e) => { e.preventDefault(); document.body.classList.add('cajon-abierto'); };
}
function cambiarTab(tab) {
  if (!PROY_ACTUAL) return;
  TAB_ACTUAL = tab; history.replaceState(null, '', '#' + tab);
  document.body.classList.remove('cajon-abierto');
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('activo', x.dataset.tab === tab));
  const ba = $('#barra-mas'); if (ba) ba.classList.toggle('activo', ['resumen', 'notas', 'equipo', 'actividad'].includes(tab));
  window.scrollTo(0, 0);
  pintarPestana(PROY_ACTUAL, tab);
  if (TABS_DET.includes(tab)) refrescarDet(PROY_ACTUAL);
}
function encabezadoSeccion(p, tab) {
  migas([...(p._mio ? [[_('lat.proyectos'), B + '/panel']] : []), [p.nombre, `${B}/p/${p.id}#oficina`], [_('sec.' + tab)]]);
  const h = $('#titulo-seccion'); if (h) { h.textContent = _('sec.' + tab); $('#desc-seccion').textContent = _('secd.' + tab); }
}
