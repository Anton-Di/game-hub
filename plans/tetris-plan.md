# План: Тетрис (Tetris)

## 1. Архитектура

### Схема компонентов

```mermaid
flowchart TD
    subgraph Core
        LM[Launcher]
        IM[InputManager]
        GM[GamepadManager]
        GL[GameLoop]
        CR[CanvasRenderer]
    end

    subgraph Snake
        SG[SnakeGame]
        SR[SnakeRenderer]
    end

    subgraph Tetris
        TG[TetrisGame]
        TR[TetrisRenderer]
        TB[TetrisBoard]
        TM[Tetromino]
        TC[TetrisConfig]
    end

    LM --> GL
    LM --> IM
    LM --> GM
    LM --> CR
    IM --> TG
    GM --> IM
    TG --> GL
    TG --> CR
    TG --> TB
    TG --> TR
    TG --> TC
    TB --> TM
    TR --> TM
    TR --> TC
```

### Файловая структура (новые файлы)

| Файл | Назначение |
|------|-----------|
| [`src/games/tetris/TetrisConfig.ts`](src/games/tetris/TetrisConfig.ts) | Константы: размеры доски, скорость падения по уровням, очки за линии |
| [`src/games/tetris/Tetromino.ts`](src/games/tetris/Tetromino.ts) | 7 тетрамино: формы, цвета, SRS-вращение, Wall Kick таблицы |
| [`src/games/tetris/TetrisBoard.ts`](src/games/tetris/TetrisBoard.ts) | Логика доски: сетка 10x20, коллизии, очистка линий |
| [`src/games/tetris/TetrisRenderer.ts`](src/games/tetris/TetrisRenderer.ts) | Отрисовка: блоки, доска, ghost piece, next preview |
| [`src/games/tetris/TetrisGame.ts`](src/games/tetris/TetrisGame.ts) | Главный класс игры: GameContract, управление состоянием, ввод |
| [`src/styles/tetris.css`](src/styles/tetris.css) | Стили для UI тетриса |

### Изменяемые файлы

| Файл | Изменения |
|------|-----------|
| [`index.html`](index.html) | Добавить `<div id="tetris-ui">` внутри `#game-screen` (start/gameover/pause overlays + UI) |
| [`src/main.ts`](src/main.ts) | Добавить `Launcher.registerLazy('tetris', ...)` |
| [`src/styles/main.css`](src/styles/main.css) | Импортировать `tetris.css` |

---

## 2. TetrisConfig — константы

```
Доска:        COLS = 10, ROWS = 20
Ячейка:       CELL_SIZE = 30px (относительно canvas)
Очки:
  Single:     100 x level
  Double:     300 x level
  Triple:     500 x level
  Tetris:     800 x level
  Soft drop:  1 x rows
  Hard drop:  2 x rows
Уровни:
  Каждые 10 lines → level +1
  Скорость: level 0 = 800ms, level 9 = 100ms, level 15+ = 50ms
Lock delay:     500ms (время после касания, за которое можно подвинуть)
DAS (Delayed Auto Shift):    167ms (начальная задержка автоповтора)
ARR (Auto Repeat Rate):      50ms (интервал автоповтора)
```

## 3. Tetromino — 7 фигур + SRS

### Типы и цвета

```
I (циан)    ─ 4 клетки в ряд
O (жёлтый)  ─ квадрат 2x2
T (фиолет)  ─ T-образная
S (зелёный) ─ зигзаг вправо
Z (красный) ─ зигзаг влево
J (синий)   ─ L влево
L (оранж)   ─ L вправо
```

### Система вращения SRS (Super Rotation System)

- Каждая фигура хранит 4 состояния вращения: `0°`, `R` (90°), `2` (180°), `L` (270°)
- `I` и `O` имеют свои wall kick таблицы
- Остальные (J, L, S, Z, T) — общую wall kick таблицу
- Wall kick: если после вращения позиция занята, пробуем смещения (x+1, x-1, x+2, x-2, x+1+y-1, ...)

### Bag Randomizer (7-bag)

Стандартный Tetris randomizer:
- 7 фигур помещаются в мешок, перемешиваются
- Раздаются по одной
- Когда мешок пуст — новый мешок из 7 фигур
- Обеспечивает равномерное распределение (каждая фигура раз в 7)

### Hold piece

