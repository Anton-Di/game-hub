import { Logger, type LoggerInstance } from '../../logger/Logger.js';
import { type GameContract, type GameMeta } from '../contract.js';
import { type CanvasRenderer } from '../../renderer/CanvasRenderer.js';
import { type InputManager, type InputCallback } from '../../core/InputManager.js';
import { GameLoop } from '../../core/GameLoop.js';
import { OccupancyGrid } from '../../core/OccupancyGrid.js';
import { Storage } from '../../core/Storage.js';
import { Snake } from './Snake.js';
import { FoodSpawner } from './Food.js';
import { SnakeRenderer } from './SnakeRenderer.js';
import {
    Dir,
    dirFromString,
    DIFFICULTIES,
    type DifficultyConfig,
    SCORE_PER_FOOD,
    LEVEL_UP_SCORE,
    HIGH_SCORE_KEY,
} from './SnakeConfig.js';

export { Dir, DIFFICULTIES };

type GameState = 'start' | 'playing' | 'paused' | 'gameover';

/**
 * SnakeGame — full snake game implementation.
 *
 * Uses:
 * - GameLoop with fixed-step accumulator for physics
 * - Snake (Int8Array) for body
 * - FoodSpawner (incremental) for food
 * - SnakeRenderer with OffscreenCanvas, gradient cache, particle pool
 * - Storage for high scores
 */
export class SnakeGame implements GameContract {
    static meta: GameMeta = {
        id: 'snake',
        name: 'Змейка',
        icon: '🐍',
        desc: 'Классическая аркадная игра',
    };
    readonly meta = SnakeGame.meta;

    // Logger (errors only in hot path)
    private log: LoggerInstance;

    // Core systems
    private renderer: CanvasRenderer;
    private input: InputManager;
    private loop: GameLoop;
    private storage: Storage;
    private snake: Snake;
    private food: FoodSpawner;
    private grid: OccupancyGrid;
    private sRenderer: SnakeRenderer;

    // State
    private state: GameState = 'start';
    private difficulty: string = 'normal';
    private score: number = 0;
    private level: number = 1;
    private highScore: number = 0;

    // Timing
    private tickInterval: number = 0;

    // Animation
    private foodPulse: number = 0;

    // DOM refs
    private scoreEl!: HTMLElement;
    private highScoreEl!: HTMLElement;
    private finalScoreEl!: HTMLElement;
    private finalHighScoreEl!: HTMLElement;
    private finalLengthEl!: HTMLElement;
    private levelEl!: HTMLElement;
    private speedFillEl!: HTMLElement;
    private startScreen!: HTMLElement;
    private gameoverScreen!: HTMLElement;
    private pauseOverlay!: HTMLElement;
    private startBtn!: HTMLElement;
    private restartBtn!: HTMLElement;
    private menuBtn!: HTMLElement;
    private diffBtns!: NodeListOf<HTMLElement>;

    // Bound handlers
    private _boundInput: InputCallback;
    private _boundResize: () => void;
    private _boundStart: () => void;
    private _boundRestart: () => void;
    private _boundMenu: () => void;

    /** Callback to return to menu (avoids circular dependency) */
    private _onBackToMenu: () => void;

    constructor(renderer: CanvasRenderer, input: InputManager, onBackToMenu?: () => void) {
        this.log = Logger.module('SnakeGame');
        this._onBackToMenu = onBackToMenu || (() => {});
        this.renderer = renderer;
        this.input = input;
        this.loop = new GameLoop(1000 / 60); // rAF rate (physics driven by accumulator)
        this.storage = new Storage();
        this.snake = new Snake(200);
        this.food = new FoodSpawner();
        this.grid = new OccupancyGrid();
        this.sRenderer = new SnakeRenderer(renderer);

        this.highScore = this.storage.getInt(HIGH_SCORE_KEY);

        // GameLoop callbacks
        this.loop.onTick = () => this._tick();
        this.loop.onRender = () => this._draw();
        this.loop.onStop = () => {};

        // Input callback
        this._boundInput = (action) => {
            if (action.type === 'dir') {
                if (this.state === 'playing') {
                    this.snake.pushDirection(dirFromString(action.dir));
                } else if (this.state === 'start') {
                    // Навигация по кнопкам сложности
                    this._navigateDiffBtns(action.dir);
                } else if (this.state === 'gameover') {
                    // Навигация по кнопкам restart/menu
                    this._navigateGameoverBtns(action.dir);
                }
            } else if (action.type === 'pause') {
                if (this.state === 'playing' || this.state === 'paused') {
                    this._togglePause();
                }
            } else if (action.type === 'confirm') {
                if (this.state === 'gameover' || this.state === 'start') {
                    this._start();
                }
            } else if (action.type === 'back') {
                if (this.state === 'start' || this.state === 'gameover') {
                    this._goToMenu();
                } else if (this.state === 'playing' || this.state === 'paused') {
                    this._goToMenu();
                }
            }
        };

        this._boundResize = () => this._onResize();
        this._boundStart = () => this._start();
        this._boundRestart = () => this._start();
        this._boundMenu = () => this._goToMenu();

        // DOM refs
        this._cacheDom();
        this._bindDomEvents();
    }

