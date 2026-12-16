import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adaptadorMemoria } from '../js/adapters.js';
import { abrirAlmacen, MAX_COPIAS } from '../js/store.js';
import { CURRENT_SCHEMA, ErrorEsquemaNuevo, ErrorValidacion, migrar, temporadaDe } from '../js/schema.js';

function entorno(fecha = '2025-10-05', adaptador = adaptadorMemoria()) {
  let n = 0;
  const reloj = { fecha };
  const abrir = () => abrirAlmacen({ adaptador, hoy: () => reloj.fecha, nuevoId: () => `id${++n}` });
  return { adaptador, reloj, abrir };
}

test('temporadaDe: septiembre a agosto', () => {
  assert.equal(temporadaDe('2025-09-01'), '2025-2026');
  assert.equal(temporadaDe('2026-08-31'), '2025-2026');
  assert.equal(temporadaDe('2026-01-15'), '2025-2026');
});

test('CRUD de libros persiste tras reabrir el almacén', async () => {
  const { abrir } = entorno();
  let s = await abrir();
  const l = await s.libros.crear({ titulo: '  Los detectives salvajes ', autor: 'Bolaño', sesion: '2025-11-20' });
  assert.equal(l.titulo, 'Los detectives salvajes');
  assert.equal(l.estado, 'por-leer');
  assert.equal(l.temporada, '2025-2026');
  await s.libros.actualizar(l.id, { estado: 'leido', nota: 85 });

  s = await abrir(); // «recarga»
  const leido = s.libros.obtener(l.id);
  assert.equal(leido.estado, 'leido');
  assert.equal(leido.nota, 85);
  assert.equal(leido.autor, 'Bolaño');
  assert.equal(s.libros.listar({ estado: 'leyendo' }).length, 0);

  await s.libros.eliminar(l.id);
  s = await abrir();
  assert.deepEqual(s.libros.listar(), []);
});

test('CRUD de notas persiste y eliminar un libro borra sus notas', async () => {
  const { abrir } = entorno();
  let s = await abrir();
  const a = await s.libros.crear({ titulo: 'A' });
  const b = await s.libros.crear({ titulo: 'B' });
  const cita = await s.notas.crear({ libroId: a.id, tipo: 'cita', texto: 'Frase', pagina: 42 });
  await s.notas.crear({ libroId: a.id, tipo: 'personaje', texto: 'Ulises', pagina: 7 });
  await s.notas.crear({ libroId: b.id, tipo: 'libre', texto: 'Idea' });

  s = await abrir();
  assert.equal(s.notas.listar({ libroId: a.id }).length, 2);
  assert.equal(s.notas.obtener(cita.id).pagina, 42);
  assert.equal(s.notas.listar({ libroId: a.id, tipo: 'personaje' })[0].pagina, null, 'la página solo aplica a citas');

  await s.notas.actualizar(cita.id, { texto: 'Otra frase' });
  assert.equal(s.notas.obtener(cita.id).texto, 'Otra frase');

  await s.libros.eliminar(a.id);
  assert.equal(s.notas.listar().length, 1);
  await s.notas.eliminar(s.notas.listar()[0].id);
  assert.equal(s.notas.listar().length, 0);
});

test('validación: rechaza datos inválidos sin cambiar nada', async () => {
  const { abrir } = entorno();
  const s = await abrir();
  const l = await s.libros.crear({ titulo: 'X' });
  for (const malo of [{ titulo: ' ' }, { titulo: 'X', nota: 101 }, { titulo: 'X', nota: 1.5 }, { titulo: 'X', estado: 'raro' }, { titulo: 'X', sesion: '2025-02-30' }, { titulo: 'X', temporada: '2025-2027' }]) {
    await assert.rejects(s.libros.crear(malo), ErrorValidacion);
  }
  await assert.rejects(s.notas.crear({ libroId: l.id, tipo: 'nada', texto: 't' }), ErrorValidacion);
  await assert.rejects(s.notas.crear({ libroId: l.id, tipo: 'libre', texto: '' }), ErrorValidacion);
  await assert.rejects(s.notas.crear({ libroId: 'no-existe', tipo: 'libre', texto: 't' }), { name: 'ErrorNoEncontrado' });
  assert.equal(s.libros.listar().length, 1);
});

test('la temporada es configurable y se aplica a libros nuevos', async () => {
  const { abrir } = entorno();
  let s = await abrir();
  await s.ajustes.cambiarTemporada('2026-2027');
  await s.libros.crear({ titulo: 'Nuevo' });
  s = await abrir();
  assert.equal(s.ajustes.obtener().temporada, '2026-2027');
  assert.equal(s.libros.listar({ temporada: '2026-2027' }).length, 1);
  await assert.rejects(s.ajustes.cambiarTemporada('26-27'), ErrorValidacion);
});

