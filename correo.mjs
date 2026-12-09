// Coop — correos (plantilla HTML + versión en texto), en el idioma de quien los recibe.
// Estilo del restyle de 5-dic-2026: lienzo blanco, filetes en vez de tarjetas, IBM Plex (en los
// clientes que cargan fuentes, como Apple Mail; Gmail cae a la del sistema) y el verde de la web.
import fs from 'node:fs';
import nodemailer from 'nodemailer';
import { traducir, sitio, IDIOMAS, RTL } from './ctx.mjs';

let transporte = null;
function t() {
  if (!transporte && process.env.SMTP_HOST) transporte = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: process.env.SMTP_SECURE !== 'false', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  return transporte;
}
export const correoListo = () => !!t();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Traducción con los datos escapados (los textos de los correos llevan HTML propio).
const T = (l, k, v) => traducir(l, k, v ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, typeof b === 'string' ? esc(b) : b])) : v);
const TP = (l, k, v) => traducir(l, k, v); // sin escapar: para asuntos y texto plano

// Los mismos colores que la web en claro (web/app.css, :root).
const C = {
  fondo: '#ffffff', suelo: '#f7f8f7', tinta: '#0e1211', tinta2: '#2b312f', suave: '#525a57', tenue: '#6c7471', linea: '#e2e5e3', linea2: '#cdd2cf',
  acento: '#0b7a55', aviso: '#9f540b', avisoBg: '#fdf3e4', avisoBorde: '#ecd0a2', azul: '#2353c0', azulBg: '#ecf1fc',
};
const FUENTE = "'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
// Lado donde empieza y acaba la línea (para los idiomas que se escriben de derecha a izquierda).
const lados = (l) => (RTL.has(l) ? { ini: 'right', fin: 'left' } : { ini: 'left', fin: 'right' });

