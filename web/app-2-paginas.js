// ================= Páginas =================
function nombreCliente(u) { return u.ia && u.ia !== u.cliente && !/^(Claude|ChatGPT|Gemini|Grok)$/.test(u.cliente) ? `${u.cliente} (${u.ia})` : u.cliente; }
function sitiosHTML(lista) {
  if (!lista.length) return '';
  return `<ul class="sitios">${lista.map((u) => `<li><b>${esc(nombreCliente(u))}</b>${u.red ? ` <span class="tenue">· ${_('eq.red', { red: u.red })}</span>` : ''}<span class="tenue"> · ${hace(u.ultima)} · ${_('n.acciones', { n: u.n })} · ${_('eq.desde', { f: fecha(u.primera) })}</span></li>`).join('')}</ul>`;
}
async function subirPlan(plan, boton, p) {
  const P = ESTADO.planes[plan];
  const periodo = periodoPlanes(), anual = periodo === 'anual';
  if (ESTADO.cuenta.suscrito && !(await confirmar(_('pago.cambiarT', { plan: _('plan.n.' + plan) }), _('pago.cambiarD', { precio: precioTxt(anual ? P.anual : P.precio), periodo: _(anual ? 'plan.alano' : 'plan.almes') }), { aceptar: _('pago.cambiarB') }))) return;
  if (boton) boton.disabled = true;
  try {
    const r = await llamar('pago/plan', { plan, periodo, volver: p ? p.id : '' });
    if (r.url) { location.href = r.url; return; }
    await cargar(); pintar(); toast(_('pago.ya', { plan: _('plan.n.' + plan) }));
  } catch (x) { toast(x.message, 'error'); if (boton) boton.disabled = false; }
}
function enlazarPlanes() {
  app.querySelectorAll('[data-periodo]').forEach((b) => b.onclick = () => {
    PERIODO_ELEGIDO = b.dataset.periodo;
    const bloque = b.closest('.bloque-planes'), a = bloque.dataset.actual;
    bloque.outerHTML = tarjetasPlanes(a === '-' ? undefined : a);
    enlazarPlanes();
    app.querySelector(`.bloque-planes [data-periodo="${PERIODO_ELEGIDO}"]`)?.focus();
  });
  app.querySelectorAll('[data-plan]').forEach((b) => b.onclick = async () => {
    const plan = b.dataset.plan;
    if (plan === 'gratis') {
      if (!(await confirmar(_('pago.gratisT'), _('pago.gratisD'), { aceptar: _('pago.gratisB'), peligro: true }))) return;
      b.disabled = true;
      try { const r = await llamar('pago/plan', { plan }); if (r.aviso) toast(r.aviso, 'info'); await cargar(); pintar(); } catch (x) { toast(x.message, 'error'); b.disabled = false; }
      return;
    }
    subirPlan(plan, b, null);
  });
}

