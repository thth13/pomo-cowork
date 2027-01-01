# 🍅 Pomodoro Timer

Красивый помодоро таймер с возможностью видеть активность других пользователей в режиме реального времени.

## ✨ Возможности

- 🔐 **Регистрация и аутентификация** - создание аккаунтов пользователей
- ⏰ **Помодоро таймер** - классическая техника 25/5/15 минут (настраивается)
- 👥 **Real-time активность** - видите над чем работают другие пользователи
- 📊 **Статистика с графиками** - подробная аналитика продуктивности
- ⚙️ **Настройки** - кастомизация длительности сессий, звуков и уведомлений
- 🎨 **Красивый дизайн** - современный UI с анимациями
- 🌐 **WebSocket** - обновления в реальном времени

## 🚀 Быстрый старт

### Установка зависимостей

```bash
npm install
```

### Настройка базы данных

1. Создайте файл `.env` в корне проекта:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public"
JWT_SECRET="your-super-secret-jwt-key-change-in-production"
WS_PORT=3001
```

Замените `USER`, `PASSWORD`, `HOST` и `DATABASE` данными подключения к вашей PostgreSQL.
Prisma читает `DATABASE_URL` через `prisma/schema.prisma`; переменная обязательна
для запросов к базе данных. На сервере задайте её в переменных окружения приложения.

Приложение ограничивает пул Prisma тремя соединениями на процесс по умолчанию.
Параметр `connection_limit` в `DATABASE_URL` переопределяет этот лимит; суммарно
все процессы приложения должны укладываться в лимит соединений базы/пулера.
При изменении настройки перезапустите dev-сервер: hot reload сохраняет старый
экземпляр Prisma и его пул. Это ограничение в `lib/db.ts` относится к приложению;
Prisma CLI использует параметры непосредственно из `DATABASE_URL`.

2. Инициализируйте базу данных:

```bash
npx prisma generate
npx prisma db push
```

### Запуск приложения

1. Запустите WebSocket сервер:

```bash
npm run dev:server
```

2. В новом терминале запустите Next.js:

```bash
npm run dev
```

3. Откройте [http://localhost:3000](http://localhost:3000) в браузере

## 🏗️ Технологии

- **Frontend**: Next.js 14, React, TypeScript, Tailwind CSS
- **Backend**: Next.js API Routes, Express.js для WebSocket
- **Database**: PostgreSQL с Prisma ORM
- **Real-time**: Socket.io
- **State Management**: Zustand
- **Charts**: Chart.js + react-chartjs-2
- **Animations**: Framer Motion
- **Auth**: JWT токены с bcrypt

## 📱 Структура проекта

```
pomodo/
├── app/                    # Next.js App Router
│   ├── api/               # API маршруты
│   ├── profile/           # Страница статистики
│   ├── settings/          # Страница настроек
│   └── page.tsx           # Главная страница
├── components/            # React компоненты
├── hooks/                 # Кастомные хуки
├── lib/                   # Утилиты
├── prisma/                # Схема базы данных
├── server/                # WebSocket сервер
├── store/                 # Zustand стейт
└── types/                 # TypeScript типы
```

## 🎯 Использование

1. **Регистрация**: Создайте аккаунт на главной странице
2. **Запуск таймера**: Укажите задачу и нажмите "Начать"
3. **Просмотр активности**: Внизу страницы видны таймеры других пользователей
4. **Статистика**: Перейдите в профиль для просмотра графиков
5. **Настройки**: Настройте длительность сессий и уведомления

## 🔧 API Endpoints

### Аутентификация
- `POST /api/auth/register` - Регистрация
- `POST /api/auth/login` - Вход
- `GET /api/auth/me` - Текущий пользователь

### Сессии
- `POST /api/sessions` - Создать сессию
- `GET /api/sessions` - Получить сессии пользователя
- `PUT /api/sessions/[id]` - Обновить сессию
- Онлайн-сессии передаются только через Socket.IO (`session-update`); список хранится в памяти сокет-сервера и восстанавливается клиентами при переподключении.

### Групповые сессии
- `GET /api/group-sessions` - Ближайшие групповые сессии; `?room=` — сессии комнаты
- `POST /api/group-sessions` - Запланировать групповую сессию
- `GET /api/group-sessions/history?timezone=` - Личная статистика групповых сессий
- `GET /api/admin/group-sessions?page=` - Журнал проведённых сессий с участниками (админ)
- `GET /api/group-sessions/[id]` - Одна сессия с участниками
- `POST /api/group-sessions/[id]` - Действие: `join`, `check-in`, `leave`, `cancel`, `task`

### Настройки и статистика
- `GET /api/settings` - Получить настройки
- `PUT /api/settings` - Обновить настройки
- `GET /api/stats` - Получить статистику

### Видеокомнаты для body doubling

Страница `/body-doubling-online/video` подключается к пространству имён `/body-doubling` через существующий `NEXT_PUBLIC_SOCKET_URL` и путь `/socket`. Обновляйте сайт и Socket.IO-сервер вместе. Камера и микрофон требуют HTTPS или localhost. Комнаты и таймеры живут в памяти одного экземпляра Socket.IO. После перезапуска сервера прежние приглашения истекают.

WebRTC использует STUN для прямого соединения. Для участников за строгим NAT или корпоративным файрволом настройте TURN на Socket.IO-сервере. Переменная `VIDEO_TURN_URLS` принимает список адресов через запятую (например, `turn:relay.example.org:3478,turns:relay.example.org:443?transport=tcp`), а `VIDEO_TURN_SECRET` — общий секрет TURN REST на ретрансляторе. Сервер выдаёт участникам временные учётные данные. Через `VIDEO_STUN_URL` можно задать свой STUN вместо стандартного. Секрет хранится только на сервере.

События `body_doubling.room_created`, `body_doubling.partner_joined` и `body_doubling.first_paired_round_completed` в логах сокет-сервера позволяют сравнить количество созданных комнат, пар и комнат с завершённым блоком. Имена и ссылки в эти события не входят.

## 🌐 WebSocket Events

- `session-start` - Начало сессии
- `session-pause` - Пауза сессии
- `session-end` - Завершение сессии
- `timer-tick` - Обновление времени
- `session-update` - Обновление списка активных сессий
- `friends-changed` - Сигнал перечитать `/api/friends`; личные данные через сокет не передаются
- `groups-changed` - Сигнал перечитать `/api/group-sessions`; данных не содержит
- `pairs-update` - Публичный список пар Focus Friends; `null` означает, что клиент должен опрашивать `/api/friends/active` сам
- `pairs-changed` - Просьба клиента перечитать список пар; сами данные сокет-сервер берёт только у сайта (`API_URL`)

## 🎨 Дизайн

Приложение использует современный дизайн с:
- Градиентными фонами
- Плавными анимациями
- Адаптивной версткой
- Красивыми карточками
- Интерактивными элементами

## 📊 Статистика включает

- Общее количество сессий
- Общее время работы
- Сегодняшняя активность
- Недельные и месячные графики
- Распределение типов сессий
- Система достижений

## ⚙️ Настройки

- Длительность рабочих сессий (1-60 мин)
- Длительность коротких перерывов (1-30 мин)
- Длительность длинных перерывов (1-60 мин)
- Количество сессий до длинного перерыва
- Звуковые уведомления
- Браузерные уведомления

## 🔄 Development

### Скрипты

```bash
npm run dev          # Запуск Next.js в dev режиме
npm run dev:server   # Запуск WebSocket сервера
npm run build        # Сборка для продакшена
npm run start        # Запуск продакшен сервера
npm run lint         # Линтинг кода
```

### База данных

```bash
npx prisma studio    # Открыть Prisma Studio
npx prisma generate  # Генерация клиента
npx prisma db push   # Применение схемы
npx prisma db pull   # Обновление схемы
```

## 📝 Лицензия

MIT

## 🤝 Вклад в проект

Приветствуются Pull Request'ы! Для крупных изменений сначала откройте Issue для обсуждения.

---

Создано с ❤️ для повышения продуктивности

### Toggl Track

Set `TOGGL_ENCRYPTION_KEY` to a persistent base64-encoded 32-byte secret
(generate once with `openssl rand -base64 32`). Use the same value on every
server instance. The server uses it to encrypt personal Toggl API tokens.
Deploy the database migration with `npm run prisma:migrate` and generate the
Prisma client during installation as usual.

Stopping or completing a timer saves the session first, then attempts to send
its Toggl entry and any pending entries for the same account. Failed deliveries
stay queued for the next timer stop. The settings page also offers a manual
retry after a delivery error.

Signed-in users can connect their personal API token and choose a workspace
under Settings → Toggl Track. New completed work pomodoros and stopped trackers
are exported with the task name and active duration. Disconnecting removes the
stored token and outstanding queue. Entries already sent remain in Toggl.

Under **Settings → Toggl Track → Map projects**, choose an active Toggl
project for each PomoCowork project. Tasks inherit their work project's
mapping. Standalone journal projects can also be mapped. The destination is
saved when a session finishes, so retries use the same project. Unmapped
sessions are exported without a project. Disconnecting clears the mappings.