// Las @font-face de la web (Plex Sans entera y Plex Mono 400/600 latina) con la dirección completa.
let caraFuentes = null;
function fuentes() {
  if (caraFuentes === null) {
    try {
      const css = fs.readFileSync(new URL('./web/app.css', import.meta.url), 'utf8');
      caraFuentes = (css.match(/@font-face\{[^}]*\}/g) || []).filter((r) => /'IBM Plex Sans'/.test(r) || /plex-mono-latin-(?:400|600)\.woff2/.test(r)).join('\n');
    } catch { caraFuentes = ''; }
  }
  return caraFuentes.replace(/url\(\/coop\/static\//g, `url(${sitio()}/static/`);
}

const marca = (l) => {
  const web = sitio();
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:middle"><a href="${web}/${l}/" style="text-decoration:none"><img src="${web}/static/icono-180.png" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0"></a></td>
        <td width="10" style="width:10px;font-size:0;line-height:0">&nbsp;</td>
        <td style="vertical-align:middle;font-family:${FUENTE};font-size:19px;line-height:28px;font-weight:600;letter-spacing:-0.3px"><a href="${web}/${l}/" style="color:${C.tinta};text-decoration:none">coop</a></td>
      </tr></table>`;
};

// Plantilla común: columna de 560 px sobre blanco, marca con filete de tinta, cuerpo y pie con filete fino.
// Estilos en línea (Gmail, Outlook, Apple Mail); las fuentes y el ajuste a móvil van en <style> aparte.
function plantilla({ preheader, cuerpo, pie = '', l = 'es' }) {
  const web = sitio(), dir = RTL.has(l) ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><title>Coop</title>
<style>${fuentes()}</style>
<style>body{margin:0;padding:0}a{color:${C.acento}}@media only screen and (max-width:600px){.c-marco{padding:28px 20px 40px!important}.c-cuerpo{padding:28px 0 32px!important}.c-h1{font-size:24px!important;line-height:30px!important}.c-cifra{font-size:21px!important;line-height:26px!important}}</style></head>
<body style="margin:0;padding:0;background:${C.fondo};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all">${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="${dir}" style="background:${C.fondo}">
<tr><td align="center" class="c-marco" style="padding:44px 24px 56px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
    <tr><td style="padding:0 0 18px;border-bottom:1px solid ${C.tinta}">
      ${marca(l)}
    </td></tr>
    <tr><td class="c-cuerpo" style="padding:34px 0 40px;font-family:${FUENTE};color:${C.tinta};text-align:start">
      ${cuerpo}
    </td></tr>
    <tr><td style="padding:22px 0 0;border-top:1px solid ${C.linea};font-family:${FUENTE};font-size:12px;line-height:19px;color:${C.tenue}">
      ${pie ? `<p style="margin:0 0 12px">${pie}</p>` : ''}<p style="margin:0">${T(l, 'mail.pie')}<br><a href="${web}/${l}/" style="color:${C.tenue};text-decoration:underline">${esc(web.replace(/^https:\/\//, ''))}</a></p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
export const plantillaCorreo = (o) => plantilla(o);
export async function enviarCorreo(to, m) { return t().sendMail({ from: process.env.MAIL_FROM, to, subject: m.subject, text: m.text, html: m.html }); }

// Piezas comunes (también las usa el resumen diario).
const boton = (href, texto) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 4px"><tr><td style="background:${C.acento};border-radius:6px;mso-padding-alt:12px 22px"><a href="${href}" style="display:inline-block;padding:12px 22px;font-family:${FUENTE};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:6px">${esc(texto)}</a></td></tr></table>`;
const h1 = (t, margen = '0 0 14px') => `<h1 class="c-h1" style="margin:${margen};font-family:${FUENTE};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.3px;color:${C.tinta}">${t}</h1>`;
const p = (t, extra = '') => `<p style="margin:0 0 16px;font-family:${FUENTE};font-size:16px;line-height:26px;color:${C.tinta2};${extra}">${t}</p>`;
const nota = (t, extra = '') => `<p style="margin:0;font-family:${FUENTE};font-size:13px;line-height:20px;color:${C.suave};${extra}">${t}</p>`;
export const piezasCorreo = { C, FUENTE, MONO, lados, boton, h1, p, nota, esc };
const loc = (l) => IDIOMAS[l]?.[1] || 'es-ES';

// Navegador y sistema a partir del User-Agent («Chrome (Mac)»).
export function dispositivo(ua = '', l = 'es') {
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const so = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return nav && so ? `${nav} (${so})` : nav || so || TP(l, 'mail.navegador');
}

export function mailCodigo(codigo, ua, l = 'es') {
  const hora = new Date().toLocaleString(loc(l), { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  // Un solo texto (se copia entero); el espaciado lo pone letter-spacing y el último hueco se compensa con el relleno.
  const cifras = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="ltr" style="margin:26px 0 24px"><tr><td style="padding:14px 12px 14px 22px;border:1px solid ${C.linea2};border-radius:8px;background:${C.suelo};font-family:${MONO};font-size:34px;line-height:40px;font-weight:600;letter-spacing:10px;color:${C.tinta}">${esc(codigo)}</td></tr></table>`;
  const html = plantilla({
    l, preheader: TP(l, 'mail.codigoPre', { codigo }),
    cuerpo: `${h1(T(l, 'mail.codigoT'))}
      ${p(T(l, 'mail.codigoD'), 'margin:0')}
      ${cifras}
      ${p(T(l, 'mail.codigoCaduca'), `font-size:15px;line-height:23px;color:${C.suave}`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid ${C.linea}"><tr><td style="padding-top:16px">
        ${nota(`${T(l, 'mail.codigoPedido', { fecha: hora, dispositivo: dispositivo(ua, l) })}<br>${T(l, 'mail.codigoNoTu')}`, `color:${C.tenue}`)}
      </td></tr></table>`,
  });
  const text = `${TP(l, 'mail.codigoT')}: ${codigo}\n\n${TP(l, 'mail.codigoCaduca').replace(/<[^>]+>/g, '')}\n${TP(l, 'mail.codigoPedido', { fecha: hora, dispositivo: dispositivo(ua, l) })} ${TP(l, 'mail.codigoNoTu')}\n\nCoop\n${sitio()}`;
  return { subject: TP(l, 'mail.codigoAsunto', { codigo }), text, html };
}
export async function enviarCodigo(email, codigo, ua, l = 'es') { return t().sendMail({ from: process.env.MAIL_FROM, to: email, ...mailCodigo(codigo, ua, l) }); }

// «Último uso: hace 5 min · 12 acciones» → sin el punto medio, con la coma de cada idioma.
const COMA = { ja: '、', zh: '，', ar: '، ', th: ' ' };
const sinPunto = (l, s) => s.replace(/\s+·\s+/g, COMA[l] || ', ');

// Aviso al dueño: el código de una persona se usa desde dos sitios a la vez.
export function mailAlerta({ proyecto, proyectoId, persona, sitios }, l = 'es') {
  const url = `${sitio()}/p/${proyectoId}#equipo`;
  const { ini, fin } = lados(l);
  const filas = sitios.map((s) => `<tr>
          <td style="padding:13px 0;border-bottom:1px solid ${C.linea};vertical-align:top;font-family:${FUENTE}"><div style="font-size:15px;line-height:22px;font-weight:600;color:${C.tinta}">${esc(s.cliente)}</div><div style="font-size:13px;line-height:20px;color:${C.suave}">${sinPunto(l, T(l, 'mail.alertaUltimo', { cuando: s.cuando, acciones: TP(l, 'n.acciones', { n: s.n }) }))}</div></td>
          <td align="${fin}" style="padding:15px 0 13px;padding-${ini}:16px;border-bottom:1px solid ${C.linea};vertical-align:top;font-family:${MONO};font-size:12px;line-height:20px;color:${C.tenue};white-space:nowrap">${s.red ? T(l, 'mail.alertaRed', { red: `\u2066${s.red}\u2069` }) : ''}</td>
        </tr>`).join('');
  const html = plantilla({
    l, preheader: TP(l, 'mail.alertaPre', { persona, proyecto, n: sitios.length }),
    cuerpo: `${h1(T(l, 'mail.alertaT', { persona, n: sitios.length }))}
      ${p(T(l, 'mail.alertaD', { proyecto, persona }))}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0">
        <tr><td colspan="2" style="padding:0 0 9px;border-bottom:1px solid ${C.tinta};font-family:${FUENTE};font-size:13px;line-height:18px;font-weight:600;color:${C.tinta}">${T(l, 'mail.alertaDonde')}</td></tr>${filas}
      </table>
      ${boton(url, TP(l, 'mail.alertaBoton'))}
      ${nota(T(l, 'mail.alertaQue', { persona }), 'margin-top:20px')}`,
    pie: T(l, 'mail.alertaPie'),
  });
  const text = `${TP(l, 'mail.alertaEtq')}\n\n${TP(l, 'mail.alertaT', { persona, n: sitios.length })}\n${sitios.map((s) => `- ${s.cliente}${s.red ? ' (' + s.red + ')' : ''}: ${s.cuando}`).join('\n')}\n\n${url}\n`;
  return { subject: TP(l, 'mail.alertaAsunto', { persona, n: sitios.length }), text, html };
}
export async function enviarAlertaUso(email, datos, l = 'es') { return t().sendMail({ from: process.env.MAIL_FROM, to: email, ...mailAlerta(datos, l) }); }

// Bienvenida: al crear la cuenta, tres pasos para empezar.
export function mailBienvenida(l = 'es') {
  const web = sitio();
  const { ini } = lados(l);
  const paso = (n, txt) => `<tr><td width="30" style="width:30px;padding:14px 0;border-bottom:1px solid ${C.linea};vertical-align:top;font-family:${MONO};font-size:13px;line-height:24px;font-weight:600;color:${C.acento}">${n}</td><td style="padding:14px 0;padding-${ini}:4px;border-bottom:1px solid ${C.linea};vertical-align:top;font-family:${FUENTE};font-size:15px;line-height:24px;color:${C.tinta2}">${txt}</td></tr>`;
  const html = plantilla({
    l, preheader: TP(l, 'mail.bienPre'),
    cuerpo: `${h1(T(l, 'mail.bienT'))}
      ${p(T(l, 'mail.bienD'), 'margin:0')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;border-top:1px solid ${C.tinta}">${paso(1, T(l, 'mail.bien1'))}${paso(2, T(l, 'mail.bien2'))}${paso(3, T(l, 'mail.bien3'))}</table>
      ${boton(`${web}/panel`, TP(l, 'mail.bienBoton'))}
      ${p(`<a href="${web}/${l}/connect" style="color:${C.acento};font-weight:600;text-decoration:underline">${T(l, 'mail.bienGuia')}</a>`, 'margin:18px 0 0;font-size:15px;line-height:22px')}
      ${nota(T(l, 'mail.bienDudas'), 'margin-top:22px')}`,
  });
  const text = `${TP(l, 'mail.bienT')}\n\n${TP(l, 'mail.bienD')}\n\n1. ${TP(l, 'mail.bien1')}\n2. ${TP(l, 'mail.bien2')}\n3. ${TP(l, 'mail.bien3')}\n\n${TP(l, 'mail.bienBoton')}: ${web}/panel\n${TP(l, 'mail.bienGuia')}: ${web}/${l}/connect\n\n${TP(l, 'mail.bienDudas')}\n`;
  return { subject: TP(l, 'mail.bienAsunto'), text, html };
}
export async function enviarBienvenida(email, l = 'es') { return t().sendMail({ from: process.env.MAIL_FROM, to: email, ...mailBienvenida(l) }); }

// Pago fallido: enlace a la factura de Stripe, donde se puede pagar con otra tarjeta.
export function mailPagoFallido({ plan, importe, url }, l = 'es') {
  const html = plantilla({
    l, preheader: TP(l, 'mail.falloPre', { plan }),
    cuerpo: `${h1(T(l, 'mail.falloT', { plan }))}
      ${p(T(l, 'mail.falloD', { importe }))}
      ${boton(url, TP(l, 'mail.falloBoton'))}
      ${nota(T(l, 'mail.falloPie'), 'margin-top:20px')}`,
  });
  const text = `${TP(l, 'mail.falloT', { plan })}\n\n${TP(l, 'mail.falloD', { importe })}\n\n${TP(l, 'mail.falloBoton')}: ${url}\n\n${TP(l, 'mail.falloPie')}\n`;
  return { subject: TP(l, 'mail.falloAsunto', { plan }), text, html };
}
export async function enviarPagoFallido(email, datos, l = 'es') { return t().sendMail({ from: process.env.MAIL_FROM, to: email, ...mailPagoFallido(datos, l) }); }

// Invitación a un proyecto: entra con este correo y acepta o rechaza desde el panel.
export function mailInvitacion({ dueño: autor, proyecto, email, url }, l = 'es') {
  const html = plantilla({
    l, preheader: TP(l, 'mail.invPre'),
    cuerpo: `${h1(T(l, 'mail.invT', { autor, proyecto }))}
      ${p(T(l, 'mail.invD', { email }))}
      ${boton(url, TP(l, 'mail.invBoton'))}
      ${nota(T(l, 'mail.invPie'), 'margin-top:20px')}`,
  });
  const text = `${TP(l, 'mail.invT', { autor, proyecto })}\n\n${TP(l, 'mail.invD', { email }).replace(/<[^>]+>/g, '')}\n\n${TP(l, 'mail.invBoton')}: ${url}\n\n${TP(l, 'mail.invPie')}\n`;
  return { subject: TP(l, 'mail.invAsunto', { autor, proyecto }), text, html };
}
export async function enviarInvitacion(email, datos, l = 'es') { return t().sendMail({ from: process.env.MAIL_FROM, to: email, ...mailInvitacion(datos, l) }); }
