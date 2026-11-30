# Five Parsecs Companion

Web app offline (PWA) para tablet que guía cada turno de _Five Parsecs From Home_ (3ª ed.), resuelve las tablas
a partir del dado que tira el jugador y lleva un diario de campaña. Uso personal; repositorio privado.

- Especificación: [docs/SPEC.md](docs/SPEC.md)
- Reglas para agentes de código: [CLAUDE.md](CLAUDE.md)

## Puesta en marcha

```sh
nvm use          # Node 22
npm install
npm run dev
```

## Calidad

```sh
npm run check             # lint + typecheck + validate:content + tests
npm run coverage          # tests con cobertura del motor (umbral 95 %)
npm run e2e               # Playwright (tablet 1180×820); requiere `npx playwright install chromium`
```

## Build y despliegue

```sh
npm run build             # dist/ (PWA con service worker)
npm run build:single      # dist-single/index.html: un solo archivo, sin servidor (emergencias)
npm run icons             # regenera los PNG de la PWA en public/
```

Cloudflare Pages + Access, instalación en la tablet y archivo único: [docs/DEPLOY.md](docs/DEPLOY.md).

## Estado

| Hito                     | Estado                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Andamiaje             | Hecho                                                                                                                                                            |
| M1 Motor y esquemas      | Hecho: `dice.ts`, `lookup.ts`, esquemas Zod, `validate:content`, tablas piloto                                                                                   |
| M2 Contenido             | Hecho: 69 tablas verificadas, 102 pasos, 55 términos de glosario                                                                                                 |
| M3 Interfaz              | Hecho: guía + panel de tabla + encadenado + biblioteca + glosario                                                                                                |
| M4 Diario y persistencia | Hecho: Dexie con autoguardado, Nuevo turno, copias JSON (exportar/importar), Markdown                                                                            |
| M5 Pulido                | Hecho: Ajustes (tema claro, letra grande, pantalla encendida), offline, iconos, archivo único, despliegue preparado (falta conectar la cuenta de Cloudflare)     |
| M6 Hoja de campaña       | Hecho: modelo v2 + migración, hoja con edición registrada y deshacer por parches, referencia de especies y equipo (10 tablas nuevas, verificadas)                |
| M7 Efectos               | Hecho: efectos tipados en las filas frecuentes, vista previa al confirmar y deshacer; creación guiada (tripulación, Líder, reparto, nave)                        |
| M8 Checks y automatismos | Hecho: 23 checks con modificadores a la vista, flags deducidos, inicio del Mundo, tareas, XP y mejoras, compras, avisos y progreso de victoria                   |
| M9 Escenario             | Hecho: asistente de preparación, tarjetas de enemigo con armas y roles, despliegue por IA, tripulación e iniciativa                                              |
| M10 Rondas y cierre      | Hecho: Reacción, activaciones, marcadores, moral, recordatorios, Battle Events, Stars of the Story, resumen enlazado con la post-batalla (falta la partida real) |
