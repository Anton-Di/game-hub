# Архитектура: Реструктуризация под взрослый проект

## Текущие проблемы

### Производительность (snake.js)
| Проблема | Место | Влияние |
|----------|-------|---------|
| `drawGrid()` — индивидуальные `beginPath/stroke` на линию | `snake.js:426-453` | O(n + m) canvas операций каждый кадр |
| Шахматная доска — `fillRect` на каждую клетку | `snake.js:444-451` | Ещё O(cols×rows) операций |
| `getDirKey()` — `Object.entries(DIR)` каждый кадр | `snake.js:285-289` | Создание массива, аллокация |
| `spawnFood()` — полный перебор всех клеток | `snake.js:213-227` | O(cols×rows) при каждом съедении |
| `eatEffects` — создание/удаление объектов | `snake.js:322-326, 354-359` | Давление на GC |
| `drawSnake()` — `lerp/rgb()` на каждый сегмент | `snake.js:466-484` | Вычисления + строки каждый кадр |
| Градиенты в `draw()` и `drawFood()` | `snake.js:407-410, 557-563` | Объекты создаются каждый кадр |
| `shadowBlur` — дорогой рендеринг | `snake.js:463-464, 565-566` | Slow path в Canvas2D |

### Архитектура
- Монолитные файлы: `snake.js` (802 строки), `style.css` (808 строк)
- Нет системы сборки — всё вручную
- Нет TypeScript — отсутствие типов
- Нет разделения на слои (рендерер, логика, ввод)
- Нет asset-менеджера
- Нет Service Worker / PWA
- Нет development/production конфигурации

---

## Целевая архитектура

```
snake/
├── index.html                  # Entry point (минимум)
├── package.json                # Зависимости, скрипты
├── vite.config.js              # Vite config
├── tsconfig.json               # TypeScript config
│
├── public/                     # Статика (без хэшей)
│   ├── manifest.json           # PWA manifest
│   ├── sw.js                   # Service Worker
│   └── icons/
│       ├── icon-192.png
│       └── icon-512.png
│
├── src/
│   ├── main.ts                 # Точка входа: Launcher.init()
│   │
│   ├── launcher.ts             # Game Launcher + Menu
│   │
│   ├── core/                   # Общие модули
│   │   ├── GameLoop.ts         # rAF + accumulator timing
│   │   ├── InputManager.ts     # Клавиатура + touch + gamepad
│   │   ├── ObjectPool.ts       # Пул объектов (утилизация)
│   │   ├── Storage.ts          # localStorage с try/catch
│   │   └── math.ts             # randInt, lerp, clamp
│   │
│   ├── renderer/               # Система рендеринга
│   │   ├── CanvasRenderer.ts   # Обёртка над ctx
│   │   ├── OffscreenGrid.ts    # Статичная сетка (рендер 1 раз)
│   │   ├── ParticleSystem.ts   # Частицы (eat effects)
│   │   └── drawRoundRect.ts    # Утилита
│   │
│   ├── games/                  # Игры
│   │   ├── contract.ts         # Interface: GameContract
│   │   ├── snake/
│   │   │   ├── SnakeGame.ts    # Основной класс игры
│   │   │   ├── Snake.ts        # Логика змейки (массив, коллизии)
│   │   │   ├── Food.ts         # Логика еды
│   │   │   ├── SnakeConfig.ts  # Конфигурация сложности
│   │   │   └── SnakeRenderer.ts# Рендеринг змейки + еды + эффектов
│   │   └── contra/
│   │       └── (future)
│   │
│   └── styles/
│       ├── main.css            # Variables, reset, layout
│       ├── menu.css            # Menu screen, cards
│       ├── game.css            # Game screen, overlays
│       └── snake.css           # Snake-specific styles
│
└── plans/
    └── architecture.md
```

---

## Оптимизации производительности

### 1. OffscreenCanvas для сетки
```typescript
class OffscreenGrid {
    private cache: HTMLCanvasElement | null = null;

    render(ctx: CanvasRenderingContext2D, cols: number, rows: number, cellSize: number) {
        if (!this.cache || this.cache.width !== cols * cellSize) {
            this.cache = document.createElement('canvas');
            this.cache.width = cols * cellSize;
            this.cache.height = rows * cellSize;
            const cacheCtx = this.cache.getContext('2d')!;
            // Отрисовка сетки + шахматки ОДИН РАЗ
            this.drawGrid(cacheCtx, cols, rows, cellSize);
        }
        ctx.drawImage(this.cache, 0, 0); // ⚡ Одна операция вместо O(n²)
    }
}
```
**Эффект:** ~400 canvas операций/кадр → 1 drawImage/кадр

