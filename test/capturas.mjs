// Screenshots of the web app for a quick visual check (runs inside the Coop container).
// Usage: node test/capturas.mjs <base_url> <session_cookie> <project_id> <out_dir>
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const [B, COOKIE, ID, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const nav = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
for (const [nombre, w, h] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const ctx = await nav.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'coop_s', value: COOKIE, url: B }]);
  const p = await ctx.newPage();
  const errores = []; p.on('pageerror', (e) => errores.push(String(e))); p.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  for (const [ruta, n] of [['/entrar', 'login'], ['/panel', 'panel'], [`/p/${ID}#oficina`, 'office'], [`/p/${ID}#tareas`, 'tasks'], [`/p/${ID}#codigo`, 'code'], [`/p/${ID}#equipo`, 'team'], ['/en/connect', 'connect']]) {
    await p.goto(B + ruta, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${OUT}/${nombre}-${n}.png`, fullPage: n !== 'office' });
  }
  fs.writeFileSync(`${OUT}/${nombre}-errors.txt`, errores.join('\n') || 'none');
  await ctx.close();
}
await nav.close();
console.log('screenshots in', OUT);
