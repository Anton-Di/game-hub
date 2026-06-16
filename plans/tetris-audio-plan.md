# План: Звуки, музыка и анимация линий для Tetris

## Цель

Добавить в Тетрис:
1. **Фоновую музыку** — каноничная тема в стиле "Коробейники" (программно генерируется через Web Audio API)
2. **Звуковые эффекты** — move, rotate, hard drop, line clear, T-spin, level up, game over, hold
3. **Анимацию снятия линий** — flash + исчезновение с партиклами

---

## 1. Архитектура

### Схема компонентов

```mermaid
flowchart TD
    A[AudioManager] --> B[MusicPlayer]
    A --> C[SfxPlayer]
    B --> D[OscillatorNode]
    C --> D
    A --> E[TetrisGame]
    E --> F[TetrisRenderer]
    F --> G[LineClearAnimation]
    E --> A
```

### Файловая структура

| Файл | Статус | Описание |
|------|--------|----------|
| `src/audio/AudioManager.ts` | **Новый** | Управление звуком: инициализация AudioContext, громкость, ленивый старт |
| `src/audio/TetrisMusic.ts` | **Новый** | Музыкальный трек (Коробейники), генерация через OscillatorNode |
| `src/audio/TetrisSounds.ts` | **Новый** | Звуковые эффекты: move, rotate, soft/hard drop, line clear, tspin, levelup, gameover, hold |
| `src/games/tetris/TetrisBoard.ts` | **Изменяемый** | Добавить callback `onLinesClearing` для уведомления об анимации |
| `src/games/tetris/TetrisRenderer.ts` | **Изменяемый** | Добавить метод `drawClearAnimation` для анимации линий |
| `src/games/tetris/TetrisGame.ts` | **Изменяемый** | Интеграция AudioManager, вызов звуков и анимации |
| `index.html` | **Изменяемый** | Кнопка вкл/выкл звука 🔊/🔇 |
| `src/styles/tetris.css` | **Изменяемый** | Стили для кнопки звука |

---

## 2. AudioManager — `src/audio/AudioManager.ts`

### API

```typescript
export class AudioManager {
    static init(): void  // Ленивая инициализация AudioContext (по первому взаимодействию)
    static startMusic(): void
    static stopMusic(): void
    static playSfx(name: SfxName): void  // move, rotate, harddrop, clear, tspin, levelup, gameover, hold
    static setMusicVolume(v: number): void  // 0..1
    static setSfxVolume(v: number): void   // 0..1
    static isInitialized(): boolean
    static toggle(): boolean   // Вкл/выкл звук, возвращает новое состояние (true = звук вкл)
    static isMuted(): boolean  // Текущее состояние mute
}
```

### Детали

- **AudioContext** создаётся при первом вызове `init()` — требуется user gesture
- **Master gain** → разделение на `musicGain` и `sfxGain` (через gain nodes)
- `startMusic()`: создаёт экземпляр `TetrisMusic`, подключает к `musicGain`
- `stopMusic()`: останавливает и чистит музыку
- `playSfx()`: создаёт короткий `OscillatorNode` + `GainNode` для каждого звука
- **Mute state** сохраняется в `localStorage` (`tetris_sound_muted`) и восстанавливается при инициализации
- `toggle()`: переключает `musicGain.gain.value` и `sfxGain.gain.value` между 0 и сохранённым значением, обновляет localStorage
- `isMuted()`: возвращает `musicGain.gain.value === 0`

### Уровни громкости по умолчанию

- Музыка: 0.3
- Эффекты: 0.5

---

## 3. TetrisMusic — музыка (Коробейники)

### Структура

```typescript
export class TetrisMusic {
    start(ctx: AudioContext, destination: AudioNode): void
    stop(): void
}
```

### Реализация

- Использует **Web Audio API** (OscillatorNode + GainNode)
- Мелодия: упрощённая тема "Коробейники" (Type A из NES Tetris / Game Boy)
- Структура: последовательность нот с таймингом через `setTimeout` или `ctx.currentTime`
- Loop: когда мелодия заканчивается, начинается заново
- Инструмент: square wave (type: 'square') для ретро-звучания

### Ноты (упрощённая версия)

