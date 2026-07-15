# ThinkTap backend

REST API и WebSocket-сервер приложения ThinkTap.

## Запуск

Из корня проекта:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python backend/init_db.py
backend/.venv/Scripts/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8002
```

В режиме разработки база SQLite и секрет сессии создаются автоматически в `backend/data`. Эти файлы не входят в репозиторий.

## Production

Перед запуском задайте переменные из `.env.example`:

- `THINKTAP_SECRET_KEY` — случайный секрет длиной не менее 32 символов;
- `THINKTAP_DATABASE_PATH` — путь к базе вне каталога проекта;
- `THINKTAP_COOKIE_SECURE=true`;
- точные значения `THINKTAP_ALLOWED_HOSTS` и `THINKTAP_ALLOWED_ORIGINS`;
- `THINKTAP_ENV=production` для отключения `/docs`, `/redoc` и `/openapi.json`.

TLS должен завершаться на reverse proxy. Для нескольких процессов приложения локальный ограничитель запросов следует заменить общим хранилищем, например Redis.

## Восстановление пароля

Отправка email настраивается переменными `THINKTAP_SMTP_*`, а отправка SMS — `THINKTAP_SMS_*`. Коды восстановления действуют 10 минут, сохраняются только в виде HMAC-хеша и становятся недействительными после успешной проверки или пяти ошибочных попыток.

## Live-квизы

Комнаты используют REST API `/api/live/*` и WebSocket `/ws/live/{code}`. Проверка ответов и начисление баллов выполняются на сервере. Серверный таймер автоматически переключает вопросы и завершает игру после последнего вопроса.

## Тесты

```powershell
backend/.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
cd backend
.venv/Scripts/python -m unittest discover -s tests -v
```
