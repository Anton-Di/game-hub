import { ObjectPool } from '../core/ObjectPool.js';

interface RingParticle {
    x: number;
    y: number;
    life: number;
    maxLife: number;
}

const MAX_LIFE = 1.0;
const DECAY_RATE = 0.03;

/**
 * ParticleSystem — eat-effect rings with object pool.
 * Batched draw: one save/restore, no shadowBlur.
 */
export class ParticleSystem {
    private pool: ObjectPool<RingParticle>;
    private active: RingParticle[] = [];
    private maxActive: number;

    constructor(maxActive: number = 30) {
        this.maxActive = maxActive;
        this.pool = new ObjectPool<RingParticle>(
            () => ({ x: 0, y: 0, life: MAX_LIFE, maxLife: MAX_LIFE }),
            (p) => { p.life = 0; },
            maxActive,
        );
    }

    spawn(gx: number, gy: number): void {
        if (this.active.length >= this.maxActive) {
            const oldest = this.active.shift()!;
            this.pool.release(oldest);
        }
        const p = this.pool.acquire();
        p.x = gx;
        p.y = gy;
        p.life = MAX_LIFE;
        p.maxLife = MAX_LIFE;
        this.active.push(p);
    }

    update(): void {
        for (let i = this.active.length - 1; i >= 0; i--) {
            const p = this.active[i];
            p.life -= DECAY_RATE;
            if (p.life <= 0) {
                this.active.splice(i, 1);
                this.pool.release(p);
            }
        }
    }

    draw(ctx: CanvasRenderingContext2D, cellSize: number): void {
        if (this.active.length === 0) return;

        ctx.save();
        ctx.strokeStyle = '#00ff88';
        ctx.lineWidth = 2;

        for (const p of this.active) {
            const cx = p.x * cellSize + cellSize / 2;
            const cy = p.y * cellSize + cellSize / 2;
            const radius = cellSize * 0.5 * (1 - p.life / p.maxLife);
            ctx.globalAlpha = (p.life / p.maxLife) * 0.6;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.globalAlpha = 1;
        ctx.restore();
    }

    clear(): void {
        for (const p of this.active) {
            this.pool.release(p);
        }
        this.active.length = 0;
    }
}
