import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const proxyTarget = process.env.VITE_PROXY_TARGET ?? 'https://localhost:8443';

function runtimeConfigPlugin(): Plugin {
  return {
    name: 'unieee-runtime-config',
    configureServer(server) {
      server.middlewares.use('/runtime-config.js', (_req, res) => {
        const demoMode =
          process.env.UNIEEE_DEMO_ENABLED === 'true' || process.env.VITE_DEMO_MODE === 'true';
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.end(`window.__UNIEEE_CONFIG__ = { demoMode: ${Boolean(demoMode)} };\n`);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), runtimeConfigPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/src/features/student/')) {
            return 'student';
          }
          if (normalized.includes('/src/features/lecturer/')) {
            return 'lecturer';
          }
          if (normalized.includes('/src/features/admin/')) {
            return 'admin';
          }
          if (
            normalized.includes('node_modules/react/') ||
            normalized.includes('node_modules/react-dom/') ||
            normalized.includes('node_modules/react-router/') ||
            normalized.includes('node_modules/react-router-dom/') ||
            normalized.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: proxyTarget,
        changeOrigin: true,
        secure: false,
      },
      '/auth': {
        target: proxyTarget,
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
