"""
main.py — точка входа: инициализация бота, диспетчера и запуск polling.
"""

import asyncio
import logging
import sys

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import BotCommand

from config import load_config
from handlers import router
from llm_client import LLMClient

logger = logging.getLogger(__name__)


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

    bot = Bot(
        token=config.tg_bot.token,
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

    await set_main_menu_commands(bot)

    logger.info("Бот запускается (polling)...")
    try:
        # Сбрасываем накопившиеся апдейты, чтобы бот не отвечал на старые сообщения.
        await bot.delete_webhook(drop_pending_updates=True)
        await dp.start_polling(bot)
    finally:
        await bot.session.close()
        logger.info("Бот остановлен.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, SystemExit):
        print("Бот остановлен пользователем.", file=sys.stderr)
