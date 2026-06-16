import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
    root: '.',
    base: '/',
    build: {
        target: 'es2020',
        outDir: 'dist',
        minify: 'esbuild',
        sourcemap: false,
        rollupOptions: {
            output: {
                manualChunks: {
                    snake: ['./src/games/snake/SnakeGame.ts'],
                },
            },
        },
    },
    esbuild: {
        drop: mode === 'production' ? ['console', 'debugger'] : [],
    },
    server: {
        port: 8080,
        open: false,
    },
}));
