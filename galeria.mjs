// Coop — galería de plantillas web (optional: put them in ./plantillas-web or set COOP_GALERIA).
// Cada plantilla es una carpeta en GAL/<clave> con es.html, en.html, img/, créditos; las fuentes son comunes en GAL/_fuentes.
import fs from 'node:fs';
import path from 'node:path';

export const GAL = process.env.COOP_GALERIA || new URL('./plantillas-web', import.meta.url).pathname;
let cache = null;
export function indiceGaleria() {
  if (!cache) { try { cache = JSON.parse(fs.readFileSync(path.join(GAL, 'indice.json'), 'utf8')); } catch { cache = { categorias: [], plantillas: [] }; } }
  return cache;
}
export const existeGaleria = (k) => /^[a-z0-9-]{2,30}$/.test(k) && indiceGaleria().plantillas.some((p) => p.clave === k);
export const plantillaGaleria = (k) => indiceGaleria().plantillas.find((p) => p.clave === k) || null;
const lenguaDe = (l) => (l === 'es' ? 'es' : 'en');

// Fichero de la galería para la vista previa pública (/galeria/<clave>/...). Devuelve [ruta absoluta, tipo] o null.
export function rutaGaleria(clave, resto) {
  if (!existeGaleria(clave)) return null;
  const r = resto || 'index.html';
  let m;
  if (r === 'index.html' || r === 'es.html') return [path.join(GAL, clave, 'es.html'), 'text/html; charset=utf-8'];
  if (r === 'en.html') return [path.join(GAL, clave, 'en.html'), 'text/html; charset=utf-8'];
  if (r === 'creditos.html' || r === 'creditos-en.html') return [path.join(GAL, clave, r), 'text/html; charset=utf-8'];
  if ((m = r.match(/^img\/([a-z0-9_-]+\.webp)$/))) return [path.join(GAL, clave, 'img', m[1]), 'image/webp'];
  if ((m = r.match(/^fuentes\/([a-z0-9._-]+\.woff2)$/))) return [path.join(GAL, '_fuentes', m[1]), 'font/woff2'];
  return null;
}

// Ficheros con los que nace un proyecto creado desde la galería: { 'ruta/relativa': Buffer|string }.
export function ficherosGaleria(clave, nombre, l = 'es') {
  const p = plantillaGaleria(clave); if (!p) return null;
  const lg = lenguaDe(l), dir = path.join(GAL, clave), f = {};
  const html = fs.readFileSync(path.join(dir, lg + '.html'), 'utf8');
  f['index.html'] = html;
  for (const img of fs.readdirSync(path.join(dir, 'img'))) f['img/' + img] = fs.readFileSync(path.join(dir, 'img', img));
  for (const fu of new Set([...html.matchAll(/fuentes\/([a-z0-9._-]+\.woff2)/g)].map((m) => m[1]))) {
    const abs = path.join(GAL, '_fuentes', fu); if (fs.existsSync(abs)) f['fuentes/' + fu] = fs.readFileSync(abs);
  }
  const cred = lg === 'es' ? 'creditos.html' : 'creditos-en.html';
  f[cred] = fs.readFileSync(path.join(dir, cred), 'utf8');
  f['CREDITOS.md'] = fs.readFileSync(path.join(dir, 'CREDITOS.md'), 'utf8');
  const n = p.nombre[lg] || clave;
  f['README.md'] = lg === 'es'
    ? `# ${nombre}\n\nProyecto creado en Coop a partir de la plantilla «${n}». Todo está en ficheros normales: no depende de ningún editor.\n\n## Qué hay\n\n- \`index.html\`: la web completa, con los estilos dentro de la propia página.\n- \`img/\`: fotos de ejemplo. Sustitúyelas por las vuestras con el mismo nombre o cambia las rutas.\n- \`fuentes/\`: tipografías que usa la plantilla.\n- \`${cred}\` y \`CREDITOS.md\`: autoría y licencia de las fotos. Mientras uséis alguna foto de ejemplo, mantened el enlace a los créditos del pie.\n\n## Lo primero que conviene cambiar\n\n1. Nombre, teléfono, correo y dirección (aparecen en la cabecera, el contacto y el pie).\n2. Los textos de cada sección: son de ejemplo.\n3. Las fotos.\n\n## Para la IA\n\nEs una web estática: abre index.html en la vista previa para ver los cambios al momento. Los formularios llevan \`data-coop="formulario"\` y todavía no envían nada; si hace falta, conéctalos a un servicio de formularios o a un correo. Antes de tocar mucho un fichero, resérvalo en Coop; al acabar cada paso, guarda una versión.\n`
    : `# ${nombre}\n\nProject created in Coop from the "${n}" template. Everything is plain files: it doesn't depend on any editor.\n\n## What's here\n\n- \`index.html\`: the whole site, with its styles inside the page.\n- \`img/\`: sample photos. Replace them with yours using the same names, or change the paths.\n- \`fuentes/\`: fonts used by the template.\n- \`${cred}\` and \`CREDITOS.md\`: authorship and licence of the photos. While you use any sample photo, keep the credits link in the footer.\n\n## What to change first\n\n1. Name, phone, email and address (they appear in the header, contact section and footer).\n2. The text in each section: it's sample copy.\n3. The photos.\n\n## For the AI\n\nIt's a static site: open index.html in the preview to see changes instantly. Forms carry \`data-coop="formulario"\` and don't send anything yet; if needed, connect them to a form service or an email address. Before editing a file heavily, reserve it in Coop; save a version after each step.\n`;
  return f;
}
