import { defineConfig } from 'vite';
import path from 'node:path';

/** Local sandbox — no Devvit, localStorage centre. */
export default defineConfig({
  root: path.resolve('src/client'),
  publicDir: path.resolve('public'),
  define: {
    'import.meta.env.VITE_DEMO': JSON.stringify('1'),
  },
  server: {
    port: 5173,
    open: '/game.html',
  },
  build: {
    outDir: path.resolve('dist-demo'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve('src/client/game.html'),
    },
  },
});
