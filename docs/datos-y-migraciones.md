# Datos entre versiones

Los datos no se pierden al actualizar la app. Mecanismo:

1. **Documento versionado**: `schemaVersion` (actual: `CURRENT_SCHEMA` en `js/schema.js`). Un único documento en IndexedDB (base `club-lectura`, almacén `kv`, clave `documento`), escrito de una vez en cada cambio.
2. **Migraciones, copia previa, versión más nueva y saneado**: como define la regla (`standards/ingenieria/datos-y-migraciones/almacen-documento.md`). Copias en la clave `copias` (una diaria, últimas 7).
3. **Copias manuales**: Exportar / Importar en Ajustes (importar valida, migra y sanea; guarda antes una copia `previa-importar`).
4. **Almacenamiento**: Safari en pestaña puede purgar los datos; la PWA instalada no. `navigator.storage.persist()` se pide con «Proteger datos» en Ajustes, que muestra su estado.

## Forma del documento (v2)
- `ajustes.temporada` («2025-2026», septiembre a agosto).
- `libros[]`: `id`, `titulo`, `autor`, `sesion` (AAAA-MM-DD o null), `temporada`, `estado` (`por-leer`, `leyendo`, `leido`), `nota` (0-100 o null), `guion` (ids de notas del libro, en orden: «Mi intervención»), `creado`, `actualizado`.
- `notas[]`: `id`, `libroId`, `tipo` (`personaje`, `lugar`, `referencia`, `cita`, `tema`, `pregunta`, `libre`), `texto` (≤ 500), `pagina` (solo `cita`), `creado`, `actualizado`. Borrar un libro borra sus notas.

## Cómo cambiar el esquema
1. Subir `CURRENT_SCHEMA` y añadir el paso `MIGRACIONES[N]` en `js/schema.js`.
2. Guardar el fixture de la versión anterior en `tests/fixtures/v<N>.json`.
3. Añadir un test que lo migre a la actual comprobando que no se pierde nada.
4. Anotarlo aquí y subir la versión de la app (MENOR).

## Historial de esquema
- **v1**: versión inicial (0.1.0).
- **v2**: `libros[].guion` (migración con fixture `tests/fixtures/v1.json`).