Мелодия из 8 тактов в темпе ~120 BPM:
- Тона: E4, B3, C4, D4, E4, D4, C4, B3, A3, G3, A3, B3, C4, E4, D4, C4, B3, G3, A3, B3, C4, E4, D4, C4, B3, A3, G3, E3
- Длительности: чередование четвертей и восьмых

---

## 4. TetrisSounds — звуковые эффекты

### Типы звуков

```typescript
export type SfxName =
    | 'move'       // короткий тик
    | 'rotate'     // средний блуп
    | 'softdrop'   // короткий низкий тук
    | 'harddrop'   // удар + шум
    | 'clear1'     // 1 линия — короткое восходящее арпеджио
    | 'clear2'     // 2 линии
    | 'clear3'     // 3 линии
    | 'clear4'     // 4 линии (Tetris!) — победный фанфар
    | 'tspin'      // специальный звук T-spin
    | 'levelup'    // восходящий звук
    | 'gameover'   // нисходящий звук
    | 'hold';      // короткий свип
```

### Реализация

Каждый звук — функция, которая создаёт временные AudioNode:

- **move**: `OscillatorNode` (sine, 440Hz → 550Hz, 50ms)
- **rotate**: `OscillatorNode` (triangle, 330Hz → 440Hz, 80ms)
- **softdrop**: `OscillatorNode` (sine, 200Hz, 30ms)
- **harddrop**: белый шум (через BufferSource) + низкий удар (sine, 80Hz, 100ms)
- **clear1-4**: последовательность нот через OscillatorNode (число нот = количеству линий)
- **tspin**: специальный "звенящий" звук (square wave, два тона 660Hz/880Hz)
- **levelup**: glissando восходящий (200Hz → 800Hz, 300ms)
- **gameover**: glissando нисходящий (400Hz → 80Hz, 500ms)
- **hold**: быстрый sweep (sine, 300Hz → 600Hz, 60ms)

---

## 5. Line Clear Animation

### Механизм

1. **TetrisBoard._clearLines** вызывает `this.onLinesClearing?.(lines)` **до** фактического удаления строк
2. **TetrisGame** получает уведомление, переключается в состояние `'clearing'`, запускает таймер анимации
3. **TetrisRenderer.drawClearAnimation** рисует анимацию поверх доски
4. По окончании анимации игра возвращается к нормальному tick

### Состояние анимации

В TetrisGame:
```typescript
private _animLines: number[] = [];  // индексы очищаемых строк
private _animTimer: number = 0;
private readonly CLEAR_ANIM_DURATION = 400; // ms
```

### Визуальный эффект (3 фазы по 400ms)

| Фаза | Время | Эффект |
|------|-------|--------|
| Flash | 0-150ms | Строки мигают белым (3 пульсации) |
| Collapse | 150-250ms | Блоки сжимаются по горизонтали в центр |
| Fade | 250-400ms | Строки исчезают, блоки сверху опускаются |

### drawClearAnimation

```typescript
drawClearAnimation(lines: number[], progress: number): void
```

- `progress`: 0..1 (0 = начало, 1 = конец)
- При progress < 0.4: поочерёдное мигание белым/родным цветом
- При progress 0.4-0.7: блоки сдвигаются к центру + alpha уменьшается
- При progress > 0.7: всё прозрачно

### Партиклы (опционально, улучшение)

При разрушении строк можно добавить простые частицы (белые квадратики, разлетающиеся вверх/вниз)

---

## 6. Изменения в существующих файлах

### TetrisBoard.ts

Добавить:
```typescript
// Поле
onLinesClearing: ((lines: number[]) => void) | null = null;

// В _clearLines перед фактическим удалением:
if (this.onLinesClearing) {
    // Вызываем callback с индексами очищаемых строк (оригинальные, до удаления)
    this.onLinesClearing([...fullLines]);
}
```

### TetrisRenderer.ts

Добавить метод:
```typescript
drawClearAnimation(lines: number[], progress: number): void {
    // Рисует эффект мигания/исчезновения на строках
}
```

### TetrisGame.ts

Добавить:
- Импорт `AudioManager`
- Состояние `'clearing'` в `TetrisState`
- В `constructor()`: вызвать `AudioManager.init()` при первом user gesture
- В `_startGame()`: `AudioManager.startMusic()`
- В `_onGameOver()`: `AudioManager.stopMusic()` + `AudioManager.playSfx('gameover')`
- В input handler: `AudioManager.playSfx('move')` / `('rotate')` / `('harddrop')`
- В `_tick()`: проверка `if (this.state === 'clearing')` — обновлять таймер анимации
- В `_draw()`: если состояние 'clearing', рисовать `drawClearAnimation()`
- Callback `board.onLinesClearing = (lines) => { /* начать анимацию */ }`
- После `board._clearLines`: синхронизация анимации со звуком `playSfx('clearN')`

