# План: Максимально эффективный логгер

## 🔍 Диагностика: почему не работает змейка

**Корневая проблема:** `SnakeGame` **никогда не регистрируется** в `Launcher`.

- `main.ts` импортирует `./games/snake/SnakeGame.js` но не вызывает `Launcher.register(SnakeGame)`
- `SnakeGame.ts` не имеет кода регистрации на своем конце
- В `launcher.ts:89` — `this.games.get(gameId)` всегда возвращает `undefined`
- Консоль показывает `[Launcher] switchGame('snake') ✗ NOT found`

**Вторичные проблемы**, которые логгер должен будет выявить:
- `SnakeGame` использует `static meta = {...}` — работает только в современном JS/TS
- Возможны ошибки загрузки CSS-модулей (Vite может не подхватить @import)
- Нет логирования промежуточных шагов инициализации

---

## Архитектура логгера: 4 фазы

```
┌─────────────────────────────────────────────────────────────┐
│                    Bootstrap (inline HTML)                    │
│  window.__BOOT_LOG → хватает onerror, unhandledrejection     │
│  Работает ДО загрузки любых модулей                          │
├─────────────────────────────────────────────────────────────┤
│                    Logger.ts (ES module)                      │
│  Забирает данные из __BOOT_LOG, продолжает логировать        │
│  Уровни, модули, тайминг, фильтрация                         │
├─────────────────────────────────────────────────────────────┤
│                    LogOverlay.ts                              │
│  Визуальный overlay на странице (Ctrl+Shift+L)               │
│  Цветная лента, фильтры, экспорт                             │
└─────────────────────────────────────────────────────────────┘
```

---

## Фаза 1: Bootstrap-логгер

**Где:** inline `<script>` в `<head>` `index.html` (ДО `type="module"`)

**Что делает:**
- Создаёт `window.__BOOT_LOG` — минимальный синхронный логгер
- Перехватывает `window.onerror`, `unhandledrejection`
- Сохраняет все логи в `window.__LOG` (ring buffer, 500 записей)
- Дублирует в console со стилизованными префиксами
- При FATAL-ошибке — красная рамка у `<body>`

**Формат записи:**
```typescript
interface LogEntry {
    id: number;
    time: number;          // performance.now()
    timestamp: number;     // Date.now()
    level: 'DEBUG'|'INFO'|'WARN'|'ERROR'|'FATAL';
    module: string;
    msg: string;
    data?: unknown;
    stack?: string;
    duration?: number;     // время от предыдущей метки
}
```

**Размер:** < 1KB (встроенный в HTML)

---

## Фаза 2: Основной Logger.ts

**Где:** `src/logger/Logger.ts`

**API:**
```typescript
class Logger {
    static module(name: string): LoggerInstance;
    // Статические методы
    static setLevel(minLevel: LogLevel): void;
    static getEntries(): LogEntry[];
    static clear(): void;
    static export(): string;  // JSON export

    // Методы экземпляра (чейнинг)
    debug(msg: string, data?: unknown): this;
    info(msg: string, data?: unknown): this;
    warn(msg: string, data?: unknown): this;
    error(msg: string, data?: unknown): this;
    fatal(msg: string, data?: unknown): this;

    // Тайминг
    time(label: string): this;   // начать замер
    timeEnd(label: string): this;// закончить замер, залогировать duration

    // Группировка
    group(label: string): void;
    groupEnd(): void;
}
```

**Использование:**
```typescript
const log = Logger.module('Launcher');
log.info('init started');
// ...
log.info('init completed');
```

**Что делает:**
- Забирает все записи из `window.__LOG` в свою историю
- Добавляет уровни DEBUG/INFO/WARN/ERROR/FATAL
- Фильтрация по минимальному уровню (например, не показывать DEBUG в production)
- Тайминг между `time()`/`timeEnd()` с автоматическим логированием duration
- Собирает статистику: количество ошибок по модулям

---

## Фаза 3: LogOverlay.ts

**Где:** `src/logger/LogOverlay.ts`

**UI:**
- Полупрозрачный тёмный overlay поверх всей страницы
- Список логов, цветовая кодировка:
  - DEBUG: серый
  - INFO: белый/голубой
  - WARN: жёлтый
  - ERROR: красный
  - FATAL: красный жирный с рамкой
