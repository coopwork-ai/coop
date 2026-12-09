// ================= Pestaña «Código» (tipo git) =================
const LENG = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', vue: 'xml', css: 'css', scss: 'scss', md: 'markdown', py: 'python', sh: 'bash', bash: 'bash', yml: 'yaml', yaml: 'yaml', sql: 'sql', swift: 'swift', kt: 'kotlin', java: 'java', c: 'c', h: 'c', cpp: 'cpp', go: 'go', rs: 'rust', php: 'php', rb: 'ruby', toml: 'ini', ini: 'ini', dockerfile: 'dockerfile' };
let hlListo = null;
function cargarHL() {
  if (hlListo) return hlListo;
  hlListo = new Promise((ok) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = B + '/static/hl.css'; document.head.append(l);
    const s = document.createElement('script'); s.src = B + '/static/hl.js'; s.onload = () => ok(window.hljs); s.onerror = () => ok(null); document.head.append(s);
  });
  return hlListo;
}
const tamTxt = (n) => n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const API = (p, s, a, qs = '') => `proyectos/${p.id}/${s}/${a}${qs}`;
const encRuta = (r) => r.split('/').map(encodeURIComponent).join('/');
const decRuta = (r) => r.split('/').map(decodeURIComponent).join('/');
function iconoFich(nombre, dir) { return `<svg class="ico-f ${dir ? 'dir' : ''}" viewBox="0 0 24 24">${ICONOS[dir ? 'carpeta' : 'fichero']}</svg>`; }

async function pintarCodigo(p, sub) {
  const c = $('#contenido');
  const [modo, ...resto] = (sub || '').split('/');
  const vista = modo || 'f';
  c.innerHTML = `<div class="git">
    <div class="git-cab">
      <div class="fila" style="gap:10px;min-width:0"><span class="rama">${ico('rama')}<span id="git-rama">main</span></span><span class="tenue ult-commit" id="git-ult">…</span></div>
      <div class="fila">
        <div class="seg"><a href="#codigo" data-cv="f" class="${vista === 'f' || vista === 'd' ? 'on' : ''}">${_('git.ficheros')}</a><a href="#codigo/versiones" data-cv="versiones" class="${vista === 'versiones' || vista === 'v' ? 'on' : ''}">${_('git.versiones')} <span class="n" id="git-total"></span></a><a href="#codigo/cambios" data-cv="cambios" class="${vista === 'cambios' ? 'on' : ''}">${_('git.sinGuardar')} <span class="n" id="git-sin"></span></a></div>
        <a class="btn sec peq" href="${B}/api/${API(p, 'codigo', 'zip')}" download>${ico('bajar')}<span>${_('git.zip')}</span></a>
      </div>
    </div>
    <div id="git-cuerpo"><p class="suave" style="padding:20px">${_('cargando')}</p></div>
  </div>`;
  c.querySelectorAll('[data-cv]').forEach((a) => a.onclick = (e) => { e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); pintarCodigo(p, a.getAttribute('href').slice(8)); });
  llamar(API(p, 'codigo', 'versiones')).then((v) => {
    $('#git-rama') && ($('#git-rama').textContent = v.rama);
    const u = v.lista[0];
    if ($('#git-ult')) $('#git-ult').innerHTML = u ? `${av(u.autor)} <b>${esc(u.autor)}</b> <a href="#codigo/v/${u.sha}" data-irv="${u.sha}">${esc(u.mensaje)}</a> · <code>${u.corto}</code> · ${hace(u.t)}` : _('git.ninguna');
    if ($('#git-total')) $('#git-total').textContent = v.total || '';
    c.querySelectorAll('[data-irv]').forEach((a) => a.onclick = (e) => { e.preventDefault(); irCodigo(p, 'v/' + a.dataset.irv); });
    if (vista === 'versiones') pintarVersiones(p, v);
  }).catch(() => {});
  llamar(API(p, 'codigo', 'cambios')).then((x) => { if ($('#git-sin')) $('#git-sin').textContent = x.ficheros.length || ''; if (vista === 'cambios') pintarCambios(x); }).catch(() => {});
  if (vista === 'f' || vista === 'd') pintarFicheros(p, vista === 'f' && resto.length ? decRuta(resto.join('/')) : null, vista === 'd' ? decRuta(resto.join('/')) : '');
  else if (vista === 'v') pintarVersion(p, resto[0]);
}
function irCodigo(p, sub) { history.replaceState(null, '', '#codigo/' + sub); pintarCodigo(p, sub); }

