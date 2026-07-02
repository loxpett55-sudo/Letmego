"""
config.py — загрузка и валидация конфигурации из переменных окружения.

Все настройки бота читаются из файла .env (или из окружения процесса)
с помощью python-dotenv. Модуль предоставляет единственную точку доступа
к конфигурации — функцию load_config(), возвращающую замороженный
датакласс Config.
"""

import logging
import os
from dataclasses import dataclass

from dotenv import load_dotenv

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class TgBot:
    """Настройки Telegram-бота."""

    token: str


@dataclass(frozen=True)
class LLMSettings:
    """Настройки подключения к локальному LLM-серверу."""

    # Полный URL эндпоинта chat completions
    # (OpenAI-совместимый формат: Ollama, LM Studio, vLLM, llama.cpp server).
    api_url: str
    # Имя модели, как её видит локальный сервер (например, "llama3.1:8b").
    model_name: str
    # API-ключ. Для локальных серверов обычно не требуется,
    # но LM Studio/vLLM могут ожидать любую непустую строку.
    api_key: str
    # Максимальное количество сообщений (user + assistant) в истории диалога,
    # передаваемых модели. System prompt в лимит не входит.
    max_history_messages: int
    # Максимальное количество токенов в ответе модели.
    max_tokens: int
    # Температура генерации (0.0 — детерминированно, 1.0 — креативно).
    temperature: float
    # Таймаут ожидания ответа от LLM-сервера, секунды.
    request_timeout: int


@dataclass(frozen=True)
class Config:
    """Корневой объект конфигурации приложения."""

    tg_bot: TgBot
    llm: LLMSettings


def _get_env(name: str, default: str | None = None, *, required: bool = False) -> str:
    """Читает переменную окружения; падает с понятной ошибкой, если она обязательна."""
    value = os.getenv(name, default)
    if required and not value:
        raise RuntimeError(
            f"Переменная окружения {name} не задана. "
            f"Создайте файл .env по образцу .env.example и заполните её."
        )
    return value if value is not None else ""


def load_config() -> Config:
    """Загружает .env и собирает объект конфигурации."""
    load_dotenv()

    config = Config(
        tg_bot=TgBot(
            token=_get_env("BOT_TOKEN", required=True),
        ),
        llm=LLMSettings(
            api_url=_get_env(
                "LLM_API_URL",
                default="http://localhost:11434/v1/chat/completions",
            ),
            model_name=_get_env("LLM_MODEL_NAME", default="llama3.1:8b"),
            api_key=_get_env("LLM_API_KEY", default="not-needed"),
            max_history_messages=int(_get_env("LLM_MAX_HISTORY_MESSAGES", default="20")),
            max_tokens=int(_get_env("LLM_MAX_TOKENS", default="1024")),
            temperature=float(_get_env("LLM_TEMPERATURE", default="0.7")),
            request_timeout=int(_get_env("LLM_REQUEST_TIMEOUT", default="120")),
        ),
    )

    logger.info(
        "Конфигурация загружена: LLM endpoint=%s, model=%s, history_limit=%d",
        config.llm.api_url,
        config.llm.model_name,
        config.llm.max_history_messages,
    )
    return config
