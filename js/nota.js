// Lógica pura del campo «nota» (control deslizante + número editable sincronizados).

/** Texto del campo numérico → null (vacío), entero 0-100, o NaN si no es válido. */
export function leerNota(texto) {
  const t = String(texto ?? '').trim();
  if (t === '') return null;
  if (!/^\d{1,3}$/.test(t)) return NaN;
  const n = Number(t);
  return n <= 100 ? n : NaN;
}

/** Valor que debe mostrar el deslizante para el campo numérico (0 si está vacío o es inválido). */
export function valorDeslizante(texto) {
  const n = leerNota(texto);
  return Number.isNaN(n) || n === null ? 0 : n;
}

/** Temporadas ofrecidas en el selector: la anterior, la actual, la siguiente y la que ya tenga el libro. */
export function temporadasOfrecidas(actual, propia) {
  const inicio = Number(actual.slice(0, 4));
  const lista = [-1, 0, 1].map((d) => `${inicio + d}-${inicio + d + 1}`);
  if (propia && !lista.includes(propia)) lista.unshift(propia);
  return [...new Set(lista)].sort();
}

export const ETIQUETA_TIPO = { personaje: 'Personajes', lugar: 'Lugares', referencia: 'Referencias', cita: 'Citas', tema: 'Temas', pregunta: 'Preguntas', libre: 'Libres' };
export const NOMBRE_TIPO = { personaje: 'Personaje', lugar: 'Lugar', referencia: 'Referencia', cita: 'Cita', tema: 'Tema', pregunta: 'Pregunta', libre: 'Libre' };

/** Agrupa notas por tipo en el orden de `tipos`; omite los grupos vacíos. Dentro del grupo, por página y luego por creación. */
export function agruparNotas(notas, tipos) {
  return tipos
    .map((tipo) => ({
      tipo,
      notas: notas
        .filter((n) => n.tipo === tipo)
        .sort((a, b) => (a.pagina ?? Infinity) - (b.pagina ?? Infinity) || (a.creado ?? '').localeCompare(b.creado ?? '')),
    }))
    .filter((g) => g.notas.length);
}

/** Texto del campo página → null (vacío), entero ≥ 1, o NaN. */
export function leerPagina(texto) {
  const t = String(texto ?? '').trim();
  if (t === '') return null;
  return /^\d{1,5}$/.test(t) && Number(t) >= 1 ? Number(t) : NaN;
}