- Кнопка **hold** (L-шифт / C / R1/X на геймпаде) → обменять текущую фигуру с хранящейся
- Если hold пуст — текущая фигура уходит в hold, спавнится следующая из bag
- Hold lock: нельзя сделать hold дважды подряд без размещения фигуры (флаг `holdUsed`)
- При смене фигуры через hold: позиция сбрасывается (row=0, col=3, rotation=0)
- Отображение: hold piece показывается в левом верхнем углу (отдельный canvas)

### T-spin detection

T-spin — вращение T-фигуры в угол, когда 3+ из 4 угловых клеток bounding box заняты.

**Алгоритм T-spin (3-corner rule):**
1. Фигура должна быть типа `T`
2. Последнее действие должно быть вращением (`rotate()`)
3. Проверяем 4 диагональных угла от центра T-фигуры:
   - (col, row), (col+2, row), (col, row+2), (col+2, row+2)
   - Cчитаем количество занятых клеток (стена + блок)
4. Если >= 3 заняты → T-spin
5. Если была очищена 1 линия → `T-spin Single`
6. Если 2 линии → `T-spin Double`
7. Если 3 линии → `T-spin Triple`

**Очки за T-spin:**
- T-spin Single: 800 × level
- T-spin Double: 1200 × level
- T-spin Triple: 1600 × level

**Флаги при проверке:**
```typescript
interface LineClearInfo {
    linesCleared: number;
    isTSpin: boolean;
    tSpinType: 'none' | 'single' | 'double' | 'triple';
}
```

## 4. TetrisBoard — доска 10x20 (обновлённая)

```
Свойства:
  grid: number[][]        — 10x20, 0 = пусто, 1-7 = тип фигуры
  currentPiece: ActivePiece | null
  nextPiece: ActivePiece | null
  score: number
  level: number
  lines: number
  gameOver: boolean

Методы:
  spawnPiece(): boolean          — создать новую фигуру (false = game over)
  moveLeft(): boolean            — сдвинуть влево
  moveRight(): boolean           — сдвинуть вправо
  moveDown(): boolean            — опустить на 1 (false = приземлилась)
  rotate(): boolean              — вращать по SRS с wall kicks
  hardDrop(): number             — мгновенное падение, вернуть кол-во строк
  getGhostRow(): number          — Y позиции ghost piece
  clearLines(): number           — найти и удалить полные линии
  detectTSpin(): boolean                — 3-corner rule detection
  holdPiece(): boolean                  — обмен с hold (false = hold lock active)
  isCollision(shape, row, col): boolean — проверка коллизии

ActivePiece:
  type: TetrominoType
  shape: number[][]   — текущая 4x4 матрица
  rotation: number    — 0, 1, 2, 3
  row: number         — текущая Y (0 = верх)
  col: number         — текущая X (0 = лево)

HoldState:
  heldType: TetrominoType | null  — хранящаяся фигура (только тип)
  holdUsed: boolean               — был ли hold в этом ходу (сбрасывается после spawn)
  holdLocked: boolean             — блокировка hold до размещения
```

## 5. TetrisRenderer — отрисовка (обновлённая)

```
drawBoard(board: number[][]): void        — фон + установленные блоки
drawPiece(piece: ActivePiece): void      — текущая падающая фигура
drawGhost(piece: ActivePiece): void      — полупрозрачная тень
drawNextPiece(piece: ActivePiece): void  — превью следующей фигуры (в отдельной области)
drawHoldPiece(piece: ActivePiece): void  — превью хранящейся фигуры (в отдельной области)
drawGrid(): void                         — линии сетки
drawBackground(): void                   — тёмный фон
clearCanvas(): void                      — очистить канвас
```

**Метод отрисовки каждого блока:**
- Закруглённый прямоугольник (rounded rect)
- Внутренняя заливка цветом фигуры
- Внешняя обводка более тёмным оттенком
- Блик в левом верхнем углу для 3D-эффекта
- Ghost piece: тот же блок с opacity 0.25

## 6. TetrisGame — главный класс

### GameContract реализация

```typescript
class TetrisGame implements GameContract {
    static meta: GameMeta = {
        id: 'tetris',
        name: 'Тетрис',
        icon: '🧱',
        desc: 'Классическая головоломка',
    };

    // Инициализация в constructor:
    constructor(renderer, input, onBackToMenu)

    // start() — показать start screen, установить callback
    start()

    // destroy() — остановить цикл, очистить
    destroy()

    // handleKeyDown(e) — пробросить в InputManager
    handleKeyDown(e)
}
```

