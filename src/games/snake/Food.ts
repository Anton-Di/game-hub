import { OccupancyGrid } from '../../core/OccupancyGrid.js';

/**
 * FoodSpawner — управляет позицией еды через OccupancyGrid (O(1) spawn).
 */
export class FoodSpawner {
    private _food: { x: number; y: number } | null = null;

    get food(): { x: number; y: number } | null {
        return this._food;
    }

    /** Spawn food at a random free cell. Returns true if placed. */
    spawn(grid: OccupancyGrid): boolean {
        const pos = grid.randomFree();
        if (!pos) {
            this._food = null;
            return false;
        }
        this._food = pos;
        return true;
    }

    reset(): void {
        this._food = null;
    }
}
