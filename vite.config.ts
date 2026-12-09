import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const isGasSingleFile = process.env.GAS_SINGLE_FILE === 'true';

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  build: isGasSingleFile
    ? {
        rolldownOptions: {
          output: {
            codeSplitting: false,
          },
        },
      }
    : undefined,
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
