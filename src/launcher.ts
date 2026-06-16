import { Logger } from './logger/Logger.js';
import { CanvasRenderer } from './renderer/CanvasRenderer.js';
import { InputManager, type InputCallback } from './core/InputManager.js';
import { GamepadManager } from './core/GamepadManager.js';
import type { GameContract, GameMeta } from './games/contract.js';

/**
 * Launcher — singleton game hub.
 * Manages menu, game registration, screen switching, and canvas lifecycle.
 */

type GameConstructor = { new (...args: any[]): GameContract; meta: GameMeta };
type GameLoader = () => Promise<GameConstructor>;

class LauncherClass {
    private games = new Map<string, GameConstructor>();
    private gameLoaders = new Map<string, GameLoader>();
    private activeGame: (GameContract & { meta: GameMeta }) | null = null;
    private log = Logger.module('Launcher');

    private renderer: CanvasRenderer | null = null;
    private inputManager: InputManager = new InputManager();
    private gamepadManager: GamepadManager = new GamepadManager();

    private menuScreen!: HTMLElement;
    private gameScreen!: HTMLElement;

    /** Кэш карточек меню — без querySelectorAll на каждый input */
    private menuCards: HTMLElement[] = [];
    private menuColCount = 1;

    private _menuInputCallback: InputCallback = (action) => {
        if (action.type === 'dir') {
            const cards = this.menuCards;
            if (cards.length === 0) return;
            const focused = document.activeElement;
            let idx = cards.indexOf(focused as HTMLElement);
            if (idx < 0) {
                if (action.dir === 'UP' || action.dir === 'LEFT') {
                    cards[cards.length - 1]?.focus();
                } else {
                    cards[0]?.focus();
                }
                return;
            }
            const isVertical = action.dir === 'UP' || action.dir === 'DOWN';
            const isForward = action.dir === 'DOWN' || action.dir === 'RIGHT';
            if (isVertical) {
                const nextIdx = isForward
                    ? Math.min(idx + this.menuColCount, cards.length - 1)
                    : Math.max(idx - this.menuColCount, 0);
                if (nextIdx !== idx) {
                    cards[nextIdx]?.focus();
                    cards[nextIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                } else {
                    this._flashCard(cards[idx]);
                }
            } else {
                const nextIdx = isForward
                    ? Math.min(idx + 1, cards.length - 1)
                    : Math.max(idx - 1, 0);
                if (nextIdx !== idx) {
                    cards[nextIdx]?.focus();
                    cards[nextIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                } else {
                    this._flashCard(cards[idx]);
                }
            }
        } else if (action.type === 'confirm') {
            const focused = document.activeElement;
            if (focused && focused.classList.contains('game-card') && !focused.classList.contains('disabled')) {
                (focused as HTMLElement).click();
            }
        }
    };

    private _flashCard(card: HTMLElement): void {
        card.style.transition = 'box-shadow 0.1s, transform 0.1s';
        card.style.boxShadow = '0 0 0 3px var(--neon-green), 0 0 30px rgba(57, 255, 20, 0.5)';
        card.style.transform = 'translateX(0) scale(0.98)';
        setTimeout(() => {
            card.style.boxShadow = '';
            card.style.transform = '';
        }, 150);
    }

    private _getCanvasForGame(gameId: string): HTMLCanvasElement | null {
        const canvasId = gameId === 'snake' ? 'game-canvas' : `${gameId}-canvas`;
        return document.getElementById(canvasId) as HTMLCanvasElement | null;
    }

    private _bindRenderer(gameId: string): boolean {
        const canvas = this._getCanvasForGame(gameId);
        if (!canvas) {
            this.log.fatal(`Canvas for game "${gameId}" not found`);
            return false;
        }
        this.renderer = new CanvasRenderer(canvas);
        return true;
    }

    init(): void {
        if (!this._bindRenderer('snake')) {
            return;
        }
        this.menuScreen = document.getElementById('menu-screen')!;
        this.gameScreen = document.getElementById('game-screen')!;

        this._cacheMenuCards();
        this._bindMenuEvents();

        document.getElementById('back-to-menu')?.addEventListener('click', () => {
            this.showMenu();
        });

        document.getElementById('tetris-back')?.addEventListener('click', () => {
            this.showMenu();
        });

        document.addEventListener('keydown', (e) => {
            if (this.activeGame && !this.menuScreen.classList.contains('active')) {
                if (this.activeGame.handleKeyDown) {
                    this.activeGame.handleKeyDown(e);
                }
                if (e.key === 'Escape') {
                    e.preventDefault();
                    this.showMenu();
                    return;
                }
            }

            if (this.menuScreen.classList.contains('active')) {
                if (e.key === 'Enter') {
                    const focused = document.querySelector('.game-card:focus');
                    if (focused) {
                        (focused as HTMLElement).click();
                    }
                } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const cards = this.menuCards;
                    if (cards.length === 0) return;
                    const focused = document.activeElement;
                    let idx = cards.indexOf(focused as HTMLElement);
                    if (idx < 0) {
                        idx = e.key === 'ArrowDown' ? -1 : cards.length;
                    }
                    const nextIdx = e.key === 'ArrowDown'
                        ? Math.min(idx + 1, cards.length - 1)
                        : Math.max(idx - 1, 0);
                    if (nextIdx !== idx) {
                        cards[nextIdx]?.focus();
                    }
                }
            }
        });

        window.addEventListener('resize', () => {
            this.renderer!.resize();
            this._updateMenuColCount();
        });
        window.addEventListener('load', () => this.renderer!.resize());

        this.gamepadManager.setInputManager(this.inputManager);
        this.gamepadManager.start();

        this.showMenu();
    }

    register(game: GameConstructor): void {
        if (!game.meta?.id) {
            this.log.warn('Game registered without meta.id');
            return;
        }
        this.games.set(game.meta.id, game);
    }

    registerLazy(id: string, loader: GameLoader): void {
        this.gameLoaders.set(id, loader);
    }

    async switchGame(gameId: string): Promise<void> {
        let GameClass = this.games.get(gameId);
        if (!GameClass) {
            const loader = this.gameLoaders.get(gameId);
            if (!loader) {
                this.log.error(`Unknown game: ${gameId}`);
                return;
            }
            GameClass = await loader();
            this.games.set(gameId, GameClass);
        }

        if (this.activeGame) {
            this.activeGame.destroy();
            this.activeGame = null;
        }
        this.inputManager.setCallback(null);

        document.querySelectorAll('.game-ui').forEach(el => el.classList.remove('active'));

        const gameUI = document.getElementById(`${gameId}-ui`);
        if (gameUI) gameUI.classList.add('active');

        this.menuScreen.classList.remove('active');
        this.gameScreen.classList.add('active');

        if (!this._bindRenderer(gameId)) {
            return;
        }
        this.renderer!.resize();

        const game = new GameClass(this.renderer!, this.inputManager, () => this.showMenu());
        this.activeGame = game;
        game.start();
    }

    showMenu(): void {
        if (this.activeGame) {
            this.activeGame.destroy();
            this.activeGame = null;
        }
        this.inputManager.setCallback(this._menuInputCallback);
        this.gamepadManager.resetInputPriority();

        document.querySelectorAll('.game-ui').forEach(el => el.classList.remove('active'));

        this.gameScreen.classList.remove('active');
        this.menuScreen.classList.add('active');
        this.menuCards[0]?.focus();
        this.renderer!.resize();
    }

    private _cacheMenuCards(): void {
        this.menuCards = [...document.querySelectorAll<HTMLElement>('.game-card:not(.disabled)')];
        this._updateMenuColCount();
    }

    private _updateMenuColCount(): void {
        const grid = document.querySelector('.game-grid');
        if (!grid) {
            this.menuColCount = 1;
            return;
        }
        const style = getComputedStyle(grid);
        const cols = style.gridTemplateColumns.split(' ').length;
        this.menuColCount = cols > 0 ? cols : 1;
    }

    private _bindMenuEvents(): void {
        this.menuCards.forEach(card => {
            card.addEventListener('click', () => {
                const gameId = card.dataset.game;
                if (gameId) void this.switchGame(gameId);
            });
            card.addEventListener('keydown', (e: Event) => {
                const ke = e as KeyboardEvent;
                if (ke.key === 'Enter' || ke.key === ' ') {
                    ke.preventDefault();
                    card.click();
                }
            });
        });
    }
}

const Launcher = new LauncherClass();

document.addEventListener('DOMContentLoaded', () => {
    Launcher.init();
});

export default Launcher;
