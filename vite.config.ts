import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Dev-only CORS proxy so online features (store, Wikipedia, translate) can be tested in a
 * plain browser. In production the same job is done by api/proxy.ts on Vercel.
 */
function devProxy(): Plugin {
  return {
    name: 'folio-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__proxy', async (req, res) => {
        try {
          const url = new URL(req.url ?? '', 'http://x').searchParams.get('url')
          if (!url || !/^https:\/\//.test(url)) {
            res.statusCode = 400
            return res.end('bad url')
          }
          const r = await fetch(url, { headers: { 'user-agent': 'Folio/0.1 (dev)', accept: String(req.headers.accept ?? '*/*') } })
          res.statusCode = r.status
          res.setHeader('content-type', r.headers.get('content-type') ?? 'application/octet-stream')
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch (e) {
          res.statusCode = 502
          res.end(String(e))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), devProxy()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@foliate': path.resolve(import.meta.dirname, './vendor/foliate-js'),
    },
  },
  server: { port: 1420 },
  build: { target: 'es2022' },
})