// ---------- portada, entrar y guía de conexión ----------
function inicio() {
  // La portada llega ya pintada desde el servidor (SEO); solo se repinta si hay sesión o al volver a ella.
  if (!(document.body.dataset.ssr === 'portada' && !ESTADO.cuenta && !ESTADO.miembro)) app.innerHTML = htmlPortada();
  document.body.dataset.ssr = '';
  enlazarPlanes();
  iniciarDemo();
  if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView(), 50);
}
function entrar() {
  if (ESTADO.cuenta) return ir(B + '/panel');
  app.innerHTML = `
  <div class="acceso"><div class="caja">
    ${LOGO.replace('<svg', '<svg width="38" height="38"')}
    <h1 id="ac-tit">${_('ent.t')}</h1>
    <p class="suave" id="ac-txt" style="margin:0">${_('ent.d')}</p>
    <form id="f1"><label class="campo">${_('ent.correo')}<input type="email" id="email" placeholder="${esc(_('ent.correoPh'))}" autocomplete="email" required dir="ltr"></label><button class="btn acento">${_('ent.enviar')}</button><p class="tenue" style="margin:0">${_('ent.nuevo')}</p></form>
    <form id="f2" class="oculto"><label class="campo">${_('ent.codigo')}<input id="cod" class="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required dir="ltr"></label><button class="btn acento">${_('ent.entrar')}</button><button type="button" class="btn fant" id="otro">${_('ent.otro')}</button></form>
    <div class="error" id="err"></div>
  </div></div>`;
  const err = $('#err');
  $('#f1').onsubmit = async (e) => {
    e.preventDefault(); err.textContent = ''; const b = e.submitter; b.disabled = true;
    try {
      await llamar('login/pedir', { email: $('#email').value });
      $('#f1').classList.add('oculto'); $('#f2').classList.remove('oculto'); $('#cod').focus();
      $('#ac-tit').textContent = _('ent.mira'); $('#ac-txt').innerHTML = _('ent.enviado', { email: $('#email').value });
    } catch (x) { err.textContent = x.message; } finally { b.disabled = false; }
  };
  $('#cod').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); if (e.target.value.length === 6) $('#f2').requestSubmit(); };
  $('#otro').onclick = () => { $('#f2').classList.add('oculto'); $('#f1').classList.remove('oculto'); $('#ac-tit').textContent = _('ent.t'); $('#ac-txt').textContent = _('ent.d'); };
  $('#f2').onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    try { await llamar('login/entrar', { email: $('#email').value, codigo: $('#cod').value }); await cargar(); ir(B + '/panel'); }
    catch (x) { err.textContent = x.message; $('#cod').select(); }
  };
}
function conectar() {
  const pub = document.body.classList.contains('publico');
  if (!pub) { migas([[_('nav.conectar')]]); accionesCabecera(''); }
  if (!(document.body.dataset.ssr === 'conectar' && pub)) app.innerHTML = htmlConectar(ESTADO.mcp || CFG.mcp, pub);
  document.body.dataset.ssr = '';
  $('#copiarurl').onclick = (e) => copiar(ESTADO.mcp || CFG.mcp, e.currentTarget);
}

// ---------- panel de proyectos ----------
function miniatura(p) { return `<div class="mini" data-mini><iframe src="${esc(p.vista)}" loading="lazy" tabindex="-1" sandbox="allow-scripts allow-same-origin" title=""></iframe></div>`; }
function escalarMinis() { document.querySelectorAll('[data-mini]').forEach((m) => { const f = m.querySelector('iframe'); if (f) f.style.transform = `scale(${m.clientWidth / 1280})`; }); }
window.addEventListener('resize', escalarMinis);
function tarjetaProyecto(p) { return `
    <a class="tarjeta" href="${B}/p/${p.id}" data-ir>
      ${miniatura(p)}
      <div class="cuerpo">
        <div class="fila entre" style="flex-wrap:nowrap"><h3>${esc(p.nombre)}</h3>${p.dueñoNombre ? `<span class="tenue" style="font-size:12.5px;white-space:nowrap">${esc(_('pan.de', { autor: p.dueñoNombre }))}</span>` : ''}<span class="fila" style="gap:6px;flex-wrap:nowrap">${p.pausado ? `<span class="etq aviso">${_('pan.pausa')}</span>` : ''}${p.plazas.some((x) => x.alerta) ? `<span class="etq malo" title="${esc(_('pan.revisarT'))}">${ico('alerta')} ${_('pan.revisar')}</span>` : ''}</span></div>
        <div class="fila entre"><div class="avs">${p.plazas.map((x) => av(x.persona)).join('')}</div>
          <span class="tenue">${p.encurso ? _('pan.encurso', { n: p.encurso }) + ' · ' : ''}${_('n.pendientes', { n: p.abiertas - p.encurso })}</span></div>
        <div class="ult">${p.turno && (!p.ultima || p.turno.t_fin >= p.ultima.t - 120000) ? `<b>${esc(p.turno.persona || 'Coop')}</b> · ${esc(p.turno.peticion)} · ${hace(p.turno.t_fin)}` : p.ultima ? `<b>${esc(p.ultima.persona || 'Coop')}</b> ${frase(p.ultima).txt} · ${hace(p.ultima.t)}` : _('pan.sinAct')}</div>
      </div>
    </a>`; }
