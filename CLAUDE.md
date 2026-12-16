# Club de lectura

- perfil: web-spa · estándares: v0.2.0
- Tipo: nuevo · Contexto: personal
- Propósito: app web instalable (PWA) para organizar un club de lectura; interfaz en español, tema claro/oscuro automático.

## Stack
- js-plano (`standards/stacks/js-plano/general.md`) · BD: no aplica (datos solo en el dispositivo)
- Publicación: GitHub Pages (repo público: escaneo de secretos antes de publicar)

## Comandos
- tests: `npm test` · arrancar: `npm start` (http://localhost:8080) · e2e: `npm run e2e` · iconos: `npm run icons` · versión: `npm run version:sync`

## Excepciones a los estándares
- ninguna

## Reglas propias
- Todo fichero nuevo que publique la app se añade a `SHELL` en `sw.js` (lo comprueba `tests/pwa.test.mjs`).
