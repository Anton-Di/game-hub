/**
 * Tetromino — 7 фигур с SRS (Super Rotation System).
 *
 * Каждая фигура представлена маской 4×4.
 * 4 состояния вращения: 0°, R (90° по ЧС), 2 (180°), L (270° по ЧС).
 * Wall kick таблицы для SRS (offset data).
 */

/** Типы тетрамино */
export enum TetrominoType {
    I = 'I',
    O = 'O',
    T = 'T',
    S = 'S',
    Z = 'Z',
    J = 'J',
    L = 'L',
}

/** Маска фигуры 4×4 (1 = блок есть, 0 = пусто) */
export type ShapeMask = number[][];

/** Все 4 состояния вращения фигуры */
export type RotationStates = [ShapeMask, ShapeMask, ShapeMask, ShapeMask];

/** Цвет фигуры в HEX */
export const PIECE_COLORS: Record<TetrominoType, string> = {
    [TetrominoType.I]: '#00f0f0', // циан
    [TetrominoType.O]: '#f0f000', // жёлтый
    [TetrominoType.T]: '#a000f0', // фиолетовый
    [TetrominoType.S]: '#00f000', // зелёный
    [TetrominoType.Z]: '#f00000', // красный
    [TetrominoType.J]: '#0000f0', // синий
    [TetrominoType.L]: '#f0a000', // оранжевый
};

/** Цвет обводки блока (более тёмный оттенок) */
export const PIECE_BORDER: Record<TetrominoType, string> = {
    [TetrominoType.I]: '#009999',
    [TetrominoType.O]: '#999900',
    [TetrominoType.T]: '#660099',
    [TetrominoType.S]: '#009900',
    [TetrominoType.Z]: '#990000',
    [TetrominoType.J]: '#000099',
    [TetrominoType.L]: '#996600',
};

/** Цвет блика блока (более светлый оттенок) */
export const PIECE_HIGHLIGHT: Record<TetrominoType, string> = {
    [TetrominoType.I]: '#66ffff',
    [TetrominoType.O]: '#ffff66',
    [TetrominoType.T]: '#cc66ff',
    [TetrominoType.S]: '#66ff66',
    [TetrominoType.Z]: '#ff6666',
    [TetrominoType.J]: '#6666ff',
    [TetrominoType.L]: '#ffcc66',
};

/**
 * Формы всех 7 тетрамино по SRS.
 * Каждый массив — [rotation0, rotationR, rotation2, rotationL]
 * где rotation — матрица 4×4.
 */

// ──────── I ────────
const I_SHAPES: RotationStates = [
    // 0°
    [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ],
    // R (90° по ЧС)
    [
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
    ],
    // 2 (180°)
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
    ],
    // L (270° по ЧС)
    [
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
    ],
];

// ──────── O ────────
const O_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
    ],
];

// ──────── T ────────
const T_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [1, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 0],
        [0, 1, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 0, 0],
    ],
];

// ──────── S ────────
const S_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [1, 1, 0, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 1, 0],
        [0, 0, 1, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [1, 1, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 0, 0],
    ],
];

// ──────── Z ────────
const Z_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 1, 0],
        [0, 1, 1, 0],
        [0, 1, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 1, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [1, 1, 0, 0],
        [1, 0, 0, 0],
    ],
];

// ──────── J ────────
const J_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 0],
        [0, 0, 1, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [1, 1, 0, 0],
    ],
];

