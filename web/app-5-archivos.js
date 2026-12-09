// ================= Pestaña «Archivos» (carpeta compartida) =================
const COLOR_TIPO = { pdf: ['PDF', '#c4372b'], tabla: ['CSV', '#1e7d4f'], hoja: ['XLS', '#1e7d4f'], documento: ['DOC', '#2b5a9b'], comprimido: ['ZIP', '#7a6a4f'], video: ['VID', '#8a4fa3'], audio: ['AUD', '#b4632b'], texto: ['TXT', '#5f6b73'], imagen: ['IMG', '#3f7f8f'], otro: ['', '#8b8a83'] };
function iconoGrande(tipo, nombre) {
  const [txt, col] = COLOR_TIPO[tipo] || COLOR_TIPO.otro;
  const ext = (nombre.split('.').pop() || '').slice(0, 4).toUpperCase();
  return `<svg viewBox="0 0 64 80" class="ico-g"><path d="M8 2h34l16 16v56a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4z" fill="#fff" stroke="#d8d6cd" stroke-width="2"/><path d="M42 2v12a4 4 0 0 0 4 4h12" fill="#f1efe8" stroke="#d8d6cd" stroke-width="2"/><rect x="10" y="46" width="44" height="18" rx="4" fill="${col}"/><text x="32" y="59.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#fff">${esc(txt || ext || '·')}</text></svg>`;
}
const CARPETA_G = '<svg viewBox="0 0 64 52" class="ico-g"><path d="M4 8a4 4 0 0 1 4-4h16l6 6h26a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#e2bd57"/><path d="M4 16h56v28a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#ecc964"/></svg>';
let ARCH = { carpeta: '', datos: null, modo: (() => { try { return localStorage.getItem('coop-vista-arch') || 'rejilla'; } catch { return 'rejilla'; } })(), filtro: '' };
const COLA = [];