### 2. Убрать getDirKey() — хранить направление как число
```typescript
// Вместо DIR = { UP: {x:0,y:-1}, ... } используем enum
enum Dir { UP, DOWN, LEFT, RIGHT }

// Вектор для движения получаем из таблицы
const DIR_VEC: Record<Dir, Vec2> = {
    [Dir.UP]:    { x: 0, y: -1 },
    [Dir.DOWN]:  { x: 0, y: 1 },
    [Dir.LEFT]:  { x: -1, y: 0 },
    [Dir.RIGHT]: { x: 1, y: 0 },
};
const OPPOSITE: Record<Dir, Dir> = {
    [Dir.UP]: Dir.DOWN,
    [Dir.DOWN]: Dir.UP,
    [Dir.LEFT]: Dir.RIGHT,
    [Dir.RIGHT]: Dir.LEFT,
};
```
**Эффект:** Без `getDirKey()` — нет аллокаций, O(1) lookup

### 3. Object Pool для eat effects
```typescript
class ObjectPool<T> {
    private pool: T[] = [];
    private factory: () => T;
    
    acquire(): T { return this.pool.pop() || this.factory(); }
    release(obj: T): void { this.pool.push(obj); }
}
```
**Эффект:** Нет GC-пауз от создания/удаления объектов

### 4. Типизированные массивы для змейки
```typescript
// Вместо массива объектов: [{x, y}, {x, y}, ...]
// Используем два Float32Array для x и y координат
// или один FlatArray: [x0, y0, x1, y1, ...]
class SnakeBody {
    private data: Int8Array;  // координаты от 0..25, хватит Int8
    private head: number = 0;
    private _length: number;
    
    constructor(maxLength: number) {
        this.data = new Int8Array(maxLength * 2);
    }
}
```
**Эффект:** Компактное хранение, нет boxing/unboxing объектов, кеш-локальность

### 5. Инкрементальный spawnFood()
```typescript
// Вместо перебора всех клеток — поддерживаем список свободных
class FoodSpawner {
    private freeCells: Vec2[] = [];
    
    init(cols: number, rows: number) {
        this.freeCells = [];
        for (let x = 0; x < cols; x++)
            for (let y = 0; y < rows; y++)
                this.freeCells.push({ x, y });
    }
    
    onSnakeMove(head: Vec2, tailRemoved: Vec2 | null) {
        // Удаляем голову из списка
        const idx = this.freeCells.findIndex(c => c.x === head.x && c.y === head.y);
        if (idx >= 0) this.freeCells.splice(idx, 1);
        // Возвращаем хвост
        if (tailRemoved) this.freeCells.push(tailRemoved);
    }
    
    spawn(): Vec2 {
        return this.freeCells[randInt(0, this.freeCells.length - 1)];
    }
}
```
**Эффект:** O(1) вместо O(cols×rows) при spawn, O(n) обслуживание вместо O(cols×rows)

### 6. Кэширование градиентов
```typescript
class GradientCache {
    private cache = new Map<string, CanvasGradient>();
    
    get(key: string, factory: () => CanvasGradient): CanvasGradient {
        let g = this.cache.get(key);
        if (!g) { g = factory(); this.cache.set(key, g); }
        return g;
    }
}
```
**Эффект:** Новый CanvasGradient объект не создаётся каждый кадр

### 7. Оптимизация drawSnake()
```typescript
// Пред-вычисленные цвета сегментов
// Цвета меняются ТОЛЬКО при росте змейки
private segmentColors: string[] = [];

updateColors() {
    this.segmentColors = this.snake.map((_, i) => {
        const t = this.snake.length > 1 ? i / (this.snake.length - 1) : 0;
        const r = lerp(0, 30, t);
        const g = lerp(255, 180, t);
        const b = lerp(136, 80, t);
        return `rgb(${r},${g},${b})`;
    });
}
```
**Эффект:** Нет lerp/rgb вычислений в draw()

---

## Сборка (Vite)

```javascript
// vite.config.js
export default {
    build: {
        target: 'es2020',
        outDir: 'dist',
        minify: 'terser',
        sourcemap: false,
        rollupOptions: {
            output: {
                manualChunks: {
                    core: ['/src/core/GameLoop.ts', '/src/core/InputManager.ts'],
                    snake: ['/src/games/snake/SnakeGame.ts'],
                },
            },
        },
    },
    server: {
        port: 8080,
    },
};
```

---

## PWA

```json
// manifest.json
{
    "name": "Game Hub",
    "short_name": "GameHub",
    "start_url": "/",
    "display": "standalone",
    "background_color": "#0a0a1a",
    "theme_color": "#0a0a1a",
    "icons": [
        { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
        { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
    ]
}
```

Service Worker: cache-first для статики, network-first для API.

---

## План реализации (пошагово)

```mermaid
flowchart TD
    A[1. Vite + TypeScript] --> B[2. Core modules]
    B --> C[3. Renderer system]
    C --> D[4. Рефакторинг Snake]
    D --> E[5. Оптимизации]
    E --> F[6. CSS Modules]
    F --> G[7. PWA]
    G --> H[8. Деплой]
```

