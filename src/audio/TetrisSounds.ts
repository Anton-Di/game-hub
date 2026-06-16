export type SfxName =
    | 'move'
    | 'rotate'
    | 'softdrop'
    | 'harddrop'
    | 'clear1'
    | 'clear2'
    | 'clear3'
    | 'clear4'
    | 'tspin'
    | 'levelup'
    | 'gameover'
    | 'hold';

export class TetrisSounds {
    static play(ctx: AudioContext, destination: AudioNode, name: SfxName): void {
        switch (name) {
            case 'move': this._move(ctx, destination); break;
            case 'rotate': this._rotate(ctx, destination); break;
            case 'softdrop': this._softdrop(ctx, destination); break;
            case 'harddrop': this._harddrop(ctx, destination); break;
            case 'clear1': this._clear(ctx, destination, 1); break;
            case 'clear2': this._clear(ctx, destination, 2); break;
            case 'clear3': this._clear(ctx, destination, 3); break;
            case 'clear4': this._clear(ctx, destination, 4); break;
            case 'tspin': this._tspin(ctx, destination); break;
            case 'levelup': this._levelup(ctx, destination); break;
            case 'gameover': this._gameover(ctx, destination); break;
            case 'hold': this._hold(ctx, destination); break;
        }
    }

    private static _note(
        ctx: AudioContext,
        dest: AudioNode,
        freq: number,
        duration: number,
        type: OscillatorType = 'square',
        startTime?: number,
        volume: number = 0.3,
    ): void {
        const t = startTime ?? ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(volume, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + duration + 0.05);
    }

    private static _move(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.linearRampToValueAtTime(550, t + 0.05);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.1);
    }

    private static _rotate(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(330, t);
        osc.frequency.linearRampToValueAtTime(440, t + 0.08);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.13);
    }

    private static _softdrop(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, t);
        gain.gain.setValueAtTime(0.1, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.08);
    }

    private static _harddrop(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        // Низкий удар
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80, t);
        osc.frequency.exponentialRampToValueAtTime(40, t + 0.1);
        gain.gain.setValueAtTime(0.4, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.15);

        // Шумовой всплеск
        const bufferSize = ctx.sampleRate * 0.08;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.2, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        noise.connect(noiseGain);
        noiseGain.connect(dest);
        noise.start(t);
    }

    private static _clear(ctx: AudioContext, dest: AudioNode, lines: number): void {
        const t = ctx.currentTime;
        const baseFreq = lines === 4 ? 523 : 440; // C5 для Tetris, A4 для остальных
        for (let i = 0; i < lines; i++) {
            const freq = baseFreq + i * (lines === 4 ? 100 : 80);
            const delay = i * 0.06;
            this._note(ctx, dest, freq, 0.15, 'square', t + delay, 0.25);
        }
    }

    private static _tspin(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        this._note(ctx, dest, 660, 0.1, 'square', t, 0.3);
        this._note(ctx, dest, 880, 0.15, 'square', t + 0.08, 0.3);
    }

    private static _levelup(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(200, t);
        osc.frequency.linearRampToValueAtTime(800, t + 0.3);
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.4);
    }

    private static _gameover(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(400, t);
        osc.frequency.linearRampToValueAtTime(80, t + 0.5);
        gain.gain.setValueAtTime(0.3, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.6);
    }

    private static _hold(ctx: AudioContext, dest: AudioNode): void {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, t);
        osc.frequency.linearRampToValueAtTime(600, t + 0.06);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.12);
    }
}
