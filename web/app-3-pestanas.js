// ================= Actividad y pestañas Resumen, Tareas, Notas, Equipo y Actividad =================
// Actividad en lenguaje normal: cada acción tiene su verbo («cambió», «guardó una versión»…) y cómo mostrar el detalle.
const VERBOS = {
  entrar: '', escribir: 'f', editar: 'f', ejecutar: 'c', guardar_version: 'm', tarea_nueva: 'm', tarea_actualizar: 'p', tarea_borrada: 'm',
  nota_nueva: 'm', nota_borrar: 'p', subir: 'f', borrar_archivo: 'f', carpeta: 'f', renombrar: 'p', archivos: '', ver_archivo: 'f', reservar: 'f', captura: '',
  leer: 'f', ver_ficheros: '', buscar: 'm', historial: '', tareas: '', notas: '', novedades: '', vista_previa: '', crear: '', 'nueva plaza': 'p', 'plaza quitada': 'p',
  'código regenerado': 'p', pizarra: '', mensaje: 'm', push: 'p', commit: 'p', sesion_local: 'p', canal: '', empiezo: 'm',
};
function frase(a) {
  const d = a.detalle || '';
  const modo = VERBOS[a.accion];
  const clave = 'act.' + a.accion.replace(/[ _]/g, '-').replace('código', 'codigo');
  let txt = modo === undefined ? esc(a.accion.replace(/_/g, ' ')) : _(clave), det = '';
  if (modo === 'f' && d) txt += ` <b>${esc(d)}</b>`;
  else if (modo === 'm' && d) txt += ` «${esc(d)}»`;
  else if ((modo === 'p' || modo === undefined) && d) txt += ` ${esc(d)}`;
  else if (modo === 'c' && d) det = d;
  return { txt, det };
}
const LECTURAS = new Set(['leer', 'ver_ficheros', 'buscar', 'historial', 'tareas', 'notas', 'novedades', 'vista_previa', 'entrar', 'archivos', 'ver_archivo', 'canal']);
function bloques() {
  const porTurno = new Map(), sueltas = [];
  for (const a of DET.actividad) { if (a.turno) { if (!porTurno.has(a.turno)) porTurno.set(a.turno, []); porTurno.get(a.turno).push(a); } else sueltas.push(a); }
  const out = DET.turnos.map((t) => ({ turno: t, persona: t.persona || _('panel'), ia: t.ia, t: t.t_fin, lineas: (porTurno.get(t.id) || []) }));
  let g = null;
  for (const a of sueltas) {
    const quien = a.persona || _('panel');
    if (g && g.persona === quien && g.ultT - a.t < 20 * 60000) { g.lineas.push(a); g.ultT = a.t; }
    else { g = { persona: quien, panel: !a.persona, t: a.t, ultT: a.t, lineas: [a] }; out.push(g); }
  }
  return out.filter((b) => b.turno || b.lineas.some((a) => !LECTURAS.has(a.accion))).sort((x, y) => y.t - x.t);
}
function chips(lineas) {
  const fich = new Set(lineas.filter((a) => a.accion === 'escribir' || a.accion === 'editar').map((a) => a.detalle));
  const n = (acc) => lineas.filter((a) => a.accion === acc).length;
  const c = [];
  if (fich.size) c.push(_('ch.ficheros', { n: fich.size }));
  if (n('guardar_version')) c.push(_('ch.versiones', { n: n('guardar_version') }));
  if (n('ejecutar')) c.push(_('ch.comandos', { n: n('ejecutar') }));
  const t = n('tarea_nueva') + n('tarea_actualizar'); if (t) c.push(_('ch.tareas', { n: t }));
  if (n('nota_nueva')) c.push(_('ch.notas', { n: n('nota_nueva') }));
  if (n('captura')) c.push(_('ch.web'));
  if (n('subir')) c.push(_('ch.subidos', { n: n('subir') }));
  return c.map((x) => `<span class="etq gris">${x}</span>`).join('');
}
function autoResumen(lineas) {
  const fich = [...new Set(lineas.filter((a) => a.accion === 'escribir' || a.accion === 'editar').map((a) => a.detalle))];
  const v = lineas.filter((a) => a.accion === 'guardar_version').map((a) => `«${a.detalle}»`);
  const partes = [];
  if (fich.length) partes.push(_('auto.cambio', { lista: fich.slice(0, 4).join(', ') + (fich.length > 4 ? ' ' + _('auto.ymas', { n: fich.length - 4 }) : '') }));
  if (v.length) partes.push(_('auto.guardo', { lista: v.join(', ') }));
  return partes.join('; ');
}
function bloqueHTML(b, compacto) {
  const lineas = [...b.lineas].sort((x, y) => x.t - y.t);
  const ini = lineas[0]?.t || b.t;
  const dur = Math.round((b.t - ini) / 60000);
  const cab = `<div class="quien"><b>${esc(b.persona)}</b>${b.ia ? ` <span class="tenue">${_('act.con', { ia: b.ia })}</span>` : ''} <span class="tenue">· ${compacto ? hace(b.t) : horaDe(ini)}${!compacto && dur >= 2 ? ` – ${horaDe(b.t)}` : ''}</span></div>`;
  let cuerpo;
  if (b.turno) cuerpo = `<div class="pide"><small>${_('act.pidio')}</small>${esc(b.turno.peticion)}</div><p class="hecho">${esc(b.turno.hecho)}</p>`;
  else { const r = autoResumen(lineas); cuerpo = `<div class="pide">${b.panel ? _('act.panelT') : _('act.sinResT')}</div><p class="hecho sin">${r ? r + '.' : b.panel ? lineas.map((a) => frase(a).txt.replace(/<[^>]+>/g, '')).slice(0, 3).join(', ') + '.' : _('act.sinResD')}</p>`; }
  const visibles = lineas.filter((a) => !LECTURAS.has(a.accion)).length;
  const det = compacto || !lineas.length ? '' : `<details><summary>${_('act.ver', { n: lineas.length })}${visibles !== lineas.length ? ' ' + _('act.conCambios', { n: visibles }) : ''}</summary><ul class="lista">${lineas.map((a) => { const f = frase(a); return `<li class="${LECTURAS.has(a.accion) ? 'lec' : ''}"><span class="tenue">${horaDe(a.t)}</span> · ${f.txt}${f.det ? `<span class="det">${esc(f.det)}</span>` : ''}</li>`; }).join('')}</ul></details>`;
  return `<div class="turno ${compacto ? 'compacto' : ''}">${av(b.persona)}<div class="cont">${cab}${cuerpo}${compacto ? '' : `<div class="chips">${chips(lineas)}</div>`}${det}</div></div>`;
}
function feedHTML(lista, compacto) {
  if (!lista.length) return `<p class="suave">${_('act.vacio')}</p>`;
  if (compacto) return lista.map((b) => bloqueHTML(b, true)).join('');
  let html = '', previo = '';
  for (const b of lista) {
    const dia = new Date(b.t).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });
    if (dia !== previo) { html += `<div class="dia">${esc(dia)}</div>`; previo = dia; }
    html += bloqueHTML(b, false);
  }
  return html;
}

