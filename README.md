# ThinkTap

ThinkTap — веб-приложение для проведения интерактивных квизов в реальном времени. Организаторы создают и запускают квизы, а участники подключаются по коду комнаты, отвечают на вопросы и видят итоговый рейтинг.

## Возможности

- регистрация и авторизация организаторов и участников;
- создание, редактирование, публикация и прохождение квизов;
- текстовые вопросы и вопросы с изображениями;
- одиночный и множественный выбор ответа;
- подключение к комнате по шестизначному коду;
- синхронизация игры через WebSocket;
- автоматическое переключение вопросов по таймеру;
- подсчёт баллов и таблица лидеров;
- личный кабинет, история игр и уведомления;
- каталог и поиск опубликованных квизов.

## Технологии

- Frontend: React, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React.
- Backend: Python, FastAPI, WebSocket.
- База данных: SQLite для локальной разработки.

## Локальный запуск

Требуются Python 3.12+, Node.js 20.19+ и pnpm.

### Backend

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python backend/init_db.py
backend/.venv/Scripts/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8002
```

### Frontend

В отдельном окне терминала:

```powershell
cd web
pnpm install
pnpm dev
```

После запуска откройте адрес, который покажет Vite. Запросы `/api` и WebSocket-соединения в режиме разработки перенаправляются на backend.

## Проверка

```powershell
cd backend
.venv/Scripts/python -m unittest discover -s tests -v
cd web
pnpm typecheck
pnpm build
```

## Конфигурация

Для production скопируйте `.env.example` в `.env` и задайте собственные значения. Файл `.env`, локальная база, загруженные пользователями изображения и секреты исключены из репозитория.
