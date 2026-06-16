# Game Hub

Веб-хаб с мини-играми: **Змейка** и **Тетрис**. Поддержка клавиатуры, тач-управления и геймпада.

## Требования

- [Node.js](https://nodejs.org/) 18+ (рекомендуется LTS)
- npm (идёт вместе с Node.js)

## Быстрый старт

```bash
# Клонировать репозиторий
git clone https://github.com/<ваш-username>/<имя-репозитория>.git
cd <имя-репозитория>

# Установить зависимости
npm install

# Запустить dev-сервер (http://localhost:8080)
npm run dev
```

## Скрипты

| Команда | Описание |
|---------|----------|
| `npm run dev` | Локальная разработка с hot-reload |
| `npm run build` | Сборка в папку `dist/` |
| `npm run preview` | Просмотр production-сборки |

## Управление

### Змейка
- **WASD** / стрелки — движение
- **Space** — пауза
- **Escape** — в меню

### Тетрис
- **← →** — движение, **↑ / W** — вращение
- **↓ / S** — ускоренное падение, **Space** — сброс
- **C / Shift** — hold, **P** — пауза
- **Геймпад:** D-Pad / стик — движение, **X** — вращение, **A** — сброс

## Структура проекта

```
src/
  games/       # Игры (snake, tetris)
  core/        # Game loop, input, storage
  renderer/    # Canvas-рендеринг
  styles/      # CSS
public/        # PWA: manifest, service worker, иконки
```

## Деплой

После `npm run build` содержимое папки `dist/` можно выложить на любой статический хостинг (GitHub Pages, Netlify, nginx и т.д.).
