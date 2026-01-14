# VibeApp - Облачное хранилище с E2E шифрованием

Безопасное облачное хранилище для личных данных с client-side шифрованием.

## Текущий статус: Релиз 1 (MVP) - Авторизация

✅ **Реализовано:**
- Backend структура (Python + FastAPI)
- SQLAlchemy модели (User, File)
- Регистрация пользователя (POST /auth/register)
- Вход с rate limiting (POST /auth/login)
- JWT аутентификация (GET /auth/me)
- PostgreSQL Docker Compose конфигурация

🚧 **В процессе:**
- Frontend (React + TypeScript)

## Технологии

**Backend:**
- Python 3.11+
- FastAPI 0.104
- SQLAlchemy 2.0
- PostgreSQL 16
- JWT (python-jose)
- bcrypt (passlib)

**Frontend (планируется):**
- React 18.3+
- TypeScript 5.3+
- Vite 5+
- Tailwind CSS
- React Router 6

## Быстрый старт

### Предварительные требования

1. **Python 3.11+**
   ```bash
   python --version
   ```

2. **Docker Desktop**
   - Запустите Docker Desktop перед началом работы
   - Проверьте: `docker --version`

3. **Node.js 18+** (для frontend)
   ```bash
   node --version
   ```

### Установка и запуск

#### 1. Клонирование и установка backend

```bash
cd backend

# Создать виртуальное окружение
python3 -m venv venv
source venv/bin/activate  # На Windows: venv\Scripts\activate

# Установить зависимости
pip install -r requirements.txt

# Создать .env файл (уже создан из .env.example)
# Проверьте настройки в backend/.env
```

#### 2. Запуск PostgreSQL

```bash
# Из корня проекта
docker-compose up -d

# Проверка статуса
docker-compose ps
```

#### 3. Запуск FastAPI backend

```bash
cd backend

# Убедитесь что виртуальное окружение активировано
source venv/bin/activate

# Запуск сервера
uvicorn app.main:app --reload --port 8000
```

Backend будет доступен на **http://localhost:8000**

API документация: **http://localhost:8000/docs** (Swagger UI)

### Тестирование API

#### 1. Health Check

```bash
curl http://localhost:8000/health
```

Ответ:
```json
{
  "status": "healthy",
  "version": "1.0.0"
}
```

#### 2. Регистрация пользователя

```bash
curl -X POST http://localhost:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123"
  }'
```

Ответ:
```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "user": {
    "id": "uuid",
    "email": "test@example.com",
    "storage_used": 0,
    "storage_quota": 214748364800,
    "storage_used_percent": 0.0
  }
}
```

#### 3. Вход

```bash
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "SecurePass123"
  }'
```

#### 4. Получение информации о пользователе

```bash
TOKEN="your-jwt-token-here"

curl -X GET http://localhost:8000/auth/me \
  -H "Authorization: Bearer $TOKEN"
```

#### 5. Тестирование rate limiting

Попробуйте войти с неверным паролем 3 раза:

```bash
# 1-я попытка
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "wrong"}'

# 2-я попытка
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "wrong"}'

# 3-я попытка
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "wrong"}'

# 4-я попытка (будет заблокирована на 5 минут)
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "wrong"}'
```

## Структура проекта

```
VibeApp/
├── backend/
│   ├── app/
│   │   ├── models/          # SQLAlchemy модели
│   │   │   ├── user.py
│   │   │   └── file.py
│   │   ├── schemas/         # Pydantic схемы
│   │   │   └── auth.py
│   │   ├── routers/         # API эндпоинты
│   │   │   └── auth.py
│   │   ├── services/        # Бизнес-логика
│   │   │   └── auth_service.py
│   │   ├── utils/           # Утилиты
│   │   │   └── security.py  # JWT, bcrypt
│   │   ├── config.py        # Настройки
│   │   ├── database.py      # SQLAlchemy setup
│   │   └── main.py          # FastAPI app
│   ├── requirements.txt
│   ├── .env
│   └── .env.example
├── frontend/               # (В процессе разработки)
├── docker-compose.yml     # PostgreSQL
├── .gitignore
└── README.md
```

## API Endpoints

### Authentication

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| POST | `/auth/register` | Регистрация | ❌ |
| POST | `/auth/login` | Вход | ❌ |
| GET | `/auth/me` | Текущий пользователь | ✅ |

### Health

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| GET | `/health` | Health check | ❌ |

## Безопасность

**Реализовано:**
- ✅ JWT аутентификация
- ✅ bcrypt хеширование паролей
- ✅ Rate limiting (3 попытки входа, 5 мин блокировка)
- ✅ Email валидация
- ✅ Пароль минимум 8 символов
- ✅ CORS настроен для frontend (localhost:5173)

**Планируется (Релиз 2):**
- 🔜 Client-side E2E шифрование (ChaCha20-Poly1305)
- 🔜 Refresh tokens
- 🔜 Argon2id вместо bcrypt
- 🔜 HTTPS only в production

## Следующие шаги

### Неделя 1 (текущая): Backend + Auth
- [x] Структура проекта
- [x] PostgreSQL setup
- [x] SQLAlchemy модели
- [x] POST /auth/register
- [x] POST /auth/login с rate limiting
- [x] GET /auth/me
- [ ] Alembic миграции (опционально)

### Неделя 2: Frontend
- [ ] React + Vite setup
- [ ] TailwindCSS
- [ ] LoginPage
- [ ] RegisterPage
- [ ] AuthContext
- [ ] Интеграция с backend

### Релиз 1.5: Базовые файлы
- [ ] Загрузка файлов до 4MB
- [ ] Список файлов
- [ ] Скачивание файлов
- [ ] Dashboard с квотой

## Troubleshooting

**Docker не запускается:**
- Убедитесь что Docker Desktop запущен
- Проверьте: `docker ps`

**Backend ошибка подключения к БД:**
- Проверьте что PostgreSQL запущен: `docker-compose ps`
- Проверьте .env файл: `DATABASE_URL`

**Port 8000 занят:**
- Измените порт в команде запуска: `uvicorn app.main:app --reload --port 8001`

## Лицензия

Private project

## Контакты

VibeApp Team
