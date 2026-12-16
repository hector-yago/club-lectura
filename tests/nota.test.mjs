import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerNota, valorDeslizante, temporadasOfrecidas } from '../js/nota.js';

test('leerNota: vacío, enteros válidos e inválidos', () => {
  assert.equal(leerNota(''), null);
  assert.equal(leerNota('  '), null);
  assert.equal(leerNota('0'), 0);
  assert.equal(leerNota('100'), 100);
  assert.equal(leerNota(' 42 '), 42);
  for (const t of ['101', '-1', '5.5', '1e2', 'abc', '1000']) assert.ok(Number.isNaN(leerNota(t)), t);
});

test('valorDeslizante: 0 si vacío o inválido', () => {
  assert.equal(valorDeslizante(''), 0);
  assert.equal(valorDeslizante('abc'), 0);
  assert.equal(valorDeslizante('73'), 73);
});

test('temporadasOfrecidas: anterior, actual, siguiente y la propia', () => {
  assert.deepEqual(temporadasOfrecidas('2025-2026'), ['2024-2025', '2025-2026', '2026-2027']);
  assert.deepEqual(temporadasOfrecidas('2025-2026', '2020-2021'), ['2020-2021', '2024-2025', '2025-2026', '2026-2027']);
});
