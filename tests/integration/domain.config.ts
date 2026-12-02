import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
    resolve: { alias: { 'better-sqlite3': resolve('tests/integration/sqlite-adapter.ts') } },
    build: {
        outDir: 'out/domain-test',
        lib: { entry: resolve('tests/integration/domain.ts'), formats: ['cjs'], fileName: () => 'run.cjs' },
        rollupOptions: { external: [/^node:/] }
    }
});
