// Esquema del documento, validación y migraciones (módulo puro: sin DOM, reloj ni red).
// Reglas: standards/ingenieria/datos-y-migraciones/almacen-documento.md

export const CURRENT_SCHEMA = 2;

export const ESTADOS = ['por-leer', 'leyendo', 'leido'];
export const TIPOS_NOTA = ['personaje', 'lugar', 'referencia', 'cita', 'tema', 'pregunta', 'libre'];

export const LIMITES = { titulo: 200, autor: 200, texto: 500 };

export class ErrorValidacion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorValidacion';
  }
}

export class ErrorEsquemaNuevo extends Error {
  constructor(version) {
    super(`Los datos son de una versión más nueva (esquema ${version}) que esta app (esquema ${CURRENT_SCHEMA}). Actualiza la app.`);
    this.name = 'ErrorEsquemaNuevo';
  }
}

export const TEMPORADA_RE = /^(\d{4})-(\d{4})$/;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

export function temporadaValida(t) {
  const m = TEMPORADA_RE.exec(t ?? '');
  return !!m && Number(m[2]) === Number(m[1]) + 1;
}

/** Temporada que contiene `fecha` (septiembre a agosto): 2025-10-01 → «2025-2026». */
export function temporadaDe(fecha) {
  const [y, m] = fecha.split('-').map(Number);
  const inicio = m >= 9 ? y : y - 1;
  return `${inicio}-${inicio + 1}`;
}

