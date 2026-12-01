import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const runtime: { server: { port: number } } = JSON.parse(readFileSync(fileURLToPath(new URL('../config/runtime.json', import.meta.url)), 'utf8'));

export default defineConfig({
    plugins: [react()],
    resolve: { alias: { '@interfaces': fileURLToPath(new URL('../interfaces/index.ts', import.meta.url)) } },
    build: { outDir: '../public', emptyOutDir: true },
    server: { proxy: { '/api': `http://127.0.0.1:${runtime.server.port}` } }
});
