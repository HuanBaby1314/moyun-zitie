import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api/feedback': 'http://127.0.0.1:8899',
    },
  },
  build: {
    outDir: 'dist',
  },
});
