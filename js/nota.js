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
