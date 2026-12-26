import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const root = import.meta.dirname

export default defineConfig({
  plugins: [
    react(),
    {
      // Keep dev URLs identical to production: /board, not /board.html.
      name: 'pretty-urls',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/board') req.url = '/board.html'
          else if (req.url === '/host') req.url = '/host.html'
          else if (req.url === '/buzz') req.url = '/buzz.html'
          next()
        })
      },
    },
  ],
  server: {
    // 5173 is this game's. the-chase holds 5174 and boss-night 5175, so all
    // three can sit in `npm run dev` at the same time.
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(root, 'index.html'),
        board: resolve(root, 'board.html'),
        host: resolve(root, 'host.html'),
        buzz: resolve(root, 'buzz.html'),
      },
    },
  },
})
