import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Build de archivo único (spec §3, opción C: `npm run build:single`): mete el JS y el CSS en
 * `index.html` para copiarlo a la tablet sin servidor. Sin service worker (no funciona en file://).
 */
function singleFile(): Plugin {
  const favicon = `data:image/svg+xml;base64,${readFileSync('public/favicon.svg').toString('base64')}`
  return {
    name: 'fpc-single-file',
    enforce: 'post',
    transformIndexHtml: (html) =>
      html
        .replace('href="./favicon.svg"', `href="${favicon}"`)
        .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, ''),
    generateBundle(_options, bundle) {
      const html = Object.values(bundle).find((f) => f.type === 'asset' && f.fileName === 'index.html')
      if (!html || html.type !== 'asset') return
      let text = String(html.source)
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          // "</script" dentro del código cerraría la etiqueta antes de tiempo.
          const code = file.code.replace(/<\/script/gi, '<\\/script')
          text = text.replace(
            new RegExp(`<script[^>]*src="[^"]*${escapeRegExp(name)}"[^>]*></script>`),
            () => `<script type="module">${code}</script>`,
          )
          delete bundle[name]
        } else if (name.endsWith('.css')) {
          text = text.replace(
            new RegExp(`<link[^>]*href="[^"]*${escapeRegExp(name)}"[^>]*>`),
            () => `<style>${String(file.source)}</style>`,
          )
          delete bundle[name]
        }
      }
      html.source = text
    },
  }
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const single = mode === 'single'
  return {
    // Rutas relativas: funciona en cualquier hosting estático (y con hash routing).
    base: './',
    // El contenido del libro va en el JS; un solo trozo basta y evita el aviso de tamaño.
    build: single
      ? {
          outDir: 'dist-single',
          cssCodeSplit: false,
          assetsInlineLimit: Infinity,
          chunkSizeWarningLimit: 4096,
        }
      : { chunkSizeWarningLimit: 4096 },
    publicDir: single ? false : 'public',
    plugins: [
      react(),
      tailwindcss(),
      single
        ? singleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            // Detrás de Cloudflare Access el manifiesto necesita la cookie de sesión.
            useCredentials: true,
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: 'Five Parsecs Companion',
              short_name: 'FP Companion',
              description: 'Guía de turno, tablas y diario para Five Parsecs From Home (uso personal).',
              lang: 'es',
              theme_color: '#0f172a',
              background_color: '#0f172a',
              display: 'standalone',
              orientation: 'any',
              start_url: './',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
              ],
            },
            workbox: {
              // El contenido de las tablas va empaquetado en el JS, así que con esto queda todo en el precache.
              globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
              // El JS con todo el contenido pasa de los 2 MiB por defecto.
              maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
            },
          }),
    ],
  }
})