async function pintarArchivos(p, sub) {
  ARCH.carpeta = sub ? decRuta(sub) : '';
  const c = $('#contenido');
  c.innerHTML = `<div class="arch" id="arch">
    <div class="arch-barra">
      <div class="migas" id="arch-migas"></div>
      <div class="fila">
        <span class="buscar">${ico('buscar')}<input id="arch-filtro" placeholder="${esc(_('arc.buscar'))}" value="${esc(ARCH.filtro)}"></span>
        <div class="seg"><a href="#" data-modo="rejilla" class="${ARCH.modo === 'rejilla' ? 'on' : ''}" title="${esc(_('arc.cuadricula'))}">${ico('rejilla')}</a><a href="#" data-modo="lista" class="${ARCH.modo === 'lista' ? 'on' : ''}" title="${esc(_('arc.lista'))}">${ico('lista')}</a></div>
        <button class="btn sec" id="arch-carpeta">${ico('carpeta')}<span>${_('arc.nuevaCarpeta')}</span></button>
        <button class="btn acento" id="arch-subir">${ico('subir')}<span>${_('arc.subir')}</span></button>
        <input type="file" id="arch-input" multiple hidden>
      </div>
    </div>
    <div class="arch-info" id="arch-info"></div>
    <div id="arch-cuerpo"><p class="suave">${_('cargando')}</p></div>
    <div class="soltar" id="soltar"><div>${_('arc.suelta')} <b id="soltar-dest">${_('sec.archivos')}</b></div></div>
  </div>`;
  $('#arch-subir').onclick = () => $('#arch-input').click();
  $('#arch-input').onchange = (e) => { encolar(p, [...e.target.files]); e.target.value = ''; };
  $('#arch-carpeta').onclick = async () => { const n = await pedir(_('arc.nuevaCarpeta'), { placeholder: _('arc.carpetaPh'), aceptar: _('arc.crearCarpeta'), max: 150 }); if (!n) return; try { await llamar(API(p, 'archivos', 'carpeta'), { carpeta: ARCH.carpeta, nombre: n }); cargarArchivos(p); } catch (x) { toast(x.message, 'error'); } };
  $('#arch-filtro').oninput = (e) => { ARCH.filtro = e.target.value; dibujarArchivos(p); };
  c.querySelectorAll('[data-modo]').forEach((a) => a.onclick = (e) => { e.preventDefault(); ARCH.modo = a.dataset.modo; try { localStorage.setItem('coop-vista-arch', ARCH.modo); } catch {} c.querySelectorAll('[data-modo]').forEach((x) => x.classList.toggle('on', x === a)); dibujarArchivos(p); });
  const zona = $('#arch'), sol = $('#soltar'); let n = 0;
  zona.addEventListener('dragenter', (e) => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); n++; sol.classList.add('on'); $('#soltar-dest').textContent = ARCH.carpeta || _('sec.archivos'); });
  zona.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  zona.addEventListener('dragleave', () => { if (--n <= 0) { n = 0; sol.classList.remove('on'); } });
  zona.addEventListener('drop', (e) => { e.preventDefault(); n = 0; sol.classList.remove('on'); encolar(p, [...e.dataTransfer.files]); });
  cargarArchivos(p);
}
async function cargarArchivos(p) {
  try { ARCH.datos = await llamar(API(p, 'archivos', 'lista', '?carpeta=' + encodeURIComponent(ARCH.carpeta))); }
  catch (x) { $('#arch-cuerpo').innerHTML = `<p class="error">${esc(x.message)}</p>`; return; }
  dibujarArchivos(p);
}
function dibujarArchivos(p) {
  const d = ARCH.datos; if (!d || !$('#arch-cuerpo')) return;
  const partes = d.carpeta ? d.carpeta.split('/') : [];
  $('#arch-migas').innerHTML = `<a href="#archivos" data-c="">${_('sec.archivos')}</a>${partes.map((s, i) => ` <span class="tenue">${ico('chev')}</span> ${i === partes.length - 1 ? `<b>${esc(s)}</b>` : `<a href="#" data-c="${esc(partes.slice(0, i + 1).join('/'))}">${esc(s)}</a>`}`).join('')}`;
  $('#arch-migas').querySelectorAll('[data-c]').forEach((a) => a.onclick = (e) => { e.preventDefault(); irArchivos(p, a.dataset.c); });
  const pct = Math.min(100, (d.discoMB / d.limiteMB) * 100);
  $('#arch-info').innerHTML = `<div class="uso"><div class="uso-barra"><span style="width:${pct.toFixed(1)}%;${pct > 85 ? 'background:#c4372b' : ''}"></span></div><span class="tenue">${_('arc.uso', { usado: tamTxt(d.discoMB * 1048576), limite: d.limiteMB >= 1000 ? (d.limiteMB / 1000).toLocaleString(LOC) + ' GB' : d.limiteMB + ' MB' })}</span></div>
    <span class="tenue">${_('arc.iasVen')}</span>`;
  const f = ARCH.filtro.trim().toLowerCase();
  const ents = d.entradas.filter((e) => !f || e.nombre.toLowerCase().includes(f));
  const cu = $('#arch-cuerpo');
  if (!d.entradas.length) {
    cu.innerHTML = `<div class="arch-vacio"><svg viewBox="0 0 64 52" width="72"><path d="M4 8a4 4 0 0 1 4-4h16l6 6h26a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#e8e5da"/></svg>
      <h3>${d.carpeta ? _('arc.vaciaCarpeta') : _('arc.vacioT')}</h3><p class="suave">${_('arc.vacioD')}</p>
      <button class="btn acento" onclick="document.getElementById('arch-input').click()">${ico('subir')}<span>${_('arc.subir')}</span></button></div>`;
    return;
  }
  if (!ents.length) { cu.innerHTML = `<p class="suave">${_('arc.sinCoinc')}</p>`; return; }
  const meta = (e) => e.dir ? _('n.elementos', { n: e.elementos }) : `${tamTxt(e.tam)}${e.persona ? ' · ' + esc(e.persona) : ''}`;
  if (ARCH.modo === 'lista') {
    cu.innerHTML = `<table class="arch-tabla"><thead><tr><th>${_('arc.nombre')}</th><th class="ocultar-m">${_('arc.subidoPor')}</th><th class="ocultar-m">${_('arc.fecha')}</th><th class="der">${_('arc.tamano')}</th><th></th></tr></thead><tbody>${ents.map((e) => `
      <tr data-i="${d.entradas.indexOf(e)}"><td><span class="fila" style="flex-wrap:nowrap;gap:10px">${e.dir ? CARPETA_G.replace('class="ico-g"', 'class="ico-p"') : e.mini ? `<img class="mini-p" src="${esc(e.mini)}" alt="" loading="lazy">` : iconoGrande(e.tipo, e.nombre).replace('class="ico-g"', 'class="ico-p"')}<span class="nom">${esc(e.nombre)}</span></span></td>
      <td class="tenue ocultar-m">${esc(e.persona || '—')}</td><td class="tenue ocultar-m">${new Date(e.mtime).toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' })}</td><td class="tenue der">${e.dir ? '—' : tamTxt(e.tam)}</td>
      <td class="der"><button class="btn fant peq icono" data-menu="${d.entradas.indexOf(e)}" aria-label="${esc(_('opciones'))}">${ico('mas')}</button></td></tr>`).join('')}</tbody></table>`;
  } else {
    cu.innerHTML = `<div class="arch-rejilla">${ents.map((e) => `
      <div class="arch-item" data-i="${d.entradas.indexOf(e)}" tabindex="0">
        <div class="arch-mini">${e.dir ? CARPETA_G : e.mini ? `<img src="${esc(e.mini)}" alt="" loading="lazy">` : iconoGrande(e.tipo, e.nombre)}</div>
        <div class="arch-pie"><div class="nom" title="${esc(e.nombre)}">${esc(e.nombre)}</div><div class="tenue">${meta(e)}</div></div>
        <button class="btn sec peq icono arch-menu" data-menu="${d.entradas.indexOf(e)}" title="${esc(_('opciones'))}" aria-label="${esc(_('opciones'))}">${ico('mas')}</button>
      </div>`).join('')}</div>`;
  }
  cu.querySelectorAll('[data-i]').forEach((el) => {
    const abrir = () => { const e = d.entradas[el.dataset.i]; if (e.dir) irArchivos(p, e.enArchivos); else abrirVisor(p, e); };
    el.onclick = (ev) => { if (ev.target.closest('[data-menu]')) return; abrir(); };
    el.onkeydown = (ev) => { if (ev.key === 'Enter') abrir(); };
  });
  cu.querySelectorAll('[data-menu]').forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); menuArchivo(p, d.entradas[b.dataset.menu], b); });
}
function irArchivos(p, carpeta) { history.replaceState(null, '', '#archivos' + (carpeta ? '/' + encRuta(carpeta) : '')); ARCH.filtro = ''; pintarArchivos(p, carpeta ? encRuta(carpeta) : ''); }