function panel() {
  if (!ESTADO.cuenta) return ir(B + '/entrar');
  const { cuenta, plan, proyectos } = ESTADO;
  migas([[_('lat.proyectos')]]);
  const lleno = proyectos.length >= plan.proyectos;
  accionesCabecera(`<button class="btn acento peq" id="abrirnuevo" ${lleno ? 'disabled' : ''}>${ico('plus')}<span>${_('pan.nuevo')}</span></button>`);
  const pago = new URLSearchParams(location.search).get('pago') === 'ok';
  app.innerHTML = `
  ${pago ? `<div class="ok-caja">${ico('check')}<div>${_('pago.hecho', { plan: _('plan.n.' + cuenta.plan) })}</div></div>` : ''}
  ${!cuenta.nombreOk ? `<div class="info-caja fila entre" style="align-items:center">${ico('equipo')}<div style="flex:1;min-width:200px"><b style="color:var(--tinta)">${_('pan.nombreT')}</b><div>${_('pan.nombreD', { nombre: cuenta.nombre })}</div></div><button class="btn sec peq" id="ponnombre">${_('pan.nombreB')}</button></div>` : ''}
  ${(ESTADO.invitaciones || []).map((x) => `<div class="caja invitacion fila entre" data-inv="${x.plaza}"><div class="fila" style="gap:12px;flex-wrap:nowrap;min-width:0">${av(x.dueño || '?')}<div style="min-width:0"><b>${_('pan.invT')}</b><div class="suave">${_('pan.invD', { autor: esc(x.dueño || ''), proyecto: esc(x.nombre), persona: esc(x.persona) })}</div></div></div><div class="fila" style="gap:8px"><button class="btn fant peq" data-rechazar="${x.plaza}">${_('pan.rechazar')}</button><button class="btn acento peq" data-aceptar="${x.plaza}">${ico('check')}<span>${_('pan.aceptar')}</span></button></div></div>`).join('')}
  <div class="pagina-cab"><div><h1>${_('lat.proyectos')}</h1><p>${_('pan.cuenta', { n: proyectos.length, max: plan.proyectos, plan: _('plan.n.' + cuenta.plan) })} · ${plan.plazas > 1 ? _('pan.hasta', { n: plan.plazas }) : _('plan.f.solo')}</p></div></div>
  ${lleno && plan.proyectos < 30 ? `<div class="aviso-caja">${ico('alerta')}<div>${_('pan.lleno')} <a href="${B}/plan" data-ir>${_('verPlanes')}</a></div></div>` : ''}
  <div class="rejilla">
    ${proyectos.map((p) => tarjetaProyecto(p)).join('')}
    ${!lleno ? `<button class="nueva" id="nuevatarjeta"><span class="ico-caja">${ico('plus')}</span>${_('pan.nuevo')}</button>` : ''}
  </div>
  ${plan.plazas === 1 ? `<div class="caja fila entre" style="margin-top:22px;align-items:center"><div><b>${_('pan.gratisT')}</b><div class="suave">${_('pan.gratisD')}</div></div><a class="btn sec" href="${B}/plan" data-ir>${_('verPlanes')}</a></div>` : ''}
  ${(ESTADO.colabora || []).length ? `<div class="pagina-cab" style="margin-top:34px"><div><h2 style="margin:0;font-size:18px">${_('pan.colabora')}</h2></div></div><div class="rejilla">${ESTADO.colabora.map((p) => tarjetaProyecto(p)).join('')}</div>` : ''}`;
  escalarMinis();
  app.querySelectorAll('[data-aceptar],[data-rechazar]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.aceptar || b.dataset.rechazar, si = !!b.dataset.aceptar;
    b.closest('.invitacion').querySelectorAll('button').forEach((x) => x.disabled = true);
    try { const r = await llamar(`invitaciones/${id}/${si ? 'aceptar' : 'rechazar'}`, {}); await cargar(); if (si) { toast(_('pan.aceptadaOk')); ir(`${B}/p/${r.proyecto}#oficina`); } else { toast(_('pan.rechazadaOk'), 'info'); pintar(); } }
    catch (x) { toast(x.message, 'error'); pintar(); }
  });
  const crear = async (pre = '') => {
    const opciones = [['galeria', 'gal'], ['web', 'web'], ['app', 'app'], ['juego', 'juego'], ['documento', 'doc'], ['vacio', 'vacio']];
    const inicial = pre ? 'galeria' : 'web';
    const p = dialogo({ titulo: _('pan.nuevo'), texto: _('np.d'),
      html: `<div class="campos"><label class="campo">${_('np.nombre')}<input id="np-nombre" placeholder="${esc(_('np.nombrePh'))}" maxlength="60" required autocomplete="off"></label>
        <div class="plantillas">${opciones.map(([v, k]) => `<label class="plantilla"><input type="radio" name="np-pl" value="${v}"${v === inicial ? ' checked' : ''}><b>${_('np.' + k + 'T')}</b><span>${_('np.' + k + 'D')}</span></label>`).join('')}</div>
        <div class="galeria-np" id="np-gal" hidden><div class="galeria-filtro" id="np-cats"></div><div class="galeria-rejilla" id="np-rej"><p class="suave">${esc(_('cargando'))}</p></div></div></div>`,
      aceptar: _('np.crear'), alAceptar: () => {
        const tipo = document.querySelector('[name=np-pl]:checked').value;
        const g = document.querySelector('[name=np-g]:checked');
        return { nombre: $('#np-nombre').value, plantilla: tipo === 'galeria' ? (g ? 'g:' + g.value : 'web') : tipo };
      } });
    const gal = $('#np-gal'); let datos = null, cat = '';
    const lg = LANG === 'es' ? 'es' : 'en';
    const pintarRej = () => {
      const lista = datos.plantillas.filter((t) => !cat || t.cat === cat);
      $('#np-rej').innerHTML = lista.map((t) => `<label class="galeria-item"><input type="radio" name="np-g" value="${t.clave}"${t.clave === pre ? ' checked' : ''}><img src="${B}/galeria/${t.clave}/img/${t.miniatura}" alt="" loading="lazy" width="200" height="112"><b>${esc(t.nombre[lg])}</b><span>${esc(t.lema[lg])}</span><a href="${B}/galeria/${t.clave}/${lg === 'es' ? '' : 'en.html'}" target="_blank" rel="noopener">${esc(_('np.galVer'))}</a></label>`).join('');
      if (!document.querySelector('[name=np-g]:checked')) { const x = document.querySelector('[name=np-g]'); if (x) x.checked = true; }
      const sel = document.querySelector('[name=np-g]:checked'); if (sel && pre) sel.closest('.galeria-item').scrollIntoView({ block: 'nearest' });
    };
    const abrir = async () => {
      const on = document.querySelector('[name=np-pl]:checked').value === 'galeria';
      gal.hidden = !on; gal.closest('.dlg').classList.toggle('ancho', on);
      if (on && !datos) {
        try { datos = await llamar('galeria'); } catch { $('#np-rej').innerHTML = `<p class="suave">${esc(_('err.generico'))}</p>`; return; }
        $('#np-cats').innerHTML = `<button type="button" class="on" data-cat="">${esc(_('np.galTodas'))} (${datos.plantillas.length})</button>` + datos.categorias.filter((c) => datos.plantillas.some((t) => t.cat === c.clave)).map((c) => `<button type="button" data-cat="${c.clave}">${esc(c.nombre[lg])}</button>`).join('');
        $('#np-cats').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; $('#np-cats').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); pintarRej(); };
        pintarRej();
      }
    };
    document.querySelectorAll('[name=np-pl]').forEach((r) => r.addEventListener('change', abrir));
    abrir();
    const r = await p;
    if (!r || !r.nombre) return;
    try { const x = await llamar('proyectos', r); await cargar(); ir(B + '/p/' + x.id + '#equipo'); toast(_('np.ok')); } catch (e) { toast(e.message, 'error'); }
  };
  { let pre = ''; try { pre = sessionStorage.getItem('coop_plantilla') || ''; sessionStorage.removeItem('coop_plantilla'); } catch {} if (pre && /^[a-z0-9-]{2,30}$/.test(pre)) setTimeout(() => crear(pre), 50); }
  $('#abrirnuevo').onclick = () => crear(); const nt = $('#nuevatarjeta'); if (nt) nt.onclick = () => crear();
  const pn = $('#ponnombre'); if (pn) pn.onclick = cambiarNombre;
}

