import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const leer = (p) => readFileSync(new URL(p, root), 'utf8');

function shell() {
  const m = leer('sw.js').match(/const SHELL = \[([\s\S]*?)\];/);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test('el shell del service worker lista todo lo que publica la app', () => {
  const lista = shell();
  const publicados = ['index.html', 'manifest.webmanifest'];
  for (const d of ['css', 'js', 'icons']) {
    for (const f of readdirSync(new URL(`${d}/`, root))) publicados.push(`${d}/${f}`);
  }
  // icon-maskable solo lo pide el manifest; se cachea igualmente si se lista.
  for (const f of publicados) assert.ok(lista.includes(f), `falta en SHELL: ${f}`);
  for (const f of lista.filter((x) => x !== './')) assert.ok(existsSync(new URL(f, root)), `no existe: ${f}`);
});

test('el manifest cumple perfiles/web-spa/pwa.md', () => {
  const m = JSON.parse(leer('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  for (const k of ['name', 'short_name', 'id', 'start_url', 'scope', 'theme_color', 'background_color']) assert.ok(m[k], k);
  for (const k of ['id', 'start_url', 'scope']) assert.ok(m[k].startsWith('./'), `${k} relativo`);
  const tiene = (sizes, purpose) => m.icons.some((i) => i.sizes === sizes && i.purpose === purpose);
  assert.ok(tiene('192x192', 'any') && tiene('512x512', 'any') && tiene('512x512', 'maskable'));
  assert.ok(m.icons.some((i) => i.type === 'image/svg+xml'));
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), i.src);
});

test('index.html lleva las etiquetas de instalación', () => {
  const h = leer('index.html');
  for (const s of ['viewport-fit=cover', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'apple-touch-icon', 'rel="manifest"']) {
    assert.ok(h.includes(s), s);
  }
  assert.equal((h.match(/name="theme-color"/g) ?? []).length, 2);
});

test('la versión de package.json, js/version.js y sw.js coincide', () => {
  const { version } = JSON.parse(leer('package.json'));
  assert.ok(leer('js/version.js').includes(`'${version}'`));
  assert.ok(leer('sw.js').includes(`const VERSION = '${version}'`));
});
