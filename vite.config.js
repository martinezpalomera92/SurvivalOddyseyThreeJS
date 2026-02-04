import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  base: './', // Important for Electron relative paths in production
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
  }
});
