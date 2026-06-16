import { Logger, type LoggerInstance } from '../../logger/Logger.js';
import { Dir, DIR_VEC, SNAKE_START_LENGTH } from './SnakeConfig.js';

/**
 * Snake — body logic using flat Int8Array for cache-friendly storage.
 *
 * Body data: [x0, y0, x1, y1, x2, y2, ...]
 * Head is at index 0 (x0, y0).
 */
export class Snake {
    private data: Int8Array;
    private _length: number;
    private log: LoggerInstance;

    /** Current direction (enum) */
    direction: Dir = Dir.RIGHT;

    /** Direction queue for buffered input */
    private dirQueue: Dir[] = [];

    /** Whether the snake is growing this tick */
    growing: boolean = false;

    constructor(maxLength: number = 200) {
        this.data = new Int8Array(maxLength * 2);
        this._length = 0;
        this.log = Logger.module('Snake');
    }

    /** Initialize snake at center of grid */
    init(cols: number, rows: number): void {
        const cx = Math.floor(cols / 2);
        const cy = Math.floor(rows / 2);

        this._length = SNAKE_START_LENGTH;
        for (let i = 0; i < SNAKE_START_LENGTH; i++) {
            this.data[i * 2]     = cx - i;
            this.data[i * 2 + 1] = cy;
        }

        this.direction = Dir.RIGHT;
        this.dirQueue = [];
        this.growing = false;
    }

    /** Head X coordinate */
    get headX(): number { return this.data[0]; }
    /** Head Y coordinate */
    get headY(): number { return this.data[1]; }
    /** Current body length */
    get length(): number { return this._length; }

    /** Get position of segment at index */
    getSegment(index: number): { x: number; y: number } {
        return { x: this.data[index * 2], y: this.data[index * 2 + 1] };
    }

    /** Iterate over all segments */
    forEach(fn: (x: number, y: number, index: number) => void): void {
        for (let i = 0; i < this._length; i++) {
            fn(this.data[i * 2], this.data[i * 2 + 1], i);
        }
    }

    /** Buffer a direction change (queue-based input) */
    pushDirection(dir: Dir): void {
        if (this.dirQueue.length >= 3) return;

        const lastDir = this.dirQueue.length > 0
            ? this.dirQueue[this.dirQueue.length - 1]
            : this.direction;

        if (dir !== this._opposite(lastDir)) {
            this.dirQueue.push(dir);
        }
    }

    /** Resolve next direction from queue */
    resolveDirection(): void {
        while (this.dirQueue.length > 0) {
            const dir = this.dirQueue.shift()!;
            if (dir !== this._opposite(this.direction)) {
                this.direction = dir;
                break;
            }
        }
    }

    /** Get head position after applying current direction */
    nextHeadPos(): { x: number; y: number } {
        const vec = DIR_VEC[this.direction];
        return {
            x: this.headX + vec.x,
            y: this.headY + vec.y,
        };
    }

    /**
     * Move the snake: insert new head, optionally remove tail.
     * Returns the removed tail position (for FoodSpawner), or null.
     *
     * After shifting all segments right by 1:
     *   - New head at index 0
     *   - Old tail (at _length-1 before shift) ends up at index _length
     *   - We keep _length unchanged (the tail is outside the valid range)
     * When growing: increment _length, no tail removed.
     */
    move(newHeadX: number, newHeadY: number): { x: number; y: number } | null {
        // Shift all segments right by 1
        for (let i = this._length; i > 0; i--) {
            this.data[i * 2]     = this.data[(i - 1) * 2];
            this.data[i * 2 + 1] = this.data[(i - 1) * 2 + 1];
        }

        // New head at position 0
        this.data[0] = newHeadX;
        this.data[1] = newHeadY;

        let removed: { x: number; y: number } | null = null;

        if (this.growing) {
            this._length++;
            this.growing = false;
            // No tail removed when growing
        } else {
            // After shift, old tail (at _length-1 before) is now at index _length
            // We keep __length unchanged so index _length is outside valid range
            if (this._length > 0) {
                const tailIdx = this._length;
                removed = {
                    x: this.data[tailIdx * 2],
                    y: this.data[tailIdx * 2 + 1],
                };
            }
        }

        this.log.debug(`move: head=(${newHeadX},${newHeadY}) len=${this._length}`);
        return removed;
    }

    /** Check if position collides with any body segment */
    collidesWithSelf(x: number, y: number, ignoreHead: boolean = true): boolean {
        const start = ignoreHead ? 1 : 0;
        for (let i = start; i < this._length; i++) {
            if (this.data[i * 2] === x && this.data[i * 2 + 1] === y) {
                return true;
            }
        }
        return false;
    }

    /** Check if position is occupied by any segment */
    occupies(x: number, y: number): boolean {
        for (let i = 0; i < this._length; i++) {
            if (this.data[i * 2] === x && this.data[i * 2 + 1] === y) {
                return true;
            }
        }
        return false;
    }

    /** Reset to initial state */
    reset(): void {
        this._length = 0;
        this.dirQueue = [];
        this.growing = false;
    }

    private _opposite(dir: Dir): Dir {
        switch (dir) {
            case Dir.UP:    return Dir.DOWN;
            case Dir.DOWN:  return Dir.UP;
            case Dir.LEFT:  return Dir.RIGHT;
            case Dir.RIGHT: return Dir.LEFT;
        }
    }
}