function menuArchivo(p, e, boton) {
  menuFlotante(boton, [
    ...(e.dir ? [{ texto: _('abrir'), icono: 'carpeta', accion: () => irArchivos(p, e.enArchivos) }] : [{ texto: _('ver'), icono: 'ojo', accion: () => abrirVisor(p, e) }, { texto: _('descargar'), icono: 'bajar', accion: () => { location.href = e.descarga; } }, { texto: _('arc.rutaIA'), icono: 'copiar', accion: () => copiar(e.ruta) }]),
    { texto: _('arc.renombrar'), icono: 'editar', accion: async () => { const n = await pedir(_('arc.renombrar'), { valor: e.nombre, aceptar: _('arc.cambiar'), max: 150 }); if (n && n !== e.nombre) { try { await llamar(API(p, 'archivos', 'renombrar'), { ruta: e.ruta, nombre: n }); cargarArchivos(p); } catch (x) { toast(x.message, 'error'); } } } },
    '-',
    { texto: _('borrar'), icono: 'papelera', peligro: true, accion: async () => { if (!(await confirmar(_(e.dir ? 'arc.borrarCarpetaT' : 'arc.borrarT', { nombre: e.nombre }), _(e.dir ? 'arc.borrarCarpetaD' : 'arc.borrarD'), { aceptar: _('borrar'), peligro: true }))) return; try { await llamar(API(p, 'archivos', 'borrar'), { ruta: e.ruta }); cargarArchivos(p); toast(_('borrado')); } catch (x) { toast(x.message, 'error'); } } },
  ]);
}

