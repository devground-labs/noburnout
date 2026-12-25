import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: Number(process.env.PORT) || 5173,
    open: false,
    // Local API, started by `npm run dev` (uses local Redis by default)
    proxy: { '/api': 'http://localhost:8787' }
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: { input: ['index.html', 'leaderboard.html'] }
  }
});
