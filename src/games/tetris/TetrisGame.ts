/**
 * TetrisGame — главный класс игры Тетрис.
 *
 * GameContract:
 * - start() — показать стартовый экран
 * - destroy() — очистить всё
 * - handleKeyDown() — проброс клавиш
 *
 * Управление:
 *   ← / A    → move left
 *   → / D    → move right
 *   ↓ / S    → soft drop
 *   ↑ / W    → rotate CW
 *   Space    → hard drop
 *   P        → pause
 *   C / Shift → hold
 *   Escape   → back to menu
 *
 * Gamepad:
 *   D-Pad LEFT/RIGHT → move
 *   D-Pad DOWN       → soft drop
 *   D-Pad UP         → rotate
 *   X                → rotate
 *   Start / A        → hard drop
 *   B / Back         → menu
 *   LB / RB          → hold
 */

import { Logger, type LoggerInstance } from '../../logger/Logger.js';
import type { CanvasRenderer } from '../../renderer/CanvasRenderer.js';
import { GameLoop } from '../../core/GameLoop.js';
import { InputManager, type InputCallback } from '../../core/InputManager.js';
import type { GameContract, GameMeta } from '../../games/contract.js';
import { Storage } from '../../core/Storage.js';

import {
    SOFT_DROP_SCORE, HARD_DROP_SCORE,
    getDropSpeed,
    HIGH_SCORE_KEY, HIGH_LEVEL_KEY,
} from './TetrisConfig.js';
import { TetrisBoard } from './TetrisBoard.js';
import { TetrisRenderer } from './TetrisRenderer.js';
import { AudioManager } from '../../audio/AudioManager.js';
import type { SfxName } from '../../audio/TetrisSounds.js';

// ─── Состояния игры ─────────────────────────────────────

type TetrisState = 'start' | 'playing' | 'paused' | 'clearing' | 'gameover';

// ─── Game meta ───────────────────────────────────────────

export class TetrisGame implements GameContract {
    static meta: GameMeta = {
        id: 'tetris',
        name: 'Тетрис',
        icon: '🧱',
        desc: 'Классическая головоломка',
    };
    readonly meta = TetrisGame.meta;

    // Logger
    private log: LoggerInstance;

    // Core systems
    private renderer: CanvasRenderer;
    private input: InputManager;
    private loop: GameLoop;
    private storage: Storage;
    private board: TetrisBoard;
    private tRenderer: TetrisRenderer;

    // State
    private state: TetrisState = 'start';
    private highScore: number = 0;
    private highLevel: number = 0;

    // Gravity
    private dropTimer: number = 0;
    private currentDropSpeed: number = getDropSpeed(0);

    // Line clear animation
    private readonly CLEAR_ANIM_DURATION = 400; // ms
    private _animLines: number[] = [];
    private _animTimer: number = 0;

    // DOM refs
    private scoreEl!: HTMLElement;
    private highScoreEl!: HTMLElement;
    private levelEl!: HTMLElement;
    private linesEl!: HTMLElement;
    private finalScoreEl!: HTMLElement;
    private finalHighScoreEl!: HTMLElement;
    private finalLevelEl!: HTMLElement;
    private finalLinesEl!: HTMLElement;
    private startScreen!: HTMLElement;
    private gameoverScreen!: HTMLElement;
    private pauseOverlay!: HTMLElement;
    private startBtn!: HTMLElement;
    private restartBtn!: HTMLElement;
    private menuBtn!: HTMLElement;
    private _soundBtn!: HTMLButtonElement;

    // Bound handlers
    private _boundInput: InputCallback;
    private _boundResize: () => void;
    private _boundStart: () => void;
    private _boundRestart: () => void;
    private _boundMenu: () => void;
    private _boundKeydown: (e: KeyboardEvent) => void;

    /** Callback to return to menu */
    private _onBackToMenu: () => void;

