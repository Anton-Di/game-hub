/**
 * TetrisConfig — константы, очки, скорость падения по уровням.
 */

/** Размеры доски */
export const COLS = 10;
export const ROWS = 20;
export const HIDDEN_ROWS = 2; // 2 скрытых ряда сверху для спавна
export const TOTAL_ROWS = ROWS + HIDDEN_ROWS; // 22

/** Размер ячейки для превью (next/hold) */
export const PREVIEW_CELL = 18;

/** DAS / ARR (ms) */
export const DAS_DELAY = 167;   // задержка перед автоповтором
export const ARR_INTERVAL = 50; // интервал автоповтора

/** Lock delay (ms) — время после приземления, когда можно двигать/вращать */
export const LOCK_DELAY = 500;

/** Максимальное число движений/вращений во время lock delay */
export const LOCK_DELAY_MAX_RESETS = 15;

/** Очки за линии (множитель × level) */
export const SCORE_TABLE: Record<number, number> = {
    1: 100,
    2: 300,
    3: 500,
    4: 800,
};

/** Очки за T-spin */
export const TSPIN_SCORE: Record<number, number> = {
    1: 800,
    2: 1200,
    3: 1600,
};

/** Очки за soft/hard drop (за 1 строку) */
export const SOFT_DROP_SCORE = 1;
export const HARD_DROP_SCORE = 2;

/** Сколько линий нужно для повышения уровня */
export const LINES_PER_LEVEL = 10;

/** Скорость падения (ms) по уровню (индекс = уровень) */
export const DROP_SPEEDS: number[] = [
    800,  // 0
    717,  // 1
    633,  // 2
    550,  // 3
    467,  // 4
    383,  // 5
    300,  // 6
    217,  // 7
    133,  // 8
    100,  // 9
    83,   // 10
    83,   // 11
    83,   // 12
    67,   // 13
    67,   // 14
    50,   // 15
    50,   // 16
    50,   // 17
    50,   // 18
    33,   // 19
    33,   // 20+
];

/** Получить скорость падения для уровня */
export function getDropSpeed(level: number): number {
    const idx = Math.min(level, DROP_SPEEDS.length - 1);
    return DROP_SPEEDS[idx];
}

/** Ключ для localStorage рекорда */
export const HIGH_SCORE_KEY = 'tetris_high_score';

/** Ключ для localStorage уровня */
export const HIGH_LEVEL_KEY = 'tetris_high_level';
