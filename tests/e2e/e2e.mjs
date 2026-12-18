// E2E sin dependencias: Chrome/Edge sin cabeza por CDP contra el servidor local propio (stacks/js-plano/general.md).
// Uso: node tests/e2e/e2e.mjs   (variable CHROME para indicar el ejecutable)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { createServer as crearHttp } from 'node:http';
import { extname } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const navegadores = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
const exe = navegadores.find((p) => existsSync(p));
if (!exe) { if (process.env.GITHUB_ACTIONS) console.log('::error title=e2e::No hay Chrome ni Edge (CHROME=' + (process.env.CHROME ?? '') + ')'); throw new Error('No hay Chrome ni Edge: define CHROME con la ruta del ejecutable.'); }

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const puertoLibre = () => new Promise((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function esperar(fn, msg, ms = 8000) {
  const fin = Date.now() + ms;
  let ultimo;
  while (Date.now() < fin) {
    try { const v = await fn(); if (v) return v; } catch (e) { ultimo = e; }
    await dormir(50);
  }
  throw new Error(`Tiempo agotado: ${msg}${ultimo ? ` (${ultimo.message})` : ''}`);
}

const temp = mkdtempSync(join(tmpdir(), 'club-e2e-'));
const descargas = join(temp, 'descargas');
const hijos = [];
// Servidor estático propio del e2e (mismos ficheros que sirve serve.mjs). «caido» simula no tener red: corta la conexión al instante.
let caido = false;
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const publicado = /^(index\.html|sw\.js|manifest\.webmanifest|(css|js|icons)\/[\w.-]+)$/;
let servidor;
const arrancarServidor = async (puerto) => {
  servidor = crearHttp((req, res) => {
    if (caido) return req.socket.destroy();
    const rel = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
    if (!publicado.test(rel) || !existsSync(join(raiz, rel))) return res.writeHead(404).end('No encontrado');
    res.writeHead(200, { 'Content-Type': tipos[extname(rel)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(readFileSync(join(raiz, rel)));
  });
  await new Promise((r) => servidor.listen(puerto, '127.0.0.1', r));
  hijos.push({ kill: () => { servidor.closeAllConnections?.(); servidor.close(); } });
};

const pDevtools = await puertoLibre();
const pApp = await puertoLibre();
const navegador = spawn(exe, ['--headless=new', `--remote-debugging-port=${pDevtools}`, `--user-data-dir=${join(temp, 'perfil')}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
hijos.push(navegador);

const errores = [];
let ws; let idMsg = 0; const pend = new Map();
const enviar = (method, params = {}) => new Promise((res, rej) => { const id = ++idMsg; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
async function ev(expr) {
  const r = await Promise.race([enviar('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }), dormir(20000).then(() => { throw new Error('la página no responde'); })]);
  if (r.exceptionDetails) throw new Error(`En la página: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}

// Utilidades dentro de la página
const lib = `
const vis = (e) => !!e && e.getClientRects().length > 0;
const boton = (t) => [...document.querySelectorAll('button')].filter(vis).find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const clic = (t) => { const b = boton(t); if (!b) throw new Error('No hay botón: ' + t); b.click(); };
const poner = (sel, v) => { const e = document.querySelector(sel); if (!e) throw new Error('No hay campo: ' + sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
const texto = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => e.textContent.trim());
`;
const P = (cuerpo) => ev(`(async () => { ${lib}\n${cuerpo} })()`);

// E2E_CAPTURAS=<carpeta> guarda capturas de pantalla (revisión visual en móvil).
const captura = async (nombre) => {
  if (!process.env.E2E_CAPTURAS) return;
  const { data } = await enviar('Page.captureScreenshot', { format: 'png' });
  (await import('node:fs')).writeFileSync(join(process.env.E2E_CAPTURAS, nombre + '.png'), Buffer.from(data, 'base64'));
};
let fallos = 0; let n = 0;
async function paso(nombre, fn) {
  n++;
  try { await fn(); console.log(`ok ${n} - ${nombre}`); } catch (e) { fallos++; console.log(`not ok ${n} - ${nombre}\n  ${e.message.split('\n').join('\n  ')}`); if (process.env.GITHUB_ACTIONS) console.log(`::error title=e2e paso ${n}::${nombre}: ${e.message.split('\n')[0]}`); }
}
const url = `http://127.0.0.1:${pApp}/`;
let alCargar = null;
const recargar = async ({ navegar = false } = {}) => {
  const cargada = new Promise((r) => { alCargar = r; });
  await (navegar ? enviar('Page.navigate', { url }) : enviar('Page.reload'));
  await Promise.race([cargada, dormir(15000)]);
  await esperar(() => ev("document.readyState === 'complete' && !!document.querySelector('#libros-raiz > *')"), 'recarga');
};

try {
  await arrancarServidor(pApp);
  const lista = await esperar(async () => (await fetch(`http://127.0.0.1:${pDevtools}/json/list`)).json().then((l) => l.find((t) => t.type === 'page')), 'navegador');
  ws = new WebSocket(lista.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); return; }
    if (d.method === 'Page.loadEventFired') alCargar?.();
    if (d.method === 'Log.entryAdded') errores.push('LOG ' + d.params.entry.level + ' ' + d.params.entry.text + ' ' + (d.params.entry.url ?? ''));
    if (d.method === 'Runtime.exceptionThrown') errores.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errores.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  await enviar('Runtime.enable'); await enviar('Page.enable'); await enviar('Log.enable');
  await enviar('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: descargas });
  // iPhone 14 aproximado, táctil.
  await enviar('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await enviar('Page.navigate', { url });
  await esperar(() => ev("document.readyState === 'complete' && !!document.querySelector('#libros-raiz > *')"), 'carga inicial');

  await paso('estado vacío claro y versión visible', async () => {
    assert.match(await ev("document.querySelector('.vacio').textContent"), /Todavía no hay libros/);
    assert.match(await ev("document.getElementById('version').textContent"), /^\d+\.\d+\.\d+$/);
  });

  await paso('validación visible: título obligatorio y nota fuera de rango', async () => {
    await P("clic('Añadir libro');");
    await P("document.querySelector('dialog[open] form').requestSubmit();");
    assert.match(await ev("document.getElementById('f-titulo-error').textContent"), /título/i);
    assert.equal(await ev("document.getElementById('f-titulo').getAttribute('aria-invalid')"), 'true');
    await P("poner('#f-titulo', 'Rayuela'); poner('#f-nota', '150'); document.querySelector('dialog[open] form').requestSubmit();");
    assert.match(await ev("document.getElementById('f-nota-error').textContent"), /entre 0 y 100/);
  });

  await paso('deslizante y número sincronizados; alta del libro', async () => {
    await P("poner('#f-nota', '85');");
    assert.equal(await ev("document.querySelector('.nota-deslizante').value"), '85');
    await P("poner('.nota-deslizante', '40');");
    assert.equal(await ev("document.getElementById('f-nota').value"), '40');
    assert.equal(await ev("document.getElementById('f-nota').inputMode"), 'numeric');
    await P("poner('#f-autor', 'Julio Cortázar'); poner('#f-sesion', '2025-10-05'); document.querySelector('dialog[open] form').requestSubmit();");
    await esperar(() => ev("!document.querySelector('dialog')"), 'cierre del formulario');
    assert.deepEqual(await P("return texto('.libro-nota');"), ['Nota 40/100']);
  });

  await paso('los datos persisten tras recargar', async () => {
    await recargar();
    assert.match((await P("return texto('.libro strong');")).join(), /Rayuela/);
  });

  await paso('edición del libro', async () => {
    await P("clic('Editar Rayuela');");
    assert.equal(await ev("document.getElementById('f-titulo').value"), 'Rayuela');
    await P("poner('#f-nota', '90'); document.querySelector('dialog[open] form').requestSubmit();");
    await esperar(() => ev("!document.querySelector('dialog')"), 'cierre');
    assert.deepEqual(await P("return texto('.libro-nota');"), ['Nota 90/100']);
  });

  await paso('filtros combinados y limpiar', async () => {
    await P("clic('Añadir libro'); poner('#f-titulo', 'El Quijote'); poner('#f-autor', 'Cervantes'); poner('#f-nota', '60'); document.querySelector('dialog[open] form').requestSubmit();");
    await esperar(() => ev("!document.querySelector('dialog')"), 'cierre');
    assert.equal((await P("return texto('.libro strong');")).length, 2);
    await P("poner('input[name=q]', 'cervantes');");
    assert.deepEqual(await P("return texto('.libro strong');"), ['El Quijote']);
    await P("poner('input[name=q]', '');  document.querySelector('details.filtros').open = true; poner('input[name=notaMin]', '80');");
    assert.deepEqual(await P("return texto('.libro strong');"), ['Rayuela']);
    await P("poner('input[name=notaMin]', '95');");
    assert.match(await P("return texto('.vacio').join();"), /Ningún libro coincide/);
    await P("clic('Limpiar filtros');");
    assert.equal((await P("return texto('.libro strong');")).length, 2);
    await captura('lista');
  });

  await paso('notas: alta rápida (2 toques), agrupadas por tipo y persistentes', async () => {
    await P("clic('Notas de El Quijote');");
    await captura('notas');
    await P("poner('textarea[name=texto]', 'Sancho y su ínsula'); clic('Añadir nota');");
    await esperar(() => ev("document.querySelectorAll('.notas-grupo').length === 1"), 'nota en su grupo');
    await P("clic('Cita'); poner('textarea[name=texto]', 'En un lugar de la Mancha'); poner('input[name=pagina]', '1'); clic('Añadir nota');");
    await esperar(() => ev("document.querySelectorAll('.notas-grupo').length === 2"), 'segundo grupo');
    assert.match((await P("return texto('.notas-grupo h3');")).join(), /Citas \(1\).*Libres \(1\)/);
    await P("clic('Cerrar');");
    await recargar();
    await P("clic('Notas de El Quijote');");
    assert.equal(await ev("document.querySelectorAll('.nota').length"), 2);
    await P("clic('Cerrar');");
  });

  await paso('Mi intervención: guion, tiempo estimado y lectura grande', async () => {
    await P("clic('Mi intervención: El Quijote');");
    assert.match(await ev("document.querySelector('.guion-tiempo').textContent"), /0 s de 5 min/);
    await P("clic('Añadir al guion: Libre: Sancho y su ínsula');");
    await esperar(() => ev("document.querySelector('.guion-puntos li:not(.vacio)')"), 'punto en el guion');
    assert.match(await ev("document.querySelector('.guion-aviso').textContent"), /Te quedan/);
    await captura('guion');
    await P("clic('Leer en pantalla grande');");
    await captura('lectura');
    assert.match(await ev("document.querySelector('.lectura-puntos').textContent"), /Sancho/);
    assert.ok(await ev("parseFloat(getComputedStyle(document.querySelector('.lectura-puntos')).fontSize) >= 24"), 'texto grande');
    await P("clic('Salir'); clic('Cerrar');");
  });

  await paso('exportar, vaciar e importar restaura libros y notas', async () => {
    await P("clic('Ajustes y copia de seguridad'); clic('Exportar copia (JSON)');");
    const fichero = await esperar(() => readdirSync(descargas).find((f) => f.endsWith('.json')), 'descarga de la copia');
    await dormir(200);
    const copia = JSON.parse(readFileSync(join(descargas, fichero), 'utf8'));
    assert.equal(copia.libros.length, 2); assert.equal(copia.notas.length, 2);
    await P("clic('Cerrar');");
    await enviar('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${pApp}`, storageTypes: 'indexeddb' });
    await recargar();
    assert.match(await ev("document.querySelector('.vacio').textContent"), /Todavía no hay libros/);
    await P("clic('Ajustes y copia de seguridad');");
    const { root } = await enviar('DOM.getDocument');
    const { nodeId } = await enviar('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    await enviar('DOM.setFileInputFiles', { nodeId, files: [join(descargas, fichero)] });
    await esperar(() => ev("[...document.querySelectorAll('dialog[open] h2')].some((h) => /Importar/.test(h.textContent))"), 'confirmación');
    assert.match(await ev("[...document.querySelectorAll('dialog[open] p')].map((p) => p.textContent).join(' ')"), /2 libros y 2 notas/);
    await P("clic('Sustituir mis datos');");
    await esperar(() => ev("document.querySelectorAll('.libro').length === 2"), 'libros restaurados');
    await P("clic('Notas de El Quijote');");
    assert.equal(await ev("document.querySelectorAll('.nota').length"), 2);
    await P("clic('Cerrar');");
  });

  await paso('importar un fichero que no es una copia muestra el error y no toca nada', async () => {
    await P("clic('Ajustes y copia de seguridad');");
    const malo = join(temp, 'malo.json');
    (await import('node:fs')).writeFileSync(malo, '{"hola":1}');
    const { root } = await enviar('DOM.getDocument');
    const { nodeId } = await enviar('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    await enviar('DOM.setFileInputFiles', { nodeId, files: [malo] });
    await esperar(() => ev("[...document.querySelectorAll('dialog[open] .campo-error')].some((e) => !e.hidden && /no es una copia/.test(e.textContent))"), 'error visible');
    await P("clic('Cerrar');");
    assert.equal(await ev("document.querySelectorAll('.libro').length"), 2);
  });

  await paso('sin conexión: tras la primera visita la app arranca con los datos', async () => {
    await esperar(() => ev('navigator.serviceWorker.getRegistration().then((r) => !!r?.active)'), 'service worker activo');
    await esperar(() => ev("caches.keys().then((k) => k.some((x) => x.startsWith('club-lectura-')))"), 'caché del service worker');
    await esperar(() => ev("navigator.serviceWorker.controller !== null"), 'service worker controlando la página').catch(() => recargar());
    caido = true;
    // Chromium sin cabeza a veces para el service worker justo tras la comprobación de actualización y los módulos del primer intento fallan (ERR_FAILED). Un usuario simplemente vuelve a abrir la app, así que se reintenta hasta 3 veces.
    let abierta = false;
    for (let intento = 1; intento <= 3 && !abierta; intento++) abierta = await recargar({ navegar: true }).then(() => true, () => false);
    assert.ok(abierta, 'la app no abre sin red tras 3 intentos');
    assert.equal(await ev("document.querySelectorAll('.libro').length"), 2);
    assert.ok(await ev("typeof document.getElementById('version').textContent === 'string' && document.getElementById('version').textContent.length > 0"));
  });

  await paso('accesibilidad: nombres accesibles, objetivos táctiles y sin desbordamiento horizontal', async () => {
    const r = await P(`
      const sin = [];
      for (const c of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
        if (!(c.labels?.length || c.getAttribute('aria-label'))) sin.push('campo sin etiqueta: ' + (c.name || c.type));
      }
      for (const b of document.querySelectorAll('button')) if (vis(b) && !(b.textContent.trim() || b.getAttribute('aria-label'))) sin.push('botón sin nombre');
      const pequenos = [...document.querySelectorAll('button, summary')].filter(vis).filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map((b) => b.textContent.trim());
      return { sin, pequenos, lang: document.documentElement.lang, desborda: document.documentElement.scrollWidth > innerWidth + 1 };`);
    assert.deepEqual(r.sin, []);
    assert.deepEqual(r.pequenos, [], 'objetivos < 44 px');
    assert.equal(r.lang, 'es');
    assert.equal(r.desborda, false, 'desbordamiento horizontal en 390 px');
  });

  for (const esquema of ['light', 'dark']) {
    await paso(`contraste AA en modo ${esquema === 'light' ? 'claro' : 'oscuro'}`, async () => {
      await enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: esquema }] });
      const malos = await P(`
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const rgb = (s) => (s.match(/[\\d.]+/g) || []).slice(0, 4).map(Number);
        const fondo = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length < 4 || c[3] > 0.9) { if (c.length) return c; } } return [255, 255, 255]; };
        const out = [];
        for (const e of document.querySelectorAll('h1, h2, .libro strong, .libro-meta, .libro-nota, .insignia, .boton, .vacio, .version, .campo-ayuda')) {
          if (!vis(e) || !e.textContent.trim()) continue;
          const cs = getComputedStyle(e); const f = fondo(e); const t = rgb(cs.color);
          const a = lum(t) + 0.05, b = lum(f) + 0.05; const ratio = Math.max(a, b) / Math.min(a, b);
          const grande = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
          if (ratio < (grande ? 3 : 4.5)) out.push(e.className + ':' + e.textContent.trim().slice(0, 20) + ' ' + ratio.toFixed(2));
        }
        return out;`);
      assert.deepEqual(malos, []);
    });
  }
  await enviar('Emulation.setEmulatedMedia', { features: [] });

  await paso('sin errores en la consola durante todo el flujo', async () => {
    const reales = errores.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::ERR/i.test(e));
    assert.deepEqual(reales, []);
  });
} catch (e) {
  fallos++;
  console.log(`not ok - e2e interrumpido\n  ${e.stack}`); if (process.env.GITHUB_ACTIONS) console.log(`::error title=e2e interrumpido::${e.message.split('\n')[0]}`);
} finally {
  for (const h of hijos) try { h.kill(); } catch {}
  await dormir(300);
  try { rmSync(temp, { recursive: true, force: true }); } catch {}
}
console.log(`# pasos ${n}, fallos ${fallos}`);
process.exit(fallos ? 1 : 0);
