/**
 * GamepadManager — подключение геймпада через Gamepad API.
 *
 * - Опрос геймпада через requestAnimationFrame (без setInterval)
 * - Dead zone 0.3 для аналоговых стиков
 * - Edge detection (действие только при нажатии, не при удержании)
 * - D-Pad + левый стик → направление
 * - Кнопки: A/Start → confirm, B/Back → back, X → rotate, Start → pause
 * - User gesture retry: после клика/клавиши делает 20 попыток опроса
 * - Hot-plug: сканирует все слоты getGamepads() каждый кадр
 * - Приоритет ввода: клавиатура сбрасывает геймпад, и наоборот
 * - Работает через тот же InputCallback, что и InputManager
 */
import { type InputCallback, type Direction } from './InputManager.js';
import type { InputManager } from './InputManager.js';
import { MasterLoop } from './MasterLoop.js';
import { Logger, type LoggerInstance } from '../logger/Logger.js';

const GAMEPAD_LOOP_ID = 'gamepad';

/** Источник последнего ввода */
type InputSource = 'keyboard' | 'gamepad';

export class GamepadManager {
    /** Собственный callback (если InputManager не передан) */
    private callback: InputCallback | null = null;
    private inputManager: InputManager | null = null;
    private active: boolean = false;
    private running: boolean = false;
    private subscribed = false;

    /** Текущий подключённый геймпад (индекс) */
    private gamepadIndex: number = -1;

    /** Предыдущее состояние кнопок для edge detection */
    private prevButtons: boolean[] = [];

    private log: LoggerInstance;

    /** Счётчик кадров */
    private _pollFrames: number = 0;

    /** Dead zone для аналоговых осей */
    static readonly DEAD_ZONE = 0.3;

    /** Минимальный интервал между повторными confirm/back/pause (ms) */
    static readonly BUTTON_COOLDOWN = 250;

    /** Времена последнего срабатывания confirm/back/pause (для debounce) */
    private lastConfirm: number = 0;
    private lastBack: number = 0;
    private lastPause: number = 0;
    private lastRotate: number = 0;
    /** Время последнего срабатывания направления (для repeat D-Pad) */
    private lastDirTime: number = 0;
    /** Направление, которое было обработано в прошлом кадре (для debounce D-Pad) */
    private lastDir: Direction | null = null;
    /** Интервал repeat для D-Pad при удержании (ms) */
    static readonly DIR_REPEAT_INTERVAL = 250;

    // ─── Приоритет ввода ────────────────────────

    /** Источник последнего ввода */
    private lastInputSource: InputSource = 'keyboard';
    /** Время последнего ввода с любого источника */
    private lastInputTime: number = 0;
    /** Сколько ms геймпад игнорируется после клавиатуры */
    static readonly KEYBOARD_PRIORITY_WINDOW = 500;
    /** Сколько ms клавиатура игнорируется после геймпада */
    static readonly GAMEPAD_PRIORITY_WINDOW = 300;

    /** Слушатель клавиатуры для отслеживания источника ввода */
    private _boundKeydown: (e: KeyboardEvent) => void;

    // ─── User gesture aggressive retry ──────────

    /** Была ли попытка user gesture (чтобы не спамить) */
    private _gestureAttempted: boolean = false;
    /** Таймаут для повторных попыток */
    private _gestureRetryTimer: ReturnType<typeof setTimeout> | null = null;
    /** Количество оставшихся попыток в агрессивном ретрае */
    private _gestureRetriesLeft: number = 0;

    constructor() {
        this.log = Logger.module('Gamepad');
        this._boundKeydown = this._onKeydown.bind(this);
    }

    /** Установить callback для получения InputAction */
    setCallback(cb: InputCallback | null): void {
        this.callback = cb;
    }

    /**
     * Привязать InputManager — callback будет читаться динамически.
     * Позволяет GamepadManager автоматически подхватывать callback,
     * который игра устанавливает через input.setCallback().
     */
    setInputManager(im: InputManager | null): void {
        this.inputManager = im;
    }

    /** Сбросить приоритет ввода — разрешить геймпаду сразу отправлять действия */
    resetInputPriority(): void {
        this.lastInputSource = 'gamepad';
        this.lastInputTime = 0;
    }

    /** Получить актуальный callback (из InputManager или собственный) */
    private _getEffectiveCallback(): InputCallback | null {
        if (this.inputManager) {
            return this.inputManager.getCallback();
        }
        return this.callback;
    }