function paginaPlan() {
  if (!ESTADO.cuenta) return ir(B + '/entrar');
  migas([[_('lat.plan')]]); accionesCabecera('');
  app.innerHTML = `
  <div class="pagina-cab"><div><h1>${_('lat.plan')}</h1><p>${_('plp.d', { plan: _('plan.n.' + ESTADO.cuenta.plan) })}</p></div>
    ${ESTADO.cuenta.suscrito ? `<button class="btn sec" id="portal">${ico('tarjeta')}<span>${_('plp.facturas')}</span></button>` : ''}</div>
  ${ESTADO.modoPrueba ? `<div class="info-caja">${ico('info')}<div>${_('plp.prueba')}</div></div>` : ''}
  ${tarjetasPlanes(ESTADO.cuenta.plan)}
  <div class="caja fila entre" style="margin-top:22px;align-items:center"><div class="fila" style="gap:12px">${av(ESTADO.cuenta.nombre, true)}<div><b>${esc(ESTADO.cuenta.nombre)}</b><div class="tenue">${esc(ESTADO.cuenta.email)}</div></div></div>
    <button class="btn sec peq" id="cambiarnom">${ico('editar')}<span>${_('cuenta.nombre')}</span></button></div>`;
  enlazarPlanes();
  const po = $('#portal'); if (po) po.onclick = async () => { try { location.href = (await llamar('pago/portal', {})).url; } catch (x) { toast(x.message, 'error'); } };
  $('#cambiarnom').onclick = cambiarNombre;
}

