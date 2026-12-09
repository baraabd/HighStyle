import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ plugins: [react(), tailwindcss()], server: { port: 5173, strictPort: true, proxy: { '/api/v1': { target: 'http://127.0.0.1:4100', changeOrigin: true }, '/ws': { target: 'http://127.0.0.1:4100', ws: true, changeOrigin: true } } }, build: { target: 'es2022' } });
