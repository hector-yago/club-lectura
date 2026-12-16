// Acceso a datos: un único documento versionado tras un adaptador intercambiable (módulo sin DOM ni reloj propio).
// El reloj y los ids se inyectan; los tests usan el adaptador en memoria (adapters.js).
import { CURRENT_SCHEMA, ErrorValidacion, crearDocumentoVacio, migrar, leerCopia, normalizarGuion, normalizarLibro, normalizarNota, sanear, temporadaValida } from './schema.js';

const CLAVE_DOC = 'documento';
const CLAVE_COPIAS = 'copias';
export const MAX_COPIAS = 7;

export class ErrorNoEncontrado extends Error {
  constructor(que, id) {
    super(`No existe ${que} con id ${id}.`);
    this.name = 'ErrorNoEncontrado';
  }
}

export async function abrirAlmacen({ adaptador, hoy, nuevoId }) {
  let doc;
  let copias = (await adaptador.get(CLAVE_COPIAS)) ?? [];
  const guardado = await adaptador.get(CLAVE_DOC);

  const copiar = async (motivo, origen) => {
    copias = [{ fecha: hoy(), motivo, doc: structuredClone(origen) }, ...copias].slice(0, MAX_COPIAS);
    await adaptador.put(CLAVE_COPIAS, copias);
  };

  if (!guardado) {
    doc = crearDocumentoVacio(hoy());
    await adaptador.put(CLAVE_DOC, doc);
  } else if (guardado.schemaVersion === CURRENT_SCHEMA) {
    doc = guardado;
  } else {
    // Esquema más nuevo: migrar() lanza ErrorEsquemaNuevo sin tocar nada. Si es antiguo: copia, migración, saneado y guardado.
    const migrado = migrar(guardado);
    await copiar('migracion', guardado);
    doc = sanear(migrado, hoy());
    await adaptador.put(CLAVE_DOC, doc);
  }

  // Copia diaria (una por fecha).
  if (!copias.some((c) => c.fecha === hoy() && c.motivo === 'diaria')) await copiar('diaria', doc);

  // Cola de escrituras: una a la vez y en orden; el estado en memoria solo cambia si se guardó.
  let cola = Promise.resolve();
  const mutar = (fn) => {
    const tarea = cola.then(async () => {
      const copia = structuredClone(doc);
      const resultado = fn(copia);
      await adaptador.put(CLAVE_DOC, copia);
      doc = copia;
      return structuredClone(resultado);
    });
    cola = tarea.catch(() => {});
    return tarea;
  };
  const buscar = (lista, id, que) => {
    const x = lista.find((e) => e.id === id);
    if (!x) throw new ErrorNoEncontrado(que, id);
    return x;
  };

  return {
    ajustes: {
      obtener: () => structuredClone(doc.ajustes),
      cambiarTemporada: (temporada) =>
        mutar((d) => {
          if (!temporadaValida(temporada)) throw new ErrorValidacion('La temporada debe tener el formato 2025-2026.');
          d.ajustes.temporada = temporada;
          return d.ajustes;
        }),
    },

    libros: {
      listar: ({ temporada, estado } = {}) =>
        structuredClone(doc.libros.filter((l) => (!temporada || l.temporada === temporada) && (!estado || l.estado === estado))),
      obtener: (id) => structuredClone(buscar(doc.libros, id, 'el libro')),
      crear: (datos) =>
        mutar((d) => {
          const libro = { ...normalizarLibro(datos, { temporadaActual: d.ajustes.temporada }), id: nuevoId(), creado: hoy(), actualizado: hoy() };
          d.libros.push(libro);
          return libro;
        }),
      actualizar: (id, cambios) =>
        mutar((d) => {
          const l = buscar(d.libros, id, 'el libro');
          const { id: _i, creado: _c, actualizado: _a, ...actuales } = l;
          Object.assign(l, normalizarLibro({ ...actuales, ...cambios }, { temporadaActual: d.ajustes.temporada }), { actualizado: hoy() });
          return l;
        }),
      // Guion de «Mi intervención»: ids de notas de ese libro, en orden.
      fijarGuion: (id, ids) =>
        mutar((d) => {
          const l = buscar(d.libros, id, 'el libro');
          for (const nid of ids) if (!d.notas.some((n) => n.id === nid && n.libroId === id)) throw new ErrorValidacion('El guion incluye una nota que no es de este libro.');
          l.guion = normalizarGuion(ids);
          l.actualizado = hoy();
          return l;
        }),
      // Eliminar un libro elimina también sus notas.
      eliminar: (id) =>
        mutar((d) => {
          buscar(d.libros, id, 'el libro');
          d.libros = d.libros.filter((l) => l.id !== id);
          d.notas = d.notas.filter((n) => n.libroId !== id);
          return { id };
        }),
    },

    notas: {
      listar: ({ libroId, tipo } = {}) => structuredClone(doc.notas.filter((n) => (!libroId || n.libroId === libroId) && (!tipo || n.tipo === tipo))),
      obtener: (id) => structuredClone(buscar(doc.notas, id, 'la nota')),
      crear: (datos) =>
        mutar((d) => {
          const base = normalizarNota(datos);
          buscar(d.libros, base.libroId, 'el libro');
          const nota = { ...base, id: nuevoId(), creado: hoy(), actualizado: hoy() };
          d.notas.push(nota);
          return nota;
        }),
      actualizar: (id, cambios) =>
        mutar((d) => {
          const n = buscar(d.notas, id, 'la nota');
          const { id: _i, creado: _c, actualizado: _a, ...actuales } = n;
          const base = normalizarNota({ ...actuales, ...cambios });
          buscar(d.libros, base.libroId, 'el libro');
          Object.assign(n, base, { actualizado: hoy() });
          return n;
        }),
      eliminar: (id) =>
        mutar((d) => {
          buscar(d.notas, id, 'la nota');
          d.notas = d.notas.filter((n) => n.id !== id);
          for (const l of d.libros) l.guion = l.guion.filter((x) => x !== id);
          return { id };
        }),
    },

    // Copia manual: exportar es el documento tal cual; importar valida (migra y sanea), guarda antes el estado actual como copia y sustituye.
    datos: {
      exportar: () => structuredClone(doc),
      importar: async (texto) => {
        const importado = leerCopia(texto, hoy());
        return mutar((d) => {
          copias = [{ fecha: hoy(), motivo: 'previa-importar', doc: structuredClone(d) }, ...copias].slice(0, MAX_COPIAS);
          Object.keys(d).forEach((k) => delete d[k]);
          Object.assign(d, importado);
          return { libros: d.libros.length, notas: d.notas.length };
        }).then(async (r) => {
          await adaptador.put(CLAVE_COPIAS, copias);
          return r;
        });
      },
    },

    copias: {
      listar: () => copias.map(({ fecha, motivo }, indice) => ({ indice, fecha, motivo })),
      // Restaurar guarda antes el estado actual como copia.
      restaurar: (indice) =>
        mutar((d) => {
          const c = copias[indice];
          if (!c) throw new ErrorNoEncontrado('la copia', indice);
          copias = [{ fecha: hoy(), motivo: 'previa-restaurar', doc: structuredClone(d) }, ...copias].slice(0, MAX_COPIAS);
          // La copia se guarda dentro de la misma tarea; si falla el put del documento, la lista queda adelantada pero inocua.
          const restaurado = sanear(migrar(c.doc), hoy());
          Object.keys(d).forEach((k) => delete d[k]);
          Object.assign(d, restaurado);
          return { restaurada: c.fecha };
        }).then(async (r) => {
          await adaptador.put(CLAVE_COPIAS, copias);
          return r;
        }),
    },
  };
}