// ---------- proyecto ----------
let DET = null;
async function proyecto(id) {
  if (!ESTADO.cuenta && !ESTADO.miembro) return ir(B + '/entrar');
  const mio = (ESTADO.proyectos || []).find((x) => x.id === id);
  const p = mio || (ESTADO.colabora || []).find((x) => x.id === id) || (ESTADO.miembro?.proyecto?.id === id ? ESTADO.miembro.proyecto : null);
  if (!p) { app.innerHTML = `<div class="vacio-bloque"><span class="ico-grande">${ico('carpeta')}</span><h3>${_('pro.noT')}</h3><p>${_('pro.noD')}</p><a class="btn sec" href="${B}/panel" data-ir>${_('pro.volver')}</a></div>`; return; }
  p._mio = !!mio;
  PROY_ACTUAL = p;
  conectarVivo(p);
  try { DET = await llamar('proyectos/' + id); } catch { DET = { tareas: [], notas: [], actividad: [], turnos: [] }; }
  const hashTodo = (location.hash || '#oficina').slice(1), tab0 = hashTodo.split('/')[0], subTab = hashTodo.split('/').slice(1).join('/');
  TAB_ACTUAL = seccionesDe(p).some((s) => s[0] === tab0) ? tab0 : 'oficina';
  pintarLateral(location.pathname); pintarBarraMovil();
  const yo = p.plazas.find((x) => x.prompt && (p._mio ? x.dueño : true));
  accionesCabecera(`<a class="btn sec peq" href="${esc(p.vista)}" target="_blank" rel="noopener">${ico('externo')}<span class="txt-largo">${_('pro.abrirWeb')}</span></a><button class="btn acento peq" id="miprompt">${ico('copiar')}<span>${_('pro.miPrompt')}</span></button>`);
  app.innerHTML = `
  ${p.pausado ? `<div class="aviso-caja">${ico('alerta')}<div>${_('pro.pausa', { plan: _('plan.n.' + (ESTADO.cuenta?.plan || 'gratis')), n: ESTADO.plan.proyectos })} ${p._mio ? `<a href="${B}/plan" data-ir>${_('pro.mejorar')}</a>` : _('pro.avisaDueno')}</div></div>` : ''}
  <div class="pagina-cab"><div><h1 id="titulo-seccion"></h1><p id="desc-seccion"></p></div><div class="fila" id="acc-seccion"></div></div>
  <section id="contenido"></section>`;
  $('#miprompt').onclick = (e) => copiar(yo.prompt, e.currentTarget);
  pintarPestana(p, TAB_ACTUAL, subTab);
}
async function recargarDet(p, tab) { DET = await llamar('proyectos/' + p.id); pintarPestana(p, tab); pintarLateral(location.pathname); }

