"""
llm_client.py — асинхронный клиент для локального LLM-сервера.

Работает с любым OpenAI-совместимым эндпоинтом chat completions:
- Ollama:     http://localhost:11434/v1/chat/completions
- LM Studio:  http://localhost:1234/v1/chat/completions
- vLLM:       http://localhost:8000/v1/chat/completions
- llama.cpp:  http://localhost:8080/v1/chat/completions

Клиент держит одну aiohttp-сессию на всё время жизни бота и переводит
все сетевые проблемы в типизированные исключения, которые удобно
обрабатывать в хендлерах.
"""

import asyncio
import logging
from typing import Any

import aiohttp

from config import LLMSettings

logger = logging.getLogger(__name__)


class LLMError(Exception):
    """Базовое исключение клиента LLM."""


class LLMUnavailableError(LLMError):
    """Локальный сервер недоступен (не запущен, неверный URL, connection refused)."""


class LLMTimeoutError(LLMError):
    """Сервер не ответил за отведённый таймаут."""


class LLMResponseError(LLMError):
    """Сервер ответил, но с ошибкой (HTTP != 200) или в неожиданном формате."""


class LLMClient:
    """Асинхронный клиент OpenAI-совместимого chat-completions API."""

    def __init__(self, settings: LLMSettings) -> None:
        self._settings = settings
        self._session: aiohttp.ClientSession | None = None

    async def startup(self) -> None:
        """Создаёт aiohttp-сессию. Вызывается на старте бота."""
        timeout = aiohttp.ClientTimeout(total=self._settings.request_timeout)
        self._session = aiohttp.ClientSession(timeout=timeout)
        logger.info("LLM-клиент инициализирован: %s", self._settings.api_url)

    async def shutdown(self) -> None:
        """Закрывает aiohttp-сессию. Вызывается при остановке бота."""
        if self._session is not None and not self._session.closed:
            await self._session.close()
            logger.info("LLM-клиент остановлен.")

    async def chat(self, messages: list[dict[str, str]]) -> str:
        """
        Отправляет историю сообщений в LLM и возвращает текст ответа ассистента.

        :param messages: список сообщений в формате OpenAI:
            [{"role": "system"|"user"|"assistant", "content": "..."}].
        :raises LLMUnavailableError: сервер недоступен.
        :raises LLMTimeoutError: превышен таймаут ожидания.
        :raises LLMResponseError: некорректный HTTP-статус или формат ответа.
        """
        if self._session is None or self._session.closed:
            raise LLMError("LLM-клиент не инициализирован: вызовите startup().")

        payload: dict[str, Any] = {
            "model": self._settings.model_name,
            "messages": messages,
            "max_tokens": self._settings.max_tokens,
            "temperature": self._settings.temperature,
            "stream": False,
        }
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self._settings.api_key}",
        }

        try:
            async with self._session.post(
                self._settings.api_url, json=payload, headers=headers
            ) as response:
                if response.status != 200:
                    body = await response.text()
                    logger.error(
                        "LLM вернул статус %d: %s", response.status, body[:500]
                    )
                    raise LLMResponseError(
                        f"LLM-сервер вернул статус {response.status}"
                    )
                data = await response.json(content_type=None)
        except aiohttp.ClientConnectorError as exc:
            logger.error("LLM-сервер недоступен (%s): %s", self._settings.api_url, exc)
            raise LLMUnavailableError(str(exc)) from exc
        # В Python 3.10 asyncio.TimeoutError — отдельный класс,
        # с 3.11 он стал псевдонимом встроенного TimeoutError.
        except (TimeoutError, asyncio.TimeoutError) as exc:
            logger.error(
                "Таймаут %d с при обращении к LLM.", self._settings.request_timeout
            )
            raise LLMTimeoutError(str(exc)) from exc
        except aiohttp.ClientError as exc:
            logger.error("Сетевая ошибка при обращении к LLM: %s", exc)
            raise LLMUnavailableError(str(exc)) from exc

        try:
            content: str = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            logger.error("Неожиданный формат ответа LLM: %s", str(data)[:500])
            raise LLMResponseError("Неожиданный формат ответа LLM") from exc

        if not content or not content.strip():
            raise LLMResponseError("LLM вернул пустой ответ")

        return content.strip()