const abiertos = new Set(['']);
async function pintarFicheros(p, fich, carpeta) {
  const cu = $('#git-cuerpo');
  cu.innerHTML = `<div class="git-fich"><aside class="arbol" id="arbol"></aside><section class="visor" id="visor"><p class="suave" style="padding:20px">${_('cargando')}</p></section></div>`;
  const arbolEl = $('#arbol');
  async function nivel(ruta, prof) {
    const r = await llamar(API(p, 'codigo', 'arbol', '?ruta=' + encodeURIComponent(ruta || '.')));
    return r.entradas.map((e) => `
      <div class="nodo ${e.dir ? 'dir' : ''} ${fich === e.ruta ? 'sel' : ''}" style="padding-inline-start:${8 + prof * 14}px" data-ruta="${esc(e.ruta)}" data-dir="${e.dir ? 1 : ''}">
        ${e.dir ? `<span class="chev ${abiertos.has(e.ruta) ? 'ab' : ''}">${ico('chev')}</span>` : '<span class="chev"></span>'}${iconoFich(e.nombre, e.dir)}<span class="nom">${esc(e.nombre)}</span>
      </div>${e.dir && abiertos.has(e.ruta) && !e.pesado ? `<div class="hijos" data-de="${esc(e.ruta)}"></div>` : ''}`).join('');
  }
  async function pintarArbol() {
    arbolEl.innerHTML = await nivel('', 0);
    for (let pasada = 0; pasada < 6; pasada++) {
      const pend = [...arbolEl.querySelectorAll('.hijos:empty')]; if (!pend.length) break;
      await Promise.all(pend.map(async (h) => { const prof = h.dataset.de.split('/').length; h.innerHTML = await nivel(h.dataset.de, prof).catch(() => ''); }));
    }
    arbolEl.querySelectorAll('.nodo').forEach((n) => n.onclick = () => {
      if (n.dataset.dir) { abiertos.has(n.dataset.ruta) ? abiertos.delete(n.dataset.ruta) : abiertos.add(n.dataset.ruta); irCodigo(p, 'd/' + encRuta(n.dataset.ruta)); }
      else irCodigo(p, 'f/' + encRuta(n.dataset.ruta));
    });
  }
  if (fich) { const partes = fich.split('/'); for (let i = 1; i < partes.length; i++) abiertos.add(partes.slice(0, i).join('/')); }
  if (carpeta) { const partes = carpeta.split('/'); for (let i = 1; i <= partes.length; i++) abiertos.add(partes.slice(0, i).join('/')); }
  pintarArbol().catch(() => { arbolEl.innerHTML = `<p class="suave" style="padding:12px">${_('git.noLeer')}</p>`; });
  const visor = $('#visor');
  const migasF = (ruta) => `<div class="migas" dir="ltr"><a href="#codigo" data-m="">${esc(p.nombre)}</a>${ruta.split('/').map((s, i, a) => ` <span class="tenue">/</span> ${i === a.length - 1 && fich ? `<b>${esc(s)}</b>` : `<a href="#" data-m="${esc(a.slice(0, i + 1).join('/'))}">${esc(s)}</a>`}`).join('')}</div>`;
  const enlazarMigas = () => visor.querySelectorAll('[data-m]').forEach((a) => a.onclick = (e) => { e.preventDefault(); irCodigo(p, a.dataset.m ? 'd/' + encRuta(a.dataset.m) : ''); });
  if (!fich) {
    const r = await llamar(API(p, 'codigo', 'arbol', '?ruta=' + encodeURIComponent(carpeta || '.'))).catch((x) => ({ error: x.message }));
    if (r.error) { visor.innerHTML = `<p class="error" style="padding:16px">${esc(r.error)}</p>`; return; }
    const readme = r.entradas.find((e) => !e.dir && /^readme(\.md|\.txt)?$/i.test(e.nombre));
    visor.innerHTML = `${carpeta ? migasF(carpeta) : ''}
      <table class="tabla-fich"><tbody>${r.entradas.map((e) => `<tr data-ruta="${esc(e.ruta)}" data-dir="${e.dir ? 1 : ''}"><td>${iconoFich(e.nombre, e.dir)} <span class="nom">${esc(e.nombre)}</span></td><td class="tenue der">${e.dir ? '' : tamTxt(e.tam)}</td><td class="tenue der ocultar-m">${hace(e.mtime)}</td></tr>`).join('') || `<tr><td class="suave">${_('git.vacia')}</td></tr>`}</tbody></table>
      ${readme ? `<div class="readme"><div class="readme-cab">${ico('notas')}${esc(readme.nombre)}</div><pre id="readme">…</pre></div>` : ''}`;
    visor.querySelectorAll('tr[data-ruta]').forEach((tr) => tr.onclick = () => { if (tr.dataset.dir) { abiertos.add(tr.dataset.ruta); irCodigo(p, 'd/' + encRuta(tr.dataset.ruta)); } else irCodigo(p, 'f/' + encRuta(tr.dataset.ruta)); });
    enlazarMigas();
    if (readme) llamar(API(p, 'codigo', 'fichero', '?ruta=' + encodeURIComponent(readme.ruta))).then((f) => { $('#readme').textContent = f.texto || ''; }).catch(() => {});
    return;
  }
  const f = await llamar(API(p, 'codigo', 'fichero', '?ruta=' + encodeURIComponent(fich))).catch((x) => ({ error: x.message }));
  if (f.error) { visor.innerHTML = `<p class="error" style="padding:16px">${esc(f.error)}</p>`; return; }
  const lineas = f.texto != null ? f.texto.split('\n').length - (f.texto.endsWith('\n') ? 1 : 0) : 0;
  visor.innerHTML = `${migasF(f.ruta)}
    <div class="fich-cab"><span class="tenue">${f.texto != null ? _('n.lineas', { n: lineas }) + ' · ' : ''}${tamTxt(f.tam)} · ${_('git.cambiado', { t: hace(f.mtime) })}</span>
      <span class="fila">${f.texto != null ? `<button class="btn fant peq" id="copiarfich">${ico('copiar')}<span>${_('copiar')}</span></button>` : ''}<a class="btn fant peq" href="${esc(f.descarga)}">${ico('bajar')}<span>${_('descargar')}</span></a></span></div>
    <div class="fich-cuerpo" id="fichcuerpo"></div>`;
  enlazarMigas();
  const fc = $('#fichcuerpo');
  if (f.tipo === 'imagen') fc.innerHTML = `<div class="fich-media"><img src="${esc(f.url)}" alt=""></div>`;
  else if (f.tipo === 'pdf') fc.innerHTML = `<iframe class="fich-pdf" src="${esc(f.url)}"></iframe>`;
  else if (f.tipo === 'video') fc.innerHTML = `<div class="fich-media"><video src="${esc(f.url)}" controls></video></div>`;
  else if (f.tipo === 'audio') fc.innerHTML = `<div class="fich-media"><audio src="${esc(f.url)}" controls></audio></div>`;
  else if (f.binario || f.grande) fc.innerHTML = `<p class="suave" style="padding:24px;text-align:center">${f.grande ? _('git.grande') : _('git.binario')} <a href="${esc(f.descarga)}">${_('descargar')}</a></p>`;
  else {
    const nums = Array.from({ length: Math.max(lineas, 1) }, (_x, i) => i + 1).join('\n');
    fc.innerHTML = `<div class="codigo" dir="ltr"><pre class="gutter">${nums}</pre><pre class="src"><code id="src"></code></pre></div>`;
    const code = $('#src'); code.textContent = f.texto;
    $('#copiarfich').onclick = (e) => copiar(f.texto, e.currentTarget);
    const ext = f.ruta.split('.').pop().toLowerCase(), lang = LENG[ext] || (/dockerfile$/i.test(f.ruta) ? 'dockerfile' : null);
    if (f.texto.length < 400000) cargarHL().then((hl) => { if (!hl || !code.isConnected) return; try { code.innerHTML = lang && hl.getLanguage(lang) ? hl.highlight(f.texto, { language: lang, ignoreIllegals: true }).value : f.texto.length < 60000 ? hl.highlightAuto(f.texto).value : code.innerHTML; } catch {} });
  }
}

