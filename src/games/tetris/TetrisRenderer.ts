/**
 * TetrisRenderer — отрисовка доски тетриса, фигур, ghost, превью.
 *
 * Использует CanvasRenderer (общий canvas) + дополнительный canvas для превью.
 */

import type { CanvasRenderer } from '../../renderer/CanvasRenderer.js';
import {
    COLS, ROWS, HIDDEN_ROWS, TOTAL_ROWS, PREVIEW_CELL,
} from './TetrisConfig.js';
import type { ActivePiece } from './TetrisBoard.js';
import {
    TetrominoType,
    type ShapeMask,
    PIECE_COLORS,
    PIECE_BORDER,
    PIECE_HIGHLIGHT,
    getShape,
} from './Tetromino.js';

export class TetrisRenderer {
    private renderer: CanvasRenderer;
    private nextCanvas: HTMLCanvasElement | null = null;
    private holdCanvas: HTMLCanvasElement | null = null;
    private nextCtx: CanvasRenderingContext2D | null = null;
    private holdCtx: CanvasRenderingContext2D | null = null;

    constructor(renderer: CanvasRenderer) {
        this.renderer = renderer;
    }

    /** Установить canvas для превью next piece */
    setNextCanvas(canvas: HTMLCanvasElement): void {
        this.nextCanvas = canvas;
        this.nextCtx = canvas.getContext('2d');
    }

    /** Установить canvas для превью hold piece */
    setHoldCanvas(canvas: HTMLCanvasElement): void {
        this.holdCanvas = canvas;
        this.holdCtx = canvas.getContext('2d');
    }

    // ─── Очистка ────────────────────────────────────────

    clear(): void {
        this.renderer.clear();
    }

    /** Рассчитать размер ячейки и смещение доски под текущий canvas */
    private _getBoardLayout(w: number, h: number): {
        cellSize: number;
        offsetX: number;
        offsetY: number;
        boardW: number;
        boardH: number;
    } {
        const cellSize = Math.min(w / COLS, h / ROWS);
        const boardW = COLS * cellSize;
        const boardH = ROWS * cellSize;
        return {
            cellSize,
            offsetX: (w - boardW) / 2,
            offsetY: (h - boardH) / 2,
            boardW,
            boardH,
        };
    }

    // ─── Фон ────────────────────────────────────────────

    drawBackground(): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const { offsetX, offsetY, boardW, boardH } = this._getBoardLayout(w, h);

        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#111128';
        ctx.fillRect(offsetX, offsetY, boardW, boardH);

