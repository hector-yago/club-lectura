// Vista de libros (DOM): lista, formulario de alta/edición y confirmación de borrado.
// Los datos de usuario se pintan siempre con textContent, nunca como HTML.
import { ErrorValidacion, ESTADOS, LIMITES } from './schema.js';
import { aplicarFiltros, filtrosActivos, FILTROS_VACIOS, ORDENES } from './filtros.js';
import { abrirAjustes } from './vista-ajustes.js';
import { abrirGuion } from './vista-guion.js';
import { abrirNotas } from './vista-notas.js';
import { leerNota, temporadasOfrecidas, valorDeslizante } from './nota.js';

const ETIQUETA_ESTADO = { 'por-leer': 'Por leer', leyendo: 'Leyendo', leido: 'Leído' };

export function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...hijos);
  return e;
}

export function avisar(texto, { error = false } = {}) {
  const zona = document.getElementById('avisos');
  while (zona.children.length >= 3) zona.firstChild.remove();
  const cerrar = el('button', { type: 'button', class: 'aviso-cerrar', 'aria-label': 'Cerrar aviso', text: '×' });
  const aviso = el('div', { class: `aviso${error ? ' aviso-error' : ''}`, role: error ? 'alert' : 'status' }, el('span', { text: texto }), cerrar);
  cerrar.addEventListener('click', () => aviso.remove());
  zona.append(aviso);
  if (!error) setTimeout(() => aviso.remove(), 4000);
}

