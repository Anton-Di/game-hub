/**
 * TetrisBoard — логика доски 10×20 (с 2 скрытыми рядами сверху).
 *
 * - Сетка, коллизии, очистка линий
 * - T-spin детекция (3-corner rule)
 * - Hold piece
 * - Ghost piece
 */

import {
    COLS, HIDDEN_ROWS, TOTAL_ROWS,
    SCORE_TABLE, TSPIN_SCORE,
    LOCK_DELAY, LOCK_DELAY_MAX_RESETS,
} from './TetrisConfig.js';
import {
    TetrominoType,
    type ShapeMask,
    getShape,
    getKicks,
    BagRandomizer,
} from './Tetromino.js';

/** Результат очистки линий */
export interface LineClearInfo {
    linesCleared: number;
    isTSpin: boolean;
    tSpinType: 'none' | 'single' | 'double' | 'triple';
    score: number;
}

/** Активная фигура */
export interface ActivePiece {
    type: TetrominoType;
    rotation: number;   // 0, 1, 2, 3
    row: number;        // Y позиция левого верхнего угла 4×4 маски
    col: number;        // X позиция левого верхнего угла 4×4 маски
    shape: ShapeMask;   // текущая маска (кэш)
}

/** Состояние hold */
export interface HoldState {
    type: TetrominoType | null;
    locked: boolean;    // true = hold уже использован в этом ходу
}

export class TetrisBoard {
    /** Сетка: TOTAL_ROWS × COLS, 0 = пусто, 1..7 = тип фигуры */
    grid: number[][] = [];

    /** Текущая активная фигура */
    current: ActivePiece | null = null;

    /** Следующая фигура (из bag) */
    next: ActivePiece | null = null;

    /** Hold состояние */
    hold: HoldState = { type: null, locked: false };

    /** Счёт */
    score = 0;
    /** Текущий уровень (0-based) */
    level = 0;
    /** Сколько линий очищено всего */
    totalLines = 0;

    /** Флаг окончания игры */
    gameOver = false;

    /** Callback: вызывается перед очисткой строк (для анимации) */
    onLinesClearing: ((lines: number[]) => void) | null = null;

    /** Callback: вызывается после очистки строк (для звуков) */
    onLinesCleared: ((info: LineClearInfo) => void) | null = null;

    /** Bag randomizer */
    private bag: BagRandomizer;

    /** Был ли T-spin (устанавливается при успешном вращении T) */
    private _lastRotatedWasT = false;

    /** Lock delay состояние */
    private _lockTimer = 0;
    private _lockResets = 0;
    private _isLocking = false;     // фигура на земле, таймер запущен

    constructor() {
        this.bag = new BagRandomizer();
        this._initGrid();
    }

    // ─── Инициализация ──────────────────────────────────

    private _initGrid(): void {
        this.grid = [];
        for (let r = 0; r < TOTAL_ROWS; r++) {
            this.grid.push(new Array(COLS).fill(0));
        }
    }

    /** Полная перезагрузка для новой игры */
    reset(): void {
        this._initGrid();
        this.current = null;
        this.next = null;
        this.hold = { type: null, locked: false };
        this.score = 0;
        this.level = 0;
        this.totalLines = 0;
        this.gameOver = false;
        this.bag.reset();
        this._lastRotatedWasT = false;
        this._resetLock();
        // Спавним первую фигуру
        this.next = this._createPiece(this.bag.next());
        this._spawnNext();
    }

    // ─── Спавн ──────────────────────────────────────────

    /** Создать ActivePiece из типа (row=-1 для скрытой зоны) */
    private _createPiece(type: TetrominoType): ActivePiece {
        const shape = getShape(type, 0);
        return {
            type,
            rotation: 0,
            row: -1,       // начнёт в скрытой зоне
            col: Math.floor((COLS - shape[0].length) / 2),
            shape,
        };
    }

    /** Переместить next → current и создать новый next */
    private _spawnNext(): boolean {
        if (!this.next) return false;
        this.current = this.next;
        this.current.row = HIDDEN_ROWS - 1; // появится на 1-2 строкe скрытой зоны
        this.hold.locked = false;
        this._lastRotatedWasT = false;
        this._resetLock();

        // Проверка коллизии при спавне
        if (this._collides(this.current.shape, this.current.row, this.current.col)) {
            this.gameOver = true;
            return false;
        }

        this.next = this._createPiece(this.bag.next());
        return true;
    }

    /** Сброс lock delay состояния */
    private _resetLock(): void {
        this._lockTimer = 0;
        this._lockResets = 0;
        this._isLocking = false;
    }

    // ─── Проверка коллизий ──────────────────────────────

    /** Проверить, не выходит ли маска за границы или не пересекается ли с блоками */
    _collides(shape: ShapeMask, row: number, col: number): boolean {
        for (let r = 0; r < shape.length; r++) {
            for (let c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;
                const gridR = row + r;
                const gridC = col + c;
                // Выход за левую/правую/нижнюю границу
                if (gridC < 0 || gridC >= COLS || gridR >= TOTAL_ROWS) return true;
                // Верхняя граница разрешена (можно быть выше доски)
                if (gridR < 0) continue;
                // Проверка занятости клетки
                if (this.grid[gridR][gridC] !== 0) return true;
            }
        }
        return false;
    }

