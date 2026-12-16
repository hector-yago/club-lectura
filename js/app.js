import { VERSION } from './version.js';

document.getElementById('version').textContent = VERSION;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('No se pudo registrar el service worker', e));
}
