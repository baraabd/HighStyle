import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ base: '/admin/', plugins: [react(), tailwindcss()], server: { port: 5174, strictPort: true, proxy: { '/api/v1': {target:'http://127.0.0.1:4100',changeOrigin:true}, '/ws': {target:'http://127.0.0.1:4100',changeOrigin:true,ws:true} } } });
