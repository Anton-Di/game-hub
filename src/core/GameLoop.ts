import { MasterLoop } from './MasterLoop.js';

const LOOP_ID = 'gameLoop';

/**
 * GameLoop — fixed-step accumulator, driven by MasterLoop.
 *
 * Usage:
 *   const loop = new GameLoop(1000 / 60);
 *   loop.onTick = () => { /* physics *\/ };
 *   loop.onRender = (alpha) => { /* draw *\/ };
 *   loop.start();
 *   loop.pause();  // полностью отписывается от rAF
 *   loop.resume();
 *   loop.stop();
 */
export class GameLoop {
    private lastTime = 0;
    private accumulator = 0;
    private subscribed = false;

    /** Fixed timestep in ms (e.g. 1000/60 ≈ 16.67) */
    public fixedDt: number;
    /** Called every fixed step for physics/logic */
    public onTick: (() => void) | null = null;
    /** Called every frame for rendering (alpha = interpolation 0..1) */
    public onRender: ((alpha: number) => void) | null = null;
    /** Called when the loop stops */
    public onStop: (() => void) | null = null;

    private _paused = false;
    public get paused(): boolean { return this._paused; }

    private _boundFrame = (timestamp: number, _delta: number): void => {
        this._tick(timestamp);
    };

    constructor(fixedDt: number = 1000 / 60) {
        this.fixedDt = fixedDt;
    }

    start(): void {
        this.stop();
        this._paused = false;
        this.lastTime = performance.now();
        this.accumulator = 0;
        this._subscribe();
    }

    stop(): void {
        this._unsubscribe();
        this.accumulator = 0;
        this.onStop?.();
    }

    pause(): void {
        this._paused = true;
        this._unsubscribe();
    }

    resume(): void {
        if (!this._paused) return;
        this._paused = false;
        this.lastTime = performance.now();
        this._subscribe();
    }

    private _subscribe(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        MasterLoop.subscribe(LOOP_ID, this._boundFrame);
    }

    private _unsubscribe(): void {
        if (!this.subscribed) return;
        this.subscribed = false;
        MasterLoop.unsubscribe(LOOP_ID);
    }

    private _tick(timestamp: number): void {
        const delta = Math.min(timestamp - this.lastTime, 100);
        this.lastTime = timestamp;

        if (delta > 0) {
            this.accumulator += delta;
            while (this.accumulator >= this.fixedDt) {
                this.onTick?.();
                this.accumulator -= this.fixedDt;
            }
        }

        const alpha = this.accumulator / this.fixedDt;
        this.onRender?.(alpha);
    }
}
