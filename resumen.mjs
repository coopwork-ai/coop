// Coop — resúmenes diarios por correo (planes de pago): ajustes, contenido, plantilla y envío programado.
import { db, q1, qa, run, ahora, PLANES } from './db.mjs';
import { plantillaCorreo, enviarCorreo, correoListo, piezasCorreo } from './correo.mjs';
import { traducir, sitio, IDIOMAS, CODIGOS, RTL } from './ctx.mjs';
db.exec(`CREATE TABLE IF NOT EXISTS resumenes (cuenta INTEGER PRIMARY KEY, activo INTEGER NOT NULL DEFAULT 0, hora INTEGER NOT NULL DEFAULT 8,
  dias TEXT NOT NULL DEFAULT 'laborables', proyectos TEXT NOT NULL DEFAULT '', sin_actividad INTEGER NOT NULL DEFAULT 0, ultimo TEXT, enviados INTEGER NOT NULL DEFAULT 0)`);

export const PLAN_CON_RESUMEN = (plan) => plan === 'pro' || plan === 'equipo' || plan === 'local';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const madrid = (d = new Date()) => { const t = d.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }); return { dia: t.slice(0, 10), hora: Number(t.slice(11, 13)), dow: new Date(t.slice(0, 10) + 'T12:00:00Z').getUTCDay() }; };
const fmtDur = (seg) => { const h = Math.floor(seg / 3600), m = Math.round((seg % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };

export function ajustes(cuentaId) {
  const r = q1('SELECT * FROM resumenes WHERE cuenta = ?', cuentaId);
  return { activo: !!r?.activo, hora: r?.hora ?? 8, dias: r?.dias || 'laborables', proyectos: r?.proyectos ? JSON.parse(r.proyectos) : [], sinActividad: !!r?.sin_actividad, ultimo: r?.ultimo || null, enviados: r?.enviados || 0 };
}
export function guardarAjustes(cuentaId, b) {
  const hora = Math.max(0, Math.min(23, Number(b.hora) || 8));
  const dias = ['todos', 'laborables'].includes(b.dias) ? b.dias : 'laborables';
  const mios = new Set(qa('SELECT id FROM proyectos WHERE cuenta = ? AND borrado = 0', cuentaId).map((x) => x.id));
  const proys = Array.isArray(b.proyectos) ? b.proyectos.filter((x) => mios.has(x)) : [];
  run(`INSERT INTO resumenes (cuenta, activo, hora, dias, proyectos, sin_actividad) VALUES (?,?,?,?,?,?)
    ON CONFLICT(cuenta) DO UPDATE SET activo = excluded.activo, hora = excluded.hora, dias = excluded.dias, proyectos = excluded.proyectos, sin_actividad = excluded.sin_actividad`,
    cuentaId, b.activo ? 1 : 0, hora, dias, proys.length ? JSON.stringify(proys) : '', b.sinActividad ? 1 : 0);
  return ajustes(cuentaId);
}

// Lo que ha pasado en las últimas 24 h en los proyectos de una cuenta.
export function datosResumen(cuenta, cfg) {
  const desde = ahora() - 24 * 3600000;
  const filtro = cfg.proyectos.length ? new Set(cfg.proyectos) : null;
  const proys = qa('SELECT * FROM proyectos WHERE cuenta = ? AND borrado = 0 ORDER BY creado, id', cuenta.id).filter((p) => !filtro || filtro.has(p.id));
  return proys.map((p) => {
    const turnos = qa('SELECT tu.peticion, tu.hecho, tu.t_fin, pl.persona, pl.ia FROM turnos tu LEFT JOIN plazas pl ON pl.id = tu.plaza WHERE tu.proyecto = ? AND tu.t_fin > ? ORDER BY tu.t_fin', p.id, desde);
    const cuenta_ = (acc) => q1(`SELECT COUNT(*) n FROM actividad WHERE proyecto = ? AND t > ? AND accion IN (${acc.map(() => '?').join(',')})`, p.id, desde, ...acc).n;
    const cerradas = qa("SELECT t.titulo, pl.persona FROM tareas t LEFT JOIN plazas pl ON pl.id = t.plaza WHERE t.proyecto = ? AND t.estado = 'hecha' AND t.actualizada > ?", p.id, desde);
    const nuevas = qa("SELECT detalle FROM actividad WHERE proyecto = ? AND t > ? AND accion = 'tarea_nueva'", p.id, desde).map((x) => x.detalle);
    const notas = qa('SELECT n.tipo, n.titulo, pl.persona FROM notas n LEFT JOIN plazas pl ON pl.id = n.plaza WHERE n.proyecto = ? AND n.t > ? AND n.borrada = 0', p.id, desde);
    const personas = qa('SELECT pl.persona, COUNT(*) n FROM actividad a JOIN plazas pl ON pl.id = a.plaza WHERE a.proyecto = ? AND a.t > ? GROUP BY a.plaza ORDER BY n DESC', p.id, desde);
    const avisos = q1("SELECT COUNT(*) n FROM canal WHERE proyecto = ? AND t > ? AND tipo = 'aviso'", p.id, desde).n;
    const mensajes = q1("SELECT COUNT(*) n FROM canal WHERE proyecto = ? AND t > ? AND tipo IN ('persona','ia')", p.id, desde).n;
    const alertas = qa('SELECT persona FROM plazas WHERE proyecto = ? AND revocada = 0 AND alerta_mail > ?', p.id, desde).map((x) => x.persona);
    const d = { id: p.id, nombre: p.nombre, turnos, cerradas, nuevas, notas, personas, avisos, mensajes, alertas,
      versiones: cuenta_(['guardar_version', 'commit', 'push']), cambios: cuenta_(['escribir', 'editar']), subidas: cuenta_(['subir']) };
    d.hayActividad = !!(turnos.length || d.cambios || cerradas.length || nuevas.length || notas.length || mensajes || d.versiones || d.subidas);
    return d;
  });
}

// Estilo común con el resto de correos (restyle 5-dic-2026): filete de tinta por proyecto, cifras sin caja,
// listas con filetes finos y el nombre de la IA como etiqueta, igual que en la oficina.
const { C, FUENTE: F, MONO: M, lados } = piezasCorreo;
// Textos: T escapa los datos (van dentro de HTML), TP los deja tal cual (asunto y texto plano).
const T = (l, k, v) => traducir(l, k, v ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, typeof b === 'string' ? esc(b) : b])) : v);
const TP = (l, k, v) => traducir(l, k, v);
function bloqueProyecto(d, l) {
  const web = sitio();
  const { ini, fin } = lados(l);
  const cifra = (n, t, col = C.tinta, primera = false) => `<td width="25%" valign="top" style="width:25%;padding:13px 10px 14px;${primera ? `padding-${ini}:0;` : `padding-${ini}:12px;border-${ini}:1px solid ${C.linea};`}font-family:${F}"><div class="c-cifra" style="font-size:24px;line-height:28px;font-weight:600;color:${col}">${n}</div><div style="font-size:12px;line-height:16px;color:${C.tenue};margin-top:4px">${t}</div></td>`;
  const seccion = (titulo, filas) => filas.length ? `<tr><td colspan="2" style="padding:24px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td colspan="2" style="padding:0 0 8px;border-bottom:1px solid ${C.linea};font-family:${F};font-size:13px;line-height:18px;font-weight:600;color:${C.tinta}">${titulo}</td></tr>${filas.join('')}</table></td></tr>` : '';
  const fila = (txt, quien) => `<tr><td style="padding:10px 0;border-bottom:1px solid ${C.linea};font-family:${F};font-size:14px;line-height:21px;color:${C.tinta}">${esc(txt)}</td><td align="${fin}" valign="top" style="padding:10px 0;padding-${ini}:14px;border-bottom:1px solid ${C.linea};font-family:${F};font-size:13px;line-height:21px;color:${C.tenue};white-space:nowrap">${esc(quien || '')}</td></tr>`;
  const etiquetaIA = (ia) => ia ? ` <span style="font-family:${M};font-size:11px;line-height:16px;color:${C.azul};background:${C.azulBg};border-radius:4px;padding:1px 6px;white-space:nowrap">${esc(ia)}</span>` : '';
  const turnos = d.turnos.slice(-8).map((t) => `<tr><td colspan="2" style="padding:12px 0;border-bottom:1px solid ${C.linea};font-family:${F}">
          <div style="font-size:13px;line-height:20px;color:${C.suave}"><b style="color:${C.tinta};font-weight:600">${t.persona ? esc(t.persona) : T(l, 'mail.alguien')}</b>${etiquetaIA(t.ia)}</div>
          <div style="font-size:15px;line-height:22px;font-weight:600;color:${C.tinta};margin-top:3px">${esc(t.peticion)}</div>
          ${t.hecho ? `<div style="font-size:14px;line-height:21px;color:${C.suave};margin-top:2px">${esc(t.hecho)}</div>` : ''}
        </td></tr>`);
  if (d.turnos.length > 8) turnos.push(`<tr><td colspan="2" style="padding:10px 0 0;font-family:${F};font-size:13px;line-height:20px;color:${C.tenue}">${T(l, 'mail.resMasPet', { n: d.turnos.length - 8 })}</td></tr>`);
  const extras = [d.subidas ? T(l, 'mail.resSubidos', { n: d.subidas }) : '', d.mensajes ? T(l, 'mail.resMensajes', { n: d.mensajes }) : ''].filter(Boolean);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 0;border-top:1px solid ${C.tinta}">
    <tr><td style="padding:16px 0 0;font-family:${F};font-size:18px;line-height:24px;font-weight:600;color:${C.tinta}">${esc(d.nombre)}</td><td align="${fin}" valign="top" style="padding:18px 0 0;padding-${ini}:12px;font-family:${F};font-size:14px;line-height:20px;white-space:nowrap"><a href="${web}/p/${d.id}#oficina" style="color:${C.acento};font-weight:600;text-decoration:none">${T(l, 'mail.resAbrir')}</a></td></tr>
    ${d.personas.length ? `<tr><td colspan="2" style="padding:4px 0 0;font-family:${F};font-size:13px;line-height:20px;color:${C.suave}">${T(l, 'mail.resTrabajaron', { lista: d.personas.map((x) => x.persona).join(', ') })}</td></tr>` : ''}
    ${d.hayActividad ? `<tr><td colspan="2" style="padding:14px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.linea};border-bottom:1px solid ${C.linea}"><tr>${cifra(d.turnos.length, T(l, 'mail.resCPet'), C.tinta, true)}${cifra(d.cambios, T(l, 'mail.resCFich'))}${cifra(d.versiones, T(l, 'mail.resCVer'))}${cifra(d.avisos, T(l, 'mail.resCPis'), d.avisos ? C.aviso : C.tinta)}</tr></table></td></tr>
    ${seccion(T(l, 'mail.resSecPedido'), turnos)}
    ${seccion(T(l, 'mail.resSecCerradas'), d.cerradas.map((x) => fila(x.titulo, x.persona)))}
    ${seccion(T(l, 'mail.resSecNuevas'), d.nuevas.map((x) => fila(x)))}
    ${seccion(T(l, 'mail.resSecNotas'), d.notas.map((x) => fila(x.titulo, x.persona)))}
    ${extras.length ? `<tr><td colspan="2" style="padding:16px 0 0;font-family:${F};font-size:13px;line-height:20px;color:${C.suave}">${extras.join('<br>')}</td></tr>` : ''}
    ${d.alertas.length ? `<tr><td colspan="2" style="padding:16px 0 0"><div style="background:${C.avisoBg};border:1px solid ${C.avisoBorde};border-radius:6px;padding:10px 12px;font-family:${F};font-size:13px;line-height:20px;color:${C.aviso}">${T(l, 'mail.resAlerta', { personas: d.alertas.join(', ') })} <a href="${web}/p/${d.id}#equipo" style="color:${C.aviso};font-weight:600;text-decoration:underline">${T(l, 'mail.resRevisar')}</a></div></td></tr>` : ''}` : `<tr><td colspan="2" style="padding:10px 0 0;font-family:${F};font-size:14px;line-height:21px;color:${C.tenue}">${T(l, 'mail.resSinAct')}</td></tr>`}
  </table>`;
}
export function mailResumen(cuenta, datos) {
  const l = CODIGOS.includes(cuenta.idioma) ? cuenta.idioma : 'es';
  const web = sitio();
  const fecha = new Date().toLocaleDateString(IDIOMAS[l][1], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
  const fechaT = fecha.charAt(0).toUpperCase() + fecha.slice(1);
  const conAct = datos.filter((d) => d.hayActividad);
  const tot = (k) => datos.reduce((a, d) => a + (Array.isArray(d[k]) ? d[k].length : d[k]), 0);
  const titular = conAct.length ? TP(l, 'mail.resTitular', {
    peticiones: TP(l, 'mail.resPeticiones', { n: tot('turnos') }), tareas: TP(l, 'mail.resTareasC', { n: tot('cerradas') }), versiones: TP(l, 'mail.resVersiones', { n: tot('versiones') }),
    donde: conAct.length === 1 ? `«${conAct[0].nombre}»` : TP(l, 'mail.resNProy', { n: conAct.length }),
  }) : TP(l, 'mail.resTitularNada');
  const html = plantillaCorreo({
    l, preheader: titular,
    cuerpo: `${piezasCorreo.h1(T(l, 'mail.resT'), '0 0 6px')}
      <p style="margin:0 0 18px;font-family:${M};font-size:12px;line-height:18px;color:${C.tenue}">${esc(fechaT)}</p>
      ${piezasCorreo.p(`${T(l, 'mail.resHola', { nombre: cuenta.nombre })} ${esc(titular)}`, 'margin:0')}
      ${(conAct.length ? conAct : datos.slice(0, 3)).map((d) => bloqueProyecto(d, l)).join('')}`,
    pie: `${T(l, 'mail.resPie')} <a href="${web}/resumenes" style="color:${C.tenue}">${T(l, 'mail.resCambiar')}</a>.`,
  });
  const text = `${TP(l, 'mail.resT')}\n${fecha}\n\n${titular}\n\n` + conAct.map((d) => `${d.nombre}\n${d.turnos.map((t) => `- ${t.persona}: ${t.peticion} → ${t.hecho}`).join('\n')}${d.cerradas.length ? `\n${TP(l, 'mail.resSecCerradas')}: ${d.cerradas.map((x) => x.titulo).join(', ')}` : ''}\n${web}/p/${d.id}#oficina\n`).join('\n') + `\n${TP(l, 'mail.resCambiar')}: ${web}/resumenes\n`;
  return { subject: conAct.length ? TP(l, 'mail.resAsunto', { titular: titular.replace(/[.。]$/, '') }) : TP(l, 'mail.resAsuntoNada'), text, html, hayActividad: conAct.length > 0 };
}
export async function enviarResumen(cuenta, forzar = false) {
  const cfg = ajustes(cuenta.id);
  const m = mailResumen(cuenta, datosResumen(cuenta, cfg));
  if (!m.hayActividad && !cfg.sinActividad && !forzar) return { enviado: false, motivo: 'sin actividad' };
  await enviarCorreo(cuenta.email, m);
  run('UPDATE resumenes SET enviados = enviados + 1 WHERE cuenta = ?', cuenta.id);
  return { enviado: true };
}

// Cada 5 minutos: a quién le toca su resumen (hora de Madrid, una vez al día).
setInterval(async () => {
  if (!correoListo()) return;
  const { dia, hora, dow } = madrid();
  const filas = qa('SELECT r.*, c.id AS cid FROM resumenes r JOIN cuentas c ON c.id = r.cuenta WHERE r.activo = 1 AND r.hora = ? AND (r.ultimo IS NULL OR r.ultimo != ?)', hora, dia);
  for (const r of filas) {
    if (r.dias === 'laborables' && (dow === 0 || dow === 6)) continue;
    const cuenta = q1('SELECT * FROM cuentas WHERE id = ?', r.cuenta);
    run('UPDATE resumenes SET ultimo = ? WHERE cuenta = ?', dia, r.cuenta);
    if (!cuenta || !PLAN_CON_RESUMEN(cuenta.plan) || /@example\.com$/.test(cuenta.email)) continue;
    try { await enviarResumen(cuenta); } catch (e) { console.error('resumen', cuenta.id, e.message); }
  }
}, 5 * 60000).unref();
