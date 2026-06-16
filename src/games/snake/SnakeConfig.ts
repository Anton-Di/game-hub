/**
 * Snake game configuration and direction types.
 */

/** Direction as a numeric enum for fast lookups */
export enum Dir {
    UP = 0,
    DOWN = 1,
    LEFT = 2,
    RIGHT = 3,
}

/** Vector for each direction */
export const DIR_VEC: Record<Dir, { x: number; y: number }> = {
    [Dir.UP]:    { x: 0,  y: -1 },
    [Dir.DOWN]:  { x: 0,  y: 1 },
    [Dir.LEFT]:  { x: -1, y: 0 },
    [Dir.RIGHT]: { x: 1,  y: 0 },
};

/** Opposite direction mapping */
export const OPPOSITE: Record<Dir, Dir> = {
    [Dir.UP]:    Dir.DOWN,
    [Dir.DOWN]:  Dir.UP,
    [Dir.LEFT]:  Dir.RIGHT,
    [Dir.RIGHT]: Dir.LEFT,
};

/** Convert Dir string (from InputManager) to Dir enum */
export function dirFromString(s: string): Dir {
    switch (s) {
        case 'UP':    return Dir.UP;
        case 'DOWN':  return Dir.DOWN;
        case 'LEFT':  return Dir.LEFT;
        case 'RIGHT': return Dir.RIGHT;
        default:      return Dir.RIGHT;
    }
}

/** Difficulty configuration */
export interface DifficultyConfig {
    cols: number;
    rows: number;
    baseSpeed: number;   // ms per tick
    minSpeed: number;    // fastest possible
    speedIncrement: number; // ms reduction per level
    label: string;
}

export const DIFFICULTIES: Record<string, DifficultyConfig> = {
    easy: {
        cols: 15,
        rows: 15,
        baseSpeed: 300,
        minSpeed: 150,
        speedIncrement: 8,
        label: 'Лёгкая',
    },
    normal: {
        cols: 20,
        rows: 20,
        baseSpeed: 220,
        minSpeed: 100,
        speedIncrement: 6,
        label: 'Средняя',
    },
    hard: {
        cols: 25,
        rows: 25,
        baseSpeed: 170,
        minSpeed: 70,
        speedIncrement: 5,
        label: 'Сложная',
    },
};

export const SCORE_PER_FOOD = 10;
export const LEVEL_UP_SCORE = 50;
export const SNAKE_START_LENGTH = 3;
export const HIGH_SCORE_KEY = 'snake_high_score';
export const DIR_QUEUE_MAX = 3;