    constructor(renderer: CanvasRenderer, input: InputManager, onBackToMenu?: () => void) {
        this.log = Logger.module('TetrisGame');
        this._onBackToMenu = onBackToMenu || (() => {});
        this.renderer = renderer;
        this.input = input;
        this.loop = new GameLoop(1000 / 60); // 60fps
        this.storage = new Storage();
        this.board = new TetrisBoard();
        this.tRenderer = new TetrisRenderer(renderer);

        this.highScore = this.storage.getInt(HIGH_SCORE_KEY);
        this.highLevel = this.storage.getInt(HIGH_LEVEL_KEY);

        // AudioManager init (lazy, safe to call multiple times)
        AudioManager.init();

        // Callback при очистке линий (для анимации)
        this.board.onLinesClearing = (lines) => {
            if (this.state !== 'playing') return;
            this._animLines = lines;
            this._animTimer = 0;
            this.state = 'clearing';
        };

        // Callback после очистки линий (для звуков)
        this.board.onLinesCleared = (info) => {
            if (info.linesCleared === 0) return;

            // T-spin звук
            if (info.isTSpin) {
                AudioManager.playSfx('tspin');
            } else {
                // clear1..clear4
                const name = `clear${info.linesCleared}` as SfxName;
                AudioManager.playSfx(name);
            }

            // Проверка повышения уровня
            const linesBefore = this.board.totalLines - info.linesCleared;
            const prevLevel = Math.floor(linesBefore / 10);
            if (this.board.level > prevLevel) {
                AudioManager.playSfx('levelup');
            }
        };

        // GameLoop callbacks
        this.loop.onTick = () => this._tick();
        this.loop.onRender = () => this._draw();
        this.loop.onStop = () => {};

        // Input callback
        this._boundInput = (action) => {
            if (this.state === 'start' || this.state === 'gameover') {
                if (action.type === 'confirm' || action.type === 'dir') {
                    this._startGame();
                } else if (action.type === 'back') {
                    this._goToMenu();
                }
                return;
            }

            if (this.state === 'paused') {
                if (action.type === 'pause') {
                    this._togglePause();
                } else if (action.type === 'back') {
                    this._goToMenu();
                }
                return;
            }

            // ─── playing ─────────────────────────────
            switch (action.type) {
                case 'dir':
                    switch (action.dir) {
                        case 'LEFT':
                            this.board.moveLeft();
                            AudioManager.playSfx('move');
                            break;
                        case 'RIGHT':
                            this.board.moveRight();
                            AudioManager.playSfx('move');
                            break;
                        case 'DOWN':
                            if (this.board.moveDown()) {
                                this.board.score += SOFT_DROP_SCORE;
                                AudioManager.playSfx('softdrop');
                            }
                            break;
                        case 'UP':
                            this.board.rotate();
                            AudioManager.playSfx('rotate');
                            break;
                    }
                    break;
                case 'confirm':
                    this.board.score += this.board.hardDrop() * HARD_DROP_SCORE;
                    AudioManager.playSfx('harddrop');
                    break;
                case 'rotate':
                    this.board.rotate();
                    AudioManager.playSfx('rotate');
                    break;
                case 'pause':
                    this._togglePause();
                    break;
                case 'back':
                    this._goToMenu();
                    break;
            }
        };

        // Резольвер для hold (Shift / C)
        this._boundKeydown = (e: KeyboardEvent) => {
            if (this.state !== 'playing') return;
            if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') {
                e.preventDefault();
                if (this.board.holdPiece()) {
                    AudioManager.playSfx('hold');
                }
            }
        };

        this._boundResize = () => this._onResize();
        this._boundStart = () => this._startGame();
        this._boundRestart = () => this._startGame();
        this._boundMenu = () => this._goToMenu();