### Интеграция со звуками в input handler

```typescript
case 'LEFT':
case 'RIGHT':
    this.board.moveLeft/Right();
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
case 'confirm':
    this.board.score += this.board.hardDrop() * HARD_DROP_SCORE;
    AudioManager.playSfx('harddrop');
    break;
```

---

## 7. UI — Кнопка вкл/выкл звука

### index.html

Добавить кнопку звука в заголовок Tetris (после `score-container`):

```html
<header id="tetris-header">
    <button id="tetris-btn-back" class="btn-back" data-action="back">←</button>
    <div class="score-container">
        <div class="score-box">
            <span class="score-label">Очки</span>
            <span id="tetris-score" class="score-value">0</span>
        </div>
        <div class="score-box">
            <span class="score-label">Рекорд</span>
            <span id="tetris-high-score" class="score-value">0</span>
        </div>
    </div>
    <button id="tetris-sound-toggle" class="btn-sound" title="Звук">🔊</button>
</header>
```

### tetris.css

```css
.btn-sound {
    background: none;
    border: 2px solid var(--accent);
    border-radius: 8px;
    color: var(--accent);
    font-size: 1.3rem;
    cursor: pointer;
    padding: 4px 10px;
    transition: background 0.2s, opacity 0.2s;
    line-height: 1;
    flex-shrink: 0;
}
.btn-sound:hover {
    background: var(--accent);
    color: var(--bg);
}
.btn-sound.muted {
    opacity: 0.5;
    border-color: var(--text-dim);
    color: var(--text-dim);
}
```

### TetrisGame.ts

В `_cacheDom()`:
```typescript
this._soundBtn = document.getElementById('tetris-sound-toggle') as HTMLButtonElement;
```

В `_bindDomEvents()`:
```typescript
this._soundBtn.addEventListener('click', () => {
    const nowOn = AudioManager.toggle();
    this._soundBtn.textContent = nowOn ? '🔊' : '🔇';
    this._soundBtn.classList.toggle('muted', !nowOn);
});
```

В `start()`: синхронизировать иконку кнопки с текущим состоянием `AudioManager.isMuted()`:
```typescript
const muted = AudioManager.isMuted();
this._soundBtn.textContent = muted ? '🔇' : '🔊';
this._soundBtn.classList.toggle('muted', muted);
```

### Поле `_soundBtn`
```typescript
private _soundBtn!: HTMLButtonElement;
```

---

## 8. Пошаговый план реализации

1. **Создать `src/audio/AudioManager.ts`**
   - Класс AudioManager со статическими методами
   - Ленивая инициализация AudioContext
   - musicGain / sfxGain разделение
   - Методы: init, startMusic, stopMusic, playSfx

2. **Создать `src/audio/TetrisMusic.ts`**
   - Генерация мелодии через OscillatorNode + setTimeout/timeline
   - Loop при завершении

3. **Создать `src/audio/TetrisSounds.ts`**
   - 12 звуковых эффектов
   - Каждый эффект — отдельная функция, создающая временные AudioNode

4. **Изменить `TetrisBoard.ts`**
   - Добавить `onLinesClearing` callback

5. **Изменить `TetrisRenderer.ts`**
   - Добавить `drawClearAnimation()` метод

6. **Изменить `TetrisGame.ts`**
   - Подключить AudioManager
   - Добавить состояние `'clearing'`
   - Добавить звуки в input handler
   - Интегрировать анимацию линий
   - Музыка: старт/стоп
   - Кнопка звука: `_soundBtn`, `_cacheDom`, `_bindDomEvents`, синхронизация иконки в `start()`

7. **Изменить `index.html`** — добавить кнопку `#tetris-sound-toggle` в хедер Tetris

8. **Изменить `tetris.css`** — стили `.btn-sound` и `.btn-sound.muted`

9. **Проверка TypeScript** — `npx tsc --noEmit`
10. **Проверка сборки** — `npx vite build`