    // ─── Движение ───────────────────────────────────────

    /** Сдвинуть текущую фигуру влево */
    moveLeft(): boolean {
        if (!this.current || this.gameOver) return false;
        const { shape, row, col } = this.current;
        if (!this._collides(shape, row, col - 1)) {
            this.current.col--;
            this._onMoved();
            return true;
        }
        return false;
    }

    /** Сдвинуть текущую фигуру вправо */
    moveRight(): boolean {
        if (!this.current || this.gameOver) return false;
        const { shape, row, col } = this.current;
        if (!this._collides(shape, row, col + 1)) {
            this.current.col++;
            this._onMoved();
            return true;
        }
        return false;
    }

    /** Сдвинуть вниз на 1 (soft drop). Возвращает true, если успешно */
    moveDown(): boolean {
        if (!this.current || this.gameOver) return false;
        const { shape, row, col } = this.current;
        if (!this._collides(shape, row + 1, col)) {
            this.current.row++;
            this._onMoved();
            return true;
        }
        // Не может двинуться вниз → приземлилась
        if (this._isLocking) {
            // Уже в lock delay — проверяем, превышен ли лимит
            // Всё равно размещаем, lock delay не бесконечный
        }
        return false;
    }

    /** Hard drop — мгновенное падение. Возвращает кол-во пройденных строк */
    hardDrop(): number {
        if (!this.current || this.gameOver) return 0;
        let dropped = 0;
        const { shape, row, col } = this.current;
        while (!this._collides(shape, row + dropped + 1, col)) {
            dropped++;
        }
        this.current.row += dropped;
        this._placePiece();
        return dropped;
    }

    // ─── Вращение (SRS) ─────────────────────────────────

    /** Повернуть фигуру по ЧС с SRS wall kicks */
    rotate(): boolean {
        if (!this.current || this.gameOver) return false;
        if (this.current.type === TetrominoType.O) return false; // O не вращается

        const oldRot = this.current.rotation;
        const newRot = (oldRot + 1) % 4;
        const newShape = getShape(this.current.type, newRot);
        const kicks = getKicks(this.current.type);

        // Выбираем таблицу kicks для перехода oldRot → newRot
        const kickTable = kicks[oldRot];

        for (let i = 0; i < kickTable.length; i++) {
            const [dx, dy] = kickTable[i];
            const newRow = this.current.row - dy; // В SRS dy положительно = вниз
            const newCol = this.current.col + dx;
            if (!this._collides(newShape, newRow, newCol)) {
                this.current.shape = newShape;
                this.current.rotation = newRot;
                this.current.row = newRow;
                this.current.col = newCol;
                this._lastRotatedWasT = this.current.type === TetrominoType.T;
                this._onMoved();
                return true;
            }
        }
        return false;
    }

    // ─── Ghost piece ────────────────────────────────────

    /** Позиция ghost piece (строка, на которой фигура приземлится) */
    getGhostRow(): number {
        if (!this.current) return 0;
        const { shape, row, col } = this.current;
        let ghostRow = row;
        while (!this._collides(shape, ghostRow + 1, col)) {
            ghostRow++;
        }
        return ghostRow;
    }

    // ─── Событие движения ───────────────────────────────

    private _onMoved(): void {
        if (this._isLocking) {
            // Обновляем таймер lock delay при движении
            this._lockTimer = 0;
            this._lockResets++;
            if (this._lockResets >= LOCK_DELAY_MAX_RESETS) {
                // Превышен лимит — размещаем фигуру
                this._placePiece();
            }
        }
    }

    // ─── Размещение фигуры ──────────────────────────────

    /** Разместить текущую фигуру на доску */
    private _placePiece(): void {
        if (!this.current) return;
        const { shape, row, col, type } = this.current;

        // Записываем блоки на доску
        for (let r = 0; r < shape.length; r++) {
            for (let c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;
                const gridR = row + r;
                const gridC = col + c;
                if (gridR >= HIDDEN_ROWS && gridR < TOTAL_ROWS && gridC >= 0 && gridC < COLS) {
                    this.grid[gridR][gridC] = TetrominoType[type] as unknown as number;
                }
            }
        }

        // Проверка T-spin
        const lastRotWasT = this._lastRotatedWasT;
        this._lastRotatedWasT = false;

        // Очистка линий
        const clearInfo = this._clearLines(lastRotWasT);

        // Начисление очков
        if (clearInfo.score > 0) {
            this.score += clearInfo.score;
            this.totalLines += clearInfo.linesCleared;
            // Повышение уровня
            const newLevel = Math.floor(this.totalLines / 10);
            if (newLevel > this.level) {
                this.level = newLevel;
            }
            // Callback для звуков (после обновления уровня)
            this.onLinesCleared?.(clearInfo);
        }

        this._resetLock();

        // Спавн следующей фигуры
        if (!this._spawnNext()) {
            // game over
        }
    }

    // ─── Очистка линий + T-spin ─────────────────────────

