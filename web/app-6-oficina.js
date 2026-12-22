// ================= Pestaña «Oficina» (en directo) =================
let OF = null, VIVO = null, OF_P = null, OF_FILTRO = 'todo', OF_UMBRAL = 0, OF_PEND = null;

// Conexión en directo: se abre al entrar en un proyecto (cuenta presencia) y se cierra al salir.
function conectarVivo(p) {
  if (VIVO && VIVO.pid === p.id) return;
  desconectarVivo();
  const es = new EventSource(`${B}/api/proyectos/${p.id}/vivo`);
  VIVO = { pid: p.id, es };
  es.onmessage = (ev) => {
    let d; try { d = JSON.parse(ev.data); } catch { return; }
    if (d.tipo === 'senal') return vozSenal(d.de, d.datos);
    if (d.tipo === 'cambio' || d.tipo === 'hola') { clearTimeout(OF_PEND); OF_PEND = setTimeout(() => refrescarOficina(p), d.tipo === 'hola' ? 0 : 200); }
    if (d.tipo === 'cambio' && (d.que || []).some((q) => q === 'actividad' || q === 'sesiones' || q === 'todo')) detCambio(p);
  };
}
function desconectarVivo() { if (VIVO) { VIVO.es.close(); VIVO = null; } vozSalir(true); }
window.addEventListener('popstate', () => { if (!location.pathname.startsWith(B + '/p/')) desconectarVivo(); });

async function refrescarOficina(p) {
  let nuevo; try { nuevo = await llamar(`proyectos/${p.id}/oficina`); } catch { return; }
  avisosNavegador(nuevo);
  OF = nuevo;
  vozSincronizar(p);
  if ($('#oficina')) dibujarOficina(p);
}
// Textos del canal: los avisos y eventos de Coop llegan como «@clave {datos}» y se traducen aquí.
function textoCanal(t) {
  const m = /^@([\w.]+)\s+(\{.*\})$/s.exec(t || '');
  if (!m) return esc(t);
  try { return _(m[1], JSON.parse(m[2])); } catch { return esc(t); }
}
function avisosNavegador(nuevo) {
  const max = Math.max(0, ...nuevo.canal.map((m) => m.id));
  if (OF && max > OF_UMBRAL && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    for (const m of nuevo.canal.filter((x) => x.id > OF_UMBRAL && x.plaza !== nuevo.yo && (x.tipo === 'persona' || x.tipo === 'aviso' || x.tipo === 'ia')).slice(-3)) {
      const cuerpo = textoCanal(m.texto).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      try { new Notification(m.tipo === 'aviso' ? _('of.notifAviso') : `${m.persona || 'Coop'}${m.via ? ' (' + m.via + ')' : ''}`, { body: cuerpo.slice(0, 180), tag: 'coop-' + m.id }); } catch {}
    }
  }
  OF_UMBRAL = Math.max(OF_UMBRAL, max);
}

function pintarOficina(p) {
  OF_P = p;
  $('#contenido').innerHTML = `<div id="oficina" class="of"><p class="suave">${_('of.entrando')}</p></div>`;
  conectarVivo(p);
  if (OF && VIVO?.pid === p.id) dibujarOficina(p); else refrescarOficina(p);
}