function pintarVersiones(p, v) {
  const cu = $('#git-cuerpo'); if (!cu) return;
  if (!v.lista.length) { cu.innerHTML = `<p class="suave" style="padding:20px">${_('git.sinVersiones')}</p>`; return; }
  let html = '', dia = '';
  for (const x of v.lista) {
    const d = new Date(x.t).toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (d !== dia) { html += `${dia ? '</div>' : ''}<div class="dia" style="margin:16px 4px 6px">${esc(d)}</div><div class="commits">`; dia = d; }
    html += `<a class="commit" href="#codigo/v/${x.sha}" data-sha="${x.sha}">
      ${av(x.autor)}<div class="cm"><div class="cm-msg">${esc(x.mensaje)}</div><div class="tenue"><b>${esc(x.autor)}</b> · ${horaDe(x.t)} · ${_('n.ficheros', { n: x.ficheros })}</div></div>
      <div class="cm-der" dir="ltr"><span class="mas">+${x.mas}</span> <span class="menos">−${x.menos}</span> <code>${x.corto}</code></div></a>`;
  }
  cu.innerHTML = `<div class="git-lista">${html}</div></div>${v.total > v.lista.length ? `<p class="tenue" style="padding:10px 4px">${_('git.mostrando', { n: v.lista.length, total: v.total })}</p>` : ''}`;
  cu.querySelectorAll('[data-sha]').forEach((a) => a.onclick = (e) => { e.preventDefault(); irCodigo(p, 'v/' + a.dataset.sha); });
}