const CLASE_NOTA = { decision: '', aviso: 'aviso', idea: 'azul', pendiente: 'malo', nota: 'gris' };
function tareaHTML(t) {
  const sig = { pendiente: ['en_curso', 'tar.empezar'], en_curso: ['hecha', 'tar.hecha'], hecha: ['pendiente', 'tar.reabrir'] }[t.estado];
  return `<div class="tarea">
    <div class="t">${esc(t.titulo)}</div>
    ${t.detalle ? `<details class="det"><summary>${_('tar.detalle')}</summary><p>${esc(t.detalle)}</p></details>` : ''}
    <div class="fila entre"><span class="tenue">${t.persona ? av(t.persona) + ' ' + esc(t.persona) : _('tar.sinAsignar')}</span>
      <span class="acc"><button class="btn fant peq" data-mover="${t.id}" data-estado="${sig[0]}">${_(sig[1])}</button><button class="btn fant peq icono" data-borrartarea="${t.id}" title="${esc(_('borrar'))}" aria-label="${esc(_('borrar'))}">${ico('papelera')}</button></span></div>
  </div>`;
}
function notaHTML(n) {
  return `<div class="nota ${n.tipo}">
    <div class="fila entre"><span class="etq ${CLASE_NOTA[n.tipo] ?? 'gris'}">${_('nota.t.' + (CLASE_NOTA[n.tipo] !== undefined ? n.tipo : 'nota'))}</span><button class="btn fant peq icono" data-borrarnota="${n.id}" title="${esc(_('borrar'))}" aria-label="${esc(_('borrar'))}">${ico('papelera')}</button></div>
    <div class="t">${esc(n.titulo)}</div>
    ${n.detalle ? `<details class="det"><summary>${_('nota.verDetalle')}</summary><p>${esc(n.detalle)}</p></details>` : ''}
    <div class="fila tenue">${av(n.persona || 'Coop')} ${esc(n.persona || 'Coop')} · ${fecha(n.t)}</div>
  </div>`;
}