    /**
     * Найти и удалить полные линии.
     * Возвращает информацию о очищенных линиях и T-spin.
     */
    private _clearLines(wasTSpinAttempt: boolean): LineClearInfo {
        const fullRows: number[] = [];

        for (let r = HIDDEN_ROWS; r < TOTAL_ROWS; r++) {
            if (this.grid[r].every(cell => cell !== 0)) {
                fullRows.push(r);
            }
        }

        if (fullRows.length === 0) {
            return { linesCleared: 0, isTSpin: false, tSpinType: 'none', score: 0 };
        }

        // Проверка T-spin
        let isTSpin = false;
        let tSpinType: LineClearInfo['tSpinType'] = 'none';

        if (wasTSpinAttempt && this.current?.type === TetrominoType.T) {
            isTSpin = this._detectTSpin();
            if (isTSpin) {
                if (fullRows.length === 1) tSpinType = 'single';
                else if (fullRows.length === 2) tSpinType = 'double';
                else if (fullRows.length === 3) tSpinType = 'triple';
                // T-spin с 4 линиями невозможно (T-фигура занимает 3 клетки)
            }
        }

        // Вызываем callback перед удалением (для анимации)
        this.onLinesClearing?.([...fullRows]);

        // Удаляем полные строки
        // splice + unshift в паре сохраняют индексы остальных строк,
        // поэтому порядок ascending корректен
        for (const row of fullRows) {
            this.grid.splice(row, 1);
            this.grid.unshift(new Array(COLS).fill(0));
        }

        // Расчёт очков
        const baseScore = SCORE_TABLE[fullRows.length] || 0;
        const levelMultiplier = Math.max(1, this.level);
        let score: number;

        if (isTSpin && tSpinType !== 'none') {
            const tspinMultiplier = TSPIN_SCORE[fullRows.length] || 0;
            score = tspinMultiplier * levelMultiplier;
        } else {
            score = baseScore * levelMultiplier;
        }

        return {
            linesCleared: fullRows.length,
            isTSpin,
            tSpinType,
            score,
        };
    }

    /**
     * T-spin detection: 3-corner rule.
     * Проверяет 4 диагональных угла от центра T-фигуры.
     */
    private _detectTSpin(): boolean {
        if (!this.current) return false;
        const { row, col } = this.current;

        // 4 угла bounding box фигуры (3×3 для T)
        // T занимает клетки (1,0), (0,1), (1,1), (2,1) в rotation 0
        // Corners: (col,row), (col+2,row), (col,row+2), (col+2,row+2)
        const corners: [number, number][] = [
            [col, row],
            [col + 2, row],
            [col, row + 2],
            [col + 2, row + 2],
        ];

        let filled = 0;
        for (const [cx, cy] of corners) {
            if (this._isOccupied(cy, cx)) filled++;
        }

        return filled >= 3;
    }

    /** Проверить, занята ли клетка (стена или блок) */
    private _isOccupied(r: number, c: number): boolean {
        // За границами — считаем занятым (стена)
        if (c < 0 || c >= COLS) return true;
        if (r >= TOTAL_ROWS) return true;
        // Выше доски — не занято
        if (r < 0) return false;
        return this.grid[r][c] !== 0;
    }

    // ─── Hold piece ─────────────────────────────────────

    /** Обменять текущую фигуру с hold. Возвращает true, если успешно */
    holdPiece(): boolean {
        if (!this.current || this.gameOver) return false;
        if (this.hold.locked) return false; // hold lock — нельзя дважды

        this._lastRotatedWasT = false;
        this._resetLock();

        const currentType = this.current.type;

        if (this.hold.type !== null) {
            // В hold уже есть фигура — обмениваем
            const holdType = this.hold.type;
            this.hold.type = currentType;
            this.current = this._createPiece(holdType);
            this.current.row = HIDDEN_ROWS - 1;
        } else {
            // Hold пуст — текущая уходит в hold, спавним следующую
            this.hold.type = currentType;
            if (!this._spawnNext()) {
                return false;
            }
        }

        this.hold.locked = true;
        return true;
    }

    // ─── Lock delay tick ────────────────────────────────

    /** Обновить lock delay таймер (вызывать каждый tick) */
    updateLockDelay(dt: number): void {
        if (!this.current || this.gameOver || this._isLocking === false) return;

        this._lockTimer += dt;
        if (this._lockTimer >= LOCK_DELAY) {
            this._placePiece();
        }
    }

    /** Проверить, должна ли фигура начать lock delay */
    checkLockDelay(): void {
        if (!this.current || this.gameOver || this._isLocking) return;

        const { shape, row, col } = this.current;
        if (this._collides(shape, row + 1, col)) {
            // Фигура на земле — запускаем lock delay
            this._isLocking = true;
            this._lockTimer = 0;
        }
    }

    /** Принудительно разместить фигуру (для hard drop и game over) */
    forcePlace(): void {
        if (this.current && !this.gameOver) {
            this._placePiece();
        }
    }

    /** Проверить, активен ли lock delay */
    get isLocking(): boolean {
        return this._isLocking;
    }
}
