# Letmego — многоролевой Telegram-бот на локальной LLM

Многофункциональный Telegram-бот на **aiogram 3.x** с интеграцией локальной LLM
(Ollama / LM Studio / vLLM / llama.cpp — любой OpenAI-совместимый эндпоинт).

Бот содержит **13 ролей-экспертов** в 4 категориях. Пользователь выбирает роль
через инлайн-меню, после чего каждое его сообщение отправляется в LLM с
индивидуальным системным промптом роли и историей диалога (память контекста
в рамках сессии, на базе FSM aiogram).

## Возможности

| Категория | Роли |
|---|---|
| 💻 ИТ, Разработка и Продуктивность | 🔍 Код-ревьюер · 🦆 Резиновая уточка · 🧩 Декомпозитор задач · 🗄 Конвертер ТЗ в SQL |
| 📈 Бизнес, Маркетинг и Контент | ✍️ Мульти-копирайтер · 🦈 Критик стартапов · 🎭 Симулятор клиента |
| 🎓 Обучение, Менторство и Языки | 🗣 Речевой тренажер · 📋 Саммаризатор · 💼 Симулятор собеседований |
| 🌿 Лайфстайл, Психология и Творчество | 💙 Эмпатичный слушатель · 🐉 Текстовая RPG · 🍳 Шеф-повар из холодильника |

**Команды:** `/start` — главное меню (сброс роли и контекста), `/reset` — очистка
истории с сохранением роли, `/help` — справка. Под ответами бота — кнопки
«🔄 Сбросить контекст» и «🏠 Главное меню».

## Структура проекта

```
Letmego/
├── main.py          # Точка входа: запуск polling
├── config.py        # Загрузка конфигурации из .env (python-dotenv)
├── lexicon.py       # Тексты интерфейса + системные промпты 13 ролей
├── keyboards.py     # Инлайн-клавиатуры (CallbackData-фабрики)
├── llm_client.py    # Асинхронный aiohttp-клиент к локальной LLM
├── handlers.py      # Хендлеры команд, колбэков и диалога (FSM)
├── requirements.txt # Зависимости
├── .env.example     # Образец конфигурации
└── .gitignore
```

---

# Пошаговая инструкция по установке и запуску

## Шаг 0. Предварительные требования

