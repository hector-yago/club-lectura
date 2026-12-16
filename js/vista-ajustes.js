// Ajustes (DOM): copia JSON (exportar/importar) y almacenamiento persistente.
import { ErrorValidacion, leerCopia } from './schema.js';
import { avisar, el } from './vista-libros.js';

export async function estadoPersistencia(storage = globalThis.navigator?.storage) {
  if (!storage?.persisted) return 'no-disponible';
  return (await storage.persisted()) ? 'activo' : 'no-activo';
}
const TEXTO_PERSISTENCIA = {
  activo: 'Activo: el navegador no borrará los datos por falta de espacio.',
  'no-activo': 'No activo: el navegador podría borrar los datos si necesita espacio. Instala la app en la pantalla de inicio y pulsa «Proteger datos».',
  'no-disponible': 'Este navegador no permite pedirlo. Haz copias con «Exportar».',
};

export function abrirAjustes({ almacen, hoy, alCerrar }) {
  const estado = el('p', { class: 'campo-ayuda', role: 'status' });
  const proteger = el('button', { type: 'button', class: 'boton', text: 'Proteger datos' });
  const exportar = el('button', { type: 'button', class: 'boton boton-principal', text: 'Exportar copia (JSON)' });
  const fichero = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const importar = el('button', { type: 'button', class: 'boton', text: 'Importar copia…' });
  const error = el('p', { class: 'campo-error', role: 'alert', hidden: true });
  const cerrar = el('button', { type: 'button', class: 'boton', text: 'Cerrar' });
  const d = el('dialog', { class: 'dialogo' }, el('h2', { text: 'Ajustes' }),
    el('div', { class: 'formulario' },
      el('h3', { text: 'Copia de seguridad' }),
      el('p', { class: 'campo-ayuda', text: 'Tus datos solo están en este dispositivo. Exporta una copia de vez en cuando.' }),
      exportar, importar, fichero, error,
      el('h3', { text: 'Almacenamiento persistente' }), estado, proteger),
    el('div', { class: 'dialogo-acciones' }, cerrar));
  d.addEventListener('close', () => {
    d.remove();
    alCerrar?.();
  });
  document.body.append(d);

  async function pintarEstado() {
    const e = await estadoPersistencia();
    estado.textContent = TEXTO_PERSISTENCIA[e];
    proteger.hidden = e !== 'no-activo';
  }
  proteger.addEventListener('click', async () => {
    try {
      const ok = await navigator.storage.persist();
      avisar(ok ? 'Datos protegidos.' : 'El navegador no ha concedido la protección. Prueba con la app instalada.');
    } catch (e) {
      console.error(e);
      avisar('No se pudo pedir la protección.', { error: true });
    }
    pintarEstado();
  });

  exportar.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(almacen.datos.exportar(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `club-lectura-${hoy()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    avisar('Copia exportada.');
  });

  importar.addEventListener('click', () => fichero.click());
  fichero.addEventListener('change', async () => {
    error.hidden = true;
    const f = fichero.files[0];
    fichero.value = '';
    if (!f) return;
    try {
      if (f.size > 20 * 1024 * 1024) throw new ErrorValidacion('El fichero es demasiado grande para ser una copia.');
      const texto = await f.text();
      const copia = leerCopia(texto, hoy()); // valida antes de pedir confirmación
      confirmarImportacion({ texto, libros: copia.libros.length, notas: copia.notas.length });
    } catch (e) {
      error.textContent = e instanceof ErrorValidacion ? e.message : 'No se pudo leer el fichero.';
      error.hidden = false;
      if (!(e instanceof ErrorValidacion)) console.error(e);
    }
  });

  function confirmarImportacion({ texto, libros, notas }) {
    const actuales = almacen.libros.listar().length;
    const cancelar = el('button', { type: 'button', class: 'boton', text: 'Cancelar' });
    const ok = el('button', { type: 'button', class: 'boton boton-peligro-lleno', text: 'Sustituir mis datos' });
    const c = el('dialog', { class: 'dialogo' }, el('h2', { text: '¿Importar esta copia?' }),
      el('p', { text: `La copia tiene ${libros} libros y ${notas} notas. Sustituirá los datos actuales (${actuales} libros). Antes se guarda una copia automática de lo actual.` }),
      el('div', { class: 'dialogo-acciones' }, cancelar, ok));
    c.addEventListener('close', () => c.remove());
    document.body.append(c);
    cancelar.addEventListener('click', () => c.close());
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      try {
        await almacen.datos.importar(texto);
        c.close();
        d.close(); // alCerrar repinta la lista
        avisar('Copia importada.');
      } catch (e) {
        ok.disabled = false;
        console.error(e);
        avisar(e instanceof ErrorValidacion ? e.message : 'No se pudo importar la copia.', { error: true });
      }
    });
    c.showModal();
    cancelar.focus();
  }

  cerrar.addEventListener('click', () => d.close());
  pintarEstado();
  d.showModal();
  cerrar.focus();
}
