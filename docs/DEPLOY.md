# Despliegue

Decisión (spec §3): **Cloudflare Pages + Cloudflare Access**, con el **archivo único** como alternativa de emergencia.
El contenido del libro no debe quedar público: la URL de Pages siempre detrás de Access.

## 1. Proyecto de Cloudflare Pages (una vez)

1. Cloudflare → _Workers & Pages_ → _Create_ → _Pages_ → **Direct Upload**. Nombre: `five-parsecs-companion`
   (si usas otro, créalo también como variable de repositorio `CLOUDFLARE_PAGES_PROJECT`).
   No conectes el repo con la integración de Git: así el despliegue lo hace la CI y solo si todo pasa.
2. _My Profile_ → _API Tokens_ → _Create Token_ → plantilla **Edit Cloudflare Workers** (o permiso
   _Account → Cloudflare Pages → Edit_). Copia el token.
3. En GitHub → _Settings_ → _Secrets and variables_ → _Actions_, crea los secretos:
   - `CLOUDFLARE_API_TOKEN`: el token del paso 2.
   - `CLOUDFLARE_ACCOUNT_ID`: el _Account ID_ (barra lateral de Workers & Pages).

Desde ese momento, cada push a `main` con la CI en verde publica `dist/` (job `deploy` de
`.github/workflows/ci.yml`). Sin los secretos, el job se salta sin fallar.

## 2. Proteger la URL con Cloudflare Access (una vez)

1. _Zero Trust_ → _Access_ → _Applications_ → _Add an application_ → **Self-hosted**.
2. Dominios: `five-parsecs-companion.pages.dev` **y** `*.five-parsecs-companion.pages.dev`
   (los despliegues de vista previa tienen subdominio propio y también deben quedar protegidos).
3. Política: _Allow_ → _Include_ → **Emails** → tu correo. Método de acceso: _One-time PIN_.
4. Duración de la sesión: larga (p. ej. 1 mes), para no tener que iniciar sesión en la mesa.

Comprueba en una ventana privada que la URL pide el PIN antes de mostrar nada.

## 3. Instalar en la tablet

1. Abre la URL, inicia sesión en Access y espera a que cargue la lista de campañas.
2. **iPad (Safari):** Compartir → _Añadir a pantalla de inicio_. **Android (Chrome):** menú → _Instalar app_.
3. Abre la app instalada una vez con conexión: el service worker precarga todo y a partir de ahí funciona
   en modo avión.
4. En _Ajustes_ comprueba que el almacenamiento persistente está concedido. Si no lo está, exporta copias
   a menudo (_Inicio_ → _Exportar_).

Las actualizaciones llegan solas la siguiente vez que abras la app con conexión.

## 4. Alternativa: archivo único

```sh
npm run build:single   # → dist-single/index.html
```

Un solo HTML con todo dentro (sin service worker). Cópialo a la tablet y ábrelo con el navegador.
En iPad, IndexedDB sobre `file://` es poco fiable: úsalo solo en emergencias y exporta la copia al terminar.
Contiene el contenido del libro: no lo compartas.

## Comprobaciones antes de dar por buena una versión

```sh
npm run check     # lint + typecheck + validate:content + tests
npm run e2e       # incluye modo avión y archivo único
```

Lighthouse (N1.4) se pasa a mano: `npm run build && npm run preview`, y en Chrome → DevTools → _Lighthouse_
→ categorías _Accessibility_ y _Best practices_ sobre `http://localhost:4173/` (objetivo ≥ 90).
