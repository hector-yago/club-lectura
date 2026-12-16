import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contarPalabras, estimarSegundos, evaluarTiempo, formatearTiempo, mover } from '../js/guion.js';
import { CURRENT_SCHEMA, migrar, sanear } from '../js/schema.js';
import { abrirAlmacen } from '../js/store.js';
import { adaptadorMemoria } from '../js/adapters.js';

test('contarPalabras y estimación (130 ppm)', () => {
  assert.equal(contarPalabras('  uno  dos\ntres '), 3);
  assert.equal(contarPalabras(''), 0);
  assert.equal(estimarSegundos([{ texto: 'a '.repeat(130) }]), 60);
  assert.equal(estimarSegundos([]), 0);
});

test('evaluarTiempo: dentro, cerca y excedido', () => {
  assert.equal(evaluarTiempo(120).estado, 'dentro');
  assert.equal(evaluarTiempo(280).estado, 'cerca');
  const e = evaluarTiempo(330);
  assert.equal(e.estado, 'excedido');
  assert.match(e.mensaje, /30 s/);
  assert.equal(formatearTiempo(200), '3 min 20 s');
});

test('mover: intercambia y respeta los límites', () => {
  assert.deepEqual(mover(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(mover(['a', 'b'], 0, -1), ['a', 'b']);
  assert.deepEqual(mover(['a', 'b'], 1, 1), ['a', 'b']);
});

test('migración v1 → v2: no se pierde nada y los libros ganan guion vacío', () => {
  const v1 = JSON.parse(readFileSync(new URL('./fixtures/v1.json', import.meta.url), 'utf8'));
  const v2 = migrar(v1);
  assert.equal(v2.schemaVersion, CURRENT_SCHEMA);
  assert.deepEqual(v2.libros[0].guion, []);
  assert.deepEqual(v2.notas, v1.notas);
  assert.equal(v2.libros[0].titulo, 'Rayuela');
});

async function almacenDePrueba() {
  let n = 0;
  return abrirAlmacen({ adaptador: adaptadorMemoria(), hoy: () => '2025-10-01', nuevoId: () => `id${++n}` });
}

test('guion: se fija en orden, rechaza notas ajenas y se limpia al borrar la nota', async () => {
  const a = await almacenDePrueba();
  const l1 = await a.libros.crear({ titulo: 'Uno' });
  const l2 = await a.libros.crear({ titulo: 'Dos' });
  const n1 = await a.notas.crear({ libroId: l1.id, tipo: 'libre', texto: 'primera' });
  const n2 = await a.notas.crear({ libroId: l1.id, tipo: 'tema', texto: 'segunda' });
  const ajena = await a.notas.crear({ libroId: l2.id, tipo: 'libre', texto: 'otra' });
  await a.libros.fijarGuion(l1.id, [n2.id, n1.id]);
  assert.deepEqual(a.libros.obtener(l1.id).guion, [n2.id, n1.id]);
  await assert.rejects(a.libros.fijarGuion(l1.id, [ajena.id]), /no es de este libro/);
  await a.libros.actualizar(l1.id, { titulo: 'Uno bis' });
  assert.deepEqual(a.libros.obtener(l1.id).guion, [n2.id, n1.id], 'editar el libro conserva el guion');
  await a.notas.eliminar(n2.id);
  assert.deepEqual(a.libros.obtener(l1.id).guion, [n1.id]);
});

test('sanear descarta del guion notas inexistentes', () => {
  const doc = { schemaVersion: 2, ajustes: { temporada: '2025-2026' }, libros: [{ id: 'l', titulo: 'T', guion: ['n1', 'fantasma'] }], notas: [{ id: 'n1', libroId: 'l', tipo: 'libre', texto: 'x' }] };
  assert.deepEqual(sanear(doc, '2025-10-01').libros[0].guion, ['n1']);
});

test('exportar → importar en datos vacíos restaura libros y notas idénticos', async () => {
  const origen = await almacenDePrueba();
  const l = await origen.libros.crear({ titulo: 'Uno', autor: 'A', nota: 77, sesion: '2025-10-05' });
  const n = await origen.notas.crear({ libroId: l.id, tipo: 'cita', texto: 'hola', pagina: 3 });
  await origen.libros.fijarGuion(l.id, [n.id]);
  const texto = JSON.stringify(origen.datos.exportar());
  const destino = await almacenDePrueba();
  const r = await destino.datos.importar(texto);
  assert.deepEqual(r, { libros: 1, notas: 1 });
  assert.deepEqual(destino.libros.listar(), origen.libros.listar());
  assert.deepEqual(destino.notas.listar(), origen.notas.listar());
  assert.equal(destino.copias.listar().some((c) => c.motivo === 'previa-importar'), true);
});

test('importar rechaza basura sin tocar los datos', async () => {
  const a = await almacenDePrueba();
  await a.libros.crear({ titulo: 'Intacto' });
  for (const malo of ['no json', '{"x":1}', '[]', JSON.stringify({ schemaVersion: 99, libros: [], notas: [] })]) {
    await assert.rejects(a.datos.importar(malo), /copia|JSON|versión/);
  }
  assert.equal(a.libros.listar().length, 1);
});

test('importar una copia v1 la migra', async () => {
  const a = await almacenDePrueba();
  const v1 = readFileSync(new URL('./fixtures/v1.json', import.meta.url), 'utf8');
  await a.datos.importar(v1);
  assert.deepEqual(a.libros.listar()[0].guion, []);
  assert.equal(a.notas.listar().length, 1);
});
