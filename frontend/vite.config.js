import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

/**
 * Vite Configuration — HeritageLens Frontend
 * -------------------------------------------
 * - Tailwind CSS v4 via the official Vite plugin (zero postcss config needed)
 * - Path alias: `@/` → `src/`
 * - Proxy: /api and /assets tunnel to the Express backend (port 5174) so the
 *   dev server never shows CORS issues with the self-signed cert.
 */
export default defineConfig({
  base: process.env.VITE_BASE || '/',

  plugins: [
    react(),
    tailwindcss(),
  ],

  resolve: {
    alias: {
      // `import.meta.dirname` is the ESM-native equivalent of `__dirname`.
      '@': `${import.meta.dirname}/src`,
    },
  },

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://localhost:5174',
        secure: false, // allow the self-signed backend cert
        changeOrigin: true,
      },
      '/assets': {
        target: 'https://localhost:5174',
        secure: false,
        changeOrigin: true,
      },
    },
  },
})