### Шаг 1: Инфраструктура
- [ ] `npm init`, установка `vite`, `typescript`
- [ ] `vite.config.js` — dev server, build config
- [ ] `tsconfig.json` — strict mode, es2020 target
- [ ] `index.html` — очистить от лишнего, оставить `<div id="app">`
- [ ] `src/main.ts` — точка входа
- [ ] Проверка: `npm run dev` работает

### Шаг 2: Core модули
- [ ] `src/core/math.ts` — `randInt`, `lerp`, `clamp`, `Vec2` interface
- [ ] `src/core/GameLoop.ts` — класс GameLoop: rAF + accumulator, pause/resume
- [ ] `src/core/InputManager.ts` — клавиатура (key/code fallback), touch, swipe, подписка на события
- [ ] `src/core/ObjectPool.ts` — generic пул с acquire/release
- [ ] `src/core/Storage.ts` — localStorage с try/catch, префикс ключей

### Шаг 3: Renderer система
- [ ] `src/renderer/CanvasRenderer.ts` — обёртка над ctx: resize, clear, dpr
- [ ] `src/renderer/OffscreenGrid.ts` — сетка на OffscreenCanvas, пересоздание при resize
- [ ] `src/renderer/ParticleSystem.ts` — частицы на ObjectPool, batch update/draw
- [ ] `src/renderer/GradientCache.ts` — кэш градиентов по ключам

### Шаг 4: Launcher (портирование)
- [ ] `src/launcher.ts` — переписать на TypeScript, строгая типизация
- [ ] `src/games/contract.ts` — интерфейс `GameContract`
- [ ] Интеграция с InputManager (проброс событий в активную игру)

### Шаг 5: Рефакторинг Snake (ключевой этап)
- [ ] `src/games/snake/SnakeConfig.ts` — CONFIG + SCORE_PER_FOOD + уровни
- [ ] `src/games/snake/Snake.ts` — логика: `Int8Array` body, движение, коллизии, рост
- [ ] `src/games/snake/Food.ts` — FoodSpawner с инкрементальным обновлением
- [ ] `src/games/snake/SnakeRenderer.ts` — рендеринг: оффскрин сетка, кэш цветов, пул частиц
- [ ] `src/games/snake/SnakeGame.ts` — оркестратор: GameLoop + Snake + Food + SnakeRenderer + UI

### Шаг 6: Оптимизации (внедрить в шаг 5)
- [ ] OffscreenCanvas для сетки
- [ ] `Dir` enum вместо `DIR = {UP: {x,y}}`
- [ ] ObjectPool для eatEffects
- [ ] `Int8Array` для тела змейки
- [ ] Инкрементальный FoodSpawner
- [ ] Кэш градиентов
- [ ] Пред-вычисленные цвета сегментов
- [ ] Группировка canvas save/restore

### Шаг 7: CSS модули
- [ ] `src/styles/variables.css` — CSS custom properties
- [ ] `src/styles/reset.css` — reset, base
- [ ] `src/styles/layout.css` — screens, containers
- [ ] `src/styles/menu.css` — меню, карточки
- [ ] `src/styles/overlays.css` — оверлеи (start, pause, gameover)
- [ ] Import в `main.ts` через Vite

### Шаг 8: PWA
- [ ] `public/manifest.json`
- [ ] `public/sw.js` — cache-first для статики
- [ ] Иконки (192px, 512px) — можно сгенерировать SVG
- [ ] Link в `<head>` index.html

---

## Оценка прироста производительности

| Оптимизация | До | После | Ускорение |
|-------------|----|-------|-----------|
| Сетка | ~80 canvas ops/кадр | 1 drawImage | **~80x** |
| `getDirKey` | Array аллокация/кадр | O(1) lookup | **∞** (нет GC) |
| `spawnFood` | O(n) 400-625 итераций | O(1) | **~500x** |
| `eatEffects` | new/delete каждые 30 кадров | ObjectPool reuse | **~0 GC** |
| Цвета сегментов | Вычисления + строки/кадр | Только при росте | **~20x** |
| Градиенты | Новый объект/кадр | Кэш | **~0 аллокаций** |
| Canvas save/restore | 5-8/кадр | 2-3/кадр | **~2x** |

---

## Критические замечания

1. **Единый canvas для всех игр** — Launcher создаёт canvas, передаёт в игры. Размер один на все игры.
2. **InputManager — единственный слушатель** на `keydown`/`touch`. Игры подписываются через callback.
3. **GameLoop — один на игру** — не используется глобально. Каждая игра создаёт свой экземпляр.
4. **OffscreenGrid пересоздаётся** только при смене сложности или resize.
5. **ObjectPool не бесконечный** — max 50 частиц, старые отбрасываются.
6. **Типизированные массивы** — номера клеток 0..25, помещаются в `Int8Array`.
7. **Vite HMR** — горячая перезагрузка модулей, быстрая разработка.