function pintarPestana(p, tab, sub = '') {
  const c = $('#contenido');
  if (tab === 'equipo' && !p._mio) tab = 'oficina';
  TAB_ACTUAL = tab; encabezadoSeccion(p, tab); const accS = $('#acc-seccion'); if (accS) accS.innerHTML = '';
  if (tab === 'oficina') return pintarOficina(p);
  if (tab === 'codigo') return pintarCodigo(p, sub);
  if (tab === 'archivos') return pintarArchivos(p, sub);
  if (tab === 'tareas') {
    const cols = [['pendiente', 'tar.pendientes'], ['en_curso', 'tar.enCurso'], ['hecha', 'tar.hechas']];
    c.innerHTML = `
    <form id="ntarea" class="linea" style="margin-bottom:16px"><input id="ttitulo" placeholder="${esc(_('tar.nuevaPh'))}" maxlength="120" required><button class="btn acento">${ico('plus')}<span>${_('tar.anadir')}</span></button></form>
    <div class="kanban">${cols.map(([k, t]) => { const ts = DET.tareas.filter((x) => x.estado === k); return `<div class="col"><h3>${_(t)}<span class="etq gris">${ts.length}</span></h3>${ts.length ? ts.map(tareaHTML).join('') : `<div class="vacia">${_('tar.nada')}</div>`}</div>`; }).join('')}</div>
    <p class="tenue" style="margin-top:14px">${_('tar.nota')}</p>`;
    $('#ntarea').onsubmit = async (e) => { e.preventDefault(); await llamar(`proyectos/${p.id}/tareas`, { titulo: $('#ttitulo').value }).catch((x) => toast(x.message, 'error')); recargarDet(p, tab); };
    c.querySelectorAll('[data-mover]').forEach((b) => b.onclick = async () => { await llamar('tareas/' + b.dataset.mover, { estado: b.dataset.estado }).catch((x) => toast(x.message, 'error')); recargarDet(p, tab); });
    c.querySelectorAll('[data-borrartarea]').forEach((b) => b.onclick = async () => { if (!(await confirmar(_('tar.borrarT'), _('tar.borrarD'), { aceptar: _('borrar'), peligro: true }))) return; await llamar('tareas/' + b.dataset.borrartarea, { borrar: true }).catch((x) => toast(x.message, 'error')); recargarDet(p, tab); });
  } else if (tab === 'notas') {
    c.innerHTML = `
    <div class="caja" style="margin-bottom:16px">
      <form id="nnota" style="display:grid;gap:8px">
        <div class="linea" style="display:flex;gap:8px;flex-wrap:wrap"><select id="ntipo" style="flex:0 1 150px">${Object.keys(CLASE_NOTA).map((k) => `<option value="${k}" ${k === 'nota' ? 'selected' : ''}>${_('nota.t.' + k)}</option>`).join('')}</select>
          <input id="ntitulo" style="flex:1 1 240px;width:auto" placeholder="${esc(_('nota.ph'))}" maxlength="90" required><button class="btn acento">${_('nota.guardar')}</button></div>
        <textarea id="ndetalle" class="oculto" placeholder="${esc(_('nota.detallePh'))}"></textarea>
        <a href="#" id="masdet" class="tenue">+ ${_('nota.anadirDet')}</a>
      </form>
    </div>
    ${DET.notas.length ? `<div class="notas">${DET.notas.map(notaHTML).join('')}</div>` : `<p class="suave">${_('nota.vacio')}</p>`}`;
    $('#masdet').onclick = (e) => { e.preventDefault(); $('#ndetalle').classList.remove('oculto'); e.target.remove(); };
    $('#nnota').onsubmit = async (e) => { e.preventDefault(); await llamar(`proyectos/${p.id}/notas`, { tipo: $('#ntipo').value, titulo: $('#ntitulo').value, detalle: $('#ndetalle').value }).catch((x) => toast(x.message, 'error')); recargarDet(p, tab); };
    c.querySelectorAll('[data-borrarnota]').forEach((b) => b.onclick = async () => { if (!(await confirmar(_('nota.borrarT'), _('nota.borrarD'), { aceptar: _('borrar'), peligro: true }))) return; await llamar('notas/' + b.dataset.borrarnota, { borrar: true }).catch((x) => toast(x.message, 'error')); recargarDet(p, tab); });
  } else if (tab === 'equipo') {
    const plan = ESTADO.plan, lleno = p.plazas.length >= plan.plazas, nPlan = _('plan.n.' + ESTADO.cuenta.plan);
    const orden = ['gratis', 'pro', 'equipo'];
    const sigPlan = orden.slice(orden.indexOf(ESTADO.cuenta.plan) + 1).map((k) => [k, ESTADO.planes[k]]).find(([, x]) => x.plazas > p.plazas.length);
    const nSig = sigPlan ? _('plan.n.' + sigPlan[0]) : '';
    const recienId = Number(sessionStorage.getItem('coop-nueva-plaza') || 0); sessionStorage.removeItem('coop-nueva-plaza');
    const puntos = Array.from({ length: plan.plazas }, (_x, i) => `<span class="punto ${i < p.plazas.length ? 'lleno' : ''}"></span>`).join('');
    c.innerHTML = `
    ${new URLSearchParams(location.search).get('pago') === 'ok' ? `<div class="ok-caja">${ico('check')}<div>${_('eq.pagoOk', { plan: nPlan, n: plan.plazas })}</div></div>` : ''}
    <div class="eq-cab">
      <div>
        <h2 style="margin:0;font-size:15.5px">${_('eq.personas')}</h2>
        <div class="fila tenue" style="margin-top:4px"><span class="puntos">${puntos}</span> ${_('eq.cuenta', { n: p.plazas.length, max: plan.plazas, plan: nPlan })}</div>
      </div>
      <div class="fila">
        ${lleno && sigPlan ? `<button class="btn sec" data-subir="${sigPlan[0]}">${ico('plus')}<span>${_('eq.aumentar')}</span></button>` : ''}
        <button class="btn acento" id="abrir-anadir">${ico('plus')}<span>${_('eq.anadir')}</span></button>
      </div>
    </div>
    <div class="caja oculto" id="caja-anadir" style="margin-bottom:14px;border-color:var(--acento-borde)">
      ${lleno ? (sigPlan ? `
        <div class="mejora">
          <div><h3 style="margin:0 0 4px">${_('eq.maxT', { n: plan.plazas, plan: nPlan })}</h3>
            <p class="suave" style="margin:0">${_('eq.maxD', { plan: nSig, n: sigPlan[1].plazas, precio: precioTxt(sigPlan[1].precio) })}</p></div>
          <div class="fila"><button class="btn acento" data-subir="${sigPlan[0]}">${_('eq.pasarA', { plan: nSig, precio: precioTxt(sigPlan[1].precio) })}</button><button class="btn fant" id="cerrar-anadir">${_('ahoraNo')}</button></div>
        </div>` : `<p style="margin:0">${_('eq.maxCoop', { n: plan.plazas })}</p>`)
      : `<form id="nplaza" style="display:grid;gap:10px">
          <label for="persona"><b>${_('eq.quien')}</b> <span class="suave">${_('eq.quienD')}</span></label>
          <div class="linea" style="display:flex;gap:8px;flex-wrap:wrap"><input id="persona" style="flex:1 1 200px;width:auto" placeholder="${esc(_('eq.nombrePh'))}" maxlength="40" required autocomplete="off"><input id="persona-email" type="email" style="flex:1 1 220px;width:auto" placeholder="${esc(_('eq.correoPh'))}" maxlength="120" autocomplete="off" dir="ltr"><button class="btn acento">${_('eq.anadirB')}</button><button type="button" class="btn fant" id="cerrar-anadir">${_('cancelar')}</button></div>
          <div class="error" id="err" style="margin:0"></div>
        </form>`}
    </div>
    <div class="caja">
      <p class="suave" style="margin-top:0">${_('eq.explica')}</p>
      ${p.plazas.map((x) => `
      <div class="persona ${x.id === recienId ? 'recien' : ''}" id="pers-${x.id}">
        ${av(x.persona, true)}
        <div><b>${esc(x.persona)}</b> ${x.dueño ? `<span class="etq">${_('tu')}</span>` : ''} ${x.id === recienId && !x.dueño && !x.usos.length ? `<span class="etq azul">${_('eq.nueva')}</span>` : ''} ${x.pausada ? `<span class="etq aviso">${_('eq.pausada')}</span>` : ''} ${!x.dueño && x.invitacion ? `<span class="etq ${x.invitacion === 'aceptada' ? '' : x.invitacion === 'rechazada' ? 'malo' : 'gris'}">${_('eq.inv.' + x.invitacion)}</span>` : ''} ${x.alerta ? `<span class="etq malo">${ico('alerta')} ${_('eq.usadoDesde', { n: x.usos.filter((u) => Date.now() - u.ultima < (x.alerta === 'ahora' ? 1800000 : 86400000)).length })}</span>` : ''}
          <div class="tenue">${x.usos.length ? `${_('eq.usa', { ias: [...new Set(x.usos.map(nombreCliente))].slice(0, 3).join(', ') })} · ${hace(x.usos[0].ultima)}` : x.ultima_vez ? _('eq.entro', { t: hace(x.ultima_vez) }) : _('eq.noEntro')}${x.usos.length ? ` · <a href="#" data-donde="${x.id}">${_('eq.donde')}</a>` : ''}</div>${!x.dueño ? `<div class="tenue eq-correo">${x.email ? `${ico('correo')} <span dir="ltr">${esc(x.email)}</span> · ` : ''}<a href="#" data-correo="${x.id}">${x.email ? (x.invitacion === 'aceptada' ? _('eq.cambiarCorreo') : _('eq.reenviar')) : _('eq.invitar')}</a></div>` : ''}</div>
        <div class="fila acciones"><button class="btn peq" data-copiar="${x.id}">${ico('copiar')}<span>${_('eq.copiarPrompt')}</span></button><button class="btn fant peq" data-enlace="${x.id}" title="${esc(_('eq.enlaceT'))}">${ico('enlace')}<span>${_('eq.enlace')}</span></button><button class="btn fant peq" data-ver="${x.id}">${x.id === recienId ? _('ocultar') : _('ver')}</button><button class="btn fant peq" data-regen="${x.id}">${_('eq.nuevoCodigo')}</button>${x.dueño ? '' : `<button class="btn fant peq" data-quitar="${x.id}" style="color:var(--rojo)">${_('eq.quitar')}</button>`}</div>
        ${x.alerta ? `<div class="alerta-uso">
          <div><b>${_(x.alerta === 'ahora' ? 'eq.alertaAhora' : 'eq.alertaHoy')}</b>
          <div class="suave" style="margin-top:2px">${_('eq.alertaD')}</div>
          ${sitiosHTML(x.usos.filter((u) => Date.now() - u.ultima < 86400000))}</div>
          <div class="fila"><button class="btn peq" data-regen="${x.id}">${_('eq.generar')}</button><button class="btn sec peq" data-alertaok="${x.id}">${_('eq.esCorrecto')}</button></div>
        </div>` : ''}
        <div class="donde oculto" id="donde-${x.id}"><div class="tenue" style="margin-bottom:6px">${_('eq.dondeT')}</div>${sitiosHTML(x.usos)}<p class="tenue" style="margin:8px 0 0;font-size:12.5px">${_('eq.dondeD')}</p></div>
        ${x.id === recienId ? `<div class="ok-caja" style="grid-column:1/-1;margin:0">${ico('check')}<div>${x.usos.length || x.dueño ? _('eq.codigoNuevo') : _('eq.listo')}</div></div>` : ''}
        <div class="prompt ${x.id === recienId ? '' : 'oculto'}" id="prompt-${x.id}">${esc(x.prompt)}</div>
      </div>`).join('')}
      ${!lleno ? `<button class="hueco" id="hueco-anadir">${ico('plus')}<span>${_('eq.anadir')}</span> <span class="tenue">(${_('eq.libres', { n: plan.plazas - p.plazas.length })})</span></button>`
        : sigPlan ? `<button class="hueco" data-subir="${sigPlan[0]}">${ico('plus')}<span>${_('eq.masPersonas', { plan: nSig, n: sigPlan[1].plazas })}</span></button>` : ''}
    </div>
    <details style="margin-top:28px"><summary class="tenue">${_('eq.borrarProy')}</summary>
      <form id="borrar" class="linea" style="margin-top:10px"><input id="confirmar" placeholder="${esc(_('eq.borrarPh', { nombre: p.nombre }))}"><button class="btn malo">${_('borrar')}</button></form></details>`;
    const abrir = () => { $('#caja-anadir').classList.remove('oculto'); $('#caja-anadir').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const i = $('#persona'); if (i) i.focus(); };
    $('#abrir-anadir').onclick = abrir; const h = $('#hueco-anadir'); if (h) h.onclick = abrir;
    const ca = $('#cerrar-anadir'); if (ca) ca.onclick = () => $('#caja-anadir').classList.add('oculto');
    c.querySelectorAll('[data-subir]').forEach((b) => b.onclick = () => subirPlan(b.dataset.subir, b, p));
    if (recienId) $('#pers-' + recienId)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    c.querySelectorAll('[data-copiar]').forEach((b) => b.onclick = () => copiar(p.plazas.find((x) => x.id == b.dataset.copiar).prompt, b));
    c.querySelectorAll('[data-ver]').forEach((b) => b.onclick = () => { const el = $('#prompt-' + b.dataset.ver); el.classList.toggle('oculto'); b.textContent = el.classList.contains('oculto') ? _('ver') : _('ocultar'); });
    c.querySelectorAll('[data-enlace]').forEach((b) => b.onclick = () => copiar(p.plazas.find((x) => x.id == b.dataset.enlace).enlace, b));
    c.querySelectorAll('[data-correo]').forEach((a) => a.onclick = async (e) => {
      e.preventDefault(); const x = p.plazas.find((y) => y.id == a.dataset.correo);
      const r = await dialogo({ titulo: _('eq.correoT', { persona: x.persona }), texto: _('eq.correoD'), campos: [{ etiqueta: _('eq.correoCampo'), valor: x.email || '', placeholder: 'nombre@ejemplo.com', tipo: 'email' }], aceptar: _('eq.correoEnviar') });
      if (r == null) return;
      const email = (Array.isArray(r) ? r[0] : r?.[0] ?? r) || '';
      try { await llamar(`plazas/${x.id}/correo`, { email: String(email).trim() }); if (String(email).trim()) toast(_('eq.correoOk', { email: String(email).trim() })); await cargar(); pintar(); } catch (y) { toast(y.message, 'error'); }
    });
    c.querySelectorAll('[data-donde]').forEach((a) => a.onclick = (e) => { e.preventDefault(); $('#donde-' + a.dataset.donde).classList.toggle('oculto'); });
    c.querySelectorAll('[data-regen]').forEach((b) => b.onclick = async () => { if (!(await confirmar(_('eq.regenT'), _('eq.regenD'), { aceptar: _('eq.generar') }))) return; const r = await llamar(`plazas/${b.dataset.regen}/regenerar`, {}).catch((x) => toast(x.message, 'error')); if (r) sessionStorage.setItem('coop-nueva-plaza', b.dataset.regen); await cargar(); pintar(); });
    c.querySelectorAll('[data-alertaok]').forEach((b) => b.onclick = async () => { await llamar(`plazas/${b.dataset.alertaok}/alerta-ok`, {}).catch((x) => toast(x.message, 'error')); await cargar(); pintar(); });
    c.querySelectorAll('[data-quitar]').forEach((b) => b.onclick = async () => { if (!(await confirmar(_('eq.quitarT'), _('eq.quitarD'), { aceptar: _('eq.quitarB'), peligro: true }))) return; await llamar(`plazas/${b.dataset.quitar}/quitar`, {}).catch((x) => toast(x.message, 'error')); await cargar(); pintar(); });
    const np = $('#nplaza'); if (np) np.onsubmit = async (e) => {
      e.preventDefault(); const b = e.submitter; if (b) b.disabled = true;
      try { const r = await llamar(`proyectos/${p.id}/plazas`, { persona: $('#persona').value, email: $('#persona-email').value }); if (r.id) sessionStorage.setItem('coop-nueva-plaza', r.id); if ($('#persona-email').value.trim()) toast(_('eq.correoOk', { email: $('#persona-email').value.trim() })); await cargar(); pintar(); }
      catch (x) { $('#err').textContent = x.message; if (b) b.disabled = false; }
    };
    $('#borrar').onsubmit = async (e) => { e.preventDefault(); try { await llamar(`proyectos/${p.id}/borrar`, { confirmar: $('#confirmar').value }); await cargar(); ir(B + '/panel'); } catch (x) { toast(x.message, 'error'); } };
  } else if (tab === 'actividad') {
    c.innerHTML = `<div class="caja" style="padding-top:4px">${feedHTML(bloques(), false)}</div>
    <p class="tenue" style="margin-top:12px">${_('act.nota')}</p>`;
  } else {
    const encurso = DET.tareas.filter((t) => t.estado === 'en_curso');
    const pend = DET.tareas.filter((t) => t.estado === 'pendiente');
    c.innerHTML = `
    <div class="resumen">
      <div class="vista">
        <div class="tb"><span class="url" dir="ltr">${esc(p.vista.replace('https://', ''))}</span><span class="fila" style="gap:2px"><button class="btn fant peq icono" id="recargar" title="${esc(_('recargar'))}">${ico('recargar')}</button><a class="btn fant peq icono" href="${esc(p.vista)}" target="_blank" rel="noopener" title="${esc(_('abrirPestana'))}">${ico('externo')}</a></span></div>
        <div class="marco"><iframe id="vistaf" src="${esc(p.vista)}" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads" title="${esc(_('vistaPrevia'))}"></iframe></div>
      </div>
      <div class="lateral">
        <div class="caja"><div class="fila entre"><h3 style="margin:0">${_('sec.tareas')}</h3><a href="#tareas" class="tenue" data-ir-tab="tareas">${_('verTodas')}</a></div>
          ${encurso.length || pend.length ? `<ul class="lista">${[...encurso, ...pend].slice(0, 5).map((t) => `<li class="fila entre" style="flex-wrap:nowrap"><span>${esc(t.titulo)}</span><span class="etq ${t.estado === 'en_curso' ? '' : 'gris'}">${t.estado === 'en_curso' ? (t.persona ? esc(t.persona) : _('tar.enCursoMin')) : _('tar.pendienteMin')}</span></li>`).join('')}</ul>` : `<p class="suave" style="margin:6px 0 0">${_('tar.ninguna')}</p>`}</div>
        <div class="caja"><div class="fila entre"><h3 style="margin:0">${_('sec.notas')}</h3><a href="#notas" class="tenue" data-ir-tab="notas">${_('verTodas')}</a></div>
          ${DET.notas.length ? `<ul class="lista">${DET.notas.slice(0, 3).map((n) => `<li><span class="etq ${CLASE_NOTA[n.tipo] ?? 'gris'}">${_('nota.t.' + (CLASE_NOTA[n.tipo] !== undefined ? n.tipo : 'nota'))}</span> ${esc(n.titulo)}</li>`).join('')}</ul>` : `<p class="suave" style="margin:6px 0 0">${_('nota.ninguna')}</p>`}</div>
        <div class="caja"><div class="fila entre"><h3 style="margin:0">${_('res.ultimos')}</h3><a href="#actividad" class="tenue" data-ir-tab="actividad">${_('verTodo')}</a></div>
          ${feedHTML(bloques().slice(0, 4), true)}</div>
      </div>
    </div>`;
    $('#recargar').onclick = () => { const f = $('#vistaf'); f.src = f.src; };
    c.querySelectorAll('[data-ir-tab]').forEach((a) => a.onclick = (e) => { e.preventDefault(); cambiarTab(a.dataset.irTab); });
  }
}
