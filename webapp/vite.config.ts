import { defineConfig } from 'vite';

// Dev: proxy the game server's paths so the browser stays same-origin (no CORS),
// exactly like Caddy does in production.
const GAME = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';
const proxied = ['/dls', '/accounts', '/bf', '/content', '/mst'];

export default defineConfig({
  server: {
    port: 5173,
    host: true,
    proxy: Object.fromEntries(proxied.map((p) => [p, { target: GAME, changeOrigin: true }])),
  },
  build: { target: 'es2022', outDir: 'dist' },
});
