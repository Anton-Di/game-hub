export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type InputAction =
    | { type: 'dir'; dir: Direction }
    | { type: 'pause' }
    | { type: 'confirm' }
    | { type: 'back' }
    | { type: 'rotate' };

export type InputCallback = (action: InputAction) => void;

/**
 * InputManager — unified keyboard + touch input.
 *
 * - One global keydown listener (forwarded from Launcher)
 * - Touch/swipe detection on a target element
 * - Layout-independent WASD via e.code
 */
export class InputManager {
    private callback: InputCallback | null = null;
    private target: HTMLElement | null = null;

    // Touch state
    private touchStartX: number = 0;
    private touchStartY: number = 0;
    private readonly SWIPE_THRESHOLD: number = 20;

    // Bound handlers (for cleanup)
    private _boundTouchStart: (e: TouchEvent) => void;
    private _boundTouchEnd: (e: TouchEvent) => void;
    private _boundTouchMove: (e: TouchEvent) => void;

    constructor() {
        this._boundTouchStart = this._onTouchStart.bind(this);
        this._boundTouchMove = this._onTouchMove.bind(this);
        this._boundTouchEnd = this._onTouchEnd.bind(this);
    }

    /** Set the callback to receive input events */
    setCallback(cb: InputCallback | null): void {
        this.callback = cb;
    }

    /** Get the current callback (for syncing with GamepadManager) */
    getCallback(): InputCallback | null {
        return this.callback;
    }

    /** Bind touch events to a target element */
    bindTouch(element: HTMLElement): void {
        this.unbindTouch();
        this.target = element;
        element.addEventListener('touchstart', this._boundTouchStart, { passive: false });
        element.addEventListener('touchmove', this._boundTouchMove, { passive: false });
        element.addEventListener('touchend', this._boundTouchEnd, { passive: false });
    }

    /** Remove touch listeners */
    unbindTouch(): void {
        if (this.target) {
            this.target.removeEventListener('touchstart', this._boundTouchStart);
            this.target.removeEventListener('touchmove', this._boundTouchMove);
            this.target.removeEventListener('touchend', this._boundTouchEnd);
            this.target = null;
        }
    }

    /** Handle a keyboard event (called from Launcher) */
    handleKeyDown(e: KeyboardEvent): void {
        const key = e.key;
        const code = e.code;

        // Direction from e.key (character, layout-dependent)
        const dirFromKey: Record<string, Direction> = {
            'ArrowUp': 'UP',
            'ArrowDown': 'DOWN',
            'ArrowLeft': 'LEFT',
            'ArrowRight': 'RIGHT',
            'w': 'UP',      'W': 'UP',
            's': 'DOWN',    'S': 'DOWN',
            'a': 'LEFT',    'A': 'LEFT',
            'd': 'RIGHT',   'D': 'RIGHT',
        };
        // Direction from e.code (physical key, layout-independent)
        const dirFromCode: Record<string, Direction> = {
            'ArrowUp': 'UP',
            'ArrowDown': 'DOWN',
            'ArrowLeft': 'LEFT',
            'ArrowRight': 'RIGHT',
            'KeyW': 'UP',
            'KeyA': 'LEFT',
            'KeyS': 'DOWN',
            'KeyD': 'RIGHT',
        };

        const dir = dirFromKey[key] || dirFromCode[code];
        if (dir) {
            e.preventDefault();
            this.callback?.({ type: 'dir', dir });
            return;
        }

        // Pause: Space / P
        if (key === ' ' || code === 'Space' || key === 'p' || key === 'P') {
            e.preventDefault();
            this.callback?.({ type: 'pause' });
            return;
        }

        // Confirm: Enter
        if (key === 'Enter') {
            e.preventDefault();
            this.callback?.({ type: 'confirm' });
            return;
        }

        // Back: Escape
        if (key === 'Escape') {
            e.preventDefault();
            this.callback?.({ type: 'back' });
            return;
        }
    }

    // ─── Touch handlers ────────────────────────────────

    private _onTouchStart(e: TouchEvent): void {
        const touch = e.touches[0];
        this.touchStartX = touch.clientX;
        this.touchStartY = touch.clientY;
    }

    private _onTouchMove(e: TouchEvent): void {
        e.preventDefault();
    }

    private _onTouchEnd(e: TouchEvent): void {
        const touch = e.changedTouches[0];
        const dx = touch.clientX - this.touchStartX;
        const dy = touch.clientY - this.touchStartY;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);

        if (Math.max(absDx, absDy) < this.SWIPE_THRESHOLD) return;

        let dir: Direction;
        if (absDx > absDy) {
            dir = dx > 0 ? 'RIGHT' : 'LEFT';
        } else {
            dir = dy > 0 ? 'DOWN' : 'UP';
        }

        this.callback?.({ type: 'dir', dir });
    }

    /** Remove all listeners */
    destroy(): void {
        this.unbindTouch();
        this.callback = null;
    }
}
