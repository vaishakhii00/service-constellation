import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ['pixi.js'],
          xlsx: ['xlsx'],
          graph: [
            'd3',
            'graphology',
            'graphology-communities-louvain',
            'graphology-components',
            'graphology-metrics',
            'graphology-shortest-path',
          ],
        },
      },
    },
  },
});
