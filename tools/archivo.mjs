// Se ejecuta DENTRO de la caja del proyecto (nunca en el servidor): procesa ficheros subidos por los usuarios.
//   node archivo.mjs miniatura <ruta> <lado>   → WebP en base64 (una línea)
//   node archivo.mjs imagen <ruta>             → JPEG ≤1568 px en base64 (para que la IA la vea)
//   node archivo.mjs texto <ruta>              → texto extraído (PDF, DOCX)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const [modo, ruta, lado] = process.argv.slice(2);
const abs = path.resolve('/proyecto', ruta || '');
if (!abs.startsWith('/proyecto/')) { console.error('ruta no válida'); process.exit(2); }
const real = fs.realpathSync(abs);
if (!real.startsWith('/proyecto/')) { console.error('ruta no válida'); process.exit(2); }

if (modo === 'miniatura' || modo === 'imagen') {
  const sharp = require('sharp');
  sharp.cache(false);
  const n = modo === 'miniatura' ? Math.min(Number(lado) || 480, 1200) : 1568;
  let img = sharp(real, { limitInputPixels: 120e6, animated: false }).rotate().resize(n, n, { fit: 'inside', withoutEnlargement: true });
  const buf = modo === 'miniatura' ? await img.webp({ quality: 72 }).toBuffer() : await img.jpeg({ quality: 82 }).toBuffer();
  const meta = await sharp(real, { limitInputPixels: 120e6 }).metadata().catch(() => ({}));
  console.log(JSON.stringify({ b64: buf.toString('base64'), ancho: meta.width || null, alto: meta.height || null }));
} else if (modo === 'texto') {
  const ext = path.extname(real).toLowerCase();
  let texto = '';
  if (ext === '.pdf') { const pdf = require('pdf-parse/lib/pdf-parse.js'); const r = await pdf(fs.readFileSync(real), { max: 60 }); texto = `[PDF de ${r.numpages} páginas]\n` + r.text; }
  else if (ext === '.docx') { const mammoth = require('mammoth'); texto = (await mammoth.extractRawText({ path: real })).value; }
  else texto = fs.readFileSync(real, 'utf8');
  process.stdout.write(texto.slice(0, 60000));
} else { console.error('modo no válido'); process.exit(2); }