export function fechaValida(f) {
  if (typeof f !== 'string' || !FECHA_RE.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export function crearDocumentoVacio(hoy) {
  return { schemaVersion: CURRENT_SCHEMA, ajustes: { temporada: temporadaDe(hoy) }, libros: [], notas: [] };
}

const texto = (v, max, campo, { obligatorio }) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (obligatorio && !s) throw new ErrorValidacion(`${campo} es obligatorio.`);
  if (s.length > max) throw new ErrorValidacion(`${campo} no puede superar ${max} caracteres.`);
  return s;
};

/** Guion de «Mi intervención»: ids de notas, sin repetir y en orden. */
export const MAX_GUION = 100;
export function normalizarGuion(g) {
  if (g === undefined || g === null) return [];
  if (!Array.isArray(g) || g.some((x) => typeof x !== 'string' || !x)) throw new ErrorValidacion('El guion no es válido.');
  const ids = [...new Set(g)];
  if (ids.length > MAX_GUION) throw new ErrorValidacion(`El guion no puede superar ${MAX_GUION} puntos.`);
  return ids;
}

/** Normaliza y valida los campos editables de un libro. Lanza ErrorValidacion. */
export function normalizarLibro(datos, { temporadaActual }) {
  const estado = datos.estado ?? 'por-leer';
  if (!ESTADOS.includes(estado)) throw new ErrorValidacion('El estado del libro no es válido.');
  const sesion = datos.sesion || null;
  if (sesion !== null && !fechaValida(sesion)) throw new ErrorValidacion('La fecha de la sesión no es válida (AAAA-MM-DD).');
  const temporada = datos.temporada || temporadaActual;
  if (!temporadaValida(temporada)) throw new ErrorValidacion('La temporada debe tener el formato 2025-2026.');
  let nota = datos.nota ?? null;
  if (nota !== null) {
    nota = Number(nota);
    if (!Number.isInteger(nota) || nota < 0 || nota > 100) throw new ErrorValidacion('La nota debe ser un entero entre 0 y 100.');
  }
  return {
    titulo: texto(datos.titulo, LIMITES.titulo, 'El título', { obligatorio: true }),
    autor: texto(datos.autor, LIMITES.autor, 'El autor', { obligatorio: false }),
    sesion,
    temporada,
    estado,
    nota,
    guion: normalizarGuion(datos.guion),
  };
}

/** Normaliza y valida los campos editables de una nota. Lanza ErrorValidacion. */
export function normalizarNota(datos) {
  if (!TIPOS_NOTA.includes(datos.tipo)) throw new ErrorValidacion('El tipo de nota no es válido.');
  let pagina = datos.pagina ?? null;
  if (datos.tipo !== 'cita') pagina = null;
  else if (pagina !== null) {
    pagina = Number(pagina);
    if (!Number.isInteger(pagina) || pagina < 1) throw new ErrorValidacion('La página debe ser un entero positivo.');
  }
  return {
    libroId: typeof datos.libroId === 'string' ? datos.libroId : '',
    tipo: datos.tipo,
    texto: texto(datos.texto, LIMITES.texto, 'El texto', { obligatorio: true }),
    pagina,
  };
}

/**
 * Pasos N → N+1: funciones puras e idempotentes que no eliminan datos del usuario.
 * Un paso publicado no se edita: se añade otro. MIGRACIONES[N] lleva de N a N+1.
 */
export const MIGRACIONES = {
  // v1 → v2: cada libro gana un guion (ids de notas) vacío.
  1: (d) => ({ ...d, schemaVersion: 2, libros: (d.libros ?? []).map((l) => ({ ...l, guion: Array.isArray(l.guion) ? l.guion : [] })) }),
};

/** Lleva `doc` al esquema actual (o al de `destino`). No modifica el original. */
export function migrar(doc, { migraciones = MIGRACIONES, destino = CURRENT_SCHEMA } = {}) {
  let actual = structuredClone(doc);
  if (actual.schemaVersion > destino) throw new ErrorEsquemaNuevo(actual.schemaVersion);
  while (actual.schemaVersion < destino) {
    const paso = migraciones[actual.schemaVersion];
    if (!paso) throw new Error(`Falta la migración del esquema ${actual.schemaVersion} al ${actual.schemaVersion + 1}.`);
    actual = paso(actual);
    if (actual.schemaVersion === undefined) throw new Error('La migración no actualizó schemaVersion.');
  }
  return actual;
}

/** Sanea un documento ya migrado: descarta solo lo irrecuperable y conserva el resto. */
export function sanear(doc, hoy) {
  const base = crearDocumentoVacio(hoy);
  const temporada = temporadaValida(doc?.ajustes?.temporada) ? doc.ajustes.temporada : base.ajustes.temporada;
  const libros = [];
  const ids = new Set();
  for (const l of Array.isArray(doc?.libros) ? doc.libros : []) {
    if (!l || typeof l.id !== 'string' || !l.id || ids.has(l.id)) continue;
    try {
      libros.push({ ...normalizarLibro(l, { temporadaActual: temporada }), id: l.id, creado: l.creado ?? hoy, actualizado: l.actualizado ?? hoy });
      ids.add(l.id);
    } catch (e) {
      if (!(e instanceof ErrorValidacion)) throw e;
    }
  }
  const notas = [];
  const idsNota = new Set();
  for (const n of Array.isArray(doc?.notas) ? doc.notas : []) {
    if (!n || typeof n.id !== 'string' || !n.id || idsNota.has(n.id) || !ids.has(n.libroId)) continue;
    try {
      notas.push({ ...normalizarNota(n), id: n.id, creado: n.creado ?? hoy, actualizado: n.actualizado ?? hoy });
      idsNota.add(n.id);
    } catch (e) {
      if (!(e instanceof ErrorValidacion)) throw e;
    }
  }
  // El guion solo conserva notas que existen y son del libro.
  for (const l of libros) l.guion = l.guion.filter((id) => notas.some((n) => n.id === id && n.libroId === l.id));
  return { schemaVersion: doc.schemaVersion, ajustes: { temporada }, libros, notas };
}

/** Valida el texto de un fichero de copia: JSON de un documento de esta app, migrado y saneado. Lanza ErrorValidacion. */
export function leerCopia(texto, hoy) {
  let doc;
  try {
    doc = JSON.parse(texto);
  } catch {
    throw new ErrorValidacion('El fichero no es una copia válida (no es JSON).');
  }
  const esDoc = doc && typeof doc === 'object' && Number.isInteger(doc.schemaVersion) && doc.schemaVersion >= 1 && Array.isArray(doc.libros) && Array.isArray(doc.notas);
  if (!esDoc) throw new ErrorValidacion('El fichero no es una copia de Club de lectura.');
  try {
    return sanear(migrar(doc), hoy);
  } catch (e) {
    if (e instanceof ErrorEsquemaNuevo) throw new ErrorValidacion('La copia es de una versión más nueva de la app. Actualiza la app e inténtalo de nuevo.');
    throw e;
  }
}