// Tareas, Notas, Actividad y Resumen al día sin recargar la página: se vuelven a pedir al entrar en la pestaña
// y cuando una IA o alguien del equipo cambia algo (evento «cambio» del canal en directo). No se repinta mientras
// escribes o tienes un diálogo abierto (se hace al terminar) y se respetan los «detalles» abiertos y el scroll.
const TABS_DET = ['resumen', 'tareas', 'notas', 'actividad'];
let DET_PEND = null, DET_SUCIO = false, DET_ULT = 0;
function editandoPestana() {
  if (document.querySelector('.dlg-fondo')) return true;
  const c = $('#contenido'); if (!c) return false;
  const a = document.activeElement;
  if (a && c.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  return [...c.querySelectorAll('input:not([type=hidden]):not([type=checkbox]), textarea')].some((x) => x.value.trim());
}
function repintarConservando(p) {
  DET_SUCIO = false;
  const c = $('#contenido'); if (!c || !TABS_DET.includes(TAB_ACTUAL)) return;
  const abiertos = new Set([...c.querySelectorAll('details[open]')].map((d) => d.textContent.slice(0, 200)));
  const y = window.scrollY;
  pintarPestana(p, TAB_ACTUAL);
  c.querySelectorAll('details').forEach((d) => { if (abiertos.has(d.textContent.slice(0, 200))) d.open = true; });
  window.scrollTo(0, y);
}
async function refrescarDet(p) {
  if (!PROY_ACTUAL || PROY_ACTUAL.id !== p.id) return;
  DET_ULT = Date.now();
  let nuevo; try { nuevo = await llamar('proyectos/' + p.id); } catch { return; }
  if (!PROY_ACTUAL || PROY_ACTUAL.id !== p.id || JSON.stringify(nuevo) === JSON.stringify(DET)) return;
  DET = nuevo; pintarLateral(location.pathname);
  if (!TABS_DET.includes(TAB_ACTUAL)) return;
  if (editandoPestana()) { DET_SUCIO = true; return; }
  repintarConservando(p);
}
// llamada desde el canal en directo: agrupa ráfagas y como mucho una petición cada 1,5 s
function detCambio(p) {
  if (!TABS_DET.includes(TAB_ACTUAL) && TAB_ACTUAL !== 'oficina') { DET_SUCIO = true; return; }
  clearTimeout(DET_PEND);
  DET_PEND = setTimeout(() => refrescarDet(p), Math.max(400, 1500 - (Date.now() - DET_ULT)));
}
document.addEventListener('focusout', () => setTimeout(() => {
  if (DET_SUCIO && PROY_ACTUAL && TABS_DET.includes(TAB_ACTUAL) && !editandoPestana()) repintarConservando(PROY_ACTUAL);
}, 300));

// ---------- resúmenes diarios por correo ----------
async function paginaResumenes() {
  if (!ESTADO.cuenta) return ir(B + '/entrar');
  migas([[_('lat.resumenes')]]); accionesCabecera('');
  app.innerHTML = `<p class="suave">${_('cargando')}</p>`;
  let d; try { d = await llamar('resumenes'); } catch (x) { app.innerHTML = `<div class="aviso-caja">${ico('alerta')}<div>${esc(x.message)}</div></div>`; return; }
  const a = d.ajustes;
  const horas = Array.from({ length: 17 }, (_x, i) => i + 6);
  app.innerHTML = `
  <div class="pagina-cab"><div><h1>${_('lat.resumenes')}</h1><p>${_('res.d')}</p></div></div>
  ${!d.permitido ? `<div class="caja fila entre" style="margin-bottom:18px;align-items:center"><div class="fila" style="gap:14px;flex-wrap:nowrap"><span class="ico-caja-s">${ico('candado')}</span><div><b>${_('res.bloqT')}</b><div class="suave">${_('res.bloqD')}</div></div></div><button class="btn acento" id="mejorar">${_('res.bloqB', { precio: precioTxt(10) })}</button></div>` : ''}
  <div class="res-grid">
    <form class="caja res-form" id="fres">
      <label class="interruptor"><input type="checkbox" id="r-activo" ${a.activo ? 'checked' : ''} ${d.permitido ? '' : 'disabled'}><span class="pista"></span><span><b>${_('res.activar')}</b><span class="tenue" style="display:block">${_('res.a', { email: d.email })}</span></span></label>
      <div class="res-campos ${a.activo ? '' : 'apagado'}">
        <div class="dos"><label class="campo">${_('res.hora')}<select id="r-hora">${horas.map((h) => `<option value="${h}" ${h === a.hora ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select></label>
          <label class="campo">${_('res.dias')}<select id="r-dias"><option value="laborables" ${a.dias === 'laborables' ? 'selected' : ''}>${_('res.laborables')}</option><option value="todos" ${a.dias === 'todos' ? 'selected' : ''}>${_('res.todos')}</option></select></label></div>
        <div class="campo"><span>${_('lat.proyectos')}</span>
          <div class="res-proys">${d.proyectos.length ? `<label class="chk"><input type="checkbox" id="r-todos" ${!a.proyectos.length ? 'checked' : ''}><span>${_('res.todosProy')}</span></label>${d.proyectos.map((p) => `<label class="chk"><input type="checkbox" class="r-p" value="${esc(p.id)}" ${!a.proyectos.length || a.proyectos.includes(p.id) ? 'checked' : ''}><span>${esc(p.nombre)}</span></label>`).join('')}` : `<span class="tenue">${_('res.sinProy')}</span>`}</div></div>
        <label class="chk"><input type="checkbox" id="r-sin" ${a.sinActividad ? 'checked' : ''}><span>${_('res.sinAct')}</span></label>
        <p class="tenue" style="margin:0">${_('res.nota')}${a.enviados ? ' ' + _('res.enviados', { n: a.enviados }) : ''}</p>
      </div>
      <div class="fila" style="margin-top:6px"><button class="btn acento" ${d.permitido ? '' : 'disabled'}>${ico('check')}<span>${_('guardar')}</span></button><button type="button" class="btn sec" id="r-prueba" ${d.permitido ? '' : 'disabled'}>${ico('enviar')}<span>${_('res.prueba')}</span></button></div>
    </form>
    <div class="caja res-vista"><div class="fila entre" style="margin-bottom:10px"><h3 style="margin:0">${ico('ojo')} ${_('res.vista')}</h3><span class="tenue">${_('res.vistaD')}</span></div>
      <div class="res-asunto"><span class="tenue">${_('res.asunto')}</span> ${esc(d.vista.asunto)}</div>
      <iframe id="r-vista" title="${esc(_('res.vista'))}" sandbox></iframe></div>
  </div>`;
  $('#r-vista').srcdoc = d.vista.html;
  const campos = $('.res-campos');
  $('#r-activo').onchange = (e) => campos.classList.toggle('apagado', !e.target.checked);
  const todos = $('#r-todos');
  if (todos) { todos.onchange = () => document.querySelectorAll('.r-p').forEach((x) => (x.checked = todos.checked)); document.querySelectorAll('.r-p').forEach((x) => x.onchange = () => { todos.checked = [...document.querySelectorAll('.r-p')].every((y) => y.checked); }); }
  $('#fres').onsubmit = async (e) => {
    e.preventDefault();
    const marcados = [...document.querySelectorAll('.r-p:checked')].map((x) => x.value);
    const cuerpo = { activo: $('#r-activo').checked, hora: Number($('#r-hora').value), dias: $('#r-dias').value, sinActividad: $('#r-sin').checked, proyectos: todos?.checked ? [] : marcados };
    try { await llamar('resumenes', cuerpo); toast(cuerpo.activo ? _(cuerpo.dias === 'todos' ? 'res.okTodos' : 'res.okLab', { hora: String(cuerpo.hora).padStart(2, '0') + ':00' }) : _('res.off')); paginaResumenes(); } catch (x) { toast(x.message, 'error'); }
  };
  $('#r-prueba').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await llamar('resumenes/prueba', {}); toast(_('res.enviadoA', { email: r.email })); } catch (x) { toast(x.message, 'error'); } finally { b.disabled = false; } };
  const mj = $('#mejorar'); if (mj) mj.onclick = (e) => subirPlan('pro', e.currentTarget, null);
}
