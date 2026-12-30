import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5175,
    open: false,
    watch: {
      usePolling: process.env.CHOKIDAR_USEPOLLING === 'true' || process.platform === 'linux',
      interval: 350,
      ignored: ['**/node_modules/**', '**/dist/**', '**/.git/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: process.env.BUILD_SOURCEMAP !== 'false',
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/three/examples/')) {
            return 'vendor-three-addons';
          }
          if (normalized.includes('/node_modules/three/')) {
            return 'vendor-three';
          }
          return undefined;
        },
      },
    },
  },
});
