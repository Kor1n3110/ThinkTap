# ThinkTap frontend

```powershell
pnpm install
pnpm dev
```

Vite выведет локальный адрес приложения после запуска. В режиме разработки запросы `/api` и WebSocket-соединения перенаправляются на FastAPI backend по адресу `http://127.0.0.1:8002`.

Production-сборка:

```powershell
pnpm build
```

Готовые файлы создаются в `web/dist/`.
