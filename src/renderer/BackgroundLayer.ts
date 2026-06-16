/**
 * BackgroundLayer — статичный фон (градиент + сетка) в одном offscreen canvas.
 * Один drawImage() за кадр вместо fillRect + drawImage.
 */
export class BackgroundLayer {
    private cache: HTMLCanvasElement | null = null;
    private lastSize = 0;
    private lastCols = 0;
    private lastRows = 0;

    draw(
        ctx: CanvasRenderingContext2D,
        size: number,
        cols: number,
        rows: number,
    ): void {
        if (size <= 0 || cols <= 0 || rows <= 0) return;

        if (this._needsRebuild(size, cols, rows)) {
            this._build(size, cols, rows);
        }

        ctx.drawImage(this.cache!, 0, 0);
    }

    invalidate(): void {
        this.cache = null;
    }

    private _needsRebuild(size: number, cols: number, rows: number): boolean {
        return (
            !this.cache ||
            this.lastSize !== size ||
            this.lastCols !== cols ||
            this.lastRows !== rows
        );
    }

    private _build(size: number, cols: number, rows: number): void {
        const cellSize = size / cols;

        this.cache = document.createElement('canvas');
        this.cache.width = size;
        this.cache.height = size;
        this.lastSize = size;
        this.lastCols = cols;
        this.lastRows = rows;

        const c = this.cache.getContext('2d')!;

        // Radial gradient background
        const bgGrad = c.createRadialGradient(
            size / 2, size / 2, 0,
            size / 2, size / 2, size / 2,
        );
        bgGrad.addColorStop(0, '#16163a');
        bgGrad.addColorStop(1, '#0c0c20');
        c.fillStyle = bgGrad;
        c.fillRect(0, 0, size, size);

        const w = cols * cellSize;
        const h = rows * cellSize;

        // Grid lines — batched paths
        c.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        c.lineWidth = 0.5;

        c.beginPath();
        for (let i = 0; i <= cols; i++) {
            const x = i * cellSize;
            c.moveTo(x, 0);
            c.lineTo(x, h);
        }
        c.stroke();

        c.beginPath();
        for (let i = 0; i <= rows; i++) {
            const y = i * cellSize;
            c.moveTo(0, y);
            c.lineTo(w, y);
        }
        c.stroke();

        // Checkerboard
        c.fillStyle = 'rgba(255, 255, 255, 0.015)';
        for (let y = 0; y < rows; y++) {
            const startX = (y % 2 === 0) ? 0 : 1;
            for (let x = startX; x < cols; x += 2) {
                c.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
            }
        }
    }
}
