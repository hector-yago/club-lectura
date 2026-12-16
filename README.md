# Club de lectura

App web instalable para organizar un club de lectura. Funciona sin conexión tras la primera visita y los datos viven solo en tu dispositivo.

## Requisitos
- Node 22 o superior (solo para el servidor local y los tests; la app no tiene dependencias ni build).

## Instalación y uso
```
npm start
```
Abre http://localhost:8080 (usa siempre `localhost`, no `127.0.0.1`).

### Instalar en el iPhone
Safari → Compartir → **Añadir a pantalla de inicio**.

### Instalar en el escritorio
Chrome o Edge → icono de instalar en la barra de direcciones.

## Comandos
| Acción | Comando |
|---|---|
| Tests | `npm test` |
| E2E (Chrome o Edge sin cabeza, sin conexión incluida) | `npm run e2e` |
| Servidor local | `npm start` |
| Regenerar iconos | `npm run icons` |
| Sincronizar versión | `npm run version:sync` |

## Estructura
```
index.html  manifest.webmanifest  sw.js  serve.mjs
css/  js/  icons/  tools/  tests/
```

## Qué hace
Libros con nota 0-100, listado con búsqueda, filtros y orden, notas por tipo, «Mi intervención» (guion de ~5 min con lectura a pantalla grande) y copia JSON (exportar/importar) en Ajustes.

## Publicación
GitHub Pages mediante `.github/workflows/pages.yml` (Settings → Pages → Source: GitHub Actions).

## Qué no hace
Sin cuentas, sin servidor, sin notificaciones push ni telemetría.
