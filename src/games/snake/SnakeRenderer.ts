import { CanvasRenderer } from '../../renderer/CanvasRenderer.js';
import { BackgroundLayer } from '../../renderer/BackgroundLayer.js';
import { lerp } from '../../core/math.js';
import { Dir, DIR_VEC, type DifficultyConfig } from './SnakeConfig.js';
import { Snake } from './Snake.js';
import { ParticleSystem } from '../../renderer/ParticleSystem.js';

/** Pre-rendered food sprite size (px) */
const FOOD_SPRITE_SIZE = 32;

/**
 * SnakeRenderer — optimized canvas rendering for the snake game.
 *
 * Optimizations:
 * - BackgroundLayer: gradient + grid in one offscreen blit
 * - Pre-computed segment colors (updated only on growth)
 * - Pre-rendered food sprite (no per-frame gradients)
 * - No shadowBlur (expensive GPU op)
 * - Batched particle draw
 */
export class SnakeRenderer {
    private renderer: CanvasRenderer;
    private background: BackgroundLayer;
    private particles: ParticleSystem;
    private foodSprite: HTMLCanvasElement | null = null;

    private segmentColors: string[] = [];
    private lastSnakeLength = 0;

    /** Cached roundRect availability */
    private hasRoundRect: boolean;

    constructor(renderer: CanvasRenderer) {
        this.renderer = renderer;
        this.background = new BackgroundLayer();
        this.particles = new ParticleSystem(30);
        this.hasRoundRect = typeof (CanvasRenderingContext2D.prototype as any).roundRect === 'function';
        this._buildFoodSprite();
    }

    get ctx(): CanvasRenderingContext2D {
        return this.renderer.ctx;
    }

    spawnEffect(gx: number, gy: number): void {
        this.particles.spawn(gx, gy);
    }

    invalidateCaches(): void {
        this.background.invalidate();
    }

    drawBackground(cfg: DifficultyConfig): void {
        this.background.draw(this.ctx, this.renderer.width, cfg.cols, cfg.rows);
    }

    drawSnake(snake: Snake, _cols: number, cellSize: number): void {
        const ctx = this.ctx;
        this._ensureColors(snake);

        const pad = cellSize * 0.08;
        const radius = cellSize * 0.25;
        const hasNativeRound = this.hasRoundRect;

        snake.forEach((gx, gy, i) => {
            const color = this.segmentColors[i];
            if (!color) return;
            const x = gx * cellSize + pad;
            const y = gy * cellSize + pad;
            const w = cellSize - pad * 2;
            const h = cellSize - pad * 2;

            ctx.fillStyle = color;
            if (hasNativeRound) {
                ctx.beginPath();
                (ctx as any).roundRect(x, y, w, h, radius);
                ctx.fill();
            } else {
                this._roundRect(x, y, w, h, radius);
                ctx.fill();
            }
        });

        if (snake.length > 0) {
            this._drawEyes(snake, cellSize);
        }
    }

    drawFood(food: { x: number; y: number } | null, pulse: number, cellSize: number): void {
        if (!food || !this.foodSprite) return;
        const ctx = this.ctx;

        const pulseFactor = Math.sin(pulse) * 0.12 + 1;
        const size = cellSize * 0.7 * pulseFactor;
        const fx = food.x * cellSize + (cellSize - size) / 2;
        const fy = food.y * cellSize + (cellSize - size) / 2;

        ctx.drawImage(this.foodSprite, fx, fy, size, size);
    }

    drawParticles(cellSize: number): void {
        this.particles.draw(this.ctx, cellSize);
    }

    updateParticles(): void {
        this.particles.update();
    }

    clearParticles(): void {
        this.particles.clear();
    }

    // ─── Privates ───────────────────────────────────

    private _buildFoodSprite(): void {
        const s = FOOD_SPRITE_SIZE;
        const cvs = document.createElement('canvas');
        cvs.width = s;
        cvs.height = s;
        const c = cvs.getContext('2d')!;
        const cx = s / 2;
        const cy = s / 2;
        const r = s * 0.38;

        // Soft glow (static, baked into sprite)
        const glow = c.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 1.8);
        glow.addColorStop(0, 'rgba(255, 50, 80, 0.4)');
        glow.addColorStop(1, 'rgba(255, 50, 80, 0)');
        c.fillStyle = glow;
        c.fillRect(0, 0, s, s);

        // Main circle
        const grad = c.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 0, cx, cy, r);
        grad.addColorStop(0, '#ff6677');
        grad.addColorStop(0.5, '#ff3355');
        grad.addColorStop(1, '#cc1144');
        c.fillStyle = grad;
        c.beginPath();
        c.arc(cx, cy, r, 0, Math.PI * 2);
        c.fill();

        // Highlight
        c.fillStyle = 'rgba(255, 255, 255, 0.25)';
        c.beginPath();
        c.arc(cx - r * 0.25, cy - r * 0.25, r * 0.25, 0, Math.PI * 2);
        c.fill();

        this.foodSprite = cvs;
    }

    private _ensureColors(snake: Snake): void {
        if (snake.length === this.lastSnakeLength && this.segmentColors.length === snake.length) {
            return;
        }
        this.lastSnakeLength = snake.length;
        this.segmentColors = [];
        snake.forEach((_x, _y, i) => {
            const t = snake.length > 1 ? i / (snake.length - 1) : 0;
            const r = Math.round(lerp(0, 30, t));
            const g = Math.round(lerp(255, 180, t));
            const b = Math.round(lerp(136, 80, t));
            this.segmentColors.push(`rgb(${r},${g},${b})`);
        });
    }

    private _drawEyes(snake: Snake, cellSize: number): void {
        const ctx = this.ctx;
        const headX = snake.headX * cellSize + cellSize / 2;
        const headY = snake.headY * cellSize + cellSize / 2;
        const eyeSize = cellSize * 0.1;
        const eyeOffset = cellSize * 0.22;
        const vec = DIR_VEC[snake.direction];

        let ex1: number, ey1: number, ex2: number, ey2: number;

        if (snake.direction === Dir.RIGHT || snake.direction === Dir.LEFT) {
            ex1 = headX + vec.x * eyeOffset - eyeOffset * 0.6;
            ey1 = headY - eyeOffset;
            ex2 = headX + vec.x * eyeOffset + eyeOffset * 0.6;
            ey2 = headY + eyeOffset;
        } else {
            ex1 = headX - eyeOffset;
            ey1 = headY + vec.y * eyeOffset - eyeOffset * 0.6;
            ex2 = headX + eyeOffset;
            ey2 = headY + vec.y * eyeOffset + eyeOffset * 0.6;
        }

        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex1, ey1, eyeSize, 0, Math.PI * 2);
        ctx.arc(ex2, ey2, eyeSize, 0, Math.PI * 2);
        ctx.fill();

        const pupilSize = eyeSize * 0.55;
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(ex1 + vec.x * pupilSize * 0.3, ey1 + vec.y * pupilSize * 0.3, pupilSize, 0, Math.PI * 2);
        ctx.arc(ex2 + vec.x * pupilSize * 0.3, ey2 + vec.y * pupilSize * 0.3, pupilSize, 0, Math.PI * 2);
        ctx.fill();
    }

    private _roundRect(x: number, y: number, w: number, h: number, r: number): void {
        const ctx = this.ctx;
        r = Math.min(r, w / 2, h / 2);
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
}
