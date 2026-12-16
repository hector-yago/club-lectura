// Filtrado, búsqueda y orden del listado (lógica pura, sin DOM).

export const ORDENES = {
  'sesion-desc': 'Sesión: más reciente',
  'sesion-asc': 'Sesión: más antigua',
  'nota-desc': 'Nota: mayor a menor',
  'nota-asc': 'Nota: menor a mayor',
  titulo: 'Título (A-Z)',
};

export const FILTROS_VACIOS = Object.freeze({ texto: '', temporada: '', desde: '', hasta: '', notaMin: null, notaMax: null, orden: 'sesion-desc' });

const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Cuántos filtros (sin contar el orden) están activos. */
export function filtrosActivos(f) {
  return [f.texto.trim(), f.temporada, f.desde, f.hasta, f.notaMin, f.notaMax].filter((v) => v !== '' && v !== null).length;
}

export function aplicarFiltros(libros, f) {
  const q = norm(f.texto).trim();
  const sinNota = (l) => l.nota === null || l.nota === undefined;
  const rangoNota = f.notaMin !== null || f.notaMax !== null;
  const res = libros.filter((l) => {
    if (q && !norm(l.titulo).includes(q) && !norm(l.autor).includes(q)) return false;
    if (f.temporada && l.temporada !== f.temporada) return false;
    if (f.desde && !(l.sesion && l.sesion >= f.desde)) return false;
    if (f.hasta && !(l.sesion && l.sesion <= f.hasta)) return false;
    if (rangoNota) {
      if (sinNota(l)) return false;
      if (f.notaMin !== null && l.nota < f.notaMin) return false;
      if (f.notaMax !== null && l.nota > f.notaMax) return false;
    }
    return true;
  });
  return ordenar(res, f.orden);
}

export function ordenar(libros, orden = 'sesion-desc') {
  const porTitulo = (a, b) => a.titulo.localeCompare(b.titulo, 'es');
  // Los libros sin dato (fecha o nota) van siempre al final.
  const por = (campo, dir) => (a, b) => {
    const x = a[campo] ?? null;
    const y = b[campo] ?? null;
    if (x === null && y === null) return porTitulo(a, b);
    if (x === null) return 1;
    if (y === null) return -1;
    if (x === y) return porTitulo(a, b);
    return (x < y ? -1 : 1) * dir;
  };
  const cmp = { 'sesion-desc': por('sesion', -1), 'sesion-asc': por('sesion', 1), 'nota-desc': por('nota', -1), 'nota-asc': por('nota', 1) }[orden] ?? porTitulo;
  return [...libros].sort(cmp);
}