function dibujarOficina(p) {
  const raiz = $('#oficina'); if (!raiz || !OF) return;
  const yo = OF.personas.find((x) => x.yo) || {};
  const dentro = OF.personas.filter((x) => x.online && x.estado !== 'fuera').length;
  const trabajandoN = OF.sesiones.filter((s) => s.trabajando).length;
  const enVoz = OF.personas.filter((x) => x.voz);
  const primeraVez = !raiz.querySelector('.of-grid');
  const borrador = $('#of-texto')?.value || '';
  const escribiendo = document.activeElement?.id === 'of-texto'; const selIni = $('#of-texto')?.selectionStart;
  const scrollCanal = $('#of-canal-lista'); const pegadoAbajo = !scrollCanal || scrollCanal.scrollHeight - scrollCanal.scrollTop - scrollCanal.clientHeight < 40;
  const reposCompartidos = repoChoques();
  raiz.innerHTML = `
  <div class="of-barra">
    <div class="fila" style="gap:10px">
      <span class="etq ${dentro ? '' : 'gris'}"><span class="pulso ${dentro ? 'on' : ''}"></span>${_('of.dentro', { n: dentro })}</span>
      <span class="tenue of-reloj" id="of-reloj">${new Date().toLocaleString(LOC, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      ${trabajandoN ? `<span class="etq azul">${ico('terminal')}${_('of.iasTrabajando', { n: trabajandoN })}</span>` : ''}
    </div>
    <div class="fila">
      ${'Notification' in window && Notification.permission !== 'granted' ? `<button class="btn sec peq" id="of-avisos">${ico('campana')}<span>${_('of.avisos')}</span></button>` : ''}
      ${yo.estado === 'fuera' ? `<button class="btn acento peq" id="of-volver">${ico('check')}<span>${_('of.vuelto')}</span></button>` : `<button class="btn sec peq" id="of-fuera">${ico('cafe')}<span>${_('of.meVoy')}</span></button>`}
      ${VOZ.dentro ? `<button class="btn malo peq" id="of-voz-salir">${ico('salir')}<span>${_('of.salirSala')}</span></button>` : `<button class="btn peq" id="of-voz-entrar">${ico('cascos')}<span>${_('of.entrarSala')}</span></button>`}
    </div>
  </div>
  <div class="of-grid">
    <div class="of-main">
      <div class="of-arriba ${DEC.activo ? 'editando' : ''}">
        <div class="of-sala-dibujo ${DEC.activo ? 'editando' : ''}"><canvas id="of-canvas" width="416" height="240"></canvas><div class="of-etiquetas" id="of-etiquetas"></div>${yo.id && !DEC.activo ? `<button class="btn peq of-decorar-mapa" id="of-decorar">${ico('editar')}<span>${_('of.decorar')}</span></button>` : ''}</div>
        <div id="of-deco"></div>
        <div class="of-presencia">${OF.personas.map(tarjetaPresencia).join('')}</div>
      </div>
      <div id="of-pantallas" class="of-pantallas"></div>
      <section class="of-pizarra">
        <div class="of-pizarra-cab"><div><h2>${_('of.pizarraT')}</h2><p>${_('of.pizarraD')}</p></div>
          <div class="fila">${reposCompartidos.map((r) => `<span class="etq aviso">${ico('alerta')}${_('of.mismoRepo', { personas: r.personas.join(' & '), repo: r.repo })}</span>`).join('')}</div></div>
        ${pizarraHTML()}
      </section>
    </div>
    <aside class="of-lado">
      <div class="caja of-voz">
        <div class="fila entre"><h3 style="margin:0">${ico('cascos')}${_('of.salaVoz')}</h3><span class="tenue">${enVoz.length ? _('of.dentroN', { n: enVoz.length }) : _('of.vacia')}</span></div>
        ${enVoz.map((x) => `<div class="of-voz-p" data-hab="${x.id}">${av(x.persona)}<div style="flex:1;min-width:0"><b>${esc(x.persona)}</b>${x.yo ? ` <span class="tenue">(${_('tu')})</span>` : ''}<div class="tenue">${x.voz.silenciado ? _('of.microOff') : _('of.microOn')}${x.voz.pantalla ? ' · ' + _('of.compartiendo') : ''}</div></div><span class="ondas"><i></i><i></i><i></i></span></div>`).join('') || `<p class="tenue" style="margin:8px 0 0">${_('of.nadieSala')}</p>`}
        ${VOZ.dentro ? `<div class="of-voz-ctrl"><button class="btn sec peq" id="of-mute">${ico(VOZ.silenciado ? 'micOff' : 'mic')}<span>${VOZ.silenciado ? _('of.abrirMicro') : _('of.silenciar')}</span></button><button class="btn sec peq" id="of-pantalla">${ico('pantalla')}<span>${VOZ.pantalla ? _('of.dejarCompartir') : _('of.compartir')}</span></button></div>` : ''}
      </div>
      <div class="caja of-hoy">
        <h3 style="margin:0">${ico('resumen')}${_('of.hoyT')}</h3>
        <div class="of-hoy-rej"><div><b>${OF.hoy.tareas}</b><span>${_('of.hoyTareas')}</span></div><div><b>${OF.hoy.versiones}</b><span>${_('of.hoyVersiones')}</span></div>
          <div class="${OF.hoy.pisadas ? 'naranja' : ''}"><b>${OF.hoy.pisadas}</b><span>${_('of.hoyPisadas')}</span></div><div><b>${fmtDur(OF.hoy.juntos)}</b><span>${_('of.hoyJuntos')}</span></div></div>
      </div>
      <div class="caja of-canal">
        <div class="fila entre"><h3 style="margin:0">${ico('mensaje')}${_('of.canalT')}</h3><span class="etq"><span class="pulso on"></span>${_('of.endirecto')}</span></div>
        <p class="tenue" style="margin:4px 0 0">${_('of.canalD')}</p>
        <div class="seg of-filtros">${[['todo', 'of.fTodo'], ['persona', 'of.fPersonas'], ['ia', 'of.fIas'], ['aviso', 'of.fAvisos']].map(([k, t]) => `<a href="#" data-filtro="${k}" class="${OF_FILTRO === k ? 'on' : ''}">${_(t)}</a>`).join('')}</div>
        <div class="of-canal-lista" id="of-canal-lista">${canalHTML()}</div>
        <form id="of-form" class="of-form"><textarea id="of-texto" rows="1" placeholder="${esc(_('of.escribe'))}" maxlength="2000"></textarea><button class="btn acento peq icono" aria-label="${esc(_('enviar'))}">${ico('enviar')}</button></form>
      </div>
    </aside>
  </div>`;
  const ta = $('#of-texto'); ta.value = borrador; if (escribiendo) { ta.focus(); try { ta.setSelectionRange(selIni, selIni); } catch {} }
  const lista = $('#of-canal-lista'); if (pegadoAbajo || primeraVez) lista.scrollTop = lista.scrollHeight;
  $('#of-form').onsubmit = async (e) => { e.preventDefault(); const t = ta.value.trim(); if (!t) return; ta.value = ''; try { await llamar(`proyectos/${p.id}/canal`, { texto: t }); } catch (x) { toast(x.message, 'error'); ta.value = t; } };
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#of-form').requestSubmit(); } };
  raiz.querySelectorAll('[data-filtro]').forEach((a) => a.onclick = (e) => { e.preventDefault(); OF_FILTRO = a.dataset.filtro; dibujarOficina(p); });
  const av1 = $('#of-avisos'); if (av1) av1.onclick = async () => { await Notification.requestPermission(); dibujarOficina(p); };
  const fu = $('#of-fuera'); if (fu) fu.onclick = async () => { const t = await dialogo({ titulo: _('of.meVoy'), texto: _('of.meVoyD'), campos: [{ etiqueta: _('of.meVoyCampo'), placeholder: _('of.meVoyPh'), max: 80 }], aceptar: _('of.meVoyB') }); if (t === null) return; await llamar(`proyectos/${p.id}/estado`, { estado: 'fuera', texto: t[0] }).catch(() => {}); };
  const vu = $('#of-volver'); if (vu) vu.onclick = () => llamar(`proyectos/${p.id}/estado`, { estado: 'dentro', volver: true }).catch(() => {});
  const ve = $('#of-voz-entrar'); if (ve) ve.onclick = () => vozEntrar(p);
  const vs = $('#of-voz-salir'); if (vs) vs.onclick = () => vozSalir();
  const mu = $('#of-mute'); if (mu) mu.onclick = () => vozSilenciar(p);
  const pa = $('#of-pantalla'); if (pa) pa.onclick = () => (VOZ.pantalla ? vozPantallaParar(p) : vozPantalla(p));
  const de = $('#of-decorar'); if (de) de.onclick = () => decoEmpezar(p);
  if (DEC.activo && DEC.pid !== p.id) DEC.activo = false;
  pintarDeco(p);
  pintarPantallas();
  iniciarDibujo(p);
}