    /** GameContract.start() */
    start(): void {
        this.log.info('start()');
        this.renderer.resize();
        this.sRenderer.invalidateCaches();
        // Установить callback сразу — чтобы геймпад мог отправить confirm
        // на стартовом экране (раньше callback был только в _start())
        this.input.setCallback(this._boundInput);
        this._showStartScreen();
    }

    /** GameContract.destroy() */
    destroy(): void {
        this.log.info('destroy()');
        this.loop.stop();
        this.sRenderer.clearParticles();
        this.input.setCallback(null);
        this._unbindDomEvents();
        this.state = 'start';
    }

    /** GameContract.handleKeyDown (optional, Launcher forwards) */
    handleKeyDown(e: KeyboardEvent): void {
        this.input.handleKeyDown(e);
    }

    // ─── Private ────────────────────────────────────

    private get cfg(): DifficultyConfig {
        return DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    }

    private get cellSize(): number {
        return this.renderer.width / this.cfg.cols;
    }

    private _cacheDom(): void {
        this.scoreEl = document.getElementById('score')!;
        this.highScoreEl = document.getElementById('high-score')!;
        this.finalScoreEl = document.getElementById('final-score')!;
        this.finalHighScoreEl = document.getElementById('final-high-score')!;
        this.finalLengthEl = document.getElementById('final-length')!;
        this.levelEl = document.getElementById('level')!;
        this.speedFillEl = document.querySelector('.speed-fill')! as HTMLElement;
        this.startScreen = document.getElementById('start-screen')!;
        this.gameoverScreen = document.getElementById('gameover-screen')!;
        this.pauseOverlay = document.getElementById('pause-overlay')!;
        this.startBtn = document.getElementById('start-btn')!;
        this.restartBtn = document.getElementById('restart-btn')!;
        this.menuBtn = document.getElementById('menu-btn')!;
        this.diffBtns = document.querySelectorAll('.diff-btn') as NodeListOf<HTMLElement>;
    }

