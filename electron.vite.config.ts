import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
    main: {
        plugins: [externalizeDepsPlugin()],
        build: { rollupOptions: { input: {
            index: resolve('src/main/index.ts'),
            'test-runner': resolve('tests/integration/run.ts')
        } } }
    },
    preload: { plugins: [externalizeDepsPlugin()] },
    renderer: {
        plugins: [react()],
        html: { cspNonce: 'project-hub-development' }
    }
});