function abrirVisor(p, e) {
  const lista = ARCH.datos.entradas.filter((x) => !x.dir);
  let i = lista.indexOf(e);
  const v = document.createElement('div'); v.className = 'visor-modal'; document.body.append(v); document.body.style.overflow = 'hidden';
  const cerrar = () => { v.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', tecla); };
  const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); if (ev.key === 'ArrowRight' && i < lista.length - 1) { i++; dibujar(); } if (ev.key === 'ArrowLeft' && i > 0) { i--; dibujar(); } };
  document.addEventListener('keydown', tecla);
  async function dibujar() {
    const x = lista[i];
    v.innerHTML = `<div class="vm-cab"><div style="min-width:0"><div class="nom" style="color:#fff;font-weight:650">${esc(x.nombre)}</div><div style="color:#aaa;font-size:13px">${tamTxt(x.tam)}${x.persona ? ' · ' + _('arc.subidoPorX', { nombre: x.persona }) : ''} · ${new Date(x.mtime).toLocaleString(LOC)}</div></div>
      <div class="fila"><button class="vm-btn" id="vm-ruta">${ico('copiar')}<span>${_('arc.rutaIA')}</span></button><a class="vm-btn" href="${esc(x.descarga)}">${ico('bajar')}<span>${_('descargar')}</span></a><button class="vm-btn" id="vm-x" aria-label="${esc(_('cerrar'))}">${ico('x')}</button></div></div>
      <div class="vm-cuerpo" id="vm-cuerpo"></div>
      ${i > 0 ? `<button class="vm-nav izq" id="vm-ant" aria-label="${esc(_('anterior'))}">${ico('chevIzq')}</button>` : ''}${i < lista.length - 1 ? `<button class="vm-nav der" id="vm-sig" aria-label="${esc(_('siguiente'))}">${ico('chev')}</button>` : ''}`;
    $('#vm-x', v).onclick = cerrar;
    $('#vm-ruta', v).onclick = (ev) => copiar(x.ruta, ev.currentTarget);
    const ant = $('#vm-ant', v), sig = $('#vm-sig', v);
    if (ant) ant.onclick = () => { i--; dibujar(); }; if (sig) sig.onclick = () => { i++; dibujar(); };
    const cu = $('#vm-cuerpo', v);
    v.onclick = (ev) => { if (ev.target === v || ev.target === cu) cerrar(); };
    if (x.tipo === 'imagen') cu.innerHTML = `<img src="${esc(x.url)}" alt="">`;
    else if (x.tipo === 'pdf') cu.innerHTML = `<iframe src="${esc(x.url)}"></iframe>`;
    else if (x.tipo === 'video') cu.innerHTML = `<video src="${esc(x.url)}" controls autoplay></video>`;
    else if (x.tipo === 'audio') cu.innerHTML = `<div class="vm-hoja" style="max-width:520px;text-align:center">${iconoGrande('audio', x.nombre)}<audio src="${esc(x.url)}" controls autoplay style="width:100%;margin-top:16px"></audio></div>`;
    else if (x.tipo === 'tabla') {
      cu.innerHTML = `<div class="vm-hoja"><p class="suave">${_('cargando')}</p></div>`;
      try {
        const t = await llamar(API(p, 'archivos', 'tabla', '?ruta=' + encodeURIComponent(x.ruta)));
        const [cab, ...filas] = t.filas;
        cu.innerHTML = `<div class="vm-hoja ancha"><div class="tabla-scroll"><table class="csv"><thead><tr><th>#</th>${(cab || []).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${filas.slice(0, 300).map((f, j) => `<tr><td class="tenue">${j + 1}</td>${f.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${filas.length >= 300 ? `<p class="tenue">${_('arc.300')}</p>` : ''}</div>`;
      } catch (er) { cu.innerHTML = `<div class="vm-hoja"><p class="error">${esc(er.message)}</p></div>`; }
    }
    else if (x.tipo === 'texto') cu.innerHTML = `<iframe class="vm-texto" src="${esc(x.url)}"></iframe>`;
    else cu.innerHTML = `<div class="vm-hoja" style="text-align:center">${iconoGrande(x.tipo, x.nombre)}<p>${_('arc.noPrevia')}</p><p class="suave">${_('arc.iaAbre', { ruta: x.ruta })}</p><a class="btn acento" href="${esc(x.descarga)}">${ico('bajar')}<span>${_('descargar')}</span></a></div>`;
  }
  dibujar();
}

function encolar(p, files) {
  if (!files.length) return;
  for (const f of files) {
    if (f.size > 100 * 1048576) { toast(_('arc.grande', { nombre: f.name }), 'error'); continue; }
    COLA.push({ f, p, carpeta: ARCH.carpeta, pct: 0, estado: 'espera' });
  }
  pintarCola(); procesarCola();
}
let subiendo = 0;
function procesarCola() {
  while (subiendo < 2) {
    const t = COLA.find((x) => x.estado === 'espera'); if (!t) break;
    subiendo++; t.estado = 'subiendo';
    const xhr = new XMLHttpRequest(); t.xhr = xhr;
    xhr.open('PUT', `${B}/api/${API(t.p, 'archivos', 'subir')}?carpeta=${encodeURIComponent(t.carpeta)}&nombre=${encodeURIComponent(t.f.name)}`);
    xhr.setRequestHeader('x-coop', '1'); xhr.setRequestHeader('x-coop-lang', LANG); xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) { t.pct = e.loaded / e.total; pintarCola(); } };
    xhr.onloadend = () => {
      subiendo--;
      let j = {}; try { j = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 200) { t.estado = 'hecho'; t.pct = 1; } else { t.estado = 'error'; t.error = j.error || (xhr.status === 413 ? _('arc.demasiado') : _('arc.noSubir')); }
      pintarCola(); procesarCola();
      if (!COLA.some((x) => x.estado === 'espera' || x.estado === 'subiendo') && $('#arch-cuerpo')) cargarArchivos(t.p);
    };
    xhr.send(t.f);
  }
}
function pintarCola() {
  let el = $('#cola-subidas');
  if (!el) { el = document.createElement('div'); el.id = 'cola-subidas'; el.className = 'cola'; document.body.append(el); }
  const activas = COLA.filter((x) => x.estado === 'espera' || x.estado === 'subiendo').length;
  el.innerHTML = `<div class="cola-cab"><b>${activas ? _('arc.subiendo', { n: activas }) : _('arc.terminadas')}</b><button class="btn fant peq icono" id="cola-x" aria-label="${esc(_('cerrar'))}">${ico('x')}</button></div>
    <div class="cola-lista">${COLA.slice(-30).reverse().map((t) => `<div class="cola-item"><div class="fila entre" style="flex-wrap:nowrap"><span class="nom">${esc(t.f.name)}</span><span class="tenue">${t.estado === 'hecho' ? ico('check') : t.estado === 'error' ? '' : Math.round(t.pct * 100) + '%'}</span></div>
      ${t.estado === 'error' ? `<div class="error" style="margin:2px 0 0">${esc(t.error)}</div>` : `<div class="uso-barra"><span style="width:${(t.pct * 100).toFixed(1)}%;${t.estado === 'hecho' ? 'background:var(--acento)' : ''}"></span></div>`}</div>`).join('')}</div>`;
  $('#cola-x').onclick = () => { if (!activas) COLA.length = 0; el.remove(); };
}
