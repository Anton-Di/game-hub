/**
 * MasterLoop — единый requestAnimationFrame для всего приложения.
 * Вместо 3+ независимых rAF-циклов один master tick.
 */
type FrameCallback = (timestamp: number, delta: number) => void;

class MasterLoopClass {
    private callbacks = new Map<string, FrameCallback>();
    private rafId: number | null = null;
    private lastTime = 0;
    private _hidden = false;

    /** Подписаться на кадр. Автоматически запускает rAF если нужно. */
    subscribe(id: string, cb: FrameCallback): void {
        this.callbacks.set(id, cb);
        this._ensureRunning();
    }

    /** Отписаться. Останавливает rAF если подписчиков не осталось. */
    unsubscribe(id: string): void {
        this.callbacks.delete(id);
        if (this.callbacks.size === 0) {
            this._stopRaf();
        }
    }

    get subscriberCount(): number {
        return this.callbacks.size;
    }

    /** Приостановить все callback-и (вкладка скрыта). */
    setHidden(hidden: boolean): void {
        this._hidden = hidden;
        if (hidden) {
            this._stopRaf();
        } else {
            this._ensureRunning();
        }
    }

    private _ensureRunning(): void {
        if (this._hidden || this.rafId !== null || this.callbacks.size === 0) return;
        this.lastTime = performance.now();
        this.rafId = requestAnimationFrame((t) => this._loop(t));
    }

    private _stopRaf(): void {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    private _loop = (timestamp: number): void => {
        this.rafId = null;

        if (this._hidden || this.callbacks.size === 0) return;

        const delta = Math.min(timestamp - this.lastTime, 100);
        this.lastTime = timestamp;

        for (const cb of this.callbacks.values()) {
            cb(timestamp, delta);
        }

        this.rafId = requestAnimationFrame(this._loop);
    };
}

export const MasterLoop = new MasterLoopClass();

// Page Visibility — не крутить rAF когда вкладка скрыта
if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        MasterLoop.setHidden(document.hidden);
    });
}
