// Notas de un libro (DOM): alta rápida, listado agrupado por tipo, edición y borrado.
import { ErrorValidacion, LIMITES, TIPOS_NOTA } from './schema.js';
import { ETIQUETA_TIPO, NOMBRE_TIPO, agruparNotas, leerPagina } from './nota.js';
import { avisar, el } from './vista-libros.js';

export function abrirNotas({ almacen, libro, alCerrar }) {
  let editando = null; // nota en edición o null
  let tipo = 'libre';

  const titulo = el('h2', { text: `Notas de «${libro.titulo}»` });
  const grupos = el('div', { class: 'notas-grupos' });
  const error = el('p', { class: 'campo-error', role: 'alert', hidden: true });

  const texto = el('textarea', { name: 'texto', rows: 3, maxLength: LIMITES.texto, 'aria-label': 'Texto de la nota', placeholder: 'Escribe la nota…', enterKeyHint: 'done' });
  const pagina = el('input', { type: 'text', inputMode: 'numeric', pattern: '[0-9]*', maxLength: 5, name: 'pagina', autocomplete: 'off', 'aria-label': 'Página', placeholder: 'Página' });
  const filaPagina = el('div', { class: 'nota-pagina', hidden: true }, pagina);
  const tipos = el('div', { class: 'tipos', role: 'group', 'aria-label': 'Tipo de nota' });
  const guardar = el('button', { type: 'submit', class: 'boton boton-principal', text: 'Añadir nota' });
  const cancelarEdicion = el('button', { type: 'button', class: 'boton', text: 'Cancelar edición', hidden: true });
  const cerrar = el('button', { type: 'button', class: 'boton', text: 'Cerrar' });

  const pintarTipos = () => {
    tipos.replaceChildren(
      ...TIPOS_NOTA.map((t) => {
        const b = el('button', { type: 'button', class: `boton tipo${t === tipo ? ' tipo-activo' : ''}`, text: NOMBRE_TIPO[t], 'aria-pressed': String(t === tipo) });
        b.addEventListener('click', () => {
          tipo = t;
          filaPagina.hidden = t !== 'cita';
          pintarTipos();
        });
        return b;
      }),
    );
  };

  const form = el('form', { class: 'formulario', noValidate: true }, tipos, texto, filaPagina, error, el('div', { class: 'dialogo-acciones' }, cancelarEdicion, guardar));
  const d = el('dialog', { class: 'dialogo' }, titulo, form, grupos, el('div', { class: 'dialogo-acciones' }, cerrar));
  d.addEventListener('close', () => {
    d.remove();
    alCerrar?.();
  });
  document.body.append(d);

  function empezarEdicion(nota) {
    editando = nota;
    tipo = nota.tipo;
    texto.value = nota.texto;
    pagina.value = nota.pagina ?? '';
    filaPagina.hidden = tipo !== 'cita';
    guardar.textContent = 'Guardar cambios';
    cancelarEdicion.hidden = false;
    pintarTipos();
    texto.focus();
  }
  function terminarEdicion() {
    editando = null;
    texto.value = '';
    pagina.value = '';
    guardar.textContent = 'Añadir nota';
    cancelarEdicion.hidden = true;
    error.hidden = true;
  }
  cancelarEdicion.addEventListener('click', () => {
    terminarEdicion();
    texto.focus();
  });

  function pintarNotas() {
    const g = agruparNotas(almacen.notas.listar({ libroId: libro.id }), TIPOS_NOTA);
    if (!g.length) return grupos.replaceChildren(el('p', { class: 'vacio', text: 'Este libro aún no tiene notas.' }));
    grupos.replaceChildren(
      ...g.map(({ tipo: t, notas }) =>
        el('section', { class: 'notas-grupo' }, el('h3', { text: `${ETIQUETA_TIPO[t]} (${notas.length})` }), el('ul', { class: 'notas' },
          ...notas.map((n) => {
            const ed = el('button', { type: 'button', class: 'boton', text: 'Editar', 'aria-label': `Editar nota: ${n.texto.slice(0, 30)}` });
            const bo = el('button', { type: 'button', class: 'boton boton-peligro', text: 'Borrar', 'aria-label': `Borrar nota: ${n.texto.slice(0, 30)}` });
            ed.addEventListener('click', () => empezarEdicion(n));
            bo.addEventListener('click', () => borrar(n, bo));
            const cuerpo = el('p', { class: 'nota-texto', text: n.texto });
            if (n.pagina) cuerpo.append(el('span', { class: 'libro-meta', text: ` (p. ${n.pagina})` }));
            return el('li', { class: 'nota' }, cuerpo, el('div', { class: 'libro-acciones' }, ed, bo));
          }))),
      ),
    );
  }

  async function borrar(nota, boton) {
    // Dos toques en el mismo botón: el primero pide confirmar, el segundo borra.
    if (boton.dataset.confirmar !== '1') {
      boton.dataset.confirmar = '1';
      boton.textContent = '¿Seguro?';
      setTimeout(() => {
        if (boton.isConnected) {
          boton.dataset.confirmar = '';
          boton.textContent = 'Borrar';
        }
      }, 4000);
      return;
    }
    try {
      await almacen.notas.eliminar(nota.id);
      if (editando?.id === nota.id) terminarEdicion();
      pintarNotas();
      avisar('Nota borrada.');
    } catch (e) {
      console.error(e);
      avisar('No se pudo borrar la nota.', { error: true });
    }
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.hidden = true;
    const pag = tipo === 'cita' ? leerPagina(pagina.value) : null;
    if (!texto.value.trim()) return mostrar('Escribe el texto de la nota.', texto);
    if (Number.isNaN(pag)) return mostrar('La página debe ser un número entero positivo.', pagina);
    guardar.disabled = true;
    try {
      const datos = { libroId: libro.id, tipo, texto: texto.value, pagina: pag };
      if (editando) await almacen.notas.actualizar(editando.id, datos);
      else await almacen.notas.crear(datos);
      const era = editando;
      terminarEdicion();
      pintarNotas();
      avisar(era ? 'Nota actualizada.' : 'Nota añadida.');
      texto.focus(); // para encadenar notas sin más toques
    } catch (e) {
      if (e instanceof ErrorValidacion) mostrar(e.message, texto);
      else {
        console.error(e);
        avisar('No se pudo guardar la nota. Inténtalo de nuevo.', { error: true });
      }
    } finally {
      guardar.disabled = false;
    }
  });
  function mostrar(msg, control) {
    error.textContent = msg;
    error.hidden = false;
    control.focus();
  }

  cerrar.addEventListener('click', () => d.close());
  pintarTipos();
  pintarNotas();
  d.showModal();
  texto.focus();
}
