// «Mi intervención» (DOM): armar el guion desde las notas del libro, tiempo estimado y modo de lectura grande.
import { NOMBRE_TIPO } from './nota.js';
import { OBJETIVO_SEG, estimarSegundos, evaluarTiempo, formatearTiempo, mover } from './guion.js';
import { avisar, el } from './vista-libros.js';

export function abrirGuion({ almacen, libro, alCerrar }) {
  const notas = almacen.notas.listar({ libroId: libro.id });
  const porId = new Map(notas.map((n) => [n.id, n]));
  let guion = almacen.libros.obtener(libro.id).guion.filter((id) => porId.has(id));
  let ocupado = false;

  const tiempo = el('p', { class: 'guion-tiempo', role: 'status' });
  const barra = el('progress', { max: OBJETIVO_SEG, 'aria-label': 'Tiempo estimado frente a 5 minutos' });
  const aviso = el('p', { class: 'guion-aviso' });
  const puntos = el('ol', { class: 'guion-puntos' });
  const disponibles = el('ul', { class: 'guion-disponibles' });
  const leer = el('button', { type: 'button', class: 'boton boton-principal', text: 'Leer en pantalla grande' });
  const cerrar = el('button', { type: 'button', class: 'boton', text: 'Cerrar' });
  const d = el('dialog', { class: 'dialogo' },
    el('h2', { text: `Mi intervención: «${libro.titulo}»` }),
    el('div', { class: 'guion-resumen' }, tiempo, barra, aviso),
    el('h3', { text: 'Guion (en orden)' }), puntos,
    el('h3', { text: 'Notas disponibles' }), disponibles,
    el('div', { class: 'dialogo-acciones' }, cerrar, leer));
  d.addEventListener('close', () => {
    d.remove();
    alCerrar?.();
  });
  document.body.append(d);

  async function guardar(nuevo) {
    if (ocupado) return;
    ocupado = true;
    try {
      await almacen.libros.fijarGuion(libro.id, nuevo);
      guion = nuevo;
      pintar();
    } catch (e) {
      console.error(e);
      avisar('No se pudo guardar el guion.', { error: true });
    } finally {
      ocupado = false;
    }
  }

  const boton = (texto, etiqueta, fn, extra = '') => {
    const b = el('button', { type: 'button', class: `boton ${extra}`.trim(), text: texto, 'aria-label': etiqueta });
    b.addEventListener('click', fn);
    return b;
  };
  const resumenNota = (n) => `${NOMBRE_TIPO[n.tipo]}: ${n.texto.length > 60 ? `${n.texto.slice(0, 60)}…` : n.texto}`;

  function pintar() {
    const seg = estimarSegundos(guion.map((id) => porId.get(id)));
    const ev = evaluarTiempo(seg);
    tiempo.textContent = `Tiempo estimado: ${formatearTiempo(seg)} de 5 min`;
    barra.value = Math.min(seg, OBJETIVO_SEG);
    barra.className = `guion-barra-${ev.estado}`;
    aviso.textContent = guion.length ? ev.mensaje : 'Añade notas al guion para ver el tiempo.';
    aviso.className = `guion-aviso guion-${ev.estado}`;
    aviso.setAttribute('role', ev.estado === 'excedido' ? 'alert' : 'note');
    leer.disabled = guion.length === 0;

    puntos.replaceChildren(
      ...(guion.length ? guion : []).map((id, i) => {
        const n = porId.get(id);
        return el('li', { class: 'guion-punto' }, el('span', { class: 'guion-texto', text: resumenNota(n) }),
          el('div', { class: 'libro-acciones' },
            boton('↑', `Subir: ${resumenNota(n)}`, () => guardar(mover(guion, i, -1))),
            boton('↓', `Bajar: ${resumenNota(n)}`, () => guardar(mover(guion, i, 1))),
            boton('Quitar', `Quitar del guion: ${resumenNota(n)}`, () => guardar(guion.filter((x) => x !== id)), 'boton-peligro')));
      }),
    );
    if (!guion.length) puntos.replaceChildren(el('li', { class: 'vacio', text: 'El guion está vacío.' }));
    const libres = notas.filter((n) => !guion.includes(n.id));
    disponibles.replaceChildren(
      ...(libres.length
        ? libres.map((n) => el('li', { class: 'guion-punto' }, el('span', { class: 'guion-texto', text: resumenNota(n) }), boton('Añadir', `Añadir al guion: ${resumenNota(n)}`, () => guardar([...guion, n.id]))))
        : [el('li', { class: 'vacio', text: notas.length ? 'Todas las notas están en el guion.' : 'Este libro no tiene notas. Créalas desde «Notas».' })]),
    );
  }

  leer.addEventListener('click', () => abrirLectura(guion.map((id) => porId.get(id)), libro.titulo));
  cerrar.addEventListener('click', () => d.close());
  pintar();
  d.showModal();
  cerrar.focus();
}

/** Lectura a pantalla completa: texto grande, un punto tras otro; funciona sin conexión. */
function abrirLectura(puntos, titulo) {
  const salir = el('button', { type: 'button', class: 'boton', text: 'Salir' });
  const d = el('dialog', { class: 'dialogo lectura', 'aria-label': `Lectura: ${titulo}` }, el('div', { class: 'lectura-barra' }, el('strong', { text: titulo }), salir),
    el('ol', { class: 'lectura-puntos' }, ...puntos.map((n) => el('li', { text: n.pagina ? `${n.texto} (p. ${n.pagina})` : n.texto }))));
  d.addEventListener('close', () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    d.remove();
  });
  document.body.append(d);
  salir.addEventListener('click', () => d.close());
  d.showModal();
  d.requestFullscreen?.().catch(() => {}); // no disponible en iPhone: el diálogo ya ocupa toda la pantalla
}