// ──────── L ────────
const L_SHAPES: RotationStates = [
    [
        [0, 0, 0, 0],
        [0, 0, 1, 0],
        [1, 1, 1, 0],
        [0, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 1, 0],
    ],
    [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
    ],
    [
        [0, 0, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
    ],
];

/** Карта всех фигур по типу */
export const ALL_SHAPES: Record<TetrominoType, RotationStates> = {
    [TetrominoType.I]: I_SHAPES,
    [TetrominoType.O]: O_SHAPES,
    [TetrominoType.T]: T_SHAPES,
    [TetrominoType.S]: S_SHAPES,
    [TetrominoType.Z]: Z_SHAPES,
    [TetrominoType.J]: J_SHAPES,
    [TetrominoType.L]: L_SHAPES,
};

/** Все типы в порядке bag randomizer */
export const ALL_TYPES: TetrominoType[] = [
    TetrominoType.I,
    TetrominoType.O,
    TetrominoType.T,
    TetrominoType.S,
    TetrominoType.Z,
    TetrominoType.J,
    TetrominoType.L,
];

// ════════════════════════════════════════════════════════════
//  SRS Wall Kick Tables
// ════════════════════════════════════════════════════════════

/**
 * Тип Wall Kick смещения: [dx, dy]
 * dx — вправо (положительное) / влево (отрицательное)
 * dy — вверх (отрицательное, т.к. row 0 = верх) / вниз (положительное)
 */
export type KickOffset = [number, number];

/** 5 попыток wall kick для каждого перехода вращения */
export type KickTable = [KickOffset, KickOffset, KickOffset, KickOffset, KickOffset];

/** Все 4 перехода вращения: 0→R, R→2, 2→L, L→0 */
export type FullKickTable = [KickTable, KickTable, KickTable, KickTable];

/**
 * Wall kick таблица для J, L, S, T, Z (стандартная SRS).
 * Индекс = fromRotation (0,1,2,3), each = [5 kick offsets].
 *
 * Тест 0:  (0, 0) — без смещения (всегда пробуется первым)
 * Тест 1-4: смещения
 */
export const JLSTZ_KICKS: FullKickTable = [
    // 0 → R
    [
        [ 0,  0],
        [-1,  0],
        [-1,  1],
        [ 0, -2],
        [-1, -2],
    ],
    // R → 2
    [
        [ 0,  0],
        [ 1,  0],
        [ 1, -1],
        [ 0,  2],
        [ 1,  2],
    ],
    // 2 → L
    [
        [ 0,  0],
        [ 1,  0],
        [ 1,  1],
        [ 0, -2],
        [ 1, -2],
    ],
    // L → 0
    [
        [ 0,  0],
        [-1,  0],
        [-1, -1],
        [ 0,  2],
        [-1,  2],
    ],
];

/**
 * Wall kick таблица для I-фигуры.
 */
export const I_KICKS: FullKickTable = [
    // 0 → R
    [
        [ 0,  0],
        [-2,  0],
        [ 1,  0],
        [-2, -1],
        [ 1,  2],
    ],
    // R → 2
    [
        [ 0,  0],
        [-1,  0],
        [ 2,  0],
        [-1,  2],
        [ 2, -1],
    ],
    // 2 → L
    [
        [ 0,  0],
        [ 2,  0],
        [-1,  0],
        [ 2,  1],
        [-1, -2],
    ],
    // L → 0
    [
        [ 0,  0],
        [ 1,  0],
        [-2,  0],
        [ 1, -2],
        [-2,  1],
    ],
];

/**
 * Получить wall kick таблицу для типа фигуры.
 */
export function getKicks(type: TetrominoType): FullKickTable {
    if (type === TetrominoType.I) return I_KICKS;
    // У O нет вращения, коллизия проверяется всегда
    return JLSTZ_KICKS;
}

/**
 * Получить маску фигуры для заданного типа и состояния вращения.
 */
export function getShape(type: TetrominoType, rotation: number): ShapeMask {
    const states = ALL_SHAPES[type];
    return states[rotation % 4];
}

// ════════════════════════════════════════════════════════════
//  Bag Randomizer (7-bag система)
// ════════════════════════════════════════════════════════════

/**
 * BagRandomizer — генерирует последовательность фигур,
 * используя стандартный 7-bag shuffle.
 *
 * Каждый мешок содержит ровно одну фигуру каждого типа,
 * перемешанную случайным образом.
 */
export class BagRandomizer {
    private bag: TetrominoType[] = [];
    private index: number = 0;

    /** Взять следующую фигуру из мешка (автоматически пополняет bag) */
    next(): TetrominoType {
        if (this.index >= this.bag.length) {
            this._refill();
        }
        return this.bag[this.index++];
    }

    /** Посмотреть следующую фигуру без извлечения */
    peek(): TetrominoType {
        if (this.index >= this.bag.length) {
            this._refill();
        }
        return this.bag[this.index];
    }

    /** Сбросить bag (для новой игры) */
    reset(): void {
        this.bag = [];
        this.index = 0;
    }

    private _refill(): void {
        // Создаём новый мешок из 7 типов
        const newBag = [...ALL_TYPES];
        // Перемешиваем Fisher-Yates
        for (let i = newBag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newBag[i], newBag[j]] = [newBag[j], newBag[i]];
        }
        this.bag = newBag;
        this.index = 0;
    }
}