    /** Начать прослушивание геймпадов */
    start(): void {
        if (this.running) return;
        this.running = true;

        // Слушать подключение/отключение
        window.addEventListener('gamepadconnected', this._onConnectEvent);
        window.addEventListener('gamepaddisconnected', this._onDisconnectEvent);

        // Слушать клавиатуру для приоритета ввода
        document.addEventListener('keydown', this._boundKeydown);

        // Принудительное сканирование после клика/клавиши
        document.addEventListener('keydown', this._onUserGesture, { once: true });
        document.addEventListener('mousedown', this._onUserGesture, { once: true });
        document.addEventListener('touchstart', this._onUserGesture, { once: true });

        this._startPolling();

        this.log.debug('GamepadManager started');
    }

    /** Остановить всё */
    stop(): void {
        this.running = false;
        this._stopPolling();
        this._clearGestureRetry();
        window.removeEventListener('gamepadconnected', this._onConnectEvent);
        window.removeEventListener('gamepaddisconnected', this._onDisconnectEvent);
        document.removeEventListener('keydown', this._boundKeydown);
        this.gamepadIndex = -1;
        this.prevButtons = [];
        this.active = false;
        this._gestureAttempted = false;
    }

    // ─── Приоритет ввода ────────────────────────

    private _onKeydown(_e: KeyboardEvent): void {
        this.lastInputSource = 'keyboard';
        this.lastInputTime = performance.now();
    }

    /** Может ли геймпад отправлять ввод? (приоритет клавиатуры) */
    private _canSendGamepadInput(): boolean {
        if (this.lastInputSource === 'keyboard') {
            const elapsed = performance.now() - this.lastInputTime;
            return elapsed > GamepadManager.KEYBOARD_PRIORITY_WINDOW;
        }
        return true;
    }

    /** Вызвать callback от имени геймпада */
    private _sendGamepadAction(action: Parameters<InputCallback>[0]): void {
        this.lastInputSource = 'gamepad';
        this.lastInputTime = performance.now();
        const cb = this._getEffectiveCallback();
        if (cb) cb(action);
    }

    // ─── События подключения ───────────────────────

    private _onConnectEvent = (e: GamepadEvent): void => {
        this.log.debug('gamepadconnected', { id: e.gamepad.id, index: e.gamepad.index });
        this._onConnected(e.gamepad.index);
        this._startPolling();
    };

    private _onDisconnectEvent = (e: GamepadEvent): void => {
        this.log.debug('gamepaddisconnected', { index: e.gamepad.index });
        if (e.gamepad.index === this.gamepadIndex) {
            this.gamepadIndex = -1;
            this.prevButtons = [];
            this.active = false;
        }
    };

    /**
     * User gesture — принудительное сканирование.
     *
     * Chrome на Linux требует user gesture (click/keydown) перед тем,
     * как navigator.getGamepads() вернёт не-null значения.
     * Если геймпад был подключён до загрузки страницы, одного вызова
     * может не хватить — делаем агрессивный retry (20 попыток по 100ms).
     */
    private _onUserGesture = (): void => {
        if (this.gamepadIndex >= 0) return; // уже нашли
        if (this._gestureAttempted) return;  // уже пробовали

        this._gestureAttempted = true;
        this.log.debug('User gesture — forcing gamepad scan');

        // Немедленная попытка
        this._tryDetectGamepad('immediate');

        // Если не нашли — агрессивный retry
        if (this.gamepadIndex < 0 && this.running) {
            this._gestureRetriesLeft = 20;
            this._scheduleGestureRetry();
        }

        // В любом случае перерегистрировать gamepadconnected (Chrome может
        // задиспатчить его после user gesture)
        if (this.running) {
            window.removeEventListener('gamepadconnected', this._onConnectEvent);
            window.addEventListener('gamepadconnected', this._onConnectEvent);
        }
    };

    /** Запланировать следующую попытку обнаружения */
    private _scheduleGestureRetry(): void {
        if (!this.running || this._gestureRetriesLeft <= 0 || this.gamepadIndex >= 0) return;

        this._gestureRetriesLeft--;
        this._gestureRetryTimer = setTimeout(() => {
            this._gestureRetryTimer = null;
            this._tryDetectGamepad(`retry(${20 - this._gestureRetriesLeft}/20)`);
            if (this.gamepadIndex < 0 && this._gestureRetriesLeft > 0) {
                this._scheduleGestureRetry();
            }
        }, 100);
    }

    private _clearGestureRetry(): void {
        if (this._gestureRetryTimer !== null) {
            clearTimeout(this._gestureRetryTimer);
            this._gestureRetryTimer = null;
        }
        this._gestureRetriesLeft = 0;
    }

    /** Попытаться обнаружить геймпад через getGamepads() */
    private _tryDetectGamepad(context: string): void {
        try {
            const gamepads = navigator.getGamepads?.() ?? [];
            for (let i = 0; i < gamepads.length; i++) {
                const gp = gamepads[i];
                if (gp && gp.id) {
                    this._onConnected(i);
                    this.log.debug(`Gamepad detected (${context})`, { id: gp.id, index: i });
                    this._clearGestureRetry();
                    return;
                }
            }
            if (context !== 'immediate' && import.meta.env.DEV) {
                this.log.debug(`Gamepad not found (${context})`, { retriesLeft: this._gestureRetriesLeft });
            }
        } catch (err) {
            this.log.warn(`getGamepads() threw (${context})`, err);
        }
    }

