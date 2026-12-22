// ---------- la oficina dibujada con el pack «Modern Office» (LimeZu) ----------
// Cada persona tiene su puesto: pared con cuadros, mueble contra la pared, mesa con ordenador, silla y suelo.
// Cada sitio es un hueco: al elegir otra pieza se sustituye la que había. Las filas de puestos tienen su propia pared;
// la zona común (agua, café, sofás) ocupa la columna de la derecha. La sala crece en columnas y filas con el equipo.
const T = 32, ZW = 160, ZH = 192, PARED = 64, LOUNGE = 192, MARGEN = 16;
// Mesas rectas de tres piezas (izquierda, centro, derecha) y mostradores de dos (izquierda, derecha), en 7 acabados.
const ACABADOS = [[179, 180, 181], [182, 183, 184], [185, 186, 187], [213, 214, 215], [216, 217, 218], [219, 220, 221], [222, 223, 224]];
// Muebles contra la pared: 0 nada, 1-7 mostrador (y encima lo que elijas), 8-16 mostradores ya montados con cafetera o impresora.
const MUEBLES = [null, ...ACABADOS.map((a) => ({ piezas: [a[0], a[2]] })), ...[320, 321, 322, 323, 324, 325, 326, 327, 328].map((id) => ({ id }))];
const SILLAS = [106, 105, 112, 111];                 // las que se ven de espaldas: miran hacia la mesa
const ORDENADORES = [130, 133, 129, 131, 132, 134, 136, 139];
const OPC = {
  pa: [0, 96, 97, 113, 114, 115, 116, 161, 162, 163, 164, 170, 171, 172],
  en: [0, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 167, 99, 119, 117, 118, 153, 154, 155, 156],
  di: [0, 141, 142, 143, 144, 145, 146, 119, 153, 154, 155, 156, 157, 158, 159, 160],
  fl: [0, 98, 99, 100, 279, 280, 315, 316, 329, 330, 331, 332, 333, 334, 335, 336, 337, 338],
  fr: [0, 98, 99, 100, 173, 168, 169, 176, 279, 280],
};
OPC.pb = OPC.pa;
// Suelos: bloque de 3×2 baldosas en sala.png (columna, fila). 0 = el suelo común.
const SUELOS = [null, [10, 7], [13, 7], [10, 9], [13, 9], [10, 11], [13, 11], [13, 5], [10, 5]];
const SUELO_COMUN = [10, 5];
const PARED_T = [1, 11];
// Dónde va cada hueco dentro del puesto: centro x y base y (relativos al puesto, la pared ocupa los primeros 64 px).
const HUECO = { pa: [60, 54], pb: [116, 54], en: [33, 86], fr: [142, 102], te: [88, 128], di: [50, 128], fl: [18, 188] };

