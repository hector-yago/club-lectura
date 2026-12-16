import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarFiltros, filtrosActivos, FILTROS_VACIOS } from '../js/filtros.js';

const L = (titulo, autor, sesion, temporada, nota) => ({ titulo, autor, sesion, temporada, nota, estado: 'leido' });
const libros = [
  L('Cien años de soledad', 'Gabriel García Márquez', '2025-10-05', '2025-2026', 90),
  L('El Quijote', 'Cervantes', '2025-11-02', '2025-2026', 70),
  L('Rayuela', 'Julio Cortázar', '2024-12-01', '2024-2025', 40),
  L('Sin fecha ni nota', '', '', '2025-2026', null),
];
const f = (c = {}) => ({ ...FILTROS_VACIOS, ...c });
const titulos = (r) => r.map((l) => l.titulo);

test('sin filtros: todos, por sesión reciente y los sin fecha al final', () => {
  assert.deepEqual(titulos(aplicarFiltros(libros, f())), ['El Quijote', 'Cien años de soledad', 'Rayuela', 'Sin fecha ni nota']);
});

test('búsqueda por título o autor, sin acentos ni mayúsculas', () => {
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ texto: 'garcia' }))), ['Cien años de soledad']);
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ texto: 'QUIJOTE' }))), ['El Quijote']);
  assert.deepEqual(aplicarFiltros(libros, f({ texto: 'zzz' })), []);
});

test('filtros combinados: temporada + rango de fechas + rango de nota', () => {
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ temporada: '2025-2026' }))).length, 3);
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ temporada: '2025-2026', desde: '2025-10-10' }))), ['El Quijote']);
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ hasta: '2025-10-31', notaMin: 50 }))), ['Cien años de soledad']);
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ notaMin: 40, notaMax: 70, orden: 'nota-asc' }))), ['Rayuela', 'El Quijote']);
});

test('un rango de nota excluye los libros sin nota; sin rango, no', () => {
  assert.ok(!titulos(aplicarFiltros(libros, f({ notaMin: 0 }))).includes('Sin fecha ni nota'));
  assert.ok(titulos(aplicarFiltros(libros, f())).includes('Sin fecha ni nota'));
});

test('orden por nota deja los sin nota al final en ambos sentidos', () => {
  assert.deepEqual(titulos(aplicarFiltros(libros, f({ orden: 'nota-desc' }))), ['Cien años de soledad', 'El Quijote', 'Rayuela', 'Sin fecha ni nota']);
  assert.equal(titulos(aplicarFiltros(libros, f({ orden: 'nota-asc' }))).at(-1), 'Sin fecha ni nota');
});

test('filtrosActivos cuenta y limpiar devuelve todo', () => {
  assert.equal(filtrosActivos(f()), 0);
  assert.equal(filtrosActivos(f({ texto: ' a ', notaMin: 0, orden: 'titulo' })), 2);
  assert.equal(aplicarFiltros(libros, f({ ...FILTROS_VACIOS })).length, 4);
});
