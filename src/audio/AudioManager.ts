import { TetrisMusic } from './TetrisMusic.js';
import { SfxName, TetrisSounds } from './TetrisSounds.js';

const STORAGE_KEY = 'tetris_sound_muted';
const DEFAULT_MUSIC_VOLUME = 0.3;
const DEFAULT_SFX_VOLUME = 0.5;

export class AudioManager {
    private static _ctx: AudioContext | null = null;
    private static _musicGain: GainNode | null = null;
    private static _sfxGain: GainNode | null = null;
    private static _masterGain: GainNode | null = null;
    private static _music: TetrisMusic | null = null;
    private static _initialized = false;
    private static _muted = false;
    private static _savedMusicVol = DEFAULT_MUSIC_VOLUME;
    private static _savedSfxVol = DEFAULT_SFX_VOLUME;

    static init(): void {
        if (this._initialized) return;
        try {
            this._ctx = new AudioContext();
            this._masterGain = this._ctx.createGain();
            this._masterGain.gain.value = 1;
            this._masterGain.connect(this._ctx.destination);

            this._musicGain = this._ctx.createGain();
            this._musicGain.gain.value = DEFAULT_MUSIC_VOLUME;
            this._musicGain.connect(this._masterGain);

            this._sfxGain = this._ctx.createGain();
            this._sfxGain.gain.value = DEFAULT_SFX_VOLUME;
            this._sfxGain.connect(this._masterGain);

            // Восстанавливаем mute state из localStorage
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored === 'true') {
                this._muted = true;
                this._musicGain.gain.value = 0;
                this._sfxGain.gain.value = 0;
            }

            this._initialized = true;
        } catch (e) {
            console.warn('[AudioManager] Failed to init AudioContext', e);
        }
    }

    static isInitialized(): boolean {
        return this._initialized;
    }

    static isMuted(): boolean {
        return this._muted;
    }

    /** Вкл/выкл звук. Возвращает новое состояние (true = звук вкл) */
    static toggle(): boolean {
        if (!this._initialized || !this._musicGain || !this._sfxGain) return !this._muted;
        this._muted = !this._muted;
        if (this._muted) {
            this._musicGain.gain.value = 0;
            this._sfxGain.gain.value = 0;
        } else {
            this._musicGain.gain.value = this._savedMusicVol;
            this._sfxGain.gain.value = this._savedSfxVol;
        }
        localStorage.setItem(STORAGE_KEY, String(this._muted));
        return !this._muted;
    }

    static setMusicVolume(v: number): void {
        this._savedMusicVol = Math.max(0, Math.min(1, v));
        if (this._musicGain && !this._muted) {
            this._musicGain.gain.value = this._savedMusicVol;
        }
    }

    static setSfxVolume(v: number): void {
        this._savedSfxVol = Math.max(0, Math.min(1, v));
        if (this._sfxGain && !this._muted) {
            this._sfxGain.gain.value = this._savedSfxVol;
        }
    }

    static startMusic(): void {
        if (!this._initialized || !this._ctx || !this._musicGain) return;
        this.stopMusic();
        this._music = new TetrisMusic();
        this._music.start(this._ctx, this._musicGain);
    }

    static stopMusic(): void {
        if (this._music) {
            this._music.stop();
            this._music = null;
        }
    }

    static playSfx(name: SfxName): void {
        if (!this._initialized || !this._ctx || !this._sfxGain) return;
        TetrisSounds.play(this._ctx, this._sfxGain, name);
    }

    static get context(): AudioContext | null {
        return this._ctx;
    }
}