test('una escritura fallida no altera el estado en memoria', async () => {
  const base = adaptadorMemoria();
  let falla = false;
  const adaptador = { get: base.get, put: async (k, v) => (falla ? Promise.reject(new Error('disco lleno')) : base.put(k, v)) };
  const { abrir } = entorno('2025-10-05', adaptador);
  const s = await abrir();
  falla = true;
  await assert.rejects(s.libros.crear({ titulo: 'Y' }), /disco lleno/);
  falla = false;
  assert.equal(s.libros.listar().length, 0);
  await s.libros.crear({ titulo: 'Z' });
  assert.equal(s.libros.listar().length, 1);
});

test('escrituras concurrentes se aplican todas y en orden', async () => {
  const { abrir } = entorno();
  const s = await abrir();
  await Promise.all(['A', 'B', 'C'].map((t) => s.libros.crear({ titulo: t })));
  assert.deepEqual(s.libros.listar().map((l) => l.titulo), ['A', 'B', 'C']);
});

test('documento de un esquema más nuevo: error claro y no se modifica nada', async () => {
  const futuro = { schemaVersion: CURRENT_SCHEMA + 1, ajustes: {}, libros: [{ id: 'x', titulo: 'T' }], notas: [] };
  const adaptador = adaptadorMemoria({ documento: futuro });
  const { abrir } = entorno('2025-10-05', adaptador);
  await assert.rejects(abrir(), ErrorEsquemaNuevo);
  assert.deepEqual(await adaptador.get('documento'), futuro);
  assert.equal(await adaptador.get('copias'), undefined);
});

test('migrar: aplica pasos en orden, sin mutar el original y sin perder datos', () => {
  const v1 = { schemaVersion: 1, ajustes: { temporada: '2025-2026' }, libros: [{ id: 'a', titulo: 'T' }], notas: [] };
  const migraciones = {
    1: (d) => ({ ...d, schemaVersion: 2, libros: d.libros.map((l) => ({ ...l, etiquetas: l.etiquetas ?? [] })) }),
    2: (d) => ({ ...d, schemaVersion: 3, ajustes: { ...d.ajustes, tema: d.ajustes.tema ?? 'auto' } }),
  };
  const v3 = migrar(v1, { migraciones, destino: 3 });
  assert.equal(v3.schemaVersion, 3);
  assert.deepEqual(v3.libros, [{ id: 'a', titulo: 'T', etiquetas: [] }]);
  assert.equal(v1.schemaVersion, 1, 'el original no cambia');
  assert.deepEqual(migrar(v3, { migraciones, destino: 3 }), v3, 'idempotente en la versión destino');
  assert.throws(() => migrar(v1, { migraciones: {}, destino: 2 }), /Falta la migración/);
});

test('migración al abrir: copia previa, saneado y guardado', async () => {
  // Esquema 0 hipotético con un libro válido y otro irrecuperable (sin título).
  const viejo = { schemaVersion: 0, libros: [{ id: 'a', titulo: 'Bueno' }, { id: 'b', titulo: '' }] };
  const adaptador = adaptadorMemoria({ documento: viejo });
  const schema = await import('../js/schema.js');
  schema.MIGRACIONES[0] = (d) => ({ ...d, schemaVersion: 1, ajustes: { temporada: '2025-2026' }, notas: [] });
  try {
    const { abrir } = entorno('2025-10-05', adaptador);
    const s = await abrir();
    assert.deepEqual(s.libros.listar().map((l) => l.id), ['a']);
    assert.equal((await adaptador.get('documento')).schemaVersion, CURRENT_SCHEMA);
    const copias = await adaptador.get('copias');
    assert.ok(copias.some((c) => c.motivo === 'migracion' && c.doc.libros.length === 2), 'copia con el documento original');
  } finally {
    delete schema.MIGRACIONES[0];
  }
});

test('copias: una diaria, máximo 7, y restaurar guarda antes el estado actual', async () => {
  const { abrir, reloj } = entorno('2025-10-01');
  let s = await abrir();
  s = await abrir(); // mismo día: no duplica
  assert.equal(s.copias.listar().length, 1);
  for (let d = 2; d <= 10; d++) {
    reloj.fecha = `2025-10-${String(d).padStart(2, '0')}`;
    s = await abrir();
  }
  assert.equal(s.copias.listar().length, MAX_COPIAS);

  const l = await s.libros.crear({ titulo: 'Se perderá' });
  const antes = s.copias.listar().length;
  await s.copias.restaurar(0); // la copia diaria más reciente no tenía el libro
  assert.equal(s.libros.listar().length, 0);
  assert.ok(antes <= MAX_COPIAS && s.copias.listar()[0].motivo === 'previa-restaurar');
  s = await abrir();
  assert.equal(s.libros.listar().length, 0);
  await s.copias.restaurar(0);
  assert.equal(s.libros.obtener(l.id).titulo, 'Se perderá');
});
