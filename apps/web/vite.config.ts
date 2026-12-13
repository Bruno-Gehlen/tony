import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxy = { '/api': { target: 'http://localhost:3000', changeOrigin: false } };

export default defineConfig({
  plugins: [react()],
  build: {
    // O único pedaço acima de 500 kB é o do holograma (Three.js + r3f, ~980 kB, ~260 kB gzip), que
    // só é baixado quando o cliente abre o modo Holograma; os demais continuam bem abaixo de 500 kB.
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        // React em pedaço próprio: muda pouco entre versões (fica no cache) e tira o pacote de entrada do limite de 500 kB.
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  server: { proxy },
  preview: { proxy },
});