- Полоса фильтрации сверху (по уровню, по модулю)
- Кнопка "Экспорт" (копирует JSON в буфер обмена)
- Кнопка "Очистить"
- Счётчик: `ERROR: 3 | WARN: 5 | всего: 128`

**Взаимодействие:**
- `Ctrl+Shift+L` — показать/скрыть
- Клик по записи — раскрыть details (stack trace, data)
- Авто-скролл вниз при новых записях (если скролл внизу)
- Обновление через `requestAnimationFrame` (батчинг)

**Производительность:**
- Не создаёт DOM-элементов на каждый лог
- Использует виртуальный список (только видимые строки)
- Не блокирует основной поток — все операции синхронные снаружи,

---

## Фаза 4: Интеграция

### 4.1. Регистрация SnakeGame (критический фикс)

В `main.ts` добавить:
```typescript
import { default as Launcher } from './launcher.js';
import { SnakeGame } from './games/snake/SnakeGame.js';

Launcher.register(SnakeGame);
```

### 4.2. Подключение логгера

В `index.html`:
```html
<head>
    <script>
        // Bootstrap logger (inline, <1KB)
        // ...
    </script>
</head>
<body>
    <!-- ... -->
    <script type="module" src="/src/main.ts"></script>
</body>
```

В `main.ts`:
```typescript
import { Logger } from './logger/Logger.js';
import { LogOverlay } from './logger/LogOverlay.js';

Logger.init();       // забирает bootstrap-записи
LogOverlay.init();   // инициализирует overlay
```

### 4.3. Замена console.log на Logger

Ключевые места для замены (по приоритету):
1. `launcher.ts` — все `console.log/warn/error`
2. `SnakeGame.ts` — конструктор, start, destroy, gameOver
3. `Snake.ts` — init, move
4. `Food.ts` — init, spawn
5. `CanvasRenderer.ts` — resize
6. `GameLoop.ts` — start, stop, pause

Дополнительно — добавить маркеры времени:
```
Logger.module('App').time('total');
Logger.module('Launcher').time('init');
// ...
Logger.module('Launcher').timeEnd('init');
Logger.module('Snake').time('constructor');
// ...
Logger.module('App').timeEnd('total');
```

### 4.4. Перехватчики ошибок (bootstrap)

Уже встроены в bootstrap:
- `window.onerror` — ловит необработанные исключения
- `unhandledrejection` — ловит упавшие Promise
- Обёртка `console.error/warn/log` — перехватывает сторонние вызовы

---

## Структура файлов

```
src/
  logger/
    Logger.ts          → основной класс логгера
    LogOverlay.ts      → визуальный overlay
    types.ts           → LogEntry, LogLevel типы
```

```html
index.html            → + inline bootstrap <script>
```

---

## План выполнения (пошагово)

### Шаг 1: Bootstrap
- Добавить inline `<script>` в `index.html` с `window.__BOOT_LOG`
- Перехват onerror, unhandledrejection
- Ring buffer на 500 записей
- Стилизованный вывод в console

### Шаг 2: Logger.ts
- Создать `src/logger/types.ts` (LogLevel enum, LogEntry interface)
- Создать `src/logger/Logger.ts`
- `Logger.module()`, уровни, фильтрация
- Забор bootstrap-записей при инициализации
- Тайминг time()/timeEnd()

### Шаг 3: LogOverlay.ts
- Создать `src/logger/LogOverlay.ts`
- Overlay UI через createElement (без зависимостей)
- Ctrl+Shift+L toggle
- Цветовая кодировка уровней
- Фильтры по уровню и модулю
- Экспорт в буфер обмена

### Шаг 4: Интеграция
- Заменить все `console.log` на вызовы Logger в:
  - `launcher.ts`
  - `SnakeGame.ts`
  - `Snake.ts`
  - `Food.ts`
  - `CanvasRenderer.ts`
  - `GameLoop.ts`
- Добавить регистрацию `SnakeGame` в `main.ts`
- Добавить тайминги загрузки

### Шаг 5: Проверка
- TypeScript компиляция: 0 errors
- Vite build: успешно
- Змейка запускается из меню
- Логгер показывает все этапы загрузки
- Overlay открывается/закрывается
- Экспорт логов работает