        // Кэшируем DOM
        this._cacheDom();
        this._bindDomEvents();
    }

    /** GameContract.start() */
    start(): void {
        this.log.info('start()');
        this.renderer.resize();
        this.input.setCallback(this._boundInput);
        this._showStartScreen();

        // Синхронизировать иконку кнопки звука
        if (this._soundBtn) {
            const muted = AudioManager.isMuted();
            this._soundBtn.textContent = muted ? '🔇' : '🔊';
            this._soundBtn.classList.toggle('muted', muted);
        }
    }

    /** GameContract.destroy() */
    destroy(): void {
        this.log.info('destroy()');
        this.loop.stop();
        this.input.setCallback(null);
        this._unbindDomEvents();
        this.state = 'start';
    }

    /** GameContract.handleKeyDown (Launcher forwards keyboard events) */
    handleKeyDown(e: KeyboardEvent): void {
        this.input.handleKeyDown(e);
        // Hold key обрабатываем отдельно (не входит в InputAction)
        this._boundKeydown(e);
    }

    // ─── Private ────────────────────────────────────────

    private _cacheDom(): void {
        this.scoreEl = document.getElementById('tetris-score')!;
        this.highScoreEl = document.getElementById('tetris-high-score')!;
        this.levelEl = document.getElementById('tetris-level')!;
        this.linesEl = document.getElementById('tetris-lines')!;
        this.finalScoreEl = document.getElementById('tetris-final-score')!;
        this.finalHighScoreEl = document.getElementById('tetris-final-high-score')!;
        this.finalLevelEl = document.getElementById('tetris-final-level')!;
        this.finalLinesEl = document.getElementById('tetris-final-lines')!;

        this.startScreen = document.getElementById('tetris-start')!;
        this.gameoverScreen = document.getElementById('tetris-gameover')!;
        this.pauseOverlay = document.getElementById('tetris-pause')!;

        this.startBtn = document.getElementById('tetris-start-btn')!;
        this.restartBtn = document.getElementById('tetris-restart-btn')!;
        this.menuBtn = document.getElementById('tetris-menu-btn')!;

        // Превью canvas
        const nextCanvas = document.getElementById('tetris-next-canvas') as HTMLCanvasElement | null;
        const holdCanvas = document.getElementById('tetris-hold-canvas') as HTMLCanvasElement | null;
        if (nextCanvas) this.tRenderer.setNextCanvas(nextCanvas);
        if (holdCanvas) this.tRenderer.setHoldCanvas(holdCanvas);

        // Кнопка звука
        this._soundBtn = document.getElementById('tetris-sound-toggle') as HTMLButtonElement;
    }

    private _bindDomEvents(): void {
        window.addEventListener('resize', this._boundResize);
        this.startBtn.addEventListener('click', this._boundStart);
        this.restartBtn.addEventListener('click', this._boundRestart);
        this.menuBtn.addEventListener('click', this._boundMenu);
        if (this._soundBtn) {
            this._soundBtn.addEventListener('click', () => {
                const nowOn = AudioManager.toggle();
                this._soundBtn.textContent = nowOn ? '🔊' : '🔇';
                this._soundBtn.classList.toggle('muted', !nowOn);
            });
        }
    }

    private _unbindDomEvents(): void {
        window.removeEventListener('resize', this._boundResize);
        this.startBtn.removeEventListener('click', this._boundStart);
        this.restartBtn.removeEventListener('click', this._boundRestart);
        this.menuBtn.removeEventListener('click', this._boundMenu);
    }

    private _onResize(): void {
        this.renderer.resize();
        if (this.state === 'playing' || this.state === 'paused') {
            // Перерисовка
        } else if (this.state === 'start') {
            this._showStartScreen();
        }
    }

    // ─── Start screen ───────────────────────────────────

    private _showStartScreen(): void {
        this.loop.stop();
        this.state = 'start';
        this._hideAllOverlays();
        this.startScreen.classList.add('active');
        this.renderer.resize();
        this.tRenderer.clear();
        this.tRenderer.drawBackground();
    }

    // ─── Game start ─────────────────────────────────────

    private _startGame(): void {
        this.log.info('_startGame()');
        this.loop.stop();

        this.board.reset();
        this.currentDropSpeed = getDropSpeed(0);
        this.dropTimer = 0;
        this._animLines = [];
        this._animTimer = 0;

        this.renderer.resize();
        this._hideAllOverlays();
        this.state = 'playing';

        this.input.setCallback(this._boundInput);
        this.input.bindTouch(this.renderer.canvas);

        AudioManager.startMusic();

        this.loop.start();
    }

    // ─── Game loop tick ─────────────────────────────────

    private _tick(): void {
        if (this.state === 'clearing') {
            this._animTimer += this.loop.fixedDt;
            if (this._animTimer >= this.CLEAR_ANIM_DURATION) {
                // Анимация завершена
                this.state = 'playing';
                this._animLines = [];
                this._animTimer = 0;
            }
            // Всё равно рисуем (onRender вызывается всегда)
            return;
        }

        if (this.state !== 'playing') return;

        // Гравитация
        this.dropTimer += this.loop.fixedDt;
        if (this.dropTimer >= this.currentDropSpeed) {
            this.dropTimer = 0;
            this.board.moveDown();
        }

        // Lock delay
        this.board.checkLockDelay();
        this.board.updateLockDelay(this.loop.fixedDt);

        // Обновление скорости при повышении уровня
        const newSpeed = getDropSpeed(this.board.level);
        if (newSpeed !== this.currentDropSpeed) {
            this.currentDropSpeed = newSpeed;
        }

        // Проверка game over
        if (this.board.gameOver) {
            this._onGameOver();
            return;
        }

        // Обновление UI (каждые 10 тиков для производительности)
        this._updateUI();
    }

    // ─── Render ─────────────────────────────────────────

    private _draw(): void {
        if (this.state === 'start' || this.state === 'gameover') return;

        this.tRenderer.clear();
        this.tRenderer.drawBackground();
        this.tRenderer.drawGrid();
        this.tRenderer.drawBoard(this.board.grid);

        if (this.board.current && !this.board.gameOver) {
            // Ghost piece
            const ghostRow = this.board.getGhostRow();
            this.tRenderer.drawGhost(this.board.current, ghostRow);
            // Active piece
            this.tRenderer.drawPiece(this.board.current);
        }

        // Line clear animation (поверх всего, но под UI)
        if (this.state === 'clearing' && this._animLines.length > 0) {
            const progress = Math.min(this._animTimer / this.CLEAR_ANIM_DURATION, 1);
            this.tRenderer.drawClearAnimation(this._animLines, progress);
        }

        // Next piece preview
        if (this.board.next) {
            this.tRenderer.drawNextPiece(this.board.next);
        }

        // Hold piece preview
        this.tRenderer.drawHoldPiece(this.board.hold.type);
    }

    // ─── Pause ──────────────────────────────────────────

    private _togglePause(): void {
        if (this.state === 'playing') {
            this.state = 'paused';
            this.loop.pause();
            this.pauseOverlay.classList.add('active');
        } else if (this.state === 'paused') {
            this.state = 'playing';
            this.loop.resume();
            this.pauseOverlay.classList.remove('active');
        }
    }

    // ─── Game over ──────────────────────────────────────

    private _onGameOver(): void {
        this.log.info('_onGameOver()', {
            score: this.board.score,
            level: this.board.level,
            lines: this.board.totalLines,
        });

        this.state = 'gameover';
        this.loop.stop();

        // Остановить музыку, сыграть game over
        AudioManager.stopMusic();
        AudioManager.playSfx('gameover');

        // Сохранение рекорда
        if (this.board.score > this.highScore) {
            this.highScore = this.board.score;
            this.storage.set(HIGH_SCORE_KEY, this.highScore);
        }
        if (this.board.level > this.highLevel) {
            this.highLevel = this.board.level;
            this.storage.set(HIGH_LEVEL_KEY, this.highLevel);
        }

        // Обновление Game Over UI
        this.finalScoreEl.textContent = String(this.board.score);
        this.finalHighScoreEl.textContent = String(this.highScore);
        this.finalLevelEl.textContent = String(this.board.level);
        this.finalLinesEl.textContent = String(this.board.totalLines);

        this.gameoverScreen.classList.add('active');
    }

    // ─── UI Update ─────────────────────────────────────

    private _updateUI(): void {
        this.scoreEl.textContent = String(this.board.score);
        this.highScoreEl.textContent = String(this.highScore);
        this.levelEl.textContent = String(this.board.level + 1); // 1-based для отображения
        this.linesEl.textContent = String(this.board.totalLines);
    }

    // ─── Helpers ────────────────────────────────────────

    private _hideAllOverlays(): void {
        [this.startScreen, this.gameoverScreen, this.pauseOverlay].forEach(el => {
            el.classList.remove('active');
        });
    }

    private _goToMenu(): void {
        this._onBackToMenu();
    }
}