/** Campo con etiqueta encima, ayuda opcional y mensaje de error bajo el control. */
function campo({ id, etiqueta, obligatorio = false, ayuda, control }) {
  const error = el('p', { class: 'campo-error', id: `${id}-error`, hidden: true });
  control.id = id;
  control.setAttribute('aria-describedby', [ayuda ? `${id}-ayuda` : '', `${id}-error`].filter(Boolean).join(' '));
  const cont = el('div', { class: 'campo' }, el('label', { htmlFor: id, text: obligatorio ? `${etiqueta} (*)` : etiqueta }), control);
  if (ayuda) cont.append(el('p', { class: 'campo-ayuda', id: `${id}-ayuda`, text: ayuda }));
  cont.append(error);
  cont.mostrarError = (msg) => {
    error.textContent = msg ?? '';
    error.hidden = !msg;
    control.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  return cont;
}

function dialogo(...hijos) {
  const d = el('dialog', { class: 'dialogo' }, ...hijos);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  return d;
}

export function crearVista({ almacen, raiz, hoy }) {
  const lista = el('ul', { class: 'libros', 'aria-label': 'Libros' });
  const vacio = el('p', { class: 'vacio', text: 'Todavía no hay libros. Pulsa «Añadir libro» para empezar.' });
  const sinResultados = el('div', { class: 'vacio', hidden: true });
  const limpiar = el('button', { type: 'button', class: 'boton', text: 'Limpiar filtros' });
  const filtros = { ...FILTROS_VACIOS };
  const panel = crearPanelFiltros();
  raiz.append(panel.elemento, vacio, sinResultados, lista);
  sinResultados.append(el('p', { text: 'Ningún libro coincide con los filtros.' }), limpiar);
  limpiar.addEventListener('click', () => panel.limpiar());

  function crearPanelFiltros() {
    const texto = el('input', { type: 'search', name: 'q', autocomplete: 'off', enterKeyHint: 'search', placeholder: 'Título o autor' });
    const temporada = el('select', { name: 'temporada' });
    const desde = el('input', { type: 'date', name: 'desde' });
    const hasta = el('input', { type: 'date', name: 'hasta' });
    const notaMin = el('input', { type: 'text', inputMode: 'numeric', pattern: '[0-9]*', maxLength: 3, name: 'notaMin', autocomplete: 'off', class: 'nota-numero' });
    const notaMax = el('input', { type: 'text', inputMode: 'numeric', pattern: '[0-9]*', maxLength: 3, name: 'notaMax', autocomplete: 'off', class: 'nota-numero' });
    const orden = el('select', { name: 'orden' }, ...Object.entries(ORDENES).map(([v, t]) => el('option', { value: v, text: t })));
    const cuenta = el('span', { class: 'filtros-cuenta' });
    const resumen = el('summary', { class: 'boton filtros-resumen' }, 'Filtros y orden ', cuenta);
    const cNotaMin = campo({ id: 'q-notamin', etiqueta: 'Nota mínima', control: notaMin });
    const cNotaMax = campo({ id: 'q-notamax', etiqueta: 'Nota máxima', control: notaMax });
    const detalles = el('details', { class: 'filtros' }, resumen,
      el('div', { class: 'filtros-cuerpo' },
        campo({ id: 'q-temporada', etiqueta: 'Temporada', control: temporada }),
        el('div', { class: 'filtros-par' }, campo({ id: 'q-desde', etiqueta: 'Sesión desde', control: desde }), campo({ id: 'q-hasta', etiqueta: 'Sesión hasta', control: hasta })),
        el('div', { class: 'filtros-par' }, cNotaMin, cNotaMax),
        campo({ id: 'q-orden', etiqueta: 'Ordenar por', control: orden })));
    const buscador = campo({ id: 'q-texto', etiqueta: 'Buscar', control: texto });
    const elemento = el('section', { class: 'filtros-zona', 'aria-label': 'Buscar y filtrar' }, buscador, detalles);

    const leerRango = (input, c, nombre) => {
      const n = leerNota(input.value);
      c.mostrarError(Number.isNaN(n) ? `${nombre}: un entero entre 0 y 100.` : null);
      return Number.isNaN(n) ? null : n;
    };
    const leer = () => {
      Object.assign(filtros, { texto: texto.value, temporada: temporada.value, desde: desde.value, hasta: hasta.value, orden: orden.value,
        notaMin: leerRango(notaMin, cNotaMin, 'Mínima'), notaMax: leerRango(notaMax, cNotaMax, 'Máxima') });
      const n = filtrosActivos(filtros);
      cuenta.textContent = n ? `(${n} activos)` : '';
      pintar();
    };
    for (const c of [texto, temporada, desde, hasta, notaMin, notaMax, orden]) c.addEventListener('input', leer);
    return {
      elemento,
      // Las temporadas del selector salen de los libros existentes.
      actualizarTemporadas(libros) {
        const antes = temporada.value;
        const lista = [...new Set(libros.map((l) => l.temporada))].sort().reverse();
        temporada.replaceChildren(el('option', { value: '', text: 'Todas' }), ...lista.map((t) => el('option', { value: t, text: t })));
        temporada.value = lista.includes(antes) ? antes : '';
        filtros.temporada = temporada.value;
      },
      limpiar() {
        for (const c of [texto, desde, hasta, notaMin, notaMax, temporada]) c.value = '';
        orden.value = FILTROS_VACIOS.orden;
        leer();
        texto.focus();
      },
    };
  }

  const fab = el('button', { type: 'button', class: 'fab', 'aria-label': 'Añadir libro', text: '+' });
  fab.addEventListener('click', () => abrirFormulario(null));
  document.body.append(fab);
  const ajustes = el('button', { type: 'button', class: 'boton ajustes-boton', text: 'Ajustes', 'aria-label': 'Ajustes y copia de seguridad' });
  ajustes.addEventListener('click', () => abrirAjustes({ almacen, hoy, alCerrar: pintar }));
  document.getElementById('app').querySelector('h1').after(ajustes);

  function pintar() {
    const todos = almacen.libros.listar();
    panel.actualizarTemporadas(todos);
    const libros = aplicarFiltros(todos, filtros);
    vacio.hidden = todos.length > 0;
    panel.elemento.hidden = todos.length === 0;
    sinResultados.hidden = todos.length === 0 || libros.length > 0;
    lista.replaceChildren(
      ...libros.map((l) => {
        const meta = [l.autor, l.sesion, l.temporada].filter(Boolean).join(' · ');
        const info = el('div', { class: 'libro-info' }, el('strong', { text: l.titulo }), el('span', { class: 'libro-meta', text: meta }));
        const estado = el('span', { class: `insignia estado-${l.estado}`, text: ETIQUETA_ESTADO[l.estado] });
        const pie = el('div', { class: 'libro-pie' }, estado);
        if (l.nota !== null) pie.append(el('span', { class: 'libro-nota', text: `Nota ${l.nota}/100` }));
        const nNotas = almacen.notas.listar({ libroId: l.id }).length;
        const notas = el('button', { type: 'button', class: 'boton', text: nNotas ? `Notas (${nNotas})` : 'Notas', 'aria-label': `Notas de ${l.titulo}` });
        notas.addEventListener('click', () => abrirNotas({ almacen, libro: l, alCerrar: pintar }));
        const guion = el('button', { type: 'button', class: 'boton', text: 'Mi intervención', 'aria-label': `Mi intervención: ${l.titulo}` });
        guion.addEventListener('click', () => abrirGuion({ almacen, libro: l, alCerrar: pintar }));
        const editar = el('button', { type: 'button', class: 'boton', text: 'Editar', 'aria-label': `Editar ${l.titulo}` });
        editar.addEventListener('click', () => abrirFormulario(l));
        const borrar = el('button', { type: 'button', class: 'boton boton-peligro', text: 'Borrar', 'aria-label': `Borrar ${l.titulo}` });
        borrar.addEventListener('click', () => confirmarBorrado(l));
        return el('li', { class: 'libro' }, info, pie, el('div', { class: 'libro-acciones' }, notas, guion, editar, borrar));
      }),
    );
  }

  function abrirFormulario(libro) {
    const temporadaActual = almacen.ajustes.obtener().temporada;

    const titulo = el('input', { type: 'text', name: 'titulo', autocomplete: 'off', maxLength: LIMITES.titulo, required: true, value: libro?.titulo ?? '' });
    const autor = el('input', { type: 'text', name: 'autor', autocomplete: 'off', maxLength: LIMITES.autor, value: libro?.autor ?? '' });
    const sesion = el('input', { type: 'date', name: 'sesion', value: libro?.sesion ?? '' });
    const temporada = el('select', { name: 'temporada' }, ...temporadasOfrecidas(temporadaActual, libro?.temporada).map((t) => el('option', { value: t, text: t })));
    temporada.value = libro?.temporada ?? temporadaActual;
    const estado = el('select', { name: 'estado' }, ...ESTADOS.map((e) => el('option', { value: e, text: ETIQUETA_ESTADO[e] })));
    estado.value = libro?.estado ?? 'por-leer';

    const numero = el('input', { type: 'text', inputMode: 'numeric', pattern: '[0-9]*', name: 'nota', autocomplete: 'off', maxLength: 3, value: libro?.nota ?? '', class: 'nota-numero' });
    const deslizante = el('input', { type: 'range', min: 0, max: 100, step: 1, class: 'nota-deslizante', 'aria-label': 'Nota, deslizante', value: valorDeslizante(numero.value) });
    const campoNota = campo({ id: 'f-nota', etiqueta: 'Nota de 0 a 100', ayuda: 'Déjala vacía si aún no la has puesto.', control: numero });
    campoNota.insertBefore(el('div', { class: 'nota-fila' }, deslizante, numero), campoNota.querySelector('.campo-ayuda'));
    deslizante.addEventListener('input', () => {
      numero.value = deslizante.value;
      campoNota.mostrarError(null);
    });
    numero.addEventListener('input', () => {
      deslizante.value = valorDeslizante(numero.value);
    });

    const campos = {
      titulo: campo({ id: 'f-titulo', etiqueta: 'Título', obligatorio: true, control: titulo }),
      autor: campo({ id: 'f-autor', etiqueta: 'Autor', control: autor }),
      sesion: campo({ id: 'f-sesion', etiqueta: 'Fecha de la sesión', control: sesion }),
      temporada: campo({ id: 'f-temporada', etiqueta: 'Temporada', control: temporada }),
      estado: campo({ id: 'f-estado', etiqueta: 'Estado', control: estado }),
      nota: campoNota,
    };

    const errorGeneral = el('p', { class: 'campo-error', role: 'alert', hidden: true });
    const cancelar = el('button', { type: 'button', class: 'boton', text: 'Cancelar' });
    const guardar = el('button', { type: 'submit', class: 'boton boton-principal', text: libro ? 'Guardar cambios' : 'Guardar libro' });
    const form = el('form', { noValidate: true, class: 'formulario' }, el('h2', { text: libro ? 'Editar libro' : 'Añadir libro' }), ...Object.values(campos), errorGeneral, el('div', { class: 'dialogo-acciones' }, cancelar, guardar));
    const d = dialogo(form);

    // Validación visible: al salir del campo y al enviar (nunca al teclear).
    const validar = () => {
      const errores = {};
      if (!titulo.value.trim()) errores.titulo = 'Escribe el título del libro.';
      const nota = leerNota(numero.value);
      if (Number.isNaN(nota)) errores.nota = 'La nota debe ser un número entero entre 0 y 100.';
      for (const [k, c] of Object.entries(campos)) c.mostrarError(errores[k]);
      return errores;
    };
    for (const c of [titulo, numero]) c.addEventListener('blur', validar);

    cancelar.addEventListener('click', () => d.close());
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      errorGeneral.hidden = true;
      const errores = validar();
      const primero = Object.keys(errores)[0];
      if (primero) return form.querySelector(`#f-${primero}`).focus();
      guardar.disabled = true;
      guardar.textContent = 'Guardando…';
      const datos = { titulo: titulo.value, autor: autor.value, sesion: sesion.value, temporada: temporada.value, estado: estado.value, nota: leerNota(numero.value) };
      try {
        if (libro) await almacen.libros.actualizar(libro.id, datos);
        else await almacen.libros.crear(datos);
        d.close();
        pintar();
        avisar(libro ? 'Libro actualizado.' : 'Libro añadido.');
      } catch (e) {
        guardar.disabled = false;
        guardar.textContent = libro ? 'Guardar cambios' : 'Guardar libro';
        if (e instanceof ErrorValidacion) {
          errorGeneral.textContent = e.message;
          errorGeneral.hidden = false;
        } else {
          console.error(e);
          avisar('No se pudo guardar el libro. Inténtalo de nuevo.', { error: true });
        }
      }
    });

    d.showModal();
    titulo.focus();
  }

  function confirmarBorrado(libro) {
    const notas = almacen.notas.listar({ libroId: libro.id }).length;
    const cuerpo = notas ? `Se borrará también ${notas === 1 ? 'su nota' : `sus ${notas} notas`}. No se puede deshacer.` : 'No se puede deshacer.';
    const cancelar = el('button', { type: 'button', class: 'boton', text: 'Cancelar' });
    const borrar = el('button', { type: 'button', class: 'boton boton-peligro-lleno', text: 'Borrar libro' });
    const d = dialogo(el('h2', { text: `¿Borrar «${libro.titulo}»?` }), el('p', { text: cuerpo }), el('div', { class: 'dialogo-acciones' }, cancelar, borrar));
    cancelar.addEventListener('click', () => d.close());
    borrar.addEventListener('click', async () => {
      borrar.disabled = true;
      try {
        await almacen.libros.eliminar(libro.id);
        d.close();
        pintar();
        avisar('Libro borrado.');
      } catch (e) {
        console.error(e);
        borrar.disabled = false;
        avisar('No se pudo borrar el libro.', { error: true });
      }
    });
    d.showModal();
    cancelar.focus(); // foco inicial en el botón seguro
  }

  pintar();
  return { pintar, abrirFormulario };
}
