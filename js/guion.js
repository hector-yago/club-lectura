// «Mi intervención»: estimación de tiempo del guion (lógica pura).

export const OBJETIVO_SEG = 300; // 5 minutos
export const PALABRAS_POR_MIN = 130; // ritmo de habla pausado

export function contarPalabras(texto) {
  return String(texto ?? '').trim().split(/\s+/).filter(Boolean).length;
}

/** Segundos estimados de lectura en voz alta del guion (lista de notas, en orden). */
export function estimarSegundos(notas, ppm = PALABRAS_POR_MIN) {
  const palabras = notas.reduce((t, n) => t + contarPalabras(n.texto), 0);
  return Math.round((palabras / ppm) * 60);
}

export function formatearTiempo(seg) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
}

/** Estado frente al objetivo: dentro, cerca (≥ 90 %) o excedido, con el mensaje a mostrar. */
export function evaluarTiempo(seg, objetivo = OBJETIVO_SEG) {
  if (seg > objetivo) return { estado: 'excedido', mensaje: `Te pasas ${formatearTiempo(seg - objetivo)} de los ${objetivo / 60} min. Quita o acorta algún punto.` };
  if (seg >= objetivo * 0.9) return { estado: 'cerca', mensaje: 'Justo en el límite de los 5 min.' };
  return { estado: 'dentro', mensaje: `Te quedan ${formatearTiempo(objetivo - seg)}.` };
}

/** Mueve el elemento `i` una posición (−1 arriba, +1 abajo); devuelve una lista nueva. */
export function mover(lista, i, delta) {
  const j = i + delta;
  if (i < 0 || i >= lista.length || j < 0 || j >= lista.length) return lista;
  const c = [...lista];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
}
