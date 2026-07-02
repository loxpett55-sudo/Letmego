"""
main.py — точка входа: инициализация бота, диспетчера и запуск polling.
"""

import asyncio
import logging
import sys

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramNetworkError, TelegramUnauthorizedError
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import BotCommand

from config import load_config
from handlers import router
from llm_client import LLMClient

logger = logging.getLogger(__name__)

TELEGRAM_UNREACHABLE_HINT = (
    "\n"
    "=================================================================\n"
    "Не удалось соединиться с api.telegram.org.\n"
    "\n"
    "Возможные причины и решения:\n"
    "  1. Доступ к API Telegram блокируется провайдером (актуально для\n"
    "     ряда стран). Решения: включить VPN на весь компьютер ИЛИ\n"
    "     прописать прокси в .env, например:\n"
    "         TELEGRAM_PROXY_URL=socks5://127.0.0.1:1080\n"
    "         TELEGRAM_PROXY_URL=http://user:pass@host:port\n"
    "  2. Антивирус или брандмауэр режет HTTPS-соединения —\n"
    "     добавьте python.exe в исключения.\n"
    "  3. Нет интернета или сбоит DNS — проверьте, открывается ли\n"
    "     https://api.telegram.org в браузере (должно показать\n"
    "     {\"ok\":false,...} — это нормально).\n"
    "=================================================================\n"
)


async def set_main_menu_commands(bot: Bot) -> None:
    """Регистрирует команды бота в меню Telegram-клиента."""
    commands = [
        BotCommand(command="start", description="🏠 Главное меню / выбор роли"),
        BotCommand(command="reset", description="🔄 Сбросить историю диалога"),
        BotCommand(command="help", description="🛠 Справка по боту"),
    ]
    await bot.set_my_commands(commands)


async def main() -> None:
    """Собирает зависимости и запускает long polling."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    config = load_config()

    # Прокси для обхода блокировок api.telegram.org (см. TELEGRAM_PROXY_URL в .env).
    session: AiohttpSession | None = None
    if config.tg_bot.proxy_url:
        session = AiohttpSession(proxy=config.tg_bot.proxy_url)
        logger.info("Telegram API: используется прокси %s", config.tg_bot.proxy_url)

    bot = Bot(
        token=config.tg_bot.token,
        session=session,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    # MemoryStorage: контекст живёт, пока запущен процесс бота.
    # Для продакшена с несколькими воркерами замените на RedisStorage.
    dp = Dispatcher(storage=MemoryStorage())

    llm_client = LLMClient(config.llm)

    # Внедрение зависимостей: aiogram пробросит их в хендлеры по имени аргумента.
    dp["llm_client"] = llm_client
    dp["config"] = config

    dp.include_router(router)

    dp.startup.register(lambda: llm_client.startup())
    dp.shutdown.register(lambda: llm_client.shutdown())

    logger.info("Бот запускается (polling)...")
    try:
        await set_main_menu_commands(bot)
        # Сбрасываем накопившиеся апдейты, чтобы бот не отвечал на старые сообщения.
        await bot.delete_webhook(drop_pending_updates=True)
        await dp.start_polling(bot)
    except TelegramUnauthorizedError:
        logger.error(
            "Telegram отверг токен бота (Unauthorized). "
            "Проверьте BOT_TOKEN в файле .env — токен выдаёт @BotFather."
        )
    except TelegramNetworkError as exc:
        logger.error("Сетевая ошибка Telegram: %s", exc)
        print(TELEGRAM_UNREACHABLE_HINT, file=sys.stderr)
    finally:
        await bot.session.close()
        logger.info("Бот остановлен.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, SystemExit):
        print("Бот остановлен пользователем.", file=sys.stderr)