        ctx.strokeStyle = '#3a3a7a';
        ctx.lineWidth = 2;
        ctx.strokeRect(offsetX, offsetY, boardW, boardH);
    }

    // ─── Доска (установленные блоки) ────────────────────

    drawBoard(grid: number[][]): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const { cellSize, offsetX, offsetY, boardW, boardH } = this._getBoardLayout(w, h);

        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, boardW, boardH);
        ctx.clip();

        for (let r = HIDDEN_ROWS; r < TOTAL_ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const cell = grid[r][c];
                if (cell === 0) continue;

                const type = this._numToType(cell);
                if (!type) continue;

                const x = offsetX + c * cellSize;
                const y = offsetY + (r - HIDDEN_ROWS) * cellSize;
                this._drawBlock(ctx, type, x, y, cellSize);
            }
        }
        ctx.restore();
    }

    // ─── Активная фигура ────────────────────────────────

    drawPiece(piece: ActivePiece): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const layout = this._getBoardLayout(w, h);

        ctx.save();
        ctx.beginPath();
        ctx.rect(layout.offsetX, layout.offsetY, layout.boardW, layout.boardH);
        ctx.clip();
        this._drawShape(ctx, piece.type, piece.shape, piece.col, piece.row, layout);
        ctx.restore();
    }

    // ─── Ghost piece (полупрозрачная тень) ──────────────

    drawGhost(piece: ActivePiece, ghostRow: number): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const layout = this._getBoardLayout(w, h);

        ctx.save();
        ctx.beginPath();
        ctx.rect(layout.offsetX, layout.offsetY, layout.boardW, layout.boardH);
        ctx.clip();
        ctx.globalAlpha = 0.25;
        this._drawShape(ctx, piece.type, piece.shape, piece.col, ghostRow, layout, true);
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    // ─── Grid lines ─────────────────────────────────────

    drawGrid(): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const { cellSize, offsetX, offsetY, boardW, boardH } = this._getBoardLayout(w, h);

        ctx.strokeStyle = 'rgba(42, 42, 90, 0.6)';
        ctx.lineWidth = 0.5;

        for (let c = 0; c <= COLS; c++) {
            const x = offsetX + c * cellSize;
            ctx.beginPath();
            ctx.moveTo(x, offsetY);
            ctx.lineTo(x, offsetY + boardH);
            ctx.stroke();
        }
        for (let r = 0; r <= ROWS; r++) {
            const y = offsetY + r * cellSize;
            ctx.beginPath();
            ctx.moveTo(offsetX, y);
            ctx.lineTo(offsetX + boardW, y);
            ctx.stroke();
        }
    }

    // ─── Line clear animation ────────────────────────────

    /**
     * Анимация снятия линий — 3 фазы за 400ms.
     * @param lines индексы строк (абсолютные, в grid)
     * @param progress 0..1
     */
    drawClearAnimation(lines: number[], progress: number): void {
        const ctx = this.renderer.ctx;
        const w = this.renderer.width;
        const h = this.renderer.height;
        const { cellSize, offsetX, offsetY, boardW, boardH } = this._getBoardLayout(w, h);

        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, boardW, boardH);
        ctx.clip();

        const flashProgress = 0.35;   // 0..0.35 — flash (3 пульсации)
        const collapseStart = 0.35;   // 0.35..0.6 — collapse
        const fadeStart = 0.6;        // 0.6..1.0 — fade

        for (const row of lines) {
            const visibleRow = row - HIDDEN_ROWS;
            if (visibleRow < 0) continue;

            const y = offsetY + visibleRow * cellSize;

            if (progress < flashProgress) {
                // Фаза 1: Flash — мигание белым
                const t = progress / flashProgress;
                const flash = Math.sin(t * Math.PI * 3);
                const alpha = flash > 0 ? flash : 0;

                ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.6})`;
                ctx.fillRect(offsetX, y, boardW, cellSize);
            } else if (progress < collapseStart) {
                // Переход между flash и collapse
            } else if (progress < fadeStart) {
                // Фаза 2: Collapse — сжатие по горизонтали к центру
                const t = (progress - collapseStart) / (fadeStart - collapseStart);
                const scaleX = 1 - t;
                const centerX = offsetX + boardW / 2;

                ctx.fillStyle = `rgba(255, 255, 255, ${t * 0.5})`;
                const halfW = (boardW * scaleX) / 2;
                ctx.fillRect(centerX - halfW, y, halfW * 2, cellSize);
            } else {
                // Фаза 3: Fade — исчезновение
                const t = (progress - fadeStart) / (1 - fadeStart);
                const alpha = 1 - t;

                ctx.fillStyle = `rgba(200, 200, 255, ${alpha * 0.3})`;
                ctx.fillRect(offsetX, y, boardW, cellSize);
            }
        }

        ctx.restore();
    }

    // ─── Next piece preview ─────────────────────────────

    drawNextPiece(piece: ActivePiece): void {
        if (!this.nextCtx || !this.nextCanvas) return;
        const ctx = this.nextCtx;
        const canvas = this.nextCanvas;

        // Очистка
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const shape = getShape(piece.type, 0);
        this._drawPreviewShape(ctx, piece.type, shape, PREVIEW_CELL);
    }

    // ─── Hold piece preview ─────────────────────────────

    drawHoldPiece(heldType: TetrominoType | null): void {
        if (!this.holdCtx || !this.holdCanvas) return;
        const ctx = this.holdCtx;
        const canvas = this.holdCanvas;

        // Очистка
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (!heldType) return;

        const shape = getShape(heldType, 0);
        this._drawPreviewShape(ctx, heldType, shape, PREVIEW_CELL);
    }

    // ─── Privates ───────────────────────────────────────

    /** Отрисовать маску на доске */
    private _drawShape(
        ctx: CanvasRenderingContext2D,
        type: TetrominoType,
        shape: ShapeMask,
        col: number,
        row: number,
        layout: { cellSize: number; offsetX: number; offsetY: number },
        ghost: boolean = false,
    ): void {
        const { cellSize, offsetX, offsetY } = layout;
        for (let r = 0; r < shape.length; r++) {
            for (let c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;

                const gridR = row + r;
                if (gridR < HIDDEN_ROWS) continue;

                const x = offsetX + (col + c) * cellSize;
                const y = offsetY + (gridR - HIDDEN_ROWS) * cellSize;

                if (ghost) {
                    this._drawGhostBlock(ctx, type, x, y, cellSize);
                } else {
                    this._drawBlock(ctx, type, x, y, cellSize);
                }
            }
        }
    }

    /** Отрисовать один блок с 3D эффектом */
    private _drawBlock(
        ctx: CanvasRenderingContext2D,
        type: TetrominoType,
        x: number, y: number,
        size: number,
    ): void {
        const color = PIECE_COLORS[type];
        const border = PIECE_BORDER[type];
        const highlight = PIECE_HIGHLIGHT[type];
        const gap = Math.max(0.5, size * 0.04);
        const r = Math.max(1, size * 0.12);
        const shadow = Math.max(1, size * 0.13);

        ctx.fillStyle = color;
        this._roundRect(ctx, x + gap, y + gap, size - gap * 2, size - gap * 2, r);
        ctx.fill();

        ctx.fillStyle = border;
        this._roundRect(ctx, x + gap, y + size - gap - shadow, size - gap * 2, shadow, r * 0.5);
        ctx.fill();
        this._roundRect(ctx, x + size - gap - shadow, y + gap, shadow, size - gap * 2, r * 0.5);
        ctx.fill();

        ctx.fillStyle = highlight;
        const hlW = size * 0.4;
        const hlH = Math.max(1, size * 0.1);
        const hlBar = Math.max(1, size * 0.1);
        this._roundRect(ctx, x + gap + hlBar, y + gap + hlBar, hlW, hlH, 1);
        ctx.fill();
        this._roundRect(ctx, x + gap + hlBar, y + gap + hlBar, hlBar, size * 0.3, 1);
        ctx.fill();
    }

    /** Отрисовать ghost block (полупрозрачный контур) */
    private _drawGhostBlock(
        ctx: CanvasRenderingContext2D,
        type: TetrominoType,
        x: number, y: number,
        size: number,
    ): void {
        const color = PIECE_COLORS[type];
        const gap = Math.max(0.5, size * 0.04);

        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, size * 0.06);
        this._roundRect(ctx, x + gap, y + gap, size - gap * 2, size - gap * 2, Math.max(1, size * 0.12));
        ctx.stroke();
    }

    /** Отрисовать превью фигуры в маленьком canvas */
    private _drawPreviewShape(
        ctx: CanvasRenderingContext2D,
        type: TetrominoType,
        shape: ShapeMask,
        cellSize: number,
    ): void {
        // Определяем bounding box фигуры
        let minR = 4, maxR = 0, minC = 4, maxC = 0;
        for (let r = 0; r < shape.length; r++) {
            for (let c = 0; c < shape[r].length; c++) {
                if (shape[r][c]) {
                    minR = Math.min(minR, r);
                    maxR = Math.max(maxR, r);
                    minC = Math.min(minC, c);
                    maxC = Math.max(maxC, c);
                }
            }
        }
        const pieceW = (maxC - minC + 1) * cellSize;
        const pieceH = (maxR - minR + 1) * cellSize;
        const canvasW = ctx.canvas.width;
        const canvasH = ctx.canvas.height;

        const offsetX = (canvasW - pieceW) / 2;
        const offsetY = (canvasH - pieceH) / 2;

        for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
                if (!shape[r][c]) continue;
                const x = offsetX + (c - minC) * cellSize;
                const y = offsetY + (r - minR) * cellSize;
                this._drawBlock(ctx, type, x, y, cellSize);
            }
        }
    }

    /** Нарисовать закруглённый прямоугольник */
    private _roundRect(
        ctx: CanvasRenderingContext2D,
        x: number, y: number,
        w: number, h: number,
        r: number,
    ): void {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    /** Преобразовать число из grid обратно в TetrominoType */
    private _numToType(val: number): TetrominoType | null {
        const keys = Object.keys(TetrominoType).filter(k => isNaN(Number(k)));
        for (const key of keys) {
            const enumVal = (TetrominoType as Record<string, unknown>)[key];
            if (enumVal && (TetrominoType[key as keyof typeof TetrominoType] as unknown as number) === val) {
                return TetrominoType[key as keyof typeof TetrominoType];
            }
        }
        return null;
    }
}
