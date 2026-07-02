"""
handlers.py — все хендлеры бота: команды, инлайн-навигация и диалог с LLM.

FSM-логика:
- Без состояния (default) пользователь находится в меню.
- Состояние DialogSG.in_dialog означает активную роль: каждое текстовое
  сообщение уходит в LLM с системным промптом роли и историей диалога.

В FSM-данных (per-user storage) хранятся:
- category_id / role_id — активная роль;
- history — список сообщений [{"role": "user"|"assistant", "content": ...}].
"""

import logging

from aiogram import Bot, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from config import Config
from keyboards import (
    CategoryCallback,
    NavigateCallback,
    RoleCallback,
    category_menu_kb,
    in_dialog_kb,
    main_menu_kb,
)
from lexicon import CATEGORIES, LEXICON, get_role
from llm_client import (
    LLMClient,
    LLMResponseError,
    LLMTimeoutError,
    LLMUnavailableError,
)

logger = logging.getLogger(__name__)

router = Router(name="main_router")

# Максимальная длина одного сообщения Telegram.
TELEGRAM_MESSAGE_LIMIT = 4096


class DialogSG(StatesGroup):
    """Состояния диалога пользователя."""

    in_dialog = State()


# ---------------------------------------------------------------------------
# Вспомогательные функции
# ---------------------------------------------------------------------------

def _split_long_text(text: str, limit: int = TELEGRAM_MESSAGE_LIMIT) -> list[str]:
    """Режет длинный ответ LLM на части, укладывающиеся в лимит Telegram."""
    if len(text) <= limit:
        return [text]
    parts: list[str] = []
    while text:
        if len(text) <= limit:
            parts.append(text)
            break
        # Стараемся резать по границе абзаца или строки, чтобы не рвать слова.
        cut = text.rfind("\n\n", 0, limit)
        if cut == -1:
            cut = text.rfind("\n", 0, limit)
        if cut == -1:
            cut = text.rfind(" ", 0, limit)
        if cut == -1:
            cut = limit
        parts.append(text[:cut])
        text = text[cut:].lstrip("\n ")
    return parts


def _trim_history(history: list[dict[str, str]], max_messages: int) -> list[dict[str, str]]:
    """Оставляет только последние max_messages сообщений истории."""
    if len(history) <= max_messages:
        return history
    return history[-max_messages:]


async def _show_main_menu(message: Message) -> None:
    """Отправляет главное меню новым сообщением."""
    await message.answer(LEXICON["main_menu"], reply_markup=main_menu_kb())


# ---------------------------------------------------------------------------
# Команды
# ---------------------------------------------------------------------------

@router.message(CommandStart())
async def cmd_start(message: Message, state: FSMContext) -> None:
    """/start — сброс состояния и показ главного меню."""
    await state.clear()
    first_name = message.from_user.first_name if message.from_user else "друг"
    await message.answer(
        LEXICON["start"].format(first_name=first_name),
        reply_markup=main_menu_kb(),
    )


@router.message(Command("help"))
async def cmd_help(message: Message) -> None:
    """/help — справка по работе с ботом."""
    await message.answer(LEXICON["help"])


@router.message(Command("reset"))
async def cmd_reset(message: Message, state: FSMContext) -> None:
    """/reset — очистка истории диалога с сохранением активной роли."""
    data = await state.get_data()
    role = get_role(data.get("category_id", ""), data.get("role_id", ""))
    if role is None:
        await state.clear()
        await message.answer(LEXICON["context_reset_no_role"])
        return
    await state.update_data(history=[])
    await message.answer(
        LEXICON["context_reset"].format(role_title=role["title"]),
        reply_markup=in_dialog_kb(),
    )


# ---------------------------------------------------------------------------
# Инлайн-навигация
# ---------------------------------------------------------------------------

@router.callback_query(CategoryCallback.filter())
async def on_category_selected(
    callback: CallbackQuery, callback_data: CategoryCallback
) -> None:
    """Показ подменю с ролями выбранной категории."""
    category = CATEGORIES.get(callback_data.category_id)
    if category is None or not isinstance(callback.message, Message):
        await callback.answer(LEXICON["unknown_callback"], show_alert=True)
        return
    await callback.message.edit_text(
        LEXICON["choose_role"].format(category_title=category["title"]),
        reply_markup=category_menu_kb(callback_data.category_id),
    )
    await callback.answer()


