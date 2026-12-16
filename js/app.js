import { VERSION } from './version.js';
import { abrirAlmacen } from './store.js';
import { adaptadorIndexedDB } from './adapters.js';
import { crearVista, avisar } from './vista-libros.js';

document.getElementById('version').textContent = VERSION;

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

try {
  const almacen = await abrirAlmacen({ adaptador: adaptadorIndexedDB(), hoy, nuevoId: () => crypto.randomUUID() });
  crearVista({ almacen, raiz: document.getElementById('libros-raiz'), hoy });
} catch (e) {
  console.error(e);
  avisar('No se pudieron abrir los datos de este dispositivo. Cierra otras pestañas de la app y recarga.', { error: true });
}

// Almacenamiento persistente (perfiles/web-spa/pwa.md): se pide al arrancar y Ajustes muestra el resultado.
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.error('No se pudo registrar el service worker', e));
}
