/**
 * OccupancyGrid — bitmap занятости клеток для O(1) occupy/free/spawn.
 * 0 = free, 1 = snake, 2 = food
 */
export class OccupancyGrid {
    private cells!: Uint8Array;
    /** Позиция клетки в freeList (-1 = не в списке) */
    private freePos!: Int16Array;
    private freeList: number[] = [];
    private cols = 0;
    private rows = 0;

    init(cols: number, rows: number, isOccupied?: (x: number, y: number) => boolean): void {
        this.cols = cols;
        this.rows = rows;
        const total = cols * rows;
        this.cells = new Uint8Array(total);
        this.freePos = new Int16Array(total);
        this.freePos.fill(-1);
        this.freeList = [];

        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const idx = y * cols + x;
                if (isOccupied?.(x, y)) {
                    this.cells[idx] = 1;
                } else {
                    this.freePos[idx] = this.freeList.length;
                    this.freeList.push(idx);
                }
            }
        }
    }

    get freeCount(): number {
        return this.freeList.length;
    }

    isOccupied(x: number, y: number): boolean {
        if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return true;
        return this.cells[y * this.cols + x] !== 0;
    }

    /** Занять клетку змейкой. O(1). */
    occupy(x: number, y: number): void {
        const idx = y * this.cols + x;
        if (this.cells[idx] === 1) return;
        if (this.cells[idx] === 0) {
            this._removeFromFree(idx);
        }
        this.cells[idx] = 1;
    }

    /** Освободить клетку (хвост змейки). O(1). */
    free(x: number, y: number): void {
        const idx = y * this.cols + x;
        if (this.cells[idx] !== 1) return;
        this.cells[idx] = 0;
        this.freePos[idx] = this.freeList.length;
        this.freeList.push(idx);
    }

    /** Случайная свободная клетка для еды. O(1). */
    randomFree(): { x: number; y: number } | null {
        if (this.freeList.length === 0) return null;
        const pick = (Math.random() * this.freeList.length) | 0;
        const idx = this.freeList[pick];
        this._removeFromFree(idx);
        this.cells[idx] = 2;
        return { x: idx % this.cols, y: (idx / this.cols) | 0 };
    }

    private _removeFromFree(idx: number): void {
        const fi = this.freePos[idx];
        if (fi < 0) return;
        const last = this.freeList.length - 1;
        const moved = this.freeList[last];
        this.freeList[fi] = moved;
        this.freePos[moved] = fi;
        this.freeList.pop();
        this.freePos[idx] = -1;
    }
}
