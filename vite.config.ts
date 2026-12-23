/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { publik } from './scripts/vite-publik';

export default defineConfig({
  plugins: [react(), tailwindcss(), publik()],
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['./src/vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'lib/**/*.test.ts'],
  },
});
