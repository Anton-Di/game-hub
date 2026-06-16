// Упрощённая тема "Коробейники" (Type A из NES Tetris)
// Темп ~120 BPM = 500ms per beat

// Карта нот → частоты (4 октава + 3 октава)
const NOTES: Record<string, number> = {
    'E4': 329.63,
    'B3': 246.94,
    'C4': 261.63,
    'D4': 293.66,
    'A3': 220.00,
    'G3': 196.00,
    'E3': 164.81,
    'F4': 349.23,
    'A4': 440.00,
    'G4': 392.00,
    'C5': 523.25,
    'B4': 493.88,
    'D5': 587.33,
    'E5': 659.25,
    'F5': 698.46,
    'C#4': 277.18,
    'D#4': 311.13,
    'F#3': 185.00,
    'G#3': 207.65,
    'A#3': 233.08,
};

interface NoteEvent {
    note: string;
    duration: number; // в долях (1 = четверть, 0.5 = восьмая)
    rests?: number;   // пауза после ноты в долях
}

// Мелодия: [[нота, длительность], ...]
// 1 доля = 250ms (120 BPM, четверть = 500ms, но мы используем восьмые как базовые)
const MELODY: NoteEvent[] = [
    // Фраза 1
    { note: 'E4', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'E4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    // Фраза 2
    { note: 'A3', duration: 0.5 },
    { note: 'G3', duration: 0.5 },
    { note: 'A3', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    { note: 'C4', duration: 1.0 },
    { note: 'E4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    // Фраза 3
    { note: 'B3', duration: 0.5 },
    { note: 'G3', duration: 0.5 },
    { note: 'A3', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    { note: 'C4', duration: 1.0 },
    { note: 'E4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    // Фраза 4
    { note: 'B3', duration: 0.5 },
    { note: 'A3', duration: 0.5 },
    { note: 'G3', duration: 0.5 },
    { note: 'E3', duration: 1.0, rests: 1.0 },
];

// Вторая часть (короткая, на повтор)
const MELODY_B: NoteEvent[] = [
    { note: 'E4', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'E4', duration: 0.5 },
    { note: 'F4', duration: 0.5 },
    { note: 'E4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'C4', duration: 1.0 },
    { note: 'B3', duration: 0.5 },
    { note: 'A3', duration: 0.5 },
    { note: 'G3', duration: 0.5 },
    { note: 'A3', duration: 0.5 },
    { note: 'B3', duration: 0.5 },
    { note: 'C4', duration: 0.5 },
    { note: 'D4', duration: 0.5 },
    { note: 'B3', duration: 1.0, rests: 0.5 },
    { note: 'G3', duration: 0.5 },
];

export class TetrisMusic {
    private _oscillators: OscillatorNode[] = [];
    private _gains: GainNode[] = [];
    private _timeoutId: number | null = null;
    private _ctx: AudioContext | null = null;
    private _destination: AudioNode | null = null;
    private _stopped = false;

    start(ctx: AudioContext, destination: AudioNode): void {
        this._ctx = ctx;
        this._destination = destination;
        this._stopped = false;
        this._scheduleLoop(0);
    }

    stop(): void {
        this._stopped = true;
        if (this._timeoutId !== null) {
            clearTimeout(this._timeoutId);
            this._timeoutId = null;
        }
        // Немедленно останавливаем все активные осцилляторы
        for (const osc of this._oscillators) {
            try { osc.stop(); } catch (_) { /* уже остановлен */ }
        }
        this._oscillators = [];
        this._gains = [];
    }

    private _scheduleLoop(startDelay: number): void {
        if (this._stopped || !this._ctx || !this._destination) return;

        const beatDuration = 0.25; // 250ms для восьмой ноты
        const totalDuration = this._playSequence(MELODY, startDelay, beatDuration);
        const totalDurationB = this._playSequence(MELODY_B, startDelay + totalDuration, beatDuration);

        const nextStart = startDelay + totalDuration + totalDurationB;

        // Планируем следующий повтор
        this._timeoutId = window.setTimeout(() => {
            if (!this._stopped) {
                this._scheduleLoop(0);
            }
        }, nextStart * 1000);
    }

    /** Играет последовательность нот, возвращает общую длительность в секундах */
    private _playSequence(seq: NoteEvent[], offset: number, beat: number): number {
        if (!this._ctx || !this._destination) return 0;

        let time = offset;
        for (const evt of seq) {
            if (this._stopped) break;
            const freq = NOTES[evt.note];
            if (!freq) {
                time += evt.duration * beat + (evt.rests ?? 0) * beat;
                continue;
            }

            const duration = evt.duration * beat;
            const t = this._ctx.currentTime + time;

            const osc = this._ctx.createOscillator();
            const gain = this._ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.2, t);
            gain.gain.setValueAtTime(0.18, t + 0.01);

            // Быстрый спад в конце ноты
            const endT = t + duration - 0.02;
            if (endT > t) {
                gain.gain.setValueAtTime(0.18, endT);
            }
            gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

            osc.connect(gain);
            gain.connect(this._destination);
            osc.start(t);
            osc.stop(t + duration + 0.05);

            this._oscillators.push(osc);
            this._gains.push(gain);

            time += duration + (evt.rests ?? 0) * beat;
        }

        return time - offset;
    }
}