@router.callback_query(RoleCallback.filter())
async def on_role_selected(
    callback: CallbackQuery, callback_data: RoleCallback, state: FSMContext
) -> None:
    """Активация роли: установка FSM-состояния и очистка истории."""
    role = get_role(callback_data.category_id, callback_data.role_id)
    if role is None or not isinstance(callback.message, Message):
        await callback.answer(LEXICON["unknown_callback"], show_alert=True)
        return

    await state.set_state(DialogSG.in_dialog)
    await state.set_data(
        {
            "category_id": callback_data.category_id,
            "role_id": callback_data.role_id,
            "history": [],
        }
    )
    logger.info(
        "Пользователь %d активировал роль %s/%s",
        callback.from_user.id,
        callback_data.category_id,
        callback_data.role_id,
    )
    await callback.message.edit_text(
        LEXICON["role_activated"].format(
            role_title=role["title"], greeting=role["greeting"]
        ),
        reply_markup=in_dialog_kb(),
    )
    await callback.answer(f"Роль: {role['title']}")


@router.callback_query(NavigateCallback.filter(F.action == "main_menu"))
async def on_back_to_main_menu(callback: CallbackQuery, state: FSMContext) -> None:
    """Выход в главное меню: полный сброс роли и контекста."""
    await state.clear()
    if not isinstance(callback.message, Message):
        await callback.answer(LEXICON["unknown_callback"], show_alert=True)
        return
    try:
        await callback.message.edit_text(
            LEXICON["main_menu"], reply_markup=main_menu_kb()
        )
    except Exception:
        # Сообщение могло быть слишком старым для редактирования — шлём новое.
        await callback.message.answer(
            LEXICON["main_menu"], reply_markup=main_menu_kb()
        )
    await callback.answer("Контекст сброшен")


@router.callback_query(NavigateCallback.filter(F.action == "reset_context"))
async def on_reset_context(callback: CallbackQuery, state: FSMContext) -> None:
    """Кнопка «Сбросить контекст»: чистим историю, роль остаётся."""
    data = await state.get_data()
    role = get_role(data.get("category_id", ""), data.get("role_id", ""))
    if role is None or not isinstance(callback.message, Message):
        await state.clear()
        await callback.answer(LEXICON["unknown_callback"], show_alert=True)
        return
    await state.update_data(history=[])
    await callback.message.answer(
        LEXICON["context_reset"].format(role_title=role["title"]),
        reply_markup=in_dialog_kb(),
    )
    await callback.answer("История очищена")


# ---------------------------------------------------------------------------
# Диалог с LLM
# ---------------------------------------------------------------------------

@router.message(DialogSG.in_dialog, F.text)
async def process_dialog_message(
    message: Message,
    state: FSMContext,
    bot: Bot,
    llm_client: LLMClient,
    config: Config,
) -> None:
    """Основной цикл: сообщение пользователя -> LLM (с историей) -> ответ."""
    data = await state.get_data()
    role = get_role(data.get("category_id", ""), data.get("role_id", ""))
    if role is None:
        await state.clear()
        await message.answer(LEXICON["no_role_selected"])
        return

    history: list[dict[str, str]] = data.get("history", [])
    history.append({"role": "user", "content": message.text})
    history = _trim_history(history, config.llm.max_history_messages)

    llm_messages = [
        {"role": "system", "content": role["system_prompt"]},
        *history,
    ]

    await bot.send_chat_action(chat_id=message.chat.id, action="typing")

    try:
        answer = await llm_client.chat(llm_messages)
    except LLMUnavailableError:
        await message.answer(LEXICON["llm_unavailable"])
        return
    except LLMTimeoutError:
        await message.answer(LEXICON["llm_timeout"])
        return
    except LLMResponseError:
        await message.answer(LEXICON["llm_error"])
        return
    except Exception:
        logger.exception("Непредвиденная ошибка при обращении к LLM")
        await message.answer(LEXICON["llm_error"])
        return

    history.append({"role": "assistant", "content": answer})
    history = _trim_history(history, config.llm.max_history_messages)
    await state.update_data(history=history)

    # Ответ LLM отправляем без parse_mode: модель может сгенерировать
    # символы, ломающие HTML-разметку Telegram.
    parts = _split_long_text(answer)
    for i, part in enumerate(parts):
        is_last = i == len(parts) - 1
        await message.answer(
            part,
            parse_mode=None,
            reply_markup=in_dialog_kb() if is_last else None,
        )


@router.message(DialogSG.in_dialog)
async def process_non_text_in_dialog(message: Message) -> None:
    """Нетекстовый контент в режиме диалога."""
    await message.answer(LEXICON["not_text"])


@router.message()
async def process_message_without_role(message: Message) -> None:
    """Любое сообщение вне диалога: просим выбрать роль."""
    await message.answer(LEXICON["no_role_selected"], reply_markup=main_menu_kb())