function tarjetaPresencia(x) {
  const est = !x.online ? ['of.noEsta', 'gris'] : x.estado === 'fuera' ? ['of.fuera', 'aviso'] : x.trabajando ? ['of.trabajando', ''] : ['of.enLinea', ''];
  const pct = Math.min(100, (x.hoySeg / (8 * 3600)) * 100);
  return `<div class="of-pres ${x.online && x.estado !== 'fuera' ? 'on' : 'off'}" style="--c:${colorDe(x.persona)}">
    <div class="cab-p">${av(x.persona)}<span class="nom">${esc(x.persona)}${x.yo ? ` <span class="tenue" style="font-weight:400">(${_('tu')})</span>` : ''}</span><span class="etq ${est[1]}">${x.online && x.estado !== 'fuera' ? '<span class="pulso on"></span>' : ''}${_(est[0])}</span></div>
    <div class="tenue">${x.online && x.desde ? _('of.entroA', { hora: horaDe(x.desde) }) : _('of.fueraOficina')}${x.sesiones ? ' · ' + _('n.ias', { n: x.sesiones }) : ''}</div>
    ${x.estado === 'fuera' && x.estadoTexto ? `<div class="tenue" style="font-style:italic">«${esc(x.estadoTexto)}»</div>` : ''}
    <div class="of-barra-t"><span style="width:${pct.toFixed(1)}%"></span></div>
    <div class="fila entre tenue" style="font-size:11.5px"><span>${_('of.hoy', { t: fmtDur(x.hoySeg) })}</span><span>${_('of.total', { t: fmtDur(x.totalSeg) })}</span></div>
  </div>`;
}