    private _bindDomEvents(): void {
        window.addEventListener('resize', this._boundResize);
        this.startBtn.addEventListener('click', this._boundStart);
        this.restartBtn.addEventListener('click', this._boundRestart);
        this.menuBtn.addEventListener('click', this._boundMenu);

        this.diffBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.diffBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.difficulty = btn.dataset.difficulty || 'normal';
                this.sRenderer.invalidateCaches();
                this._showStartScreen();
            });
        });
    }

    private _unbindDomEvents(): void {
        window.removeEventListener('resize', this._boundResize);
        this.startBtn.removeEventListener('click', this._boundStart);
        this.restartBtn.removeEventListener('click', this._boundRestart);
        this.menuBtn.removeEventListener('click', this._boundMenu);
        // Diff buttons use inline handlers, will be GC'd with instance
    }

    private _onResize(): void {
        this.renderer.resize();
        if (this.state === 'playing' || this.state === 'paused') {
            // Redraw
        } else if (this.state === 'start') {
            this._showStartScreen();
        }
    }

    private _start(): void {
        this.log.info('_start()', { difficulty: this.difficulty });
        this.log.time('gameInit');
        this.loop.stop();

        this.renderer.resize();
        const cfg = this.cfg;

        this.snake.init(cfg.cols, cfg.rows);
        this.grid.init(cfg.cols, cfg.rows, (x, y) => this.snake.occupies(x, y));
        this.food.spawn(this.grid);

        this.score = 0;
        this.level = 1;
        this.tickInterval = cfg.baseSpeed;

        this.sRenderer.invalidateCaches();
        this.sRenderer.clearParticles();

        this.state = 'playing';
        this._hideAllOverlays();
        this._updateUI();

        // Set input callback and bind touch
        this.input.setCallback(this._boundInput);
        this.input.bindTouch(this.renderer.canvas);

        // Start game loop with fixed step = tickInterval
        this.loop.fixedDt = cfg.baseSpeed;
        this.loop.start();
        this.log.timeEnd('gameInit');
    }

    private _tick(): void {
        if (this.state !== 'playing') return;

        // Resolve direction from queue
        this.snake.resolveDirection();

        // Check next position
        const next = this.snake.nextHeadPos();
        const cfg = this.cfg;

        // Wall collision
        if (next.x < 0 || next.x >= cfg.cols || next.y < 0 || next.y >= cfg.rows) {
            this._gameOver();
            return;
        }

        // Self collision (check against body, ignoring head)
        if (this.snake.collidesWithSelf(next.x, next.y, true)) {
            this._gameOver();
            return;
        }

        // Move the snake
        this.grid.occupy(next.x, next.y);
        const removedTail = this.snake.move(next.x, next.y);

        if (removedTail) {
            this.grid.free(removedTail.x, removedTail.y);
        }

        // Check food collision
        const food = this.food.food;
        if (food && next.x === food.x && next.y === food.y) {
            this.snake.growing = true;
            this.score += SCORE_PER_FOOD;
            this.sRenderer.spawnEffect(food.x, food.y);

            if (this.score > this.highScore) {
                this.highScore = this.score;
                this.storage.set(HIGH_SCORE_KEY, this.highScore);
            }

            // Level up
            const newLevel = Math.floor(this.score / LEVEL_UP_SCORE) + 1;
            if (newLevel > this.level) {
                this.level = newLevel;
                this.tickInterval = Math.max(
                    cfg.minSpeed,
                    cfg.baseSpeed - (this.level - 1) * cfg.speedIncrement,
                );
                // Update game loop fixed dt
                this.loop.fixedDt = this.tickInterval;
            }

            this.food.spawn(this.grid);
            this._updateUI();
        }

        // Update particles
        this.sRenderer.updateParticles();
    }

    private _draw(): void {
        if (this.state === 'start' || this.state === 'gameover') return;

        this.renderer.clear();

        const cfg = this.cfg;
        const cellSize = this.cellSize;

        // Background + grid (1 drawImage)
        this.sRenderer.drawBackground(cfg);

        // Particles
        this.sRenderer.drawParticles(cellSize);

        // Food
        this.foodPulse += this.loop.fixedDt * 0.004;
        this.sRenderer.drawFood(this.food.food, this.foodPulse, cellSize);

        // Snake (pass cols and cellSize for proper rendering)
        this.sRenderer.drawSnake(this.snake, cfg.cols, cellSize);
    }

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

    private _gameOver(): void {
        this.log.info('_gameOver()', { score: this.score, length: this.snake.length, level: this.level });
        this.state = 'gameover';
        this.loop.stop();
        this.finalScoreEl.textContent = String(this.score);
        this.finalHighScoreEl.textContent = String(this.highScore);
        this.finalLengthEl.textContent = String(this.snake.length);
        this.gameoverScreen.classList.add('active');
    }

    private _updateUI(): void {
        this.scoreEl.textContent = String(this.score);
        this.highScoreEl.textContent = String(this.highScore);
        this.levelEl.textContent = String(this.level);

        const maxSpeed = this.cfg.baseSpeed;
        const minSpeed = this.cfg.minSpeed;
        const ratio = 1 - (this.tickInterval - minSpeed) / (maxSpeed - minSpeed);
        const pct = Math.min(100, Math.max(5, ratio * 100));
        this.speedFillEl.style.width = pct + '%';
    }

    private _showStartScreen(): void {
        this.loop.stop();
        this.state = 'start';
        this._hideAllOverlays();
        this.startScreen.classList.add('active');

        // Draw background
        const cfg = this.cfg;
        this.renderer.resize();
        this.sRenderer.drawBackground(cfg);
    }

    private _hideAllOverlays(): void {
        [this.startScreen, this.gameoverScreen, this.pauseOverlay].forEach(el => {
            el.classList.remove('active');
        });
    }

    private _goToMenu(): void {
        this._onBackToMenu();
    }

    /** Навигация по кнопкам сложности (LEFT/RIGHT) на стартовом экране */
    private _navigateDiffBtns(dir: import('../..//core/InputManager.js').Direction): void {
        const btns = this.diffBtns;
        if (btns.length === 0) return;
        const focused = document.activeElement;
        let idx = [...btns].indexOf(focused as HTMLElement);
        if (idx < 0) {
            // Фокус не на кнопке — фокусируем и кликаем первую
            btns[0]?.focus();
            btns[0]?.click();
            return;
        }
        const isForward = dir === 'RIGHT' || dir === 'DOWN';
        const nextIdx = isForward
            ? Math.min(idx + 1, btns.length - 1)
            : Math.max(idx - 1, 0);
        if (nextIdx !== idx) {
            btns[nextIdx]?.focus();
            btns[nextIdx]?.click();
        } else {
            // Визуальная пульсация при упоре в край
            btns[idx]?.focus();
            btns[idx].style.boxShadow = '0 0 0 3px var(--neon-green), 0 0 25px rgba(57,255,20,0.5)';
            setTimeout(() => { btns[idx].style.boxShadow = ''; }, 150);
        }
    }

    /** Навигация по кнопкам restart/menu на экране Game Over */
    private _navigateGameoverBtns(dir: import('../..//core/InputManager.js').Direction): void {
        const btnIds = ['restart-btn', 'menu-btn'];
        const btns = btnIds.map(id => document.getElementById(id)).filter(Boolean) as HTMLElement[];
        if (btns.length === 0) return;
        const focused = document.activeElement;
        let idx = [...btns].indexOf(focused as HTMLElement);
        if (idx < 0) {
            btns[0]?.focus();
            btns[0]?.click();
            return;
        }
        const isForward = dir === 'RIGHT' || dir === 'DOWN';
        const nextIdx = isForward
            ? Math.min(idx + 1, btns.length - 1)
            : Math.max(idx - 1, 0);
        if (nextIdx !== idx) {
            btns[nextIdx]?.focus();
            btns[nextIdx]?.click();
        } else {
            btns[idx]?.focus();
            btns[idx]?.click();
            btns[idx].style.boxShadow = '0 0 0 3px var(--neon-green), 0 0 25px rgba(57,255,20,0.5)';
            setTimeout(() => { btns[idx].style.boxShadow = ''; }, 150);
        }
    }
}