    private _onConnected(index: number): void {
        this.gamepadIndex = index;
        this.active = true;
        this.prevButtons = [];
        this.lastConfirm = 0;
        this.lastBack = 0;
        this.lastPause = 0;
        this.lastRotate = 0;
        this.lastDirTime = 0;
        this.lastDir = null;
    }

    // ─── Polling (MasterLoop) ─────────────────────

    private _boundPoll = (_timestamp: number, _delta: number): void => {
        try {
            this._poll();
        } catch (err) {
            this.log.error('Gamepad poll crashed', {
                message: err instanceof Error ? err.message : String(err),
            });
        }
    };

    private _startPolling(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        MasterLoop.subscribe(GAMEPAD_LOOP_ID, this._boundPoll);
    }

    private _stopPolling(): void {
        if (!this.subscribed) return;
        this.subscribed = false;
        MasterLoop.unsubscribe(GAMEPAD_LOOP_ID);
    }

    // ─── Опрос геймпада ──────────────────────────

    private _poll(): void {
        this._pollFrames++;

        const gamepads = this._safeGetGamepads();

        this._scanAllSlots(gamepads);

        // Если нет активного геймпада — выходим
        if (this.gamepadIndex < 0) return;

        const gp = gamepads[this.gamepadIndex];
        if (!gp) {
            this.log.debug('Gamepad lost (slot is null)');
            this._clearGestureRetry();
            this.gamepadIndex = -1;
            this.prevButtons = [];
            this.active = false;
            this._gestureAttempted = false;
            this._reRegisterGestureListeners();
            return;
        }

        // Проверка приоритета: если недавно была клавиатура — пропускаем ввод с геймпада
        if (!this._canSendGamepadInput()) return;

        // --- Направление ---
        const dir = this._readDirection(gp);

        if (dir) {
            const now = performance.now();
            const elapsed = now - this.lastDirTime;
            const isNew = dir !== this.lastDir;
            const isRepeat = !isNew && elapsed > GamepadManager.DIR_REPEAT_INTERVAL;

            if (isNew || isRepeat) {
                this.lastDir = dir;
                this.lastDirTime = now;
                this._sendGamepadAction({ type: 'dir', dir });
            }
        } else {
            this.lastDir = null;
        }

        // --- Кнопки (edge detection) ---
        const buttons = gp.buttons;
        if (!buttons) return;

        // A (index 0) → confirm
        if (this._buttonPressed(buttons, 0)) {
            const now = performance.now();
            if (now - this.lastConfirm > GamepadManager.BUTTON_COOLDOWN) {
                this.lastConfirm = now;
                this._sendGamepadAction({ type: 'confirm' });
            }
        }

        // B (index 1) → back
        if (this._buttonPressed(buttons, 1)) {
            const now = performance.now();
            if (now - this.lastBack > GamepadManager.BUTTON_COOLDOWN) {
                this.lastBack = now;
                this._sendGamepadAction({ type: 'back' });
            }
        }

        // X (индексы 2-3, зависит от геймпада) → rotate
        for (const idx of [2, 3]) {
            if (this._buttonPressed(buttons, idx)) {
                const now = performance.now();
                if (now - this.lastRotate > GamepadManager.BUTTON_COOLDOWN) {
                    this.lastRotate = now;
                    this._sendGamepadAction({ type: 'dir', dir: 'UP' });
                }
                break;
            }
        }

        // Start (index 9 — стандарт) или Button 7 (старые геймпады)
        if (this._buttonPressed(buttons, 9) || this._buttonPressed(buttons, 7)) {
            const now = performance.now();
            if (now - this.lastPause > GamepadManager.BUTTON_COOLDOWN) {
                this.lastPause = now;
                this._sendGamepadAction({ type: 'pause' });
            }
        }

        // Обновить prevButtons
        this._updatePrevButtons(buttons);
    }

    /** Безопасный вызов getGamepads() */
    private _safeGetGamepads(): (Gamepad | null)[] {
        try {
            return navigator.getGamepads?.() as (Gamepad | null)[] ?? [];
        } catch {
            return [];
        }
    }

