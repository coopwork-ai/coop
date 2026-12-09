// Si llega «?plantilla=clave» (desde la galería pública), se recuerda para abrir «Nuevo proyecto» con ella al entrar al panel.
{ const pl = new URLSearchParams(location.search).get('plantilla'); if (pl && /^[a-z0-9-]{2,30}$/.test(pl)) { try { sessionStorage.setItem('coop_plantilla', pl); } catch {} } }
// ================= Arranque =================
async function cargar() { ESTADO = await llamar('yo'); if (!ESTADO.cuenta) { ESTADO.proyectos = ESTADO.proyectos || []; if (ESTADO.miembro) ESTADO.plan = ESTADO.miembro.plan; } }
async function pintar() {
  let p = location.pathname.replace(/\/+$/, '') || B;
  // portada y guía con prefijo de idioma (/es/, /en/connect…)
  const lp = p.slice(B.length).match(/^\/([a-z]{2})(\/[a-z]+)?$/);
  if (lp && IDIOMAS_C[lp[1]] && lp[2] === '/legal') {
    if (document.body.dataset.ssr === 'legal') { pintarEstructura(B); document.body.dataset.ssr = ''; return; }
    location.reload(); return;
  }
  // blog: las páginas llegan hechas del servidor; si se llega navegando dentro de la app, se recarga
  if (/^\/[a-z]{2}\/(blog|teams|virtual-office|templates|compare|guides)(\/|$)/.test(p.slice(B.length))) {
    if (['blog', 'post', 'equipo', 'galeria'].includes(document.body.dataset.ssr)) { pintarEstructura(B); document.body.dataset.ssr = ''; return; }
    location.reload(); return;
  }
  if (lp && IDIOMAS_C[lp[1]]) p = B + (lp[2] === '/connect' ? '/conectar' : '');
  window.scrollTo(0, 0);
  document.querySelectorAll('.menu-flot').forEach((m) => m.remove());
  if (!p.startsWith(B + '/p/')) { desconectarVivo(); PROY_ACTUAL = null; }
  pintarEstructura(p);
  if (p === B) return inicio();
  if (p === B + '/entrar') return entrar();
  if (p === B + '/panel') return panel();
  if (p === B + '/plan') return paginaPlan();
  if (p === B + '/resumenes') return paginaResumenes();
  if (p === B + '/conectar') return conectar();
  const m = p.match(/\/p\/([a-z0-9-]+)$/); if (m && p === B + '/p/' + m[1]) return proyecto(m[1]);
  app.innerHTML = `<div class="vacio-bloque"><span class="ico-grande">${ico('buscar')}</span><h3>${_('noEncontrada')}</h3><a class="btn sec" href="${B}/${LANG}/" data-ir>${_('irInicio')}</a></div>`;
}
$('#velo').onclick = () => document.body.classList.remove('cajon-abierto');
(ESTADO ? Promise.resolve() : cargar()).then(pintar).catch(() => { app.innerHTML = `<p style="padding:40px">${_('err.cargar')}</p>`; });
