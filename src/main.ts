/**
 * Game Hub — Entry point
 */

import './styles/main.css';
import './styles/tetris.css';
import { Logger } from './logger/Logger.js';

const isDev = import.meta.env.DEV;

Logger.init({
    maxEntries: isDev ? 1000 : 100,
    minLevel: isDev ? 'DEBUG' : 'WARN',
});

if (isDev) {
    import('./logger/LogOverlay.js').then(({ LogOverlay }) => {
        LogOverlay.init();
    });
}

import Launcher from './launcher.js';

Launcher.registerLazy('snake', () =>
    import('./games/snake/SnakeGame.js').then((m) => m.SnakeGame),
);

Launcher.registerLazy('tetris', () =>
    import('./games/tetris/TetrisGame.js').then((m) => m.TetrisGame),
);

// Service Worker — офлайн-кэш в production
if (!isDev && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}
