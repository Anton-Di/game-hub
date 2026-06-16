/**
 * CanvasRenderer — manages a single <canvas> element.
 * Handles DPR-aware sizing, resizing, and clearing.
 */
export class CanvasRenderer {
    readonly canvas: HTMLCanvasElement;
    readonly ctx: CanvasRenderingContext2D;
    private _width = 0;
    private _height = 0;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Cannot get 2D context');
        this.ctx = ctx;
    }

    /** Resize canvas to match CSS size, accounting for devicePixelRatio */
    resize(): void {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = rect.width;
        const h = rect.height;
        if (w === 0 || h === 0) return;

        if (w !== this._width || h !== this._height) {
            this.canvas.width = w * dpr;
            this.canvas.height = h * dpr;
            this.canvas.style.width = w + 'px';
            this.canvas.style.height = h + 'px';
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            this._width = w;
            this._height = h;
        }
    }

    get width(): number { return this._width; }
    get height(): number { return this._height; }
    get dpr(): number { return window.devicePixelRatio || 1; }

    clear(): void {
        this.ctx.clearRect(0, 0, this._width, this._height);
    }
}