- **Python 3.10+** (проверьте: `python --version` / `python3 --version`)
- **Токен Telegram-бота**: напишите [@BotFather](https://t.me/BotFather) →
  `/newbot` → следуйте инструкциям → скопируйте токен вида
  `1234567890:AAA...`
- **Локальный LLM-сервер** (см. Шаг 5).

## Шаг 1. Получение кода

```bash
git clone https://github.com/loxpett55-sudo/Letmego.git
cd Letmego
```

## Шаг 2. Виртуальное окружение и зависимости

**Linux / macOS:**

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

**Windows (PowerShell):**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

> Если PowerShell блокирует активацию скрипта, выполните один раз:
> `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`
> (или используйте `cmd`: `.venv\Scripts\activate.bat`).

### requirements.txt

```
aiogram>=3.15,<4.0
aiohttp>=3.10,<4.0
python-dotenv>=1.0,<2.0
```

## Шаг 3. Файл конфигурации `.env`

Скопируйте образец и заполните:

```bash
# Linux/macOS
cp .env.example .env
# Windows
copy .env.example .env
```

Пример готового `.env`:

```ini
BOT_TOKEN=1234567890:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA

# Эндпоинт локальной LLM (OpenAI-совместимый)
LLM_API_URL=http://localhost:11434/v1/chat/completions
LLM_MODEL_NAME=llama3.1:8b
LLM_API_KEY=not-needed

# Лимиты
LLM_MAX_HISTORY_MESSAGES=20
LLM_MAX_TOKENS=1024
LLM_TEMPERATURE=0.7
LLM_REQUEST_TIMEOUT=120
```

## Шаг 4. Запуск LLM-сервера

Бот работает с любым сервером, предоставляющим OpenAI-совместимый эндпоинт
`/v1/chat/completions`. Два самых простых варианта:

### Вариант А: Ollama (Windows / Linux / macOS)

1. Установите Ollama с [ollama.com](https://ollama.com)
   (Linux: `curl -fsSL https://ollama.com/install.sh | sh`).
2. Скачайте модель: `ollama pull llama3.1:8b`
   (или `qwen2.5:7b`, `mistral:7b` — любая из `ollama list`).
3. Сервер Ollama запускается автоматически и слушает порт **11434**.
   Проверка: откройте `http://localhost:11434` — должно быть «Ollama is running».
4. В `.env` укажите:
   ```ini
   LLM_API_URL=http://localhost:11434/v1/chat/completions
   LLM_MODEL_NAME=llama3.1:8b
   ```

### Вариант Б: LM Studio (удобно на Windows)

1. Установите [LM Studio](https://lmstudio.ai), скачайте модель во вкладке *Discover*.
2. Откройте вкладку **Developer / Local Server**, загрузите модель и нажмите
   **Start Server** (по умолчанию порт **1234**).
3. В `.env` укажите:
   ```ini
   LLM_API_URL=http://localhost:1234/v1/chat/completions
   LLM_MODEL_NAME=имя-модели-из-LM-Studio
   ```

### Другие серверы

- **vLLM:** `LLM_API_URL=http://localhost:8000/v1/chat/completions`
- **llama.cpp server:** `LLM_API_URL=http://localhost:8080/v1/chat/completions`
- LLM на другой машине в сети — замените `localhost` на её IP.

## Шаг 5. Запуск бота

Из корня проекта, с активированным виртуальным окружением:

```bash
python main.py
```

В консоли появится лог `Бот запускается (polling)...`. Откройте своего бота
в Telegram, отправьте `/start` — увидите меню категорий. Остановка: `Ctrl+C`.

## Диагностика проблем

| Симптом | Причина и решение |
|---|---|
| `Переменная окружения BOT_TOKEN не задана` | Нет файла `.env` или он не заполнен. |
| Бот отвечает «Локальный LLM-сервер недоступен» | LLM-сервер не запущен или неверный `LLM_API_URL`. Проверьте: `curl http://localhost:11434/v1/models` |
| «Модель не успела ответить» | Модель слишком тяжёлая для железа — возьмите меньшую (например, `llama3.2:3b`) или увеличьте `LLM_REQUEST_TIMEOUT`. |
| HTTP 404 от LLM | Проверьте, что URL заканчивается на `/v1/chat/completions`, а `LLM_MODEL_NAME` совпадает с именем модели на сервере. |
| `TelegramConflictError` | Запущено два экземпляра бота с одним токеном — оставьте один. |
| `Cannot connect to host api.telegram.org:443` («сетевое имя более недоступно» / connection reset) | Доступ к API Telegram блокируется провайдером, антивирусом или брандмауэром. Проверьте в браузере `https://api.telegram.org` — должно открыться `{"ok":false,...}`. Решения: включить VPN на весь компьютер, либо прописать прокси в `.env`: `TELEGRAM_PROXY_URL=socks5://127.0.0.1:1080` (для SOCKS-прокси нужен пакет `aiohttp-socks`, он уже есть в requirements.txt). Также добавьте `python.exe` в исключения антивируса. |

## Примечания для продакшена

- История диалогов хранится в `MemoryStorage` и живёт до перезапуска процесса.
  Для горизонтального масштабирования или сохранения контекста между
  рестартами замените в `main.py` на `RedisStorage`
  (`aiogram.fsm.storage.redis`).
- Запуск как сервис на Linux — простейший unit-файл systemd:

  ```ini
  [Unit]
  Description=Letmego Telegram Bot
  After=network.target

  [Service]
  WorkingDirectory=/opt/Letmego
  ExecStart=/opt/Letmego/.venv/bin/python main.py
  Restart=always

  [Install]
  WantedBy=multi-user.target
  ```