    /** Сканировать ВСЕ слоты на наличие геймпада (hot-plug) */
    private _scanAllSlots(gamepads: (Gamepad | null)[]): void {
        let foundNew = false;

        for (let i = 0; i < gamepads.length; i++) {
            const gp = gamepads[i];
            if (!gp) continue;

            // Нашли первый геймпад
            if (this.gamepadIndex < 0) {
                this._onConnected(i);
                this.log.debug('Gamepad detected via poll scan', { id: gp.id, index: i });
                this._clearGestureRetry();
                foundNew = true;
                break;
            }

            // Если текущий геймпад пропал, а на другом слоте есть — переключаемся
            if (i !== this.gamepadIndex && !gamepads[this.gamepadIndex]) {
                this._onConnected(i);
                this.log.debug('Gamepad migrated to slot', { id: gp.id, index: i });
                this._clearGestureRetry();
                foundNew = true;
                break;
            }
        }

        // Если не нашли ничего, но gamepadIndex всё ещё >= 0 — проверим,
        // может он отключился (без события)
        if (!foundNew && this.gamepadIndex >= 0) {
            const current = gamepads[this.gamepadIndex];
            if (!current) {
                this.log.debug('Gamepad lost (slot empty in scan)');
                this.gamepadIndex = -1;
                this.prevButtons = [];
                this.active = false;
                this._gestureAttempted = false;
                this._reRegisterGestureListeners();
            }
        }
    }

    /** Перерегистрировать user gesture слушатели */
    private _reRegisterGestureListeners(): void {
        if (this.running) {
            document.addEventListener('keydown', this._onUserGesture, { once: true });
            document.addEventListener('mousedown', this._onUserGesture, { once: true });
            document.addEventListener('touchstart', this._onUserGesture, { once: true });
        }
    }

    // ─── Чтение направления ───────────────────────

    private _readDirection(gp: Gamepad): Direction | null {
        const buttons = gp.buttons;
        if (!buttons || !buttons.length) return null;

        // 1) D-Pad как кнопки (стандарт: 12-15)
        if (buttons.length > 12) {
            if (buttons[12]?.pressed) return 'UP';
            if (buttons[13]?.pressed) return 'DOWN';
            if (buttons[14]?.pressed) return 'LEFT';
            if (buttons[15]?.pressed) return 'RIGHT';
        }

        const axes = gp.axes;
        if (!axes || axes.length < 2) return null;

        // Вспомогательная функция для чтения направления из пары осей
        const dirFromAxes = (x: number, y: number): Direction | null => {
            const ax = Math.abs(x);
            const ay = Math.abs(y);
            if (ax > GamepadManager.DEAD_ZONE || ay > GamepadManager.DEAD_ZONE) {
                if (ax > ay) {
                    return x > 0 ? 'RIGHT' : 'LEFT';
                } else {
                    return y > 0 ? 'DOWN' : 'UP';
                }
            }
            return null;
        };

        // 2) D-Pad как оси (Linux: стандартно axis 6=X, 7=Y)
        if (axes.length >= 8) {
            const d = dirFromAxes(axes[6], axes[7]);
            if (d) return d;
        }

        // 3) Альтернативные оси D-Pad (4/5 — для некоторых геймпадов, НО не триггеры)
        // Триггеры обычно всегда -1 или 0, пропускаем если обе оси = -1 или обе = 1
        if (axes.length >= 6) {
            if (!(axes[4] === -1 && axes[5] === -1) && !(axes[4] === 1 && axes[5] === 1)) {
                const d = dirFromAxes(axes[4], axes[5]);
                if (d) return d;
            }
        }

        // 4) Правый стик (оси 2/3) — запасной вариант D-Pad
        if (axes.length >= 4) {
            const d = dirFromAxes(axes[2], axes[3]);
            if (d) return d;
        }

        // 5) Левый стик (ось 0 = X, ось 1 = Y)
        const d = dirFromAxes(axes[0], axes[1]);
        if (d) return d;

        return null;
    }

    // ─── Edge detection для кнопок ────────────────

    private _buttonPressed(buttons: readonly GamepadButton[], index: number): boolean {
        if (index >= buttons.length) return false;
        const btn = buttons[index];
        if (!btn) return false;
        const nowPressed = btn.pressed;
        const wasPressed = index < this.prevButtons.length ? this.prevButtons[index] : false;
        return nowPressed && !wasPressed;
    }

    private _updatePrevButtons(buttons: readonly GamepadButton[]): void {
        if (!buttons) return;
        for (let i = this.prevButtons.length; i < buttons.length; i++) {
            this.prevButtons.push(false);
        }
        for (let i = 0; i < buttons.length; i++) {
            this.prevButtons[i] = buttons[i]?.pressed ?? false;
        }
    }

    // ─── Публичные методы ─────────────────────────

    isActive(): boolean {
        return this.active;
    }

    getGamepadInfo(): string | null {
        if (this.gamepadIndex < 0) return null;
        try {
            const gamepads = navigator.getGamepads?.() ?? [];
            const gp = gamepads[this.gamepadIndex];
            return gp ? gp.id : null;
        } catch {
            return null;
        }
    }
}