### Управление (InputAction → действие)

| InputAction | Tetris действие | Gamepad | Keyboard |
|-------------|----------------|---------|----------|
| `{ dir: 'LEFT' }` | Move left | D-Pad LEFT | ← / A |
| `{ dir: 'RIGHT' }` | Move right | D-Pad RIGHT | → / D |
| `{ dir: 'DOWN' }` | Soft drop | D-Pad DOWN | ↓ / S |
| `{ dir: 'UP' }` | Rotate CW | D-Pad UP / A / B | ↑ / W / X |
| `{ type: 'confirm' }` | Hard drop | Start / A | Enter / Space |
| `{ type: 'pause' }` | Toggle pause | Start | P |
| `{ type: 'back' }` | Exit to menu | B / Back | Escape |
| **Hold** | Hold piece | **LB / L1 / R1** | **C / Shift** |

**Добавление hold action:**

Hold не входит в текущий `InputAction`. Варианты:
1. Добавить `{ type: 'hold' }` в `InputAction`
2. Использовать зарезервированную комбинацию

**Рекомендация:** НЕ менять `InputAction` (чтобы не затронуть Snake). В `GamepadManager` добавить маппинг: `LB` / `RB` → вызывать `_boundInput({ type: 'hold' })`. Для клавиатуры — в `TetrisGame` повесить keydown listener на `ShiftLeft`/`KeyC`.

Альтернатива: расширить `InputAction` новым вариантом (обратная совместимость — Snake просто не обрабатывает `hold`).

**Решение:** Используем временный keydown listener прямо в `TetrisGame` для Shift/C (как SnakeGame делает с Enter/Escape). Это безопасно и не требует изменения общей системы ввода.


**Важно:** В меню A = confirm (запуск игры), в игре A/UP = rotate, Start/Enter = hard drop. Это конфликтует? Нет, потому что callback меняется: в меню стоит `_menuInputCallback`, а в игре — `_boundInput`.

Также, Space сейчас срабатывает как `pause` в InputManager. Для тетриса Space нужен как hard drop. Решение: в `_boundInput`:
- `confirm` → hard drop
- `pause` → toggle pause
- Space (который `pause`) всё ещё работает как пауза

Альтернатива: можно в SnakeGame Space = pause, в Tetris Space = hard drop. Это нормально, игры независимы.

### Sidebar (обновлённый)

```
+------------------+
|     HOLD         |   ← холд (слева)
|  [canvas]        |
+------------------+
|  СЧЁТ: 0         |
|  УРОВЕНЬ: 1      |
|  ЛИНИИ: 0        |
+------------------+
|  NEXT            |   ← превью (справа)
|  [canvas]        |
+------------------+
```

### Состояния игры

```
enum TetrisState:
    'start'     — стартовый экран (выбор уровня/кнопка старт)
    'playing'   — активная игра
    'paused'    — пауза
    'gameover'  — game over экран
```

### GameLoop

- `fixedDt = 1000/60` (16.67ms) — для плавного рендера
- `onTick`: обработка гравитации (таймер опускания), DAS/ARR для автоповтора
- `onRender`: отрисовка доски, фигуры, ghost, UI

Гравитация: не каждый tick, а по таймеру `dropInterval` (зависит от уровня). Каждый tick проверяем, прошло ли `dropInterval` ms с последнего опускания.

DAS/ARR:
- При нажатии LEFT/RIGHT запоминаем время
- Если кнопка удерживается > DAS (167ms), начинаем повтор с интервалом ARR (50ms)

## 7. UI в index.html

