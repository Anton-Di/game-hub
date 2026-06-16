/**
 * Generic object pool — reuses objects to reduce GC pressure.
 *
 * Usage:
 *   const pool = new ObjectPool(() => new Particle());
 *   const p = pool.acquire();
 *   // ... use p ...
 *   pool.release(p);
 */
export class ObjectPool<T> {
    private pool: T[] = [];
    private factory: () => T;
    private reset: (obj: T) => void;
    private maxSize: number;

    constructor(
        factory: () => T,
        reset: (obj: T) => void = () => {},
        maxSize: number = 50,
    ) {
        this.factory = factory;
        this.reset = reset;
        this.maxSize = maxSize;
    }

    /** Get an object from the pool or create a new one */
    acquire(): T {
        const obj = this.pool.pop();
        if (obj) return obj;
        return this.factory();
    }

    /** Return an object to the pool */
    release(obj: T): void {
        this.reset(obj);
        if (this.pool.length < this.maxSize) {
            this.pool.push(obj);
        }
    }

    /** Pre-populate the pool with N objects */
    preAllocate(count: number): void {
        for (let i = 0; i < count; i++) {
            this.pool.push(this.factory());
        }
    }

    /** Clear the pool */
    clear(): void {
        this.pool.length = 0;
    }

    get size(): number {
        return this.pool.length;
    }
}