function repoChoques() {
  const porRepo = new Map();
  for (const s of OF.sesiones) if (s.repo && !s.cerrada && Date.now() - s.ultima < 10 * 60000) { if (!porRepo.has(s.repo)) porRepo.set(s.repo, new Set()); porRepo.get(s.repo).add(s.persona); }
  return [...porRepo].filter(([, ps]) => ps.size > 1).map(([repo, ps]) => ({ repo, personas: [...ps] }));
}
function pizarraHTML() {
  if (!OF.sesiones.length) return `<div class="of-vacio">${ico('terminal')}<br>${_('of.pizarraVacia')}</div>`;
  const porFich = new Map();
  for (const s of OF.sesiones) if (!s.cerrada && Date.now() - s.ultima < 30 * 60000) for (const f of s.ficheros) { const k = (s.repo || '') + '|' + f; if (!porFich.has(k)) porFich.set(k, new Set()); porFich.get(k).add(s.plaza); }
  const choca = (s, f) => (porFich.get((s.repo || '') + '|' + f)?.size || 0) > 1;
  const gente = OF.personas.filter((x) => OF.sesiones.some((s) => s.plaza === x.id));
  return `<div class="of-cols" style="--n:${Math.min(gente.length, 3)}">${gente.map((x) => {
    const ses = OF.sesiones.filter((s) => s.plaza === x.id).sort((a, b) => (b.trabajando - a.trabajando) || (b.ultima - a.ultima));
    return `<div class="of-col"><div class="of-col-cab">${av(x.persona)}<b>${esc(x.persona)}${x.yo ? ` <span class="tenue" style="font-weight:400">(${_('tu')})</span>` : ''}</b><span class="tenue">${_('n.chats', { n: ses.length })}</span></div>
      ${ses.map((s) => `<div class="of-ses ${s.trabajando ? 'activa' : ''} ${s.cerrada ? 'cerrada' : ''}">
        <div class="fila entre" style="flex-wrap:nowrap"><span class="of-repo">${ico(s.origen === 'mcp' ? 'mensaje' : 'rama')}${esc(s.repo || (s.origen === 'mcp' ? _('of.proyCoop') : _('of.repositorio')))}${s.rama ? ` <span class="tenue">${esc(s.rama)}</span>` : ''}</span>
          <span class="of-estado ${s.trabajando ? 'on' : ''}">${s.trabajando ? `<span class="pulso on"></span>${_('of.trabajando')}` : s.cerrada ? _('of.cerrado') : _('of.parado', { t: hace(s.ultima) })}</span></div>
        <div class="of-tarea">${esc(s.tarea || (s.trabajando ? _('of.trabajandoPP') : _('of.sinTarea')))}</div>
        ${s.trabajando && s.accion ? `<div class="of-ahora"><span class="pulso on"></span>${accionTexto(s.accion)}</div>` : ''}
        ${(s.subagentes || []).length ? `<div class="of-subs"><span class="of-subs-t">${_('of.subT', { n: s.subagentes.length })}</span>${s.subagentes.map((z) => `<div class="of-sub ${z.hecho ? 'hecho' : ''}"><b>${esc(z.tipo)}</b><span class="of-sub-d">${esc(z.desc || '')}</span>${z.hecho ? `<span class="tenue">${ico('check')}</span>` : z.accion ? `<span class="tenue of-sub-a">${accionTexto(z.accion)}</span>` : ''}</div>`).join('')}</div>` : ''}
        ${s.antes.length ? `<div class="tenue of-antes">${_('of.antes')}: ${s.antes.map(esc).join(' · ')}</div>` : ''}
        ${s.ficheros.length ? `<div class="of-fichs" dir="ltr">${s.ficheros.map((f) => `<span class="${choca(s, f) ? 'choca' : ''}" title="${choca(s, f) ? esc(_('of.chocaT')) : ''}">${choca(s, f) ? ico('alerta') + ' ' : ''}${esc(f.split('/').slice(-2).join('/'))}</span>`).join('')}${s.nFicheros > s.ficheros.length ? `<span class="tenue">+${s.nFicheros - s.ficheros.length}</span>` : ''}</div>` : ''}
        <div class="of-pie"><span><b style="color:var(--tinta-2);font-weight:600">${esc(s.cliente || 'IA')}</b></span><span title="${esc(_('of.pMensajes'))}">${ico('mensaje')}${s.mensajes}</span><span title="${esc(_('of.pEdiciones'))}">${ico('editar')}${s.ediciones}</span><span title="${esc(_(s.origen === 'mcp' ? 'of.pVersiones' : 'of.pPush'))}">${ico(s.origen === 'mcp' ? 'commit' : 'subir')}${s.pushes}</span><span title="${esc(_('of.pDesde'))}">${ico('reloj')}${horaDe(s.inicio)}</span></div>
      </div>`).join('')}</div>`;
  }).join('')}</div>`;
}
function canalHTML() {
  const ms = OF.canal.filter((m) => OF_FILTRO === 'todo' || m.tipo === OF_FILTRO || (OF_FILTRO === 'aviso' && m.tipo === 'evento'));
  if (!ms.length) return `<p class="tenue" style="text-align:center;margin:24px 0">${_('of.sinMensajes')}</p>`;
  let previo = null;
  return ms.map((m) => {
    if (m.tipo === 'aviso') { previo = null; return `<div class="of-msg aviso">${ico('alerta')}<div>${textoCanal(m.texto)}<div style="font-size:11.5px;opacity:.75;margin-top:2px">${horaDe(m.t)}</div></div></div>`; }
    if (m.tipo === 'evento') { previo = null; return `<div class="of-msg evento"><b>${esc(m.persona || 'Coop')}</b> ${textoCanal(m.texto)} <span class="tenue">· ${horaDe(m.t)}</span></div>`; }
    const seguido = previo && previo.plaza === m.plaza && previo.tipo === m.tipo && m.t - previo.t < 5 * 60000; previo = m;
    return `<div class="of-msg ${m.tipo} ${seguido ? 'seguido' : ''}">${seguido ? '<span class="av-hueco"></span>' : av(m.persona || 'Coop')}<div style="min-width:0">${seguido ? '' : `<div class="quien"><b>${esc(m.persona || 'Coop')}</b>${m.via ? `<span class="via">${esc(m.via)}</span>` : ''} <span class="tenue" style="font-size:11.5px">${horaDe(m.t)}</span></div>`}<div class="of-txt" dir="auto">${esc(m.texto)}</div></div></div>`;
  }).join('');
}