function parseDiff(txt) {
  const fich = [];
  for (const bloque of txt.split(/^diff --git /m).slice(1)) {
    const lin = bloque.split('\n');
    const m = lin[0].match(/^a\/(.*) b\/(.*)$/);
    const f = { de: m ? m[1] : lin[0], a: m ? m[2] : lin[0], estado: 'M', hunks: [], binario: false, mas: 0, menos: 0 };
    let i = 1;
    for (; i < lin.length && !lin[i].startsWith('@@'); i++) {
      const l = lin[i];
      if (l.startsWith('new file')) f.estado = 'A'; else if (l.startsWith('deleted file')) f.estado = 'D';
      else if (l.startsWith('rename from')) f.estado = 'R'; else if (l.startsWith('Binary files')) f.binario = true;
    }
    let h = null, o = 0, n = 0;
    for (; i < lin.length; i++) {
      const l = lin[i];
      const hm = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      if (hm) { h = { cab: l, ctx: hm[3], filas: [] }; f.hunks.push(h); o = +hm[1]; n = +hm[2]; continue; }
      if (!h || l === '' && i === lin.length - 1) continue;
      const t = l[0];
      if (t === '+') { h.filas.push(['mas', '', n++, l.slice(1)]); f.mas++; }
      else if (t === '-') { h.filas.push(['menos', o++, '', l.slice(1)]); f.menos++; }
      else if (t === '\\') continue;
      else h.filas.push(['', o++, n++, l.slice(1)]);
    }
    fich.push(f);
  }
  return fich;
}
const ETQ_DIFF = { A: ['git.nuevo', ''], D: ['git.borrado', 'malo'], R: ['git.renombrado', 'azul'], M: ['git.cambiadoE', 'gris'], '??': ['git.sinSeg', 'aviso'], '?': ['git.sinSeg', 'aviso'] };
function diffHTML(txt, cortado) {
  const fs = parseDiff(txt);
  if (!fs.length) return `<p class="suave" style="padding:16px">${_('git.sinDif')}</p>`;
  return `<div class="resumen-diff" dir="ltr">${fs.map((f, i) => `<a href="#df${i}" class="fila" style="gap:6px;flex-wrap:nowrap"><span class="etq ${ETQ_DIFF[f.estado][1]}">${_(ETQ_DIFF[f.estado][0])}</span><span class="nom">${esc(f.a)}</span><span class="mas">+${f.mas}</span><span class="menos">−${f.menos}</span></a>`).join('')}</div>` +
    fs.map((f, i) => `<details class="dfich" id="df${i}" ${i < 25 ? 'open' : ''} dir="ltr"><summary><span class="nom">${f.estado === 'R' ? `${esc(f.de)} → ` : ''}${esc(f.a)}</span><span><span class="mas">+${f.mas}</span> <span class="menos">−${f.menos}</span></span></summary>
      ${f.binario ? `<p class="suave" style="padding:12px">${_('git.binario')}</p>` : `<table class="diff"><tbody>${f.hunks.map((h) => `<tr class="hunk"><td colspan="3">${esc(h.cab)}</td></tr>` + h.filas.map(([cl, a, b, t]) => `<tr class="${cl}"><td class="ln">${a}</td><td class="ln">${b}</td><td class="tx">${cl === 'mas' ? '+' : cl === 'menos' ? '−' : ' '} ${esc(t)}</td></tr>`).join('')).join('')}</tbody></table>`}</details>`).join('') +
    (cortado ? `<p class="tenue" style="padding:10px">${_('git.cortado')}</p>` : '');
}
async function pintarVersion(p, sha) {
  const cu = $('#git-cuerpo');
  const v = await llamar(API(p, 'codigo', 'version', '?sha=' + encodeURIComponent(sha))).catch((x) => ({ error: x.message }));
  if (v.error) { cu.innerHTML = `<p class="error" style="padding:16px">${esc(v.error)}</p>`; return; }
  const [titulo, ...cuerpo] = v.mensaje.split('\n');
  cu.innerHTML = `<div class="commit-cab">
      <a href="#codigo/versiones" class="btn fant peq" id="volverv" style="margin-inline-start:-10px">${ico('atras')}<span>${_('git.todas')}</span></a>
      <h2 style="margin:8px 0 6px">${esc(titulo)}</h2>${cuerpo.join('\n').trim() ? `<pre class="cm-cuerpo">${esc(cuerpo.join('\n').trim())}</pre>` : ''}
      <div class="fila tenue">${av(v.autor)} ${_('git.guardo', { autor: v.autor, t: hace(v.t) })} · ${new Date(v.t).toLocaleString(LOC)} · <code>${v.corto}</code>${v.padres[0] ? ` · ${_('git.anterior')} <a href="#codigo/v/${v.padres[0]}" data-sha="${v.padres[0]}"><code>${v.padres[0].slice(0, 7)}</code></a>` : ' · ' + _('git.primera')}</div>
    </div>${diffHTML(v.diff, v.cortado)}`;
  $('#volverv').onclick = (e) => { e.preventDefault(); irCodigo(p, 'versiones'); };
  cu.querySelectorAll('[data-sha]').forEach((a) => a.onclick = (e) => { e.preventDefault(); irCodigo(p, 'v/' + a.dataset.sha); });
}
function pintarCambios(x) {
  const cu = $('#git-cuerpo'); if (!cu) return;
  if (!x.ficheros.length) { cu.innerHTML = `<p class="suave" style="padding:20px">${_('git.todoGuardado')}</p>`; return; }
  cu.innerHTML = `<div class="commit-cab"><h2 style="margin:0 0 6px">${_('git.cambiosT')}</h2><p class="tenue" style="margin:0">${_('git.cambiosD')}</p></div>
    <div class="resumen-diff" dir="ltr">${x.ficheros.map((f) => `<div class="fila" style="gap:6px"><span class="etq ${f.estado.includes('D') ? 'malo' : f.estado.includes('?') ? 'aviso' : 'gris'}">${ETQ_DIFF[f.estado] ? _(ETQ_DIFF[f.estado][0]) : esc(f.estado)}</span><span class="nom">${esc(f.ruta)}</span></div>`).join('')}</div>${x.diff ? diffHTML(x.diff) : ''}`;
}