const IMG = { obj: null, sala: null, listo: false };
function cargarImagenes() {
  if (IMG.obj) return;
  let n = 0; const fin = () => { if (++n === 2) IMG.listo = true; };
  IMG.obj = new Image(); IMG.obj.onload = fin; IMG.obj.src = `${B}/static/oficina/objetos.png?v=2`;
  IMG.sala = new Image(); IMG.sala.onload = fin; IMG.sala.src = `${B}/static/oficina/sala.png?v=2`;
}
function hashN(t) { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
const PELO = ['#2b1d16', '#5a3a22', '#8a5a2b', '#c9a24a', '#1d1d24', '#6e2f1f', '#9a9a9a'];
const PIEL = ['#f2c9a4', '#e0ac85', '#c98d62', '#9c6a45', '#f5d6bd'];

// Decoración de una persona (la guardada o, si no hay, una por defecto distinta para cada cual).
const DECOR_VACIA = { s: 0, pa: 0, pb: 0, mu: 0, en: 0, m: 0, te: 130, di: 0, c: 0, fl: 0, fr: 0 };
function decorDe(x) {
  const d = x.decor;
  if (d && d.v === 2) return { ...DECOR_VACIA, ...d };
  const h = hashN(x.persona);
  return { ...DECOR_VACIA, pa: [96, 97, 161, 164][h % 4], mu: 1 + (h >> 3) % 7, en: [141, 147, 99, 119][(h >> 5) % 4], m: h % ACABADOS.length, te: ORDENADORES[(h >> 2) % 2], c: (h >> 4) % SILLAS.length, fl: [98, 99, 100][(h >> 6) % 3] };
}
// Plano: columnas según el tamaño del equipo, más la zona común a la derecha.
function planoSala(n) {
  const cols = n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 5;
  const filas = Math.max(1, Math.ceil(n / cols));
  const W = MARGEN + cols * ZW + LOUNGE + MARGEN, H = filas * ZH + 8;
  const zonas = [];
  for (let k = 0; k < cols * filas; k++) zonas.push({ x: MARGEN + (k % cols) * ZW, y: Math.floor(k / cols) * ZH });
  return { cols, filas, W, H, zonas, lounge: { x: MARGEN + cols * ZW, y: 0, w: LOUNGE, h: filas * ZH } };
}

// Una instancia de dibujo por lienzo: la oficina del proyecto (DIB) o la de demostración de la portada (DEMO).
let DIB = null, DEMO = null;
function arrancarLienzo(cv, inst) {
  Object.assign(inst, { cv, ctx: cv.getContext('2d'), t: 0, ultimo: 0, raf: 0, plano: null });
  const paso = (ms) => {
    if (!cv.isConnected) return;
    if (ms - inst.ultimo > 100 && !document.hidden) { inst.ultimo = ms; inst.t++; dibujarSala(inst); }
    inst.raf = requestAnimationFrame(paso);
  };
  inst.raf = requestAnimationFrame(paso);
  return inst;
}
function iniciarDibujo(p) {
  const cv = $('#of-canvas'); if (!cv) return;
  cargarImagenes();
  if (DIB?.cv === cv) { DIB.pid = p?.id; DIB.p = p; return; }
  if (DIB?.raf) cancelAnimationFrame(DIB.raf);
  DIB = arrancarLienzo(cv, { pid: p?.id, p, datos: () => ({ of: OF, tareas: DET?.tareas || [] }), eti: () => $('#of-etiquetas') });
  enlazarLienzo(cv);
}

function spr(g, id, x, y, alfa = 1) {
  const o = OBJ[id]; if (!o) return;
  if (alfa !== 1) g.globalAlpha = alfa;
  g.drawImage(IMG.obj, o[0], o[1], o[2], o[3], Math.round(x), Math.round(y), o[2], o[3]);
  if (alfa !== 1) g.globalAlpha = 1;
}
function baldosas(g, bloque, x, y, w, h) {
  for (let ty = 0; ty * T < h; ty++) for (let tx = 0; tx * T < w; tx++) {
    const ww = Math.min(T, w - tx * T), hh = Math.min(T, h - ty * T);
    g.drawImage(IMG.sala, (bloque[0] + ((Math.floor(x / T) + tx) % 3)) * T, (bloque[1] + ((Math.floor(y / T) + ty) % 2)) * T, ww, hh, x + tx * T, y + ty * T, ww, hh);
  }
}
function pared(g, x, y, w) {
  for (let px = x; px < x + w; px += T) {
    const col = px === x ? 0 : px + T >= x + w ? 2 : 1;
    g.drawImage(IMG.sala, (PARED_T[0] - 1 + col) * T, PARED_T[1] * T, Math.min(T, x + w - px), T * 2, px, y, Math.min(T, x + w - px), T * 2);
  }
}
// Objeto centrado en cx y apoyado en «base», sin salirse del puesto.
function enHueco(id, z, cx, base) {
  const o = OBJ[id]; if (!o) return null;
  const x = Math.max(z.x + 2, Math.min(z.x + ZW - 2 - o[2], z.x + cx - o[2] / 2));
  return { id, x, y: z.y + base - o[3] };
}
// Piezas que se alinean con la rejilla de 32 px del pack (mesas y mostradores), apoyadas en «base».
function piezas(ids, x0, base) { return ids.map((id, k) => { const o = OBJ[id]; return o && { id, x: x0 + k * T + (k === 0 ? o[4] % T : 0), y: base - o[3] }; }).filter(Boolean); }

const rutaCorta = (f) => String(f || '').split('/').slice(-2).join('/');
function accionTexto(a) { if (!a) return ''; return a.t === 'edit' ? _('of.acEdit', { f: rutaCorta(a.x) }) : a.t === 'read' ? _('of.acLee', { f: rutaCorta(a.x) }) : a.t === 'cmd' ? _('of.acCmd', { c: a.x }) : ''; }

function dibujarSala(D) {
  const { cv, ctx: g, t } = D;
  const S = D.datos(), O = S.of;
  if (!IMG.listo || !O) return;
  const gente = O.personas.slice(0, 25);
  const editando = !D.demo && DEC.activo ? DEC : null;
  const libre = !D.demo && ESTADO?.cuenta && ESTADO.plan && gente.length < ESTADO.plan.plazas && gente.some((x) => x.yo && x.dueño);
  const pl = planoSala(gente.length + (libre ? 1 : 0));
  let V = { x: 0, y: 0, w: pl.W, h: pl.H };
  if (editando && matchMedia('(max-width:760px)').matches) { const k = gente.findIndex((x) => x.id === DEC.plaza), z = pl.zonas[k]; if (z) V = { x: z.x - 8, y: z.y, w: ZW + 16, h: ZH }; }
  if (cv.width !== V.w || cv.height !== V.h) { cv.width = V.w; cv.height = V.h; }
  D.plano = pl; D.vista = V; D.huecos = [];
  g.setTransform(1, 0, 0, 1, -V.x, -V.y);
  g.imageSmoothingEnabled = false;
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const hora = new Date().getHours(), noche = hora >= 21 || hora < 7;
  const ahoraS = Date.now() / 1000;
  // suelo común, una pared por fila de puestos y la de la zona común, y el contorno
  R(0, 0, pl.W, pl.H, '#2b2d3a');
  baldosas(g, SUELO_COMUN, MARGEN, 0, pl.W - 2 * MARGEN, pl.H - 8);
  const L = pl.lounge;
  baldosas(g, [13, 5], L.x, PARED, L.w, L.h - PARED);
  for (let f = 0; f < pl.filas; f++) pared(g, MARGEN, f * ZH, pl.cols * ZW + (f === 0 ? LOUNGE : 0));
  R(MARGEN - 2, 0, 2, pl.H - 6, '#3a3d52'); R(pl.W - MARGEN, 0, 2, pl.H - 6, '#3a3d52'); R(MARGEN - 2, pl.H - 8, pl.W - 2 * MARGEN + 4, 2, '#3a3d52');
  // zona común: pizarra con las tareas abiertas y reloj en la pared; agua, café, máquina y sofás
  const abiertas = S.tareas.filter((x) => x.estado !== 'hecha').length;
  const bx = L.x + 66; spr(g, 170, bx - 30, 8);
  for (let k = 0; k < Math.min(5, abiertas); k++) { R(bx - 22, 14 + k * 6, 3, 3, k % 2 ? '#2c5fd4' : '#15775a'); R(bx - 16, 15 + k * 6, 16 + ((k * 9) % 20), 1, '#8a8f99'); }
  const rx = L.x + 140; R(rx, 18, 16, 16, '#3a3d52'); R(rx + 2, 20, 12, 12, '#fff'); const mm = new Date().getMinutes();
  R(rx + 7, 22, 2, 5, '#222'); R(rx + 7, 26, 2 + Math.round(mm / 15), 2, '#222');
  const objetos = [];
  const pon = (o) => o && objetos.push(o);
  const LZ = { x: L.x, y: 0 };
  pon({ ...enHueco(173, { x: L.x, y: 0 }, 24, 118), comun: 1 });
  pon({ ...enHueco(321, { x: L.x, y: 0 }, 92, 118), comun: 1 });
  pon({ ...enHueco(175, { x: L.x + 32, y: 0 }, 140, 120), comun: 1 });
  if (pl.filas > 1) { pon(enHueco(177, LZ, 40, ZH + 70)); pon(enHueco(99, LZ, 168, ZH + 60)); }
  pon(enHueco(200, LZ, 54, L.h - 12)); pon(enHueco(206, LZ, 124, L.h - 12)); pon(enHueco(100, LZ, 170, L.h - 14));
  // puestos
  const eti = [], personas = [], pos = (x, y) => `left:${((x - V.x) / V.w * 100).toFixed(2)}%;top:${((y - V.y) / V.h * 100).toFixed(2)}%`;
  gente.forEach((x, k) => {
    const z = pl.zonas[k];
    const d = editando && x.id === DEC.plaza ? DEC.d : decorDe(x);
    const mio = editando && x.id === DEC.plaza;
    const marca = (hueco, o) => { if (mio && o) D.huecos.push({ hueco, x: o.x, y: o.y, w: OBJ[o.id][2], h: OBJ[o.id][3] }); return o; };
    if (SUELOS[d.s]) { baldosas(g, SUELOS[d.s], z.x + 4, z.y + PARED, ZW - 8, ZH - PARED - 4); g.strokeStyle = 'rgba(30,30,40,.35)'; g.strokeRect(z.x + 4.5, z.y + PARED + 0.5, ZW - 9, ZH - PARED - 5); }
    if (mio) D.huecos.push({ hueco: 's', x: z.x + 4, y: z.y + PARED + 60, w: ZW - 8, h: ZH - PARED - 64, fondo: 1 });
    // pared: dos cuadros
    for (const h of ['pa', 'pb']) { if (d[h]) pon(marca(h, enHueco(d[h], z, ...HUECO[h]))); else if (mio) D.huecos.push({ hueco: h, x: z.x + HUECO[h][0] - 24, y: z.y + 14, w: 48, h: 40, vacio: 1 }); }
    // mueble contra la pared y lo que tiene encima
    const mu = MUEBLES[d.mu];
    if (mu?.piezas) { for (const o of piezas(mu.piezas, z.x, z.y + 98)) pon({ ...o, fijo: 1 }); if (mio) D.huecos.push({ hueco: 'mu', x: z.x + 6, y: z.y + 54, w: 54, h: 44 }); if (d.en) pon(marca('en', { ...enHueco(d.en, z, ...HUECO.en), base: z.y + 99 })); else if (mio) D.huecos.push({ hueco: 'en', x: z.x + 12, y: z.y + 40, w: 42, h: 30, vacio: 1 }); }
    else if (mu?.id) pon(marca('mu', enHueco(mu.id, z, 33, 98)));
    else if (mio) D.huecos.push({ hueco: 'mu', x: z.x + 6, y: z.y + 54, w: 54, h: 44, vacio: 1 });
    if (d.fr) pon(marca('fr', enHueco(d.fr, z, ...HUECO.fr))); else if (mio) D.huecos.push({ hueco: 'fr', x: z.x + 126, y: z.y + 66, w: 32, h: 36, vacio: 1 });
    // mesa, ordenador(es) que se encienden con la IA y lo que hay al lado
    const ses = O.sesiones.filter((s) => s.plaza === x.id && !s.cerrada && Date.now() - s.ultima < 5 * 60000);
    const trabajando = ses.some((s) => s.trabajando);
    const dentro = x.online && x.estado !== 'fuera';
    const mesa = piezas(ACABADOS[d.m] || ACABADOS[0], z.x + T, z.y + 146);
    mesa.forEach((o) => pon({ ...o, fijo: 1 }));
    if (mio) D.huecos.push({ hueco: 'm', x: z.x + 40, y: z.y + 112, w: 82, h: 34 });
    const n = Math.max(1, Math.min(2, ses.length));
    for (let i = 0; i < n; i++) {
      const o = enHueco(ORDENADORES.includes(d.te) ? d.te : 130, z, n === 1 ? HUECO.te[0] : 76 + i * 30, HUECO.te[1]);
      const on = ses[i];
      pon(marca('te', { ...o, pantalla: !on ? 0 : on.trabajando ? 2 : 1, base: z.y + 147 + i }));
    }
    if (d.di) pon(marca('di', { ...enHueco(d.di, z, ...HUECO.di), base: z.y + 147 })); else if (mio) D.huecos.push({ hueco: 'di', x: z.x + 38, y: z.y + 104, w: 26, h: 24, vacio: 1 });
    if (x.online && x.estado === 'fuera') pon({ nota: 1, x: z.x + 100, y: z.y + 112, base: z.y + 150 });
    // silla y persona sentada (o paseando)
    const sy = z.y + 132;
    const camino = dentro && !trabajando && !x.voz && paseo(x, z, pl, ahoraS, D.demo);
    if (camino) personas.push({ x, ...camino, andando: 1, base: camino.cy });
    else if (dentro) personas.push({ x, cx: z.x + 80, cy: sy, trabajando, base: sy + 44 });
    const sAct = dentro && !editando && ses.find((s) => s.trabajando), txt = sAct && (accionTexto(sAct.accion) || sAct.tarea);
    if (txt) eti.push(`<span class="of-bur" style="${pos(z.x + 80, z.y + 86)}">${esc(txt)}</span>`);
    // subagents: small robots next to the desk of whoever started them
    const subs = ses.flatMap((s) => s.subagentes || []), HUECO_BOT = [138, 116, 44];
    subs.slice(0, 3).forEach((q, i) => objetos.push({ bot: 1, cx: z.x + HUECO_BOT[i], cy: z.y + 172, color: colorDe(x.persona), hecho: q.hecho, fase: i, base: z.y + 188 }));
    if (subs.length > 3) eti.push(`<span class="of-bur" style="${pos(z.x + 138, z.y + 152)}">+${subs.length - 3}</span>`);
    const silla = SILLAS[d.c] ?? SILLAS[0];
    pon(marca('c', { ...enHueco(silla, z, 80, 178), base: sy + 46 }));
    if (d.fl) pon(marca('fl', enHueco(d.fl, z, ...HUECO.fl))); else if (mio) D.huecos.push({ hueco: 'fl', x: z.x + 4, y: z.y + 156, w: 30, h: 32, vacio: 1 });
    eti.push(`<span class="of-eti ${dentro ? 'on' : ''} ${trabajando ? 'trab' : ''}" style="left:${((z.x + 80 - V.x) / V.w * 100).toFixed(2)}%;top:${((z.y + ZH - 12 - V.y) / V.h * 100).toFixed(2)}%"><i></i>${esc(x.persona)}${mio ? ' ✎' : ''}</span>`);
  });
  if (libre) {
    const z = pl.zonas[gente.length];
    g.setLineDash([5, 4]); g.strokeStyle = 'rgba(40,40,60,.45)'; g.lineWidth = 2; g.strokeRect(z.x + 10, z.y + PARED + 10, ZW - 20, ZH - PARED - 24); g.setLineDash([]); g.lineWidth = 1;
    R(z.x + 74, z.y + 126, 12, 2, 'rgba(40,40,60,.5)'); R(z.x + 79, z.y + 121, 2, 12, 'rgba(40,40,60,.5)');
    eti.push(`<span class="of-eti libre" style="left:${((z.x + 80 - V.x) / V.w * 100).toFixed(2)}%;top:${((z.y + 140 - V.y) / V.h * 100).toFixed(2)}%">${esc(_('of.puestoLibre'))}</span>`);
    D.libre = z;
  } else D.libre = null;
  // la zona común se mueve sola: un robot limpia el pasillo de abajo
  const fondo = pl.H - 18;
  objetos.push({ robot: 1, x: MARGEN + 20 + (pl.W - 2 * MARGEN - 40) * (0.5 + 0.5 * Math.sin(ahoraS / 9)), y: fondo, dir: Math.cos(ahoraS / 9), base: fondo + 6 });
  // todo lo que tiene profundidad, ordenado por su base
  const lista = [
    ...objetos.map((o) => ({ ...o, b: o.base ?? (o.y + (OBJ[o.id]?.[3] || 0)) })),
    ...personas.map((p) => ({ persona: p, b: p.base })),
  ].sort((a, b) => a.b - b.b);
  for (const o of lista) {
    if (o.persona) { if (o.persona.andando) dibujarCaminante(g, o.persona, t); else dibujarPersona(g, o.persona, t); continue; }
    if (o.bot) { dibujarBot(g, o, t); continue; }
    if (o.robot) { R(o.x - 8, o.y - 2, 16, 7, '#2f3140'); R(o.x - 7, o.y - 3, 14, 2, '#4a4d63'); R(o.x + (o.dir > 0 ? 3 : -5), o.y - 2, 2, 1, t % 8 < 4 ? '#4cc496' : '#2a8a65'); R(o.x - 8, o.y + 5, 16, 1, 'rgba(0,0,0,.25)'); continue; }
    if (o.nota) { R(o.x, o.y, 12, 11, '#ffe680'); R(o.x + 2, o.y + 3, 8, 1, '#a07a2a'); R(o.x + 2, o.y + 6, 6, 1, '#a07a2a'); continue; }
    spr(g, o.id, o.x, o.y);
    if (o.comun && o.id === 173) for (let k = 0; k < 2; k++) { const f = (t + k * 7) % 14; R(o.x + 11 + k * 4, o.y + 20 - f, 2, 2, 'rgba(255,255,255,.75)'); }
    if (o.comun && o.id === 321) for (let k = 0; k < 3; k++) R(o.x + 14 + (k % 2) * 3, o.y + 2 - ((t * 2 + k * 5) % 14), 1, 2, 'rgba(255,255,255,.65)');
    if (o.comun && o.id === 175) R(o.x + 36, o.y + 14, 3, 3, t % 10 < 5 ? '#ff6b5e' : '#8a3a33');
    if (o.pantalla !== undefined && PANT[o.id]) {
      const [sx, sy2, sw, sh] = PANT[o.id];
      if (o.pantalla === 0) R(o.x + sx, o.y + sy2, sw, sh, 'rgba(28,32,44,.92)');
      if (o.pantalla === 2) { for (let l = 0; l < 3; l++) R(o.x + sx + 2, o.y + sy2 + 2 + l * 3, 2 + ((t + l * 3) % Math.max(3, sw - 4)), 1, 'rgba(235,255,248,.95)'); if (t % 6 < 3) R(o.x + sx, o.y + sy2, sw, sh, 'rgba(120,255,200,.16)'); }
    }
  }
  // modo edición: marco del puesto propio, huecos vacíos y el hueco elegido
  if (editando) {
    const k = gente.findIndex((x) => x.id === DEC.plaza), z = pl.zonas[k];
    if (z) {
      g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = '#15775a'; g.strokeRect(z.x + 1, z.y + 1, ZW - 2, ZH - 2);
      g.lineWidth = 1; g.strokeStyle = 'rgba(21,119,90,.55)';
      for (const h of D.huecos) if (h.vacio) g.strokeRect(h.x + 0.5, h.y + 0.5, h.w - 1, h.h - 1);
      g.setLineDash([]);
      const f = D.huecos.find((h) => h.hueco === DEC.foco && !h.fondo) || (DEC.foco === 's' && D.huecos.find((h) => h.hueco === 's'));
      if (f) { g.strokeStyle = '#2c5fd4'; g.lineWidth = 2; g.strokeRect(f.x - 1, f.y - 1, f.w + 2, f.h + 2); g.lineWidth = 1; }
    }
  }
  if (noche) { g.fillStyle = 'rgba(10,18,40,.22)'; g.fillRect(0, 0, pl.W, pl.H); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const e = D.eti(); const html = eti.join(''); if (e && e.dataset.k !== html) { e.innerHTML = html; e.dataset.k = html; }
}

// Paseo al agua: quien está dentro sin IA trabajando se levanta de vez en cuando (cada persona a su ritmo).
function paseo(x, z, pl, ahoraS, demo) {
  const h = hashN(x.persona), P = demo ? 19 + (h % 5) : 80 + (h % 70), f = (ahoraS + (h % 997)) % P;
  if (f >= 15) return null;
  const L = pl.lounge, pasillo = z.y + ZH - 4;
  const ruta = [[z.x + 80, z.y + 180], [z.x + 80, pasillo], [L.x + 30, pasillo], [L.x + 30, L.y + 134]];
  const tramo = (i) => Math.hypot(ruta[i + 1][0] - ruta[i][0], ruta[i + 1][1] - ruta[i][1]);
  const largo = [0, 1, 2].reduce((s2, i) => s2 + tramo(i), 0);
  // 6 s de ida, 3 de pausa con el vaso y 6 de vuelta
  const u = f < 6 ? f / 6 : f < 9 ? 1 : 1 - (f - 9) / 6;
  let d2 = u * largo, i = 0;
  while (i < 2 && d2 > tramo(i)) { d2 -= tramo(i); i++; }
  const a = ruta[i], b = ruta[i + 1], k = Math.min(1, d2 / (tramo(i) || 1));
  const vuelta = f >= 9, dx = (b[0] - a[0]) * (vuelta ? -1 : 1), dy = (b[1] - a[1]) * (vuelta ? -1 : 1);
  return { cx: a[0] + (b[0] - a[0]) * k, cy: a[1] + (b[1] - a[1]) * k, quieto: f >= 6 && f < 9, mira: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'der' : 'izq') : dy < 0 ? 'arriba' : 'abajo' };
}
// Persona de pie andando (pies en cy): de frente, de espaldas o de lado, con dos pasos.
function dibujarCaminante(g, p, t) {
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const { x, cx, cy, mira, quieto } = p;
  const hh = hashN(x.persona), pelo = PELO[hh % PELO.length], piel = PIEL[(hh >> 3) % PIEL.length], ropa = colorDe(x.persona);
  const paso = quieto ? 0 : (t >> 1) % 2;
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(Math.round(cx - 8), Math.round(cy - 2), 16, 3);
  R(cx - 5, cy - 10, 4, 9 - (paso ? 2 : 0), '#2d2f3b'); R(cx + 1, cy - 10, 4, 9 - (paso ? 0 : 2), '#2d2f3b');
  R(cx - 8, cy - 24, 16, 15, ropa); R(cx - 8, cy - 24, 16, 2, 'rgba(255,255,255,.18)');
  R(cx - 10, cy - 22 + paso, 3, 10, ropa); R(cx + 7, cy - 22 + (1 - paso), 3, 10, ropa);
  R(cx - 7, cy - 38, 14, 14, piel);
  if (mira === 'arriba') R(cx - 7, cy - 39, 14, 13, pelo);
  else {
    R(cx - 7, cy - 39, 14, 6, pelo); R(cx - 7, cy - 35, 2, 6, pelo); R(cx + 5, cy - 35, 2, 6, pelo);
    if (mira === 'abajo') { R(cx - 4, cy - 31, 2, 2, '#2b2b33'); R(cx + 2, cy - 31, 2, 2, '#2b2b33'); }
    else { const o = mira === 'der' ? 3 : -5; R(cx + o, cy - 31, 2, 2, '#2b2b33'); R(mira === 'der' ? cx - 7 : cx + 1, cy - 39, 6, 10, pelo); }
  }
  if (quieto) { R(cx + 9, cy - 22, 5, 6, '#f3efe6'); R(cx + 10, cy - 21, 3, 1, '#7a4a2a'); }
}
// Persona sentada, vista de espaldas: pelo, orejas y hombros; la silla se pinta delante.
function dibujarPersona(g, p, t) {
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const { x, cx, cy, trabajando } = p;
  const h = hashN(x.persona), pelo = PELO[h % PELO.length], piel = PIEL[(h >> 3) % PIEL.length], ropa = colorDe(x.persona);
  const b = trabajando ? t % 2 : 0;
  R(cx - 12, cy + 2 - b, 24, 16, ropa); R(cx - 12, cy + 2 - b, 24, 3, 'rgba(255,255,255,.18)');
  R(cx - 8, cy - 14 - b, 16, 16, pelo); R(cx - 9, cy - 10 - b, 1, 9, pelo); R(cx + 8, cy - 10 - b, 1, 9, pelo);
  R(cx - 10, cy - 7 - b, 2, 4, piel); R(cx + 8, cy - 7 - b, 2, 4, piel);
  R(cx - 6, cy - 13 - b, 6, 2, 'rgba(255,255,255,.14)');
  if (trabajando) { R(cx - 15, cy + 4 + (t % 2), 4, 4, piel); R(cx + 11, cy + 4 + ((t + 1) % 2), 4, 4, piel); }
  if (x.voz) { R(cx - 11, cy - 9 - b, 3, 7, '#1b1b1f'); R(cx + 8, cy - 9 - b, 3, 7, '#1b1b1f'); R(cx - 9, cy - 16 - b, 18, 2, '#1b1b1f'); }
  const hab = document.querySelector(`[data-hab="${x.id}"]`)?.classList.contains('hablando');
  if (hab) { g.strokeStyle = '#3ddc97'; g.lineWidth = 2; g.strokeRect(cx - 14, cy - 18 - b, 28, 38); g.lineWidth = 1; }
  if (trabajando) {
    R(cx + 10, cy - 34, 22, 12, '#ffffff'); R(cx + 12, cy - 22, 4, 3, '#ffffff');
    for (let d = 0; d < 3; d++) R(cx + 14 + d * 6, cy - 30, 3, 3, (t + d) % 3 === 0 ? '#15775a' : '#9aa');
  }
}

// ---------- editor del puesto propio: un hueco para cada cosa ----------
const DEC = { activo: false, plaza: null, d: null, guardado: null, foco: null, pid: null };
const HUECOS_EDITOR = ['pa', 'pb', 'mu', 'en', 'fr', 'm', 'te', 'di', 'c', 's', 'fl'];
function decoEmpezar(p) {
  const yo = OF?.personas.find((x) => x.yo); if (!yo) return;
  const d = { ...decorDe(yo), v: 2 };
  Object.assign(DEC, { activo: true, plaza: yo.id, d, guardado: JSON.stringify(d), foco: null, pid: p.id });
  dibujarOficina(p);
  $('#of-deco')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function decoTerminar(p) { Object.assign(DEC, { activo: false, foco: null }); dibujarOficina(p); }
const miniObjeto = (id, lado = 40) => { const o = OBJ[id]; if (!o) return ''; const k = Math.min(1, lado / Math.max(o[2], o[3])); return `<span class="deco-mini" style="width:${Math.ceil(o[2] * k)}px;height:${Math.ceil(o[3] * k)}px;background-image:url(${B}/static/oficina/objetos.png?v=2);background-position:-${o[0] * k}px -${o[1] * k}px;background-size:${1024 * k}px auto"></span>`; };
const miniPiezas = (ids) => `<span class="deco-piezas">${ids.map((id) => miniObjeto(id, 22)).join('')}</span>`;
// Opciones de cada hueco: [valor, miniatura]
function opcionesHueco(h) {
  const nada = [0, `<span class="deco-nada">${esc(_('of.nada'))}</span>`];
  if (h === 's') return SUELOS.map((b, k) => { const q = b || SUELO_COMUN; return [k, `<span class="deco-suelo" style="background-image:url(${B}/static/oficina/sala.png?v=2);background-position:-${q[0] * 16}px -${q[1] * 16}px;background-size:256px auto"></span>`]; });
  if (h === 'm') return ACABADOS.map((a, k) => [k, miniPiezas(a)]);
  if (h === 'mu') return MUEBLES.map((m, k) => (!m ? nada : m.piezas ? [k, miniPiezas(m.piezas)] : [k, miniObjeto(m.id)]));
  if (h === 'c') return SILLAS.map((id, k) => [k, miniObjeto(id)]);
  if (h === 'te') return ORDENADORES.map((id) => [id, miniObjeto(id)]);
  return OPC[h].filter((id) => !id || OBJ[id]).map((id) => (id ? [id, miniObjeto(id)] : nada));
}
function decoHTML() {
  if (!DEC.activo) return '';
  const d = DEC.d, cambiado = JSON.stringify(d) !== DEC.guardado;
  const conEncima = MUEBLES[d.mu]?.piezas;
  return `<div class="deco caja">
    <div class="fila entre deco-barra" style="gap:10px;flex-wrap:wrap">
      <div><b>${_('of.decoT')}</b><div class="tenue">${_('of.decoD')}</div></div>
      <div class="fila" style="gap:8px">
        <button class="btn fant peq" id="deco-cancelar">${_('of.decoCancelar')}</button>
        <button class="btn acento peq" id="deco-guardar" ${cambiado ? '' : 'disabled'}>${ico('check')}<span>${_('of.decoGuardar')}</span></button>
      </div>
    </div>
    <div class="deco-huecos">${HUECOS_EDITOR.filter((h) => h !== 'en' || conEncima).map((h) => `
      <div class="deco-hueco ${DEC.foco === h ? 'foco' : ''}" data-hueco="${h}">
        <span class="deco-et">${_('of.h.' + h)}</span>
        <div class="deco-fila">${opcionesHueco(h).map(([v, html]) => `<button class="deco-op ${d[h] === v ? 'on' : ''}" data-h="${h}" data-v="${v}">${html}</button>`).join('')}</div>
      </div>`).join('')}
    </div>
  </div>`;
}
function pintarDeco(p) {
  const caja = $('#of-deco'); if (!caja) return;
  const scrolls = [...caja.querySelectorAll('.deco-fila')].map((f) => f.scrollLeft);
  caja.innerHTML = decoHTML();
  if (!DEC.activo) return;
  caja.querySelectorAll('.deco-fila').forEach((f, i) => { f.scrollLeft = scrolls[i] || 0; });
  caja.querySelectorAll('[data-h]').forEach((b) => b.onclick = () => {
    const h = b.dataset.h, v = +b.dataset.v;
    DEC.d[h] = v; DEC.foco = h;
    if (h === 'mu' && !MUEBLES[v]?.piezas) DEC.d.en = 0;
    pintarDeco(p);
  });
  $('#deco-cancelar').onclick = () => decoTerminar(p);
  $('#deco-guardar').onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { await llamar(`proyectos/${p.id}/decor`, DEC.d); const yo = OF.personas.find((x) => x.id === DEC.plaza); if (yo) yo.decor = { ...DEC.d }; toast(_('of.decoOk')); decoTerminar(p); }
    catch (x) { toast(x.message, 'error'); e.currentTarget.disabled = false; }
  };
}
// Lienzo: tocar tu mesa abre el editor; editando, tocar un sitio lleva a sus opciones.
function enlazarLienzo(cv) {
  const punto = (e) => { const r = cv.getBoundingClientRect(), V = DIB?.vista || { x: 0, y: 0 }; return [(e.clientX - r.left) * cv.width / r.width + V.x, (e.clientY - r.top) * cv.height / r.height + V.y]; };
  const zonaYo = () => { const pl = DIB?.plano, k = OF?.personas.findIndex((x) => x.yo); return pl?.zonas[k] || null; };
  const dentro = (q, px, py, w = ZW, h = ZH) => q && px > q.x && px < q.x + w && py > q.y && py < q.y + h;
  const huecoEn = (px, py) => { const hs = (DIB?.huecos || []).filter((h) => px >= h.x && px < h.x + h.w && py >= h.y && py < h.y + h.h); return (hs.find((h) => !h.fondo) || hs[0])?.hueco || null; };
  cv.onpointermove = (e) => {
    const [px, py] = punto(e);
    if (DEC.activo) { cv.style.cursor = huecoEn(px, py) ? 'pointer' : 'default'; return; }
    const z = zonaYo(), l = DIB?.libre;
    cv.style.cursor = dentro(z, px, py) || dentro(l, px, py) ? 'pointer' : 'default';
    cv.title = dentro(z, px, py) ? _('of.decorar') : '';
  };
  cv.onpointerdown = (e) => {
    const [px, py] = punto(e);
    if (!DEC.activo) {
      if (dentro(DIB?.libre, px, py) && DIB.pid) return ir(`${B}/p/${DIB.pid}#equipo`);
      if (dentro(zonaYo(), px, py) && DIB.p) decoEmpezar(DIB.p);
      return;
    }
    const h = huecoEn(px, py); if (!h) return;
    DEC.foco = h; pintarDeco({ id: DEC.pid });
    document.querySelector(`.deco-hueco[data-hueco="${h}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
}

// ---------- oficina de demostración (portada): un equipo inventado que trabaja, se levanta y vuelve ----------
const DEMO_GENTE = [
  ['Alex', { v: 2, s: 4, pa: 164, pb: 113, mu: 3, en: 141, m: 2, te: 130, di: 119, c: 2, fl: 98, fr: 0 }],
  ['Gone', { v: 2, s: 1, pa: 96, pb: 171, mu: 11, en: 0, m: 3, te: 130, di: 143, c: 0, fl: 0, fr: 100 }],
  ['Lucía', { v: 2, s: 6, pa: 97, pb: 161, mu: 5, en: 99, m: 4, te: 133, di: 0, c: 3, fl: 99, fr: 173 }],
  ['Marco', { v: 2, s: 0, pa: 115, pb: 0, mu: 9, en: 0, m: 0, te: 136, di: 155, c: 1, fl: 331, fr: 98 }],
  ['Sara', { v: 2, s: 2, pa: 162, pb: 96, mu: 1, en: 147, m: 6, te: 133, di: 144, c: 3, fl: 100, fr: 0 }],
];
function datosDemo() {
  const ahora = Date.now(), fase = Math.floor(ahora / 20000) % 3;
  const personas = DEMO_GENTE.map(([persona, decor], k) => ({ id: k + 1, persona, decor, online: k < 3 || (k === 4 && fase !== 0), estado: 'dentro', voz: k === 4 && fase === 2 ? {} : null }));
  const ses = (plaza, trabajando) => ({ plaza, cerrada: false, ultima: ahora, trabajando });
  const sesiones = [ses(1, true), ses(2, true), ses(2, fase !== 1), ses(3, false)];
  if (fase === 1) sesiones.push(ses(5, true));
  return { of: { personas, sesiones }, tareas: [{}, {}, {}, {}] };
}
function iniciarDemo() {
  const cv = document.getElementById('demo-canvas'); if (!cv) return;
  cargarImagenes();
  if (DEMO?.cv === cv) return;
  if (DEMO?.raf) cancelAnimationFrame(DEMO.raf);
  DEMO = arrancarLienzo(cv, { demo: true, datos: datosDemo, eti: () => document.getElementById('demo-etiquetas') });
}

// A subagent: metal head, antenna and the colour of the person whose AI started it.
function dibujarBot(g, o, t) {
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const { cx, cy, color, hecho, fase } = o, b = hecho ? 0 : (t + fase) % 2;
  R(cx - 9, cy + 2 - b, 18, 12, color); R(cx - 9, cy + 2 - b, 18, 2, 'rgba(255,255,255,.22)');
  R(cx - 8, cy - 11 - b, 16, 13, hecho ? '#8d93a3' : '#b8bfcc'); R(cx - 8, cy - 11 - b, 16, 2, '#e3e7ee'); R(cx - 8, cy + 1 - b, 16, 1, '#6b7183');
  R(cx - 10, cy - 7 - b, 2, 5, '#6b7183'); R(cx + 8, cy - 7 - b, 2, 5, '#6b7183');
  R(cx - 1, cy - 16 - b, 2, 5, '#6b7183'); R(cx - 2, cy - 18 - b, 4, 3, hecho ? '#5a6070' : (t + fase) % 6 < 3 ? '#3ddc97' : '#1f8a63');
  if (!hecho) { R(cx - 13, cy + 4 + ((t + fase) % 2), 4, 3, '#b8bfcc'); R(cx + 9, cy + 4 + ((t + fase + 1) % 2), 4, 3, '#b8bfcc'); }
}