```html
<!-- Внутри #game-screen -->
<div id="tetris-ui" class="game-ui">
    <div id="tetris-wrapper">
        <header id="tetris-header">
            <button id="tetris-back" class="btn-back">←</button>
            <div class="game-title">🧱 Тетрис</div>
            <div class="score-container">
                <div class="score-box">
                    <span class="score-label">СЧЁТ</span>
                    <span id="tetris-score" class="score-value">0</span>
                </div>
                <div class="score-box">
                    <span class="score-label">РЕКОРД</span>
                    <span id="tetris-high-score" class="score-value">0</span>
                </div>
            </div>
        </header>

        <main id="tetris-main">
            <!-- Canvas (общий, используется всеми играми) -->

            <!-- Start overlay -->
            <div id="tetris-start" class="overlay active">
                <div class="overlay-content">
                    <div class="tetris-icon">🧱</div>
                    <h2>Тетрис</h2>
                    <p class="subtitle">Собери линии!</p>
                    <button id="tetris-start-btn" class="btn-primary">Начать игру</button>
                    <div class="controls-hint">
                        <span><kbd>←</kbd><kbd>→</kbd> движение</span>
                        <span><kbd>↑</kbd> / <kbd>W</kbd> вращать</span>
                        <span><kbd>Space</kbd> / <kbd>↓</kbd> сбросить</span>
                        <span><kbd>P</kbd> пауза</span>
                    </div>
                </div>
            </div>

            <!-- Game Over overlay -->
            <div id="tetris-gameover" class="overlay">
                ...
            </div>

            <!-- Pause overlay -->
            <div id="tetris-pause" class="overlay">
                ...
            </div>
        </main>

        <aside id="tetris-sidebar">
            <div class="next-piece-box">
                <h3>Следующая</h3>
                <canvas id="next-canvas"></canvas>
            </div>
            <div class="stats-box">
                <div class="stat-row">
                    <span>Уровень</span>
                    <span id="tetris-level">1</span>
                </div>
                <div class="stat-row">
                    <span>Линии</span>
                    <span id="tetris-lines">0</span>
                </div>
            </div>
        </aside>
    </div>
</div>
```

## 8. Стили (tetris.css)

```css
/* Переиспользуем :root variables */
#tetris-ui {
    /* Layout: flex row (canvas left, sidebar right) */
}
#tetris-sidebar {
    /* Next piece box + stats */
}
.diff-btn {
    /* Кнопки выбора стартового уровня */
}
```

Визуальный стиль: неоновая тема (как и весь проект), блоки тетриса с градиентами/свечением.

## 9. Регистрация в main.ts

```typescript
Launcher.registerLazy('tetris', () =>
    import('./games/tetris/TetrisGame.js').then((m) => m.TetrisGame),
);
```

И карточка в меню:
```html
<div class="game-card" data-game="tetris" tabindex="0" role="button">
    <div class="game-card-icon">🧱</div>
    <div class="game-card-info">
        <h2 class="game-card-title">Тетрис</h2>
        <p class="game-card-desc">Классическая головоломка</p>
    </div>
    <div class="game-card-arrow">→</div>
</div>
```

---

## 10. Пошаговый план реализации

| Шаг | Действие | Файлы |
|-----|----------|-------|
| 1 | Создать `TetrisConfig` — константы доски, очки, уровни | [`src/games/tetris/TetrisConfig.ts`](src/games/tetris/TetrisConfig.ts) |
| 2 | Создать `Tetromino` — 7 фигур, SRS вращение, wall kicks, bag randomizer | [`src/games/tetris/Tetromino.ts`](src/games/tetris/Tetromino.ts) |
| 3 | Создать `TetrisBoard` — сетка 10x20, коллизии, очистка линий, спавн | [`src/games/tetris/TetrisBoard.ts`](src/games/tetris/TetrisBoard.ts) |
| 4 | Создать `TetrisRenderer` — отрисовка блоков, доски, ghost, next preview | [`src/games/tetris/TetrisRenderer.ts`](src/games/tetris/TetrisRenderer.ts) |
| 5 | Создать `TetrisGame` — главный класс, управление состоянием, input handler, GameLoop | [`src/games/tetris/TetrisGame.ts`](src/games/tetris/TetrisGame.ts) |
| 6 | Создать `tetris.css` — стили для UI | [`src/styles/tetris.css`](src/styles/tetris.css) |
| 7 | Добавить Tetris UI в `index.html` — разметка overlays, хедер, сайдбар | [`index.html`](index.html) |
| 8 | Зарегистрировать игру в `main.ts` + добавить карточку в меню | [`src/main.ts`](src/main.ts), [`index.html`](index.html) |
| 9 | Проверить TypeScript — 0 ошибок | `npx tsc --noEmit` |
| 10 | Проверить Vite build | `npx vite build` |
| 11 | Протестировать: геймпад + клавиатура | — |
