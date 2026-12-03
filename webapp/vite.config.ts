import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';

// Dev: proxy the game server's paths so the browser stays same-origin (no CORS),
// exactly like Caddy does in production.
const GAME = process.env.BF_SERVER ?? 'http://127.0.0.1:9960';
const proxied = ['/dls', '/accounts', '/bf', '/content', '/mst'];

const metadataFile = new URL('./src/net/keys.generated.ts', import.meta.url);
const missingMetadata = '\0missing-private-transport-metadata';

export default defineConfig({
  plugins: [{
    name: 'missing-private-transport-metadata',
    apply: 'serve',
    // Keep the title loadable when Vite analyzes the lazy import before login.
    resolveId(source, importer) {
      if (source === './net/keys.generated.ts' && importer?.endsWith('/src/main.ts') &&
          !existsSync(metadataFile)) {
        return missingMetadata;
      }
    },
    load(id) {
      if (id === missingMetadata) return 'throw new Error("Private transport metadata is missing");';
    },
  }],
  server: {
    port: 5173,
    host: true,
    proxy: Object.fromEntries(proxied.map((p) => [p, { target: GAME, changeOrigin: true }])),
  },
  build: { target: 'es2022', outDir: 'dist' },
});
